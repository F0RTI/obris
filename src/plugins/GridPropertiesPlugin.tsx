import { useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createNodeSelection,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isNodeSelection,
  $isRangeSelection,
  $setSelection,
  COMMAND_PRIORITY_HIGH,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  LexicalNode,
} from 'lexical';
import { BREAKPOINTS, BootstrapColumnNode, BootstrapRowNode, type Breakpoint } from '../nodes/BootstrapGridNodes';
import DivNode from '../nodes/DivNode';
import ImageNode from '../nodes/ImageNode';

type OutlineKind = 'row' | 'column' | 'div' | 'image' | 'text';
type Selected = { key: string; kind: OutlineKind } | null;
type DocumentStructureItem = { key: string; kind: OutlineKind; label: string; depth: number; collapsible: boolean };

function getOutlineNode(node: LexicalNode | null): LexicalNode | null {
  let current = node;
  while (current) {
    if (getOutlineKind(current)) return current;
    current = current.getParent();
  }
  return null;
}

function getOutlineKind(node: LexicalNode): OutlineKind | null {
  if (node instanceof BootstrapRowNode) return 'row';
  if (node instanceof BootstrapColumnNode) return 'column';
  if (node instanceof DivNode) return 'div';
  if (node instanceof ImageNode) return 'image';
  if (['paragraph', 'heading', 'quote', 'list'].includes(node.getType())) return 'text';
  return null;
}

function getOutlineLabel(node: LexicalNode, kind: OutlineKind, number: number): string {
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

function getDocumentStructure(collapsedKeys: ReadonlySet<string>): DocumentStructureItem[] {
  const items: DocumentStructureItem[] = [];
  let rowNumber = 0;

  const visit = (node: LexicalNode, depth: number) => {
    const kind = getOutlineKind(node);
    const isContainer = node instanceof BootstrapRowNode || node instanceof BootstrapColumnNode;
    if (kind) {
      if (kind === 'row') rowNumber += 1;
      items.push({
        key: node.getKey(),
        kind,
        label: getOutlineLabel(node, kind, rowNumber),
        depth,
        collapsible: isContainer,
      });
    }
    if ($isElementNode(node)) {
      if (isContainer && collapsedKeys.has(node.getKey())) return;
      const childDepth = kind ? depth + 1 : depth;
      for (const child of node.getChildren()) visit(child, childDepth);
    }
  };

  for (const child of $getRoot().getChildren()) visit(child, 0);
  return items;
}

export default function GridPropertiesPlugin() {
  const [editor] = useLexicalComposerContext();
  const [selected, setSelected] = useState<Selected>(null);
  const selectedKeyRef = useRef<string | null>(null);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());
  const [structure, setStructure] = useState<DocumentStructureItem[]>([]);

  useEffect(() => {
    const update = () =>
      editor.getEditorState().read(() => {
        const selection = $getSelection();
        const node = $isRangeSelection(selection)
          ? getOutlineNode(selection.anchor.getNode())
          : $isNodeSelection(selection)
            ? getOutlineNode(selection.getNodes()[0] ?? null)
            : null;
        const kind = node ? getOutlineKind(node) : null;
        setSelected(node && kind ? { key: node.getKey(), kind } : null);
        selectedKeyRef.current = node && kind ? node.getKey() : null;
        setStructure(getDocumentStructure(collapsedKeys));
      });
    const removeUpdate = editor.registerUpdateListener(update);
    update();
    return () => {
      removeUpdate();
    };
  }, [collapsedKeys, editor]);

  const selectFromStructure = (item: DocumentStructureItem) => {
    editor.update(() => {
      const node = $getNodeByKey(item.key);
      if (!node || !getOutlineKind(node)) return;

      const selection = $createNodeSelection();
      selection.add(node.getKey());
      $setSelection(selection);
      selectedKeyRef.current = node.getKey();
      setSelected({ key: node.getKey(), kind: item.kind });
    });
  };

  const toggleCollapsed = (key: string) => {
    setCollapsedKeys((keys) => {
      const next = new Set(keys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const deleteBlock = (key: string) => {
    editor.update(() => {
      const node = $getNodeByKey(key);
      if (!node) return;
      node.remove();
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
          nodes.forEach((node) => node.remove());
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

      if (target.closest('.ob-grid-column-drag-handle')) return;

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
          .filter((node): node is BootstrapRowNode | BootstrapColumnNode | DivNode =>
            node instanceof BootstrapRowNode || node instanceof BootstrapColumnNode || node instanceof DivNode,
          );
        if (nodes.length === 0) return;

        // Select the closest container by default (normally a column or div).
        // The row handle selects the row; Ctrl/Cmd selects the direct parent.
        const selectedIndex = nodes.findIndex((node) => node.getKey() === selectedKeyRef.current);
        const shouldSelectParent = (event.ctrlKey || event.metaKey) && selectedIndex > 0;
        const node = shouldSelectParent ? nodes[selectedIndex - 1] : nodes[nodes.length - 1];
        const kind = getOutlineKind(node);
        if (!kind) return;

        const selection = $createNodeSelection();
        selection.add(node.getKey());
        $setSelection(selection);
        selectedKeyRef.current = node.getKey();
        setSelected({ key: node.getKey(), kind });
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
          nodes.forEach((node) => node.remove());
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
      <aside className="ob-grid-structure-panel" aria-label="Елементи">
        <div className="ob-properties-panel-title">Елементи</div>
        {structure.length === 0 ? (
          <div className="ob-properties-empty">Поки пусто</div>
        ) : (
          <div className="ob-grid-structure-list">
            {structure.map((item) => (
              <div key={item.key} className={`ob-document-structure-item ${selected?.key === item.key ? 'is-selected' : ''}`}>
                {item.collapsible ? (
                  <button
                    type="button"
                    className="ob-document-structure-toggle"
                    aria-label="Toggle nested blocks"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => toggleCollapsed(item.key)}
                  >
                    {collapsedKeys.has(item.key) ? '▸' : '▾'}
                  </button>
                ) : (
                  <span className="ob-document-structure-spacer">T</span>
                )}
                <button
                  type="button"
                  className="ob-document-structure-select"
                  style={{ paddingLeft: `${4 + item.depth * 14}px` }}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectFromStructure(item)}
                >
                  {item.label}
                </button>
                <button
                  type="button"
                  className="ob-document-structure-delete"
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
