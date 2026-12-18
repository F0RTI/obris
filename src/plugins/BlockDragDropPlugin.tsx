import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $isTableCellNode, $isTableNode, $isTableSelection } from '@lexical/table';
import { BootstrapColumnNode } from '../nodes/BootstrapGridNodes';
import ImageNode from '../nodes/ImageNode';
import {
  $createParagraphNode,
  $isParagraphNode,
  $isRootNode,
  $isTextNode,
  $getSelection,
  $isRangeSelection,
  $isNodeSelection,
  type LexicalEditor,
  $createNodeSelection,
  $setSelection,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  COMMAND_PRIORITY_HIGH,
  DRAGOVER_COMMAND,
  DRAGSTART_COMMAND,
  DROP_COMMAND,
  type LexicalNode,
} from 'lexical';
import { mergeRegister } from '@lexical/utils';

const DRAG_BLOCK_MIME = 'application/x-lexical-drag-block';

type BlockHandle = {
  bottom: number;
  key: string;
  left: number;
  right: number;
  top: number;
  y: number;
};

type DropLine = {
  left: number;
  top: number;
  width: number;
};

function hasDragBlockData(dataTransfer: DataTransfer | null): boolean {
  return !!dataTransfer && Array.from(dataTransfer.types).includes(DRAG_BLOCK_MIME);
}

function isSlot(node: LexicalNode | null) {
  return $isTableCellNode(node) || node instanceof BootstrapColumnNode;
}

function handleAnchor(element: HTMLElement) {
  return element.matches('.editor-image-block') ? element.querySelector('img') ?? element : element;
}

// Resolve a paragraph/image/list as one unit, never a structural row or cell.
function $blockAt(editor: LexicalEditor, target: EventTarget | null, y: number) {
  if (!(target instanceof Node) || !editor.getRootElement()?.contains(target)) return null;
  let node = $getNearestNodeFromDOMNode(target);
  if ($isRootNode(node) || $isTableCellNode(node) || node instanceof BootstrapColumnNode) {
    const children = node.getChildren();
    return (
      children.find((child) => {
        const rect = editor.getElementByKey(child.getKey())?.getBoundingClientRect();
        return rect && y <= rect.bottom;
      }) ?? node.getLastChild()
    );
  }
  while (node) {
    const parent: LexicalNode | null = node.getParent();
    if (isSlot(parent) || $isRootNode(parent)) return node;
    node = parent;
  }
  return null;
}

function $selectBlock(key: string) {
  if (!$getNodeByKey(key)) return;
  const selection = $createNodeSelection();
  selection.add(key);
  $setSelection(selection);
}

