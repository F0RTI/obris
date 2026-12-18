import { ImageForm } from '../components/InsertImage';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { $moveOutlineItem, $outlinePlacement, type Placement } from './outlineMove';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createNodeSelection,
  $createParagraphNode,
  $isParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isNodeSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  COMMAND_PRIORITY_HIGH,
  HISTORY_PUSH_TAG,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  LexicalNode,
} from 'lexical';
import { $isListNode } from '@lexical/list';
import { $isTableNode, $isTableRowNode, $isTableCellNode, $isTableSelection } from '@lexical/table';
import { BREAKPOINTS, BootstrapColumnNode, BootstrapRowNode, type Breakpoint } from '../nodes/BootstrapGridNodes';
import DivNode from '../nodes/DivNode';
import TableActionsPlugin from './TableActionsPlugin';
import ImageNode from '../nodes/ImageNode';

type OutlineKind = 'heading' | 'quote' | 'ordered' | 'bullet' | 'table' | 'tr' | 'cell' | 'row' | 'column' | 'div' | 'image' | 'text';
const icons: Record<OutlineKind, string> = {
  text: 'M10 17V3H7a4 4 0 0 0 0 8h3M7 3h10M14 3v14',
  heading: 'M4 3v14M16 3v14M4 10h12',
  quote: 'M8 5C4 6 3 9 3 12v3h5v-5H3M17 5c-4 1-5 4-5 7v3h5v-5h-5',
  bullet: 'M3 5h1m4 0h9M3 10h1m4 0h9M3 15h1m4 0h9',
  ordered: 'M2 4l2-1v5M2 12q3-2 3 0l-3 4h3M9 6h8M9 14h8',
  table: 'M2 3h16v14H2zM2 8h16M2 12.5h16M7 8v9M13 8v9',
  tr: 'M2 7h16v6H2zM7 7v6M13 7v6',
  cell: 'M3 4h14v12H3zM6 8h8M6 11h5',
  row: 'M2 3h16v5H2zM2 12h16v5H2z',
  column: 'M3 3h5v14H3zM12 3h5v14h-5z',
  div: 'M7 4H3v12h4M13 4h4v12h-4M11 7l-2 6',
  image: 'M2 3h16v14H2zM2 14l5-5 4 4 3-3 4 4M14 7a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
};

type Selected = { key: string; kind: OutlineKind } | null;
type DocumentStructureItem = { key: string; kind: OutlineKind; label: string; depth: number; collapsible: boolean; collapsed: boolean };

function getOutlineNode(node: LexicalNode | null): LexicalNode | null {
  let current = node;
  while (current) {
    if (getOutlineKind(current)) return current;
    current = current.getParent();
  }
  return null;
}

function getOutlineKind(node: LexicalNode): OutlineKind | null {
  if ($isTableNode(node)) return 'table';
  if ($isTableRowNode(node)) return 'tr';
  if ($isTableCellNode(node)) return 'cell';
  if (node instanceof BootstrapRowNode) return 'row';
  if (node instanceof BootstrapColumnNode) return 'column';
  if (node instanceof DivNode) return 'div';
  if (node instanceof ImageNode) return 'image';
  if ($isListNode(node)) return node.getListType() === 'number' ? 'ordered' : 'bullet';
  if ($isTextNode(node)) {
    const parent = node.getParent();
    if (parent instanceof BootstrapColumnNode || parent instanceof DivNode) return 'text';
  }
  const type = node.getType();
  if (type === 'heading' || type === 'quote') return type;
  if (type === 'paragraph') return 'text';
  return null;
}

