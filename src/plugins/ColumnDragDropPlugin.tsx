import { useEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNearestNodeFromDOMNode, $getNodeByKey } from 'lexical';
import { BootstrapColumnNode } from '../nodes/BootstrapGridNodes';

const MIME = 'application/x-lexical-bootstrap-column';

export default function ColumnDragDropPlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const root = editor.getRootElement();
    if (!root) return;
    const getColumn = (target: EventTarget | null) =>
      target instanceof Node
        ? (() => {
            const node = $getNearestNodeFromDOMNode(target);
            return node instanceof BootstrapColumnNode
              ? node
              : (node?.getParents().find((parent) => parent instanceof BootstrapColumnNode) as BootstrapColumnNode | undefined);
          })()
        : undefined;
    const onDragStart = (event: DragEvent) =>
      editor.getEditorState().read(() => {
        const dragHandle = event.target instanceof Element ? event.target.closest('.ob-grid-column-drag-handle') : null;
        const columnElement = dragHandle?.closest('.ob-grid-column') ?? null;
        const column = getColumn(columnElement);
        if (!column || !event.dataTransfer) return;
        event.dataTransfer.setData(MIME, column.getKey());
        event.dataTransfer.effectAllowed = 'move';
        columnElement?.classList.add('ob-grid-column-dragging');
      });
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes(MIME)) return;
      const target = getColumn(event.target);
      if (!target) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      editor.getElementByKey(target.getKey())?.classList.add('ob-grid-column-drop-target');
    };
    const onDrop = (event: DragEvent) => {
      const key = event.dataTransfer?.getData(MIME);
      if (!key) return;
      event.preventDefault();
      editor.update(() => {
        const dragged = $getNodeByKey(key);
        const target = getColumn(event.target);
        if (!(dragged instanceof BootstrapColumnNode) || !target || dragged.is(target) || dragged.isParentOf(target)) return;
        const targetElement = editor.getElementByKey(target.getKey());
        const after = targetElement ? event.clientX > targetElement.getBoundingClientRect().left + targetElement.getBoundingClientRect().width / 2 : true;
        if (after) target.insertAfter(dragged);
        else target.insertBefore(dragged);
      });
      root.querySelectorAll('.ob-grid-column-drop-target').forEach((element) => element.classList.remove('ob-grid-column-drop-target'));
    };
    const onDragEnd = () =>
      root
        .querySelectorAll('.ob-grid-column-dragging, .ob-grid-column-drop-target')
        .forEach((element) => element.classList.remove('ob-grid-column-dragging', 'ob-grid-column-drop-target'));
    root.addEventListener('dragstart', onDragStart);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);
    root.addEventListener('dragend', onDragEnd);
    return () => {
      root.removeEventListener('dragstart', onDragStart);
      root.removeEventListener('dragover', onDragOver);
      root.removeEventListener('drop', onDrop);
      root.removeEventListener('dragend', onDragEnd);
    };
  }, [editor]);
  return null;
}
