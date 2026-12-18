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
  $isNodeSelection,
  $getNodeByKey,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
} from 'lexical';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import ImageNode from '../nodes/ImageNode';
import { useCloseEditorOverlays } from '../editorUiEvents';

type TableState = {
  showProperties: boolean;
  cellKey: string | null;
  hasCell: boolean;
  multiple: boolean;
  merged: boolean;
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

function readTableState(): TableState | null {
  const selection = $getSelection();
  const node = $isNodeSelection(selection)
    ? selection.getNodes()[0]
    : $isRangeSelection(selection) || $isTableSelection(selection)
      ? selection.anchor.getNode()
      : null;
  if (!node) return null;
  const table = $isTableNode(node) ? node : $findTableNode(node);
  if (!table) return null;
  const cell = $findCellNode(node);
  const showCell = node instanceof ImageNode || $isTableSelection(selection) || ($isRangeSelection(selection) && selection.isCollapsed());
  return {
    tableKey: table.getKey(),
    showProperties: !$isNodeSelection(selection) || $isTableNode(node) || node instanceof TableRowNode || $isTableCellNode(node),
    hasCell: !$isNodeSelection(selection) && !!cell,
    cellKey: showCell && cell ? cell.getKey() : null,
    multiple: $isTableSelection(selection) && getUniqueSelectedCells(selection).length > 1,
    merged: !!cell && (cell.getColSpan() > 1 || cell.getRowSpan() > 1),
  };
}

function getTableElementByKey(editor: { getElementByKey: (key: string) => HTMLElement | null }, tableKey: string): HTMLTableElement | null {
  const tableRoot = editor.getElementByKey(tableKey);
  if (!tableRoot) {
    return null;
  }

  return tableRoot.tagName === 'TABLE' ? (tableRoot as HTMLTableElement) : (tableRoot.querySelector('table') as HTMLTableElement | null);
}

// Leave the interior of merged cells available for text selection.
function visibleSegments(start: number, end: number, gaps: [number, number][]) {
  const segments: [number, number][] = [];
  for (const [from, to] of gaps.sort((a, b) => a[0] - b[0])) {
    if (start < from) segments.push([start, from]);
    start = Math.max(start, to);
  }
  if (start < end) segments.push([start, end]);
  return segments;
}

function normalizeColumnWidths(tableElement: HTMLTableElement): number[] {
  // A merged first row has fewer cells than the actual number of columns.
  return Array.from(tableElement.querySelectorAll(':scope > colgroup > col'), (col) => col.getBoundingClientRect().width);
}

function applyColumnWidths(tableNode: TableNode, widths: number[]) {
  tableNode.setColWidths(widths);
}

function syncTableColumnWidthsToDOM(tableElement: HTMLTableElement, widths: number[]) {
  const cols = Array.from(tableElement.querySelectorAll(':scope > colgroup > col')) as HTMLTableColElement[];
  cols.forEach((col, index) => {
    const value = widths[index];
    if (value !== undefined) {
      col.style.width = `${value}px`;
    }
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
  } else if ($isRangeSelection(selection) || $isNodeSelection(selection)) {
    const node = $isRangeSelection(selection) ? selection.anchor.getNode() : selection.getNodes()[0];
    if (!node) return [];
    const cell = $findCellNode(node);
    if (cell) {
      cells.set(cell.getKey(), cell);
    }
  }

  return Array.from(cells.values()).filter(Boolean) as NonNullable<ReturnType<typeof $findCellNode>>[];
}

function $clearSelectedCells() {
  const selection = $getSelection();
  const cells = getUniqueSelectedCells(selection);
  for (const cell of cells) {
    cell.clear();
    cell.append($createParagraphNode());
  }
  if (cells.length === 1) cells[0].selectStart();
}

// Run before Lexical's default deletion, which removes a fully selected table.
function $clearTableSelection(event: KeyboardEvent) {
  if (!$isTableSelection($getSelection())) return false;
  event.preventDefault();
  $clearSelectedCells();
  return true;
}

export default function TableActionsPlugin() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [tableState, setTableState] = useState<TableState | null>(null);
  const [columnResizeState, setColumnResizeState] = useState<ColumnResizeState | null>(null);
  const [tableWidthResizeState, setTableWidthResizeState] = useState<TableWidthResizeState | null>(null);
  const [rowResizeState, setRowResizeState] = useState<RowResizeState | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  const dismissed = useRef(false);
  const activeTableKey = tableState?.tableKey ?? null;

  useCloseEditorOverlays((target) => {
    if (target !== 'all' && target !== 'overlays') return;
    dismissed.current = true;
    setTableState(null);
    setColumnResizeState(null);
    setRowResizeState(null);
    setTableWidthResizeState(null);
  });

  const updateToolbarPosition = useCallback(() => {
    const bar = toolbarRef.current;
    const cell = tableState?.cellKey && editor.getElementByKey(tableState.cellKey);
    if (!bar || !cell) return;
    const bounds = cell.getBoundingClientRect();
    const wrapper = cell.closest('.table-responsive')?.getBoundingClientRect();
    const left = Math.max(bounds.left, wrapper?.left ?? 0, 0);
    const right = Math.min(bounds.right, wrapper?.right ?? innerWidth, innerWidth);
    const top = document.querySelector('.ob-toolbar')?.getBoundingClientRect().bottom ?? 0;
    bar.hidden = right <= left || bounds.bottom <= top || bounds.top >= innerHeight;
    if (bar.hidden) return;
    const x = Math.max(8, Math.min((left + right - bar.offsetWidth) / 2, innerWidth - bar.offsetWidth - 8));
    const above = bounds.top - bar.offsetHeight - 6;
    const y = above >= top ? above : Math.min(bounds.bottom + 6, innerHeight - bar.offsetHeight - 6);
    bar.style.left = x + 'px';
    bar.style.top = y + 'px';
  }, [editor, tableState]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('.ob-cell-toolbar, .ob-table-properties, .ob-table-resize-handle, .ob-table-row-resize-handle, .ob-table-width-handle')) return;
      if (!editor.getRootElement()) return;
      dismissed.current = !target.closest('.table-responsive, .ob-document-structure-select, .ob-block-drag-handle');
      if (dismissed.current) setTableState(null);
      else if (target.closest('td,th')) setTableState(editor.getEditorState().read(readTableState));
    }
    const onKeyDown = () => {
      dismissed.current = false;
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    const root = editor.getRootElement();
    root?.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      root?.removeEventListener('keydown', onKeyDown);
    };
  }, [editor]);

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
        setTableState(dismissed.current ? null : editorState.read(readTableState));
      }),
      editor.registerCommand(KEY_BACKSPACE_COMMAND, $clearTableSelection, COMMAND_PRIORITY_CRITICAL),
      editor.registerCommand(KEY_DELETE_COMMAND, $clearTableSelection, COMMAND_PRIORITY_CRITICAL),
    );
  }, [editor, performTableUpdate]);

  useEffect(() => {
    if (!activeTableKey) {
      return;
    }

    // The handles live outside the table, so content reflow must refresh their geometry.
    const sync = () => setRenderTick((value) => value + 1);
    const table = getTableElementByKey(editor, activeTableKey);
    const observer = new ResizeObserver(sync);
    if (!table) return;

    // Moving content can redistribute column widths or row heights without resizing the table.
    const observeGrid = () => {
      observer.disconnect();
      observer.observe(table);
      for (const row of Array.from(table.rows)) observer.observe(row);
      for (const col of table.querySelectorAll(':scope > colgroup > col')) observer.observe(col);
    };
    observeGrid();
    const structure = new MutationObserver((changes) => {
      if (changes.some(({ target }) => target instanceof Element && target.matches('table, tbody, thead, tfoot, colgroup'))) observeGrid();
      sync();
    });
    structure.observe(table, { childList: true, subtree: true, attributes: true, attributeFilter: ['rowspan', 'colspan'] });

    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);

    return () => {
      structure.disconnect();
      observer.disconnect();
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [activeTableKey, editor]);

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

  const clearSelectedCellsContent = () => performTableUpdate($clearSelectedCells);

  const deleteTable = () => {
    performTableUpdate(() => {
      if (!activeTableKey) return;
      const tableNode = $getNodeByKey(activeTableKey);
      if (!$isTableNode(tableNode)) return;
      const paragraph = $createParagraphNode();
      tableNode.replace(paragraph);
      paragraph.selectStart();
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

    const columns = tableElement.querySelectorAll(':scope > colgroup > col');
    const tableRect = tableElement.getBoundingClientRect();
    const bounds = tableElement.parentElement!.getBoundingClientRect();

    const merged = Array.from(tableElement.querySelectorAll('[colspan]'), (cell) => cell.getBoundingClientRect());
    return Array.from(columns)
      .slice(0, -1)
      .flatMap((col, index) => {
        const x = col.getBoundingClientRect().right;
        if (x < bounds.left || x > bounds.right) return [];
        const gaps = merged.filter((r) => r.left + 1 < x && x < r.right - 1);
        return visibleSegments(
          tableRect.top,
          tableRect.bottom,
          gaps.map((r) => [r.top, r.bottom]),
        ).map(([top, bottom]) => ({
          columnIndex: index,
          height: bottom - top,
          key: activeTableKey + '-col-' + index + '-' + top,
          left: x + window.scrollX,
          top: top + window.scrollY,
          width: 8,
        }));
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

    const bounds = tableElement.parentElement!.getBoundingClientRect();
    const merged = Array.from(tableElement.querySelectorAll('[rowspan]'), (cell) => cell.getBoundingClientRect());
    return Array.from(tableElement.rows).flatMap((row, index) => {
      const rect = row.getBoundingClientRect();
      const gaps = merged.filter((r) => r.top + 1 < rect.bottom && rect.bottom < r.bottom - 1 && r.right > bounds.left && r.left < bounds.right);
      return visibleSegments(
        bounds.left,
        bounds.right,
        gaps.map((r) => [r.left, Math.min(bounds.right, r.right)]),
      ).map(([left, right]) => ({
        key: activeTableKey + '-row-' + index + '-' + left,
        left: left + window.scrollX,
        rowIndex: index,
        top: rect.bottom + window.scrollY - 3,
        width: right - left,
        height: 6,
        rowHeight: rect.height,
      }));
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
    if (rect.right > tableElement.parentElement!.getBoundingClientRect().right + 1) return null;
    return {
      height: rect.height,
      left: rect.right + window.scrollX,
      top: rect.top + window.scrollY,
      width: 10,
    };
  }, [activeTableKey, editor, renderTick]);

  if (!tableState || !activeTableKey) return null;
  const actions = [
    ['rowAbove', 'M3 12h18v9H3zM12 2v7M8.5 5.5h7', () => $insertTableRowAtSelection(false)],
    ['rowBelow', 'M3 3h18v9H3zM12 15v7M8.5 18.5h7', () => $insertTableRowAtSelection(true)],
    ['colLeft', 'M12 3h9v18h-9zM2 12h7M5.5 8.5v7', () => $insertTableColumnAtSelection(false)],
    ['colRight', 'M3 3h9v18H3zM15 12h7M18.5 8.5v7', () => $insertTableColumnAtSelection(true)],
    ['deleteRow', 'M3 4h18v9H3zM8 19h8', $deleteTableRowAtSelection],
    ['deleteCol', 'M3 3h9v18H3zM15 12h7', $deleteTableColumnAtSelection],
  ] as const;
  const cellActions = [
    ['merge', 'M3 3h18v18H3zM3 12h6l-3-3m3 3-3 3m15-3h-6l3-3m-3 3 3 3', mergeSelectedCells, !tableState.multiple],
    ['unmerge', 'M3 3h18v18H3zM12 3v18M8 9l-3 3 3 3m8-6 3 3-3 3', unmergeCurrentCell, !tableState.merged],
    ['headerRow', 'M3 4h18v16H3zM3 10h18M12 10v10M6 7h12', toggleHeaderRow, false],
    ['headerCol', 'M3 4h18v16H3zM10 4v16M10 12h11M6.5 7v10', toggleHeaderColumn, false],
    ['clearCell', 'M3 14 14 3l7 7-10 10H9zM7 10l7 7M10 20h11', clearSelectedCellsContent, false],
    ['deleteTable', 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', deleteTable, false],
  ] as const;
  const icon = (path: string) => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
  return (
    <>
      {tableState.showProperties && (
      <div className="ob-table-properties" onMouseDown={(event) => event.preventDefault()}>
        {actions.map(([name, path, action]) => (
          <button
            key={name}
            type="button"
            data-action={name}
            title={t('table.' + name)}
            onClick={() =>
              performTableUpdate(() => {
                const selection = $getSelection();
                if ($isNodeSelection(selection)) {
                  const node = selection.getNodes()[0];
                  if (!$isElementNode(node)) return;
                  if (name === 'deleteRow' || name === 'deleteCol') return;
                  if (name === 'rowBelow' || name === 'colRight') node.selectEnd();
                  else node.selectStart();
                }
                action();
              })
            }
            disabled={!tableState.hasCell && (name === 'deleteRow' || name === 'deleteCol')}
          >
            {icon(path)}
            {t('table.' + name)}
          </button>
        ))}
      </div>
      )}
      {createPortal(
        <>
          {tableState.cellKey && (
            <div className="ob-cell-toolbar" ref={toolbarRef} onMouseDown={(event) => event.preventDefault()}>
              {cellActions.map(([name, path, action, disabled]) => (
                <button
                  key={name}
                  type="button"
                  data-action={name}
                  disabled={disabled}
                  title={t('table.' + name)}
                  aria-label={t('table.' + name)}
                  onClick={action}
                >
                  {icon(path)}
                </button>
              ))}
            </div>
          )}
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
      )}
    </>
  );
}
