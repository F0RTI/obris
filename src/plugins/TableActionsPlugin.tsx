import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $findCellNode,
  $findTableNode,
  $getTableColumnIndexFromTableCellNode,
  $getTableRowNodeFromTableCellNodeOrThrow,
  $insertTableColumnAtSelection,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableNode,
  $isTableSelection,
  $mergeCells,
  $unmergeCell,
  TableCellHeaderStates,
  TableNode,
  TableRowNode,
} from '@lexical/table';
import { mergeRegister } from '@lexical/utils';
import {
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  LexicalNode,
  SELECTION_CHANGE_COMMAND,
} from 'lexical';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useCloseEditorOverlays } from '../editorUiEvents';

type TableState = {
  columnIndex: number;
  rowIndex: number;
  tableKey: string;
};

type ColumnResizeState = {
  columnIndex: number;
  startWidths: number[];
  startX: number;
  tableKey: string;
};

type TableWidthResizeState = {
  startTableWidth: number;
  startWidths: number[];
  startX: number;
  tableKey: string;
};

type RowResizeState = {
  rowIndex: number;
  startHeight: number;
  startY: number;
  tableKey: string;
};

function getSafeAnchorNode(selection: ReturnType<typeof $getSelection>): LexicalNode | null {
  if ($isRangeSelection(selection)) {
    return selection.anchor.getNode();
  }

  if ($isTableSelection(selection)) {
    const nodes = selection.getNodes();
    for (const node of nodes) {
      if ($isTableCellNode(node)) {
        return node;
      }

      const cellNode = $findCellNode(node);
      if (cellNode) {
        return cellNode;
      }
    }
  }

  return null;
}

function getTableStateFromNode(node: LexicalNode | null): TableState | null {
  if (node === null) {
    return null;
  }

  const cellNode = $findCellNode(node);
  const tableNode = $findTableNode(node);

  if (!cellNode || !tableNode) {
    return null;
  }

  return {
    columnIndex: $getTableColumnIndexFromTableCellNode(cellNode),
    rowIndex: cellNode.getParentOrThrow().getIndexWithinParent(),
    tableKey: tableNode.getKey(),
  };
}

function getTableElementByKey(editor: { getElementByKey: (key: string) => HTMLElement | null }, tableKey: string): HTMLTableElement | null {
  const tableRoot = editor.getElementByKey(tableKey);
  if (!tableRoot) {
    return null;
  }

  return tableRoot.tagName === 'TABLE' ? (tableRoot as HTMLTableElement) : (tableRoot.querySelector('table') as HTMLTableElement | null);
}

function normalizeColumnWidths(tableElement: HTMLTableElement): number[] {
  const firstRow = tableElement.rows.item(0);
  if (!firstRow) {
    return [];
  }

  return Array.from(firstRow.cells).map((cell) => cell.getBoundingClientRect().width);
}

function applyColumnWidths(tableNode: TableNode, widths: number[]) {
  tableNode.setColWidths(widths);

  const rows = tableNode.getChildren();
  for (const row of rows) {
    if (!$isElementNode(row)) {
      continue;
    }

    let columnIndex = 0;
    for (const cell of row.getChildren()) {
      if ($isTableCellNode(cell)) {
        cell.setWidth(widths[columnIndex]);
        columnIndex += cell.getColSpan();
      }
    }
  }
}

function syncTableColumnWidthsToDOM(tableElement: HTMLTableElement, widths: number[]) {
  const cols = Array.from(tableElement.querySelectorAll(':scope > colgroup > col')) as HTMLTableColElement[];
  cols.forEach((col, index) => {
    const value = widths[index];
    if (value !== undefined) {
      col.style.width = `${value}px`;
    }
  });

  Array.from(tableElement.rows).forEach((row) => {
    Array.from(row.cells).forEach((cell, index) => {
      const value = widths[index];
      if (value !== undefined) {
        cell.style.width = `${value}px`;
      }
    });
  });
}