function getOutlineLabel(node: LexicalNode, kind: OutlineKind, number: number): string {
  if ($isTableNode(node)) return `Таблиця ${number} (${node.getChildrenSize()} x ${node.getColumnCount()})`;
  if ($isTableRowNode(node)) return `Рядок ${node.getIndexWithinParent() + 1}`;
  if ($isTableCellNode(node)) {
    const span = node.getRowSpan() * node.getColSpan() > 1 ? ` (${node.getRowSpan()} x ${node.getColSpan()})` : '';
    return `${node.hasHeader() ? 'Заголовок' : 'Клітинка'} ${node.getIndexWithinParent() + 1}${span}`;
  }
  if (kind === 'row') return `Сітка ${number}`;
  if (kind === 'column') {
    const width = (node as BootstrapColumnNode).getWidths().xs;
    return width ? `Комірка (${width}/12)` : 'Комірка';
  }
  if (kind === 'image') return 'Зображення';
  if (kind === 'div') return 'Контейнер div';
  const text = node.getTextContent().replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 48) : 'Пустий текстовий блок';
}

function getDocumentStructure(expandedKeys: ReadonlySet<string>): DocumentStructureItem[] {
  const items: DocumentStructureItem[] = [];
  let rowNumber = 0;
  let tableNumber = 0;

  const visit = (node: LexicalNode, depth: number) => {
    const kind = getOutlineKind(node);
    const isContainer = kind === 'table' || kind === 'tr' || kind === 'cell' || kind === 'row' || kind === 'column' || kind === 'div';
    const collapsed = isContainer && !expandedKeys.has(node.getKey());
    if (kind) {
      if (kind === 'table') tableNumber += 1;
      if (kind === 'row') rowNumber += 1;
      items.push({
        key: node.getKey(),
        kind,
        label: getOutlineLabel(node, kind, kind === 'table' ? tableNumber : rowNumber),
        depth,
        collapsible: isContainer,
        collapsed,
      });
    }
    if ($isElementNode(node)) {
      if (collapsed) return;
      const childDepth = kind ? depth + 1 : depth;
      for (const child of node.getChildren()) visit(child, childDepth);
    }
  };

  for (const child of $getRoot().getChildren()) visit(child, 0);
  return items;
}

function removeBlock(node: LexicalNode) {
  if ($isTableCellNode(node) || $isTableRowNode(node)) return;
  node.remove();
}