export default function BlockDragDropPlugin() {
  const [editor] = useLexicalComposerContext();
  const source = useRef<string | null>(null);
  const [nestedKey, setNestedKey] = useState<string | null>(null);
  const [nested, setNested] = useState<BlockHandle | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const handlesRef = useRef<BlockHandle[]>([]);
  const [handles, setHandles] = useState<BlockHandle[]>([]);
  const [hoveredBlockKey, setHoveredBlockKey] = useState<string | null>(null);
  const [dropLine, setDropLine] = useState<DropLine | null>(null);

  const updateHandles = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    animationFrameRef.current = requestAnimationFrame(() => {
      animationFrameRef.current = null;

      if (!editor.isEditable()) {
        setNested(null);
        setHandles([]);
        return;
      }

      const rootElement = editor.getRootElement();
      if (!rootElement) {
        setNested(null);
        setHandles([]);
        return;
      }

      const nextHandles: BlockHandle[] = [];
      const blockKeys = editor.read(() => {
        const selection = $getSelection();
        let node = nestedKey ? $getNodeByKey(nestedKey) : null;
        if (!node && !hoveredBlockKey) {
          if ($isRangeSelection(selection) && selection.isCollapsed()) node = selection.anchor.getNode();
          if ($isNodeSelection(selection)) node = selection.getNodes()[0] ?? null;
        }
        while (node && !isSlot(node.getParent())) node = node.getParent();
        const element = node && editor.getElementByKey(node.getKey());
        const rect = element && handleAnchor(element).getBoundingClientRect();
        const viewport = element?.closest('.table-responsive')?.getBoundingClientRect();
        const left = rect ? rect.left - (node instanceof ImageNode ? 36 : 28) : 0;
        if (node && rect && rect.height && !$isTableSelection(selection) && (!viewport || (rect.left >= viewport.left && rect.left < viewport.right))) {
          setNested({ key: node.getKey(), left: left + window.scrollX, top: rect.top, bottom: rect.bottom, right: rect.right, y: rect.top + rect.height / 2 + window.scrollY });
        } else setNested(null);
        return $getRoot().getChildrenKeys();
      });

      for (const key of blockKeys) {
        const element = editor.getElementByKey(key);

        if (!element) {
          continue;
        }

        const anchor = handleAnchor(element);
        const rect = anchor.getBoundingClientRect();

        if (rect.width === 0 && rect.height === 0) {
          continue;
        }

        nextHandles.push({
          bottom: rect.bottom,
          key,
          left: Math.max(8, rect.left - (anchor === element ? 32 : 36)),
          right: rect.right,
          top: rect.top,
          y: rect.top + rect.height / 2,
        });
      }

      handlesRef.current = nextHandles;
      setHandles(nextHandles);
    });
  }, [editor, nestedKey, hoveredBlockKey]);

  const startDrag = useCallback((dataTransfer: DataTransfer, key: string) => {
    source.current = key;
    dataTransfer.setData(DRAG_BLOCK_MIME, key);
    dataTransfer.setData('text/plain', '');
    dataTransfer.effectAllowed = 'move';
  }, []);

  useEffect(() => {
    function $destination(event: DragEvent) {
      const dragged = source.current ? $getNodeByKey(source.current) : null;
      const target = $blockAt(editor, event.target, event.clientY);
      if (!dragged || !target || dragged.is(target) || dragged.isParentOf(target)) return null;
      if ($isTableNode(dragged) && target.getParents().some($isTableCellNode)) return null;
      const rect = editor.getElementByKey(target.getKey())?.getBoundingClientRect();
      if (!rect) return null;
      return { dragged, target, rect, after: event.clientY >= rect.top + rect.height / 2 };
    }
    return mergeRegister(
      editor.registerUpdateListener(updateHandles),
      editor.registerEditableListener(updateHandles),
      editor.registerCommand(
        DRAGSTART_COMMAND,
        (event) => {
          if (!editor.isEditable() || !event.dataTransfer || !(event.target instanceof HTMLImageElement)) return false;
          const image = $getNearestNodeFromDOMNode(event.target);
          if (!(image instanceof ImageNode)) return false;
          startDrag(event.dataTransfer, image.getKey());
          const rect = event.target.getBoundingClientRect();
          event.dataTransfer.setDragImage(event.target, event.clientX - rect.left, event.clientY - rect.top);
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        DRAGOVER_COMMAND,
        (event) => {
          if (!source.current || !hasDragBlockData(event.dataTransfer)) return false;
          event.preventDefault();
          const dest = $destination(event);
          if (event.dataTransfer) event.dataTransfer.dropEffect = dest ? 'move' : 'none';
          setDropLine(
            dest
              ? {
                  left: dest.rect.left,
                  top: dest.after ? dest.rect.bottom : dest.rect.top,
                  width: dest.rect.width,
                }
              : null,
          );
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        DROP_COMMAND,
        (event) => {
          if (!source.current || !hasDragBlockData(event.dataTransfer)) return false;
          event.preventDefault();
          const dest = $destination(event);
          source.current = null;
          setDropLine(null);
          if (!dest) return true;
          const { dragged, target, after } = dest;
          const previous = dragged.getParent();
          const block = $isTextNode(dragged) ? $createParagraphNode().append(dragged) : dragged;
          if ($isParagraphNode(target) && target.isEmpty() && isSlot(target.getParent())) {
            target.replace(block);
          } else if (after) {
            target.insertAfter(block);
          } else {
            target.insertBefore(block);
          }
          if (previous && isSlot(previous) && previous.isEmpty()) previous.append($createParagraphNode());
          $selectBlock(block.getKey());
          setHoveredBlockKey(null);
          setNestedKey(null);
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    );
  }, [editor, startDrag, updateHandles]);

  useEffect(() => {
    updateHandles();

    const hideDropLine = () => {
      source.current = null;
      setDropLine(null);
    };
    const updateHoveredBlock = (event: MouseEvent) => {
      const target = event.target;

      if (target instanceof Element && target.closest('.ob-block-drag-handle')) {
        return;
      }

      const rootElement = editor.getRootElement();
      const nextKey =
        handlesRef.current.find((handle) => {
          const isInsideY = event.clientY >= handle.top && event.clientY <= handle.bottom;
          const isNearBlockX = event.clientX >= handle.left - 8 && event.clientX <= handle.right + 8;

          return isInsideY && isNearBlockX;
        })?.key ?? null;

      const inner =
        target instanceof Element && rootElement?.contains(target) && target.closest('.editor-tableCell, .ob-grid-column')
          ? editor.read(() => {
              const block = $blockAt(editor, target, event.clientY);
              return block && isSlot(block.getParent()) ? block.getKey() : null;
            })
          : null;
      setNestedKey(inner);
      setHoveredBlockKey(nextKey);
    };
    const clearHoveredBlock = () => {
      setHoveredBlockKey(null);
      setNestedKey(null);
    };

    const root = editor.getRootElement();
    root?.addEventListener('load', updateHandles, true);
    window.addEventListener('resize', updateHandles);
    window.addEventListener('scroll', updateHandles, true);
    window.addEventListener('dragend', hideDropLine);
    document.addEventListener('mousemove', updateHoveredBlock);
    document.addEventListener('mouseleave', clearHoveredBlock);

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }

      root?.removeEventListener('load', updateHandles, true);
      window.removeEventListener('resize', updateHandles);
      window.removeEventListener('scroll', updateHandles, true);
      window.removeEventListener('dragend', hideDropLine);
      document.removeEventListener('mousemove', updateHoveredBlock);
      document.removeEventListener('mouseleave', clearHoveredBlock);
    };
  }, [editor, updateHandles]);

  useEffect(() => {
    const rootElement = editor.getRootElement();

    rootElement?.querySelectorAll('.ob-block-drag-hover').forEach((element) => {
      element.classList.remove('ob-block-drag-hover');
    });

    if (!hoveredBlockKey) {
      return;
    }

    editor.getElementByKey(hoveredBlockKey)?.classList.add('ob-block-drag-hover');

    return () => {
      editor.getElementByKey(hoveredBlockKey)?.classList.remove('ob-block-drag-hover');
    };
  }, [editor, hoveredBlockKey]);

  return createPortal(
    <>
      {(nested ? [...handles, nested] : handles).map((handle) => (
        <button
          key={handle.key}
          type="button"
          className={`ob-block-drag-handle ${handle === nested ? 'visible ob-nested-handle' : hoveredBlockKey === handle.key ? 'visible' : ''}`}
          draggable
          aria-label="Select or move block"
          onClick={() => editor.update(() => $selectBlock(handle.key))}
          onDragStart={(event) => {
            startDrag(event.dataTransfer, handle.key);
            const element = editor.getElementByKey(handle.key);
            if (element) event.dataTransfer.setDragImage(handleAnchor(element), 12, 12);
          }}
          onMouseEnter={() => {
            if (handle !== nested) {
              setNestedKey(null);
              setHoveredBlockKey(handle.key);
            }
          }}
          style={{
            left: handle.left,
            top: handle.y,
          }}
        >
          <span className="ob-block-drag-grabber" />
        </button>
      ))}
      {dropLine && (
        <div
          className="ob-block-drop-line"
          style={{
            left: dropLine.left,
            top: dropLine.top,
            width: dropLine.width,
          }}
        />
      )}
    </>,
    document.body,
  );
}