function getUniqueSelectedCells(selection: ReturnType<typeof $getSelection>) {
  const cells = new Map<string, ReturnType<typeof $findCellNode>>();

  if ($isTableSelection(selection)) {
    for (const node of selection.getNodes()) {
      if ($isTableCellNode(node)) {
        cells.set(node.getKey(), node);
      } else {
        const cell = $findCellNode(node);
        if (cell) {
          cells.set(cell.getKey(), cell);
        }
      }
    }
  } else if ($isRangeSelection(selection)) {
    const node = selection.anchor.getNode();
    const cell = $findCellNode(node);
    if (cell) {
      cells.set(cell.getKey(), cell);
    }
  }

  return Array.from(cells.values()).filter(Boolean) as NonNullable<ReturnType<typeof $findCellNode>>[];
}

function clearCellContents(cell: NonNullable<ReturnType<typeof $findCellNode>>) {
  for (const child of cell.getChildren()) {
    child.remove();
  }
  cell.append($createParagraphNode());
}

export default function TableActionsPlugin() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [tableState, setTableState] = useState<TableState | null>(null);
  const [pinnedTableKey, setPinnedTableKey] = useState<string | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [columnResizeState, setColumnResizeState] = useState<ColumnResizeState | null>(null);
  const [tableWidthResizeState, setTableWidthResizeState] = useState<TableWidthResizeState | null>(null);
  const [rowResizeState, setRowResizeState] = useState<RowResizeState | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  const activeTableKey = pinnedTableKey ?? tableState?.tableKey ?? null;

  useCloseEditorOverlays((target) => {
    if (target !== 'all' && target !== 'overlays') {
      return;
    }

    setPinnedTableKey(null);
    setTableState(null);
    setColumnResizeState(null);
    setTableWidthResizeState(null);
    setRowResizeState(null);
  });

  const updateToolbarPosition = useCallback(() => {
    if (!activeTableKey) {
      return;
    }

    const tableElement = getTableElementByKey(editor, activeTableKey);
    if (!tableElement) {
      return;
    }

    const rect = tableElement.getBoundingClientRect();
    const toolbarWidth = toolbarRef.current?.offsetWidth || 420;
    const left = Math.min(Math.max(rect.left + rect.width / 2, toolbarWidth / 2 + 8), window.innerWidth - toolbarWidth / 2 - 8);
    const toolbarHeight = toolbarRef.current?.offsetHeight || 0;

    setPosition({
      left,
      top: rect.top + window.scrollY - toolbarHeight - 8,
    });
  }, [activeTableKey, editor]);

  const syncWidthsToDOM = useCallback(
    (tableKey: string) => {
      const tableElement = getTableElementByKey(editor, tableKey);
      if (!tableElement) {
        return;
      }

      editor.getEditorState().read(() => {
        const node = $getNodeByKey(tableKey);
        if (node && $isTableNode(node)) {
          const widths = node.getColWidths();
          if (widths && widths.length > 0) {
            syncTableColumnWidthsToDOM(tableElement, [...widths]);
          }
        }
      });
    },
    [editor],
  );

  const performTableUpdate = useCallback(
    (callback: () => void) => {
      editor.update(() => {
        callback();
      });
      setRenderTick((value) => value + 1);
    },
    [editor],
  );

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          const selection = $getSelection();
          setTableState(getTableStateFromNode(getSafeAnchorNode(selection)));
        });
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          editor.read(() => {
            const selection = $getSelection();
            setTableState(getTableStateFromNode(getSafeAnchorNode(selection)));
          });
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        KEY_BACKSPACE_COMMAND,
        (event) => {
          const selection = $getSelection();
          if (!$isTableSelection(selection)) {
            return false;
          }

          event.preventDefault();
          performTableUpdate(() => {
            for (const cell of getUniqueSelectedCells(selection)) {
              clearCellContents(cell);
            }
          });
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        KEY_DELETE_COMMAND,
        (event) => {
          const selection = $getSelection();
          if (!$isTableSelection(selection)) {
            return false;
          }

          event.preventDefault();
          performTableUpdate(() => {
            for (const cell of getUniqueSelectedCells(selection)) {
              clearCellContents(cell);
            }
          });
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerRootListener((rootElement, prevRootElement) => {
        const onClick = (event: MouseEvent) => {
          const target = event.target;
          if (!(target instanceof HTMLElement)) {
            setPinnedTableKey(null);
            return;
          }

          const tableCell = target.closest('td,th');
          if (!tableCell) {
            setPinnedTableKey(null);
            return;
          }

          editor.read(() => {
            const lexicalNode = $getNearestNodeFromDOMNode(tableCell);
            const tableNode = lexicalNode ? $findTableNode(lexicalNode) : null;
            setPinnedTableKey(tableNode?.getKey() ?? null);
          });
        };

        prevRootElement?.removeEventListener('click', onClick);
        rootElement?.addEventListener('click', onClick);
      }),
    );
  }, [editor, performTableUpdate]);

  useEffect(() => {
    if (!activeTableKey) {
      return;
    }

    updateToolbarPosition();
    syncWidthsToDOM(activeTableKey);

    const sync = () => {
      updateToolbarPosition();
      syncWidthsToDOM(activeTableKey);
      setRenderTick((value) => value + 1);
    };

    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [activeTableKey, syncWidthsToDOM, updateToolbarPosition]);

  useLayoutEffect(() => {
    if (activeTableKey) {
      syncWidthsToDOM(activeTableKey);
    }
    updateToolbarPosition();
  }, [activeTableKey, renderTick, syncWidthsToDOM, updateToolbarPosition]);

  useEffect(() => {
    if (!columnResizeState) {
      return;
    }

    const onMouseMove = (event: MouseEvent) => {
      const deltaPx = event.clientX - columnResizeState.startX;
      const nextWidths = [...columnResizeState.startWidths];
      const nextColumnIndex = columnResizeState.columnIndex + 1;
      const currentWidth = Math.max(75, columnResizeState.startWidths[columnResizeState.columnIndex] + deltaPx);

      nextWidths[columnResizeState.columnIndex] = currentWidth;
      if (nextColumnIndex < nextWidths.length) {
        nextWidths[nextColumnIndex] = Math.max(75, columnResizeState.startWidths[nextColumnIndex] - deltaPx);
      }

      performTableUpdate(() => {
        const node = $getNodeByKey(columnResizeState.tableKey);
        if (node && $isTableNode(node)) {
          applyColumnWidths(node, nextWidths);
        }
      });
    };

    const onMouseUp = () => setColumnResizeState(null);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [columnResizeState, editor, performTableUpdate]);

  useEffect(() => {
    if (!rowResizeState) {
      return;
    }

    const onMouseMove = (event: MouseEvent) => {
      const nextHeight = Math.max(32, rowResizeState.startHeight + (event.clientY - rowResizeState.startY));
      performTableUpdate(() => {
        const tableNode = $getNodeByKey(rowResizeState.tableKey);
        if (!tableNode || !$isTableNode(tableNode)) {
          return;
        }

        const rowNode = tableNode.getChildren()[rowResizeState.rowIndex];
        if (rowNode instanceof TableRowNode) {
          rowNode.setHeight(nextHeight);
        }
      });
    };

    const onMouseUp = () => setRowResizeState(null);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [performTableUpdate, rowResizeState]);

  useEffect(() => {
    if (!tableWidthResizeState) {
      return;
    }

    const onMouseMove = (event: MouseEvent) => {
      const deltaPx = event.clientX - tableWidthResizeState.startX;
      const targetTableWidth = Math.max(75 * tableWidthResizeState.startWidths.length, tableWidthResizeState.startTableWidth + deltaPx);
      const nextWidths = [...tableWidthResizeState.startWidths];
      const fixedWidth = nextWidths.slice(0, -1).reduce((sum, width) => sum + width, 0);
      nextWidths[nextWidths.length - 1] = Math.max(75, targetTableWidth - fixedWidth);

      performTableUpdate(() => {
        const node = $getNodeByKey(tableWidthResizeState.tableKey);
        if (node && $isTableNode(node)) {
          applyColumnWidths(node, nextWidths);
        }
      });
    };

    const onMouseUp = () => setTableWidthResizeState(null);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [performTableUpdate, tableWidthResizeState]);

  const toggleHeaderRow = () => {
    performTableUpdate(() => {
      const selection = $getSelection();
      const cells = getUniqueSelectedCells(selection);
      const rows = new Set<string>();

      for (const cell of cells) {
        const rowNode = $getTableRowNodeFromTableCellNodeOrThrow(cell);
        if (rows.has(rowNode.getKey())) {
          continue;
        }

        rows.add(rowNode.getKey());
        for (const rowCell of rowNode.getChildren()) {
          if ($isTableCellNode(rowCell)) {
            rowCell.toggleHeaderStyle(TableCellHeaderStates.ROW);
          }
        }
      }
    });
  };

  const toggleHeaderColumn = () => {
    performTableUpdate(() => {
      const selection = $getSelection();
      const cells = getUniqueSelectedCells(selection);
      if (cells.length === 0) {
        return;
      }

      const tableNode = $findTableNode(cells[0]);
      if (!tableNode) {
        return;
      }

      const indexes = new Set(cells.map((cell) => $getTableColumnIndexFromTableCellNode(cell)));
      for (const row of tableNode.getChildren()) {
        if (!$isElementNode(row)) {
          continue;
        }

        for (const columnIndex of indexes) {
          const target = row.getChildren()[columnIndex];
          if ($isTableCellNode(target)) {
            target.toggleHeaderStyle(TableCellHeaderStates.COLUMN);
          }
        }
      }
    });
  };

  const mergeSelectedCells = () => {
    performTableUpdate(() => {
      const selection = $getSelection();
      if (!$isTableSelection(selection)) {
        return;
      }

      const cells = getUniqueSelectedCells(selection);
      if (cells.length > 1) {
        $mergeCells(cells);
      }
    });
  };

  const unmergeCurrentCell = () => {
    performTableUpdate(() => {
      $unmergeCell();
    });
  };

  const clearSelectedCellsContent = () => {
    performTableUpdate(() => {
      const selection = $getSelection();
      for (const cell of getUniqueSelectedCells(selection)) {
        clearCellContents(cell);
      }
    });
  };

  const deleteTable = () => {
    performTableUpdate(() => {
      const selection = $getSelection();
      const node = getSafeAnchorNode(selection);
      const tableNode = node ? $findTableNode(node) : null;
      if (!tableNode) {
        return;
      }

      tableNode.insertAfter($createParagraphNode());
      tableNode.remove();
    });
  };

  const columnResizeHandles = useMemo(() => {
    if (!activeTableKey) {
      return [];
    }

    const tableElement = getTableElementByKey(editor, activeTableKey);
    if (!tableElement) {
      return [];
    }

    const firstRow = tableElement.rows.item(0);
    if (!firstRow || firstRow.cells.length < 2) {
      return [];
    }

    const tableRect = tableElement.getBoundingClientRect();
    let leftOffset = tableRect.left + window.scrollX;

    return Array.from(firstRow.cells)
      .slice(0, -1)
      .map((cell, index) => {
        leftOffset += cell.getBoundingClientRect().width;
        return {
          columnIndex: index,
          height: tableRect.height,
          key: `${activeTableKey}-col-${index}`,
          left: leftOffset,
          top: tableRect.top + window.scrollY,
          width: 8,
        };
      });
  }, [activeTableKey, editor, renderTick]);

  const rowResizeHandles = useMemo(() => {
    if (!activeTableKey) {
      return [];
    }

    const tableElement = getTableElementByKey(editor, activeTableKey);
    if (!tableElement) {
      return [];
    }

    return Array.from(tableElement.rows).map((row, index) => {
      const rect = row.getBoundingClientRect();
      return {
        key: `${activeTableKey}-row-${index}`,
        left: rect.left + window.scrollX,
        rowIndex: index,
        top: rect.bottom + window.scrollY - 3,
        width: rect.width,
        height: 6,
        rowHeight: rect.height,
      };
    });
  }, [activeTableKey, editor, renderTick]);

  const tableWidthHandle = useMemo(() => {
    if (!activeTableKey) {
      return null;
    }

    const tableElement = getTableElementByKey(editor, activeTableKey);
    if (!tableElement) {
      return null;
    }

    const rect = tableElement.getBoundingClientRect();
    return {
      height: rect.height,
      left: rect.right + window.scrollX,
      top: rect.top + window.scrollY,
      width: 10,
    };
  }, [activeTableKey, editor, renderTick]);

  if (!activeTableKey) {
    return null;
  }

  return createPortal(
    <>
      <div
        className="ob-floating-toolbar ob-table-toolbar"
        ref={toolbarRef}
        style={{
          left: position.left,
          opacity: 1,
          pointerEvents: 'auto',
          position: 'absolute',
          top: position.top,
          transform: 'translateX(-50%)',
          zIndex: 8000,
        }}
      >
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $insertTableRowAtSelection(false))}>{t('table.rowAbove')}</button>
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $insertTableRowAtSelection(true))}>{t('table.rowBelow')}</button>
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $insertTableColumnAtSelection(false))}>{t('table.colLeft')}</button>
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $insertTableColumnAtSelection(true))}>{t('table.colRight')}</button>
        <button className="ob-toolbar-item" onClick={mergeSelectedCells}>{t('table.merge')}</button>
        <button className="ob-toolbar-item" onClick={unmergeCurrentCell}>{t('table.unmerge')}</button>
        <button className="ob-toolbar-item" onClick={toggleHeaderRow}>{t('table.headerRow')}</button>
        <button className="ob-toolbar-item" onClick={toggleHeaderColumn}>{t('table.headerCol')}</button>
        <button className="ob-toolbar-item" onClick={clearSelectedCellsContent}>{t('table.clearCell')}</button>
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $deleteTableRowAtSelection())}>{t('table.deleteRow')}</button>
        <button className="ob-toolbar-item" onClick={() => performTableUpdate(() => $deleteTableColumnAtSelection())}>{t('table.deleteCol')}</button>
        <button className="ob-toolbar-item danger" onClick={deleteTable}>{t('table.deleteTable')}</button>
        {/* <label className="ob-table-width-control">
          <span>Width</span>
          <input
            type="number"
            min="75"
            step="10"
            value={tableWidthInput}
            onChange={(event) => setTableWidthInput(event.target.value)}
            onBlur={applyTableWidth}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                applyTableWidth();
              }
            }}
          />
        </label> */}
      </div>
      {columnResizeHandles.map((handle) => (
        <div
          key={handle.key}
          className="ob-table-resize-handle"
          onMouseDown={(event) => {
            event.preventDefault();
            const tableElement = getTableElementByKey(editor, activeTableKey);
            if (!tableElement) {
              return;
            }

            setColumnResizeState({
              columnIndex: handle.columnIndex,
              startWidths: normalizeColumnWidths(tableElement),
              startX: event.clientX,
              tableKey: activeTableKey,
            });
          }}
          style={{
            height: handle.height,
            left: handle.left - handle.width / 2,
            position: 'absolute',
            top: handle.top,
            width: handle.width,
            zIndex: 1090,
          }}
        />
      ))}
      {rowResizeHandles.map((handle) => (
        <div
          key={handle.key}
          className="ob-table-row-resize-handle"
          onMouseDown={(event) => {
            event.preventDefault();
            setRowResizeState({
              rowIndex: handle.rowIndex,
              startHeight: handle.rowHeight,
              startY: event.clientY,
              tableKey: activeTableKey,
            });
          }}
          style={{
            height: handle.height,
            left: handle.left,
            position: 'absolute',
            top: handle.top,
            width: handle.width,
            zIndex: 1090,
          }}
        />
      ))}
      {tableWidthHandle && (
        <div
          className="ob-table-width-handle"
          onMouseDown={(event) => {
            event.preventDefault();
            const tableElement = getTableElementByKey(editor, activeTableKey);
            if (!tableElement) {
              return;
            }

            setTableWidthResizeState({
              startTableWidth: tableElement.getBoundingClientRect().width,
              startWidths: normalizeColumnWidths(tableElement),
              startX: event.clientX,
              tableKey: activeTableKey,
            });
          }}
          style={{
            height: tableWidthHandle.height,
            left: tableWidthHandle.left - tableWidthHandle.width / 2,
            position: 'absolute',
            top: tableWidthHandle.top,
            width: tableWidthHandle.width,
            zIndex: 1095,
          }}
        />
      )}
    </>,
    document.body,
  );
}