export default function GridPropertiesPlugin() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerNodeTransform(BootstrapColumnNode, (column) => {
        if (column.isEmpty()) column.append($createParagraphNode());
      }),
    [editor],
  );

  const [selected, setSelected] = useState<Selected>(null);
  const selectedKeyRef = useRef<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const previousSelection = useRef('');
  const expandedKeys = useRef(new Set<string>());
  const [ancestors, setAncestors] = useState<ReadonlySet<string>>(() => new Set());
  const panel = useRef<HTMLElement>(null);
  const [structure, setStructure] = useState<DocumentStructureItem[]>([]);
  const dragging = useRef<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; placement: Placement } | null>(null);

  const endDrag = () => {
    dragging.current = null;
    setDrop(null);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetKey: string) => {
    const key = dragging.current;
    if (!key || !editor.isEditable()) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientY - bounds.top) / bounds.height;
    const placement = editor.getEditorState().read(() => $outlinePlacement(key, targetKey, fraction));
    if (event.type === 'dragover') {
      event.dataTransfer.dropEffect = placement ? 'move' : 'none';
      setDrop(placement ? { key: targetKey, placement } : null);
      return;
    }
    endDrag();
    if (!placement) return;
    editor.update(() => $moveOutlineItem(key, targetKey, placement), {
      tag: HISTORY_PUSH_TAG,
      onUpdate: () => {
        editor.getRootElement()?.focus({ preventScroll: true });
        editor.getElementByKey(key)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      },
    });
  };

  useEffect(() => {
    const update = () =>
      editor.getEditorState().read(() => {
        const selection = $getSelection();
        const node =
          $isRangeSelection(selection) || $isTableSelection(selection)
            ? getOutlineNode(selection.anchor.getNode())
            : $isNodeSelection(selection)
              ? getOutlineNode(selection.getNodes()[0] ?? null)
              : null;
        const kind = node ? getOutlineKind(node) : null;
        setSelected(node && kind ? { key: node.getKey(), kind } : null);
        const selectedCells = $isTableSelection(selection) ? selection.getNodes().filter($isTableCellNode) : [];
        const nodes = selectedCells.length ? selectedCells : node ? [node] : [];
        const keys = new Set(nodes.map((item) => item.getKey()));
        const path = new Set<string>();
        for (const item of nodes) {
          for (const parent of item.getParents()) {
            if (getOutlineKind(parent)) path.add(parent.getKey());
          }
        }
        // The anchor can stay fixed while the range grows or the block moves.
        const signature = JSON.stringify([[...keys], [...path]]);
        if (signature !== previousSelection.current) {
          previousSelection.current = signature;
          setSelectedKeys(keys);
          if (nodes.length) expandedKeys.current = new Set(path);
          setAncestors(path);
        }
        selectedKeyRef.current = node?.getKey() ?? null;
        setStructure(getDocumentStructure(expandedKeys.current));
      });
    const removeUpdate = editor.registerUpdateListener(update);
    update();
    return () => {
      removeUpdate();
    };
  }, [editor]);

  useEffect(() => {
    const list = panel.current;
    const item = list?.querySelector('.is-selected');
    if (!list || !item || list.scrollHeight <= list.clientHeight) return;
    const bounds = list.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < bounds.top) list.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom) list.scrollTop += rect.bottom - bounds.bottom;
  }, [selected?.key, ancestors]);

  const selectFromStructure = (item: DocumentStructureItem) => {
    editor.getElementByKey(item.key)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    editor.update(() => {
      const node = $getNodeByKey(item.key);
      if (!node || !getOutlineKind(node)) return;
      if ($isTextNode(node)) {
        node.select(0, node.getTextContentSize());
        return;
      }
      if ($isTableCellNode(node) || (item.kind === 'text' && $isElementNode(node) && !node.getTextContent().trim())) {
        node.selectStart();
        return;
      }

      const selection = $createNodeSelection();
      selection.add(node.getKey());
      $setSelection(selection);
    });
  };

  const toggleCollapsed = (key: string) => {
    const expanded = expandedKeys.current;
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    editor.getEditorState().read(() => setStructure(getDocumentStructure(expanded)));
  };

  const deleteBlock = (key: string) => {
    editor.update(() => {
      const node = $getNodeByKey(key);
      if (!node) return;
      removeBlock(node);
      $getRoot().selectEnd();
    });
  };

  useEffect(
    () =>
      editor.registerCommand(
        KEY_DELETE_COMMAND,
        (event) => {
          const selection = $getSelection();
          if (!$isNodeSelection(selection)) return false;
          const nodes = selection.getNodes();
          if (!nodes.some((node) => getOutlineKind(node))) return false;
          event.preventDefault();
          nodes.forEach(removeBlock);
          $getRoot().selectEnd();
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor],
  );

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return;

      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      if (target.closest('.ob-grid-column-drag-handle, [data-lexical-decorator]')) return;
      const cell = target.closest('td, th');
      if (cell) {
        // Clicking a cell after selecting an entire table can leave the browser without a caret.
        editor.update(() => {
          const selection = $getSelection();
          if ($isTableSelection(selection)) return;
          const cellNode = $getNearestNodeFromDOMNode(cell);
          if (!$isTableCellNode(cellNode)) return;
          if ($isRangeSelection(selection) && cellNode.isParentOf(selection.anchor.getNode())) return;
          cellNode.selectStart();
        });
        return;
      }
      if (target.closest('.editor-table-scroll-wrapper')) return;
      if (!event.ctrlKey && !event.metaKey && target.closest('[data-lexical-text], p, h1, h2, h3, h4, h5, h6, blockquote, li')) return;

      const rootElement = editor.getRootElement();
      if (!rootElement || !rootElement.contains(target)) return;

      const elements: HTMLElement[] = [];
      let current: HTMLElement | null = target;
      while (current && current !== rootElement) {
        if (current.matches('.ob-grid-row, .ob-grid-column, .editor-div')) {
          elements.unshift(current);
        }
        current = current.parentElement;
      }
      if (elements.length === 0) return;

      // Click runs after the browser and Lexical have placed the text caret.
      // Setting NodeSelection here makes the selected container the final state.
      event.preventDefault();

      editor.update(() => {
        const nodes = elements
          .map((element) => $getNearestNodeFromDOMNode(element))
          .filter(
            (node): node is BootstrapRowNode | BootstrapColumnNode | DivNode =>
              node instanceof BootstrapRowNode || node instanceof BootstrapColumnNode || node instanceof DivNode,
          );
        if (nodes.length === 0) return;

        // Select the closest container by default (normally a column or div).
        // The row handle selects the row; Ctrl/Cmd selects the direct parent.
        const selectedIndex = nodes.findIndex((node) => node.getKey() === selectedKeyRef.current);
        const shouldSelectParent = (event.ctrlKey || event.metaKey) && selectedIndex > 0;
        const node = shouldSelectParent ? nodes[selectedIndex - 1] : nodes[nodes.length - 1];
        if (node instanceof BootstrapColumnNode && !event.ctrlKey && !event.metaKey && node.getChildrenSize() === 1) {
          const paragraph = node.getFirstChild();
          if ($isParagraphNode(paragraph) && paragraph.isEmpty()) {
            paragraph.selectStart();
            return;
          }
        }
        const kind = getOutlineKind(node);
        if (!kind) return;

        const selection = $createNodeSelection();
        selection.add(node.getKey());
        $setSelection(selection);
      });
    };

    return editor.registerRootListener((rootElement, previousRootElement) => {
      previousRootElement?.removeEventListener('click', onClick);
      rootElement?.addEventListener('click', onClick);
    });
  }, [editor]);

  useEffect(
    () =>
      editor.registerCommand(
        KEY_BACKSPACE_COMMAND,
        (event) => {
          const selection = $getSelection();
          if (!$isNodeSelection(selection)) return false;
          const nodes = selection.getNodes();
          if (!nodes.some((node) => getOutlineKind(node))) return false;
          event.preventDefault();
          nodes.forEach(removeBlock);
          $getRoot().selectEnd();
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor],
  );

  useEffect(() => {
    const root = editor.getRootElement();
    root?.querySelectorAll('.ob-grid-selected').forEach((element) => element.classList.remove('ob-grid-selected'));
    if (selected) editor.getElementByKey(selected.key)?.classList.add('ob-grid-selected');
    return () => editor.getElementByKey(selected?.key ?? '')?.classList.remove('ob-grid-selected');
  }, [editor, selected]);

  const mutate = (callback: (node: BootstrapColumnNode | BootstrapRowNode | DivNode) => void) =>
    editor.update(() => {
      if (!selected) return;
      const node = $getNodeByKey(selected.key);
      if (node instanceof BootstrapColumnNode || node instanceof BootstrapRowNode || node instanceof DivNode) callback(node);
    });

  return (
    <>
      <aside ref={panel} className="ob-grid-structure-panel" aria-label="Елементи">
        <div className="ob-properties-panel-title">Елементи</div>
        {structure.length === 0 ? (
          <div className="ob-properties-empty">Поки пусто</div>
        ) : (
          <div className="ob-grid-structure-list">
            {structure.map((item) => (
              <div
                key={item.key}
                data-drop={drop?.key === item.key ? drop.placement : undefined}
                onDragOver={(event) => handleDrop(event, item.key)}
                onDrop={(event) => handleDrop(event, item.key)}
                onDragLeave={(event) => {
                  if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrop(null);
                }}
                style={{ paddingLeft: `${item.depth * 10}px` }}
                className={`ob-document-structure-item ${selectedKeys.has(item.key) ? 'is-selected' : ancestors.has(item.key) ? 'is-ancestor' : ''}`}
              >
                {item.collapsible ? (
                  <button
                    type="button"
                    className="ob-document-structure-toggle"
                    aria-label="Toggle nested blocks"
                    aria-expanded={!item.collapsed}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => toggleCollapsed(item.key)}
                  >
                    {item.collapsed ? '▸' : '▾'}
                  </button>
                ) : (
                  <span className="ob-document-structure-spacer" aria-hidden="true" />
                )}
                <button
                  type="button"
                  title={item.label}
                  className="ob-document-structure-select"
                  aria-pressed={selectedKeys.has(item.key)}
                  draggable={editor.isEditable()}
                  onDragStart={(event) => {
                    dragging.current = item.key;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('application/x-obris-outline', item.key);
                  }}
                  onDragEnd={endDrag}
                  onClick={() => selectFromStructure(item)}
                >
                  <svg className="ob-outline-icon" viewBox="0 0 20 20" aria-hidden="true">
                    <path d={icons[item.kind]} />
                  </svg>
                  <span>{item.label}</span>
                </button>
                <button
                  type="button"
                  className="ob-document-structure-delete"
                  hidden={item.kind === 'table' || item.kind === 'tr' || item.kind === 'cell'}
                  aria-label="Delete block"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => deleteBlock(item.key)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>
      <aside className="ob-properties-panel" aria-label="Панель параметрів">
        <div className="ob-properties-panel-title">Параметри елемента</div>
        <TableActionsPlugin />
        {selected?.kind === 'image' && <ImageForm key={selected.key} editingImageKey={selected.key} />}
        {!selected && <div className="ob-properties-empty">Оберіть рядок, колонку або div у редакторі.</div>}
        {selected?.kind === 'row' && (
          <div className="ob-properties-section">
            <label>
              Відступи між колонками{' '}
              <select
                value={readValue(editor, selected.key, 'gutter')}
                onChange={(event) => mutate((node) => node instanceof BootstrapRowNode && node.setGutter(Number(event.target.value)))}
              >
                {[0, 1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    g-{value}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => mutate((node) => node.remove())}>
              Видалити рядок
            </button>
          </div>
        )}
        {selected?.kind === 'column' && (
          <div className="ob-properties-section">
            <div className="ob-properties-label">Ширина колонки</div>
            {BREAKPOINTS.map((breakpoint) => (
              <label key={breakpoint}>
                {breakpoint === 'xs' ? 'xs / мобільний' : breakpoint}
                <select
                  value={readValue(editor, selected.key, breakpoint)}
                  onChange={(event) =>
                    mutate(
                      (node) => node instanceof BootstrapColumnNode && node.setWidth(breakpoint, event.target.value ? Number(event.target.value) : null),
                    )
                  }
                >
                  <option value="">Авто</option>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>
                      {value} / 12
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button type="button" onClick={() => mutate((node) => node.remove())}>
              Видалити колонку
            </button>
          </div>
        )}
        {selected?.kind === 'div' && (
          <div className="ob-properties-section">
            <label>
              CSS класи div
              <input
                value={readValue(editor, selected.key, 'className')}
                placeholder="my-class p-3"
                onChange={(event) => mutate((node) => node instanceof DivNode && node.setClassName(event.target.value))}
              />
            </label>
          </div>
        )}
      </aside>
    </>
  );
}

function readValue(editor: ReturnType<typeof useLexicalComposerContext>[0], key: string, field: Breakpoint | 'gutter' | 'className'): string | number {
  return editor.getEditorState().read(() => {
    const node = $getNodeByKey(key);
    if (node instanceof BootstrapColumnNode && field !== 'gutter' && field !== 'className') return node.getWidths()[field] ?? '';
    if (node instanceof BootstrapRowNode && field === 'gutter') return node.getGutter();
    if (node instanceof DivNode && field === 'className') return node.getClassName();
    return '';
  });
}
