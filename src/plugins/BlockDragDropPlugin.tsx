import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNearestNodeFromDOMNode, $getNodeByKey, $getRoot, COMMAND_PRIORITY_HIGH, DRAGOVER_COMMAND, DROP_COMMAND, type LexicalNode } from 'lexical';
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

function getTopLevelNodeFromEventTarget(target: EventTarget | null): LexicalNode | null {
  if (!(target instanceof Node)) {
    return null;
  }

  const node = $getNearestNodeFromDOMNode(target);
  const topLevelNode = node?.getTopLevelElement() ?? node;

  if (!topLevelNode || topLevelNode.getType() === 'root') {
    return null;
  }

  return topLevelNode;
}

function getTopLevelNodeKeyFromEventTarget(target: EventTarget | null): string | null {
  const targetNode = getTopLevelNodeFromEventTarget(target);
  return targetNode?.getKey() ?? null;
}

export default function BlockDragDropPlugin() {
  const [editor] = useLexicalComposerContext();
  const latestTargetKeyRef = useRef<string | null>(null);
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
        setHandles([]);
        return;
      }

      const rootElement = editor.getRootElement();
      if (!rootElement) {
        setHandles([]);
        return;
      }

      const nextHandles: BlockHandle[] = [];
      const blockKeys = editor.getEditorState().read(() => $getRoot().getChildrenKeys());

      for (const key of blockKeys) {
        const element = editor.getElementByKey(key);

        if (!element) {
          continue;
        }

        const rect = element.getBoundingClientRect();

        if (rect.width === 0 && rect.height === 0) {
          continue;
        }

        nextHandles.push({
          bottom: rect.bottom,
          key,
          left: Math.max(8, rect.left - 32),
          right: rect.right,
          top: rect.top,
          y: rect.top + rect.height / 2,
        });
      }

      handlesRef.current = nextHandles;
      setHandles(nextHandles);
    });
  }, [editor]);

  const startDrag = (event: ReactDragEvent<HTMLButtonElement>, key: string) => {
    const dataTransfer = event.dataTransfer;
    const element = editor.getElementByKey(key);

    dataTransfer.setData(DRAG_BLOCK_MIME, key);
    dataTransfer.setData('text/plain', '');
    dataTransfer.effectAllowed = 'move';

    if (element) {
      dataTransfer.setDragImage(element, 12, 12);
    }
  };

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(updateHandles),
      editor.registerEditableListener(updateHandles),
      editor.registerCommand(
        DRAGOVER_COMMAND,
        (event) => {
          const dataTransfer = event.dataTransfer;

          if (!hasDragBlockData(dataTransfer)) {
            return false;
          }

          const targetNode = getTopLevelNodeFromEventTarget(event.target);
          latestTargetKeyRef.current = targetNode?.getKey() ?? null;

          const targetElement = targetNode ? editor.getElementByKey(targetNode.getKey()) : null;
          const targetRect = targetElement?.getBoundingClientRect();

          if (targetRect) {
            const shouldInsertAfter = event.clientY >= targetRect.top + targetRect.height / 2;

            setDropLine({
              left: targetRect.left,
              top: shouldInsertAfter ? targetRect.bottom : targetRect.top,
              width: targetRect.width,
            });
          } else {
            setDropLine(null);
          }

          event.preventDefault();
          if (dataTransfer) {
            dataTransfer.dropEffect = 'move';
          }
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        DROP_COMMAND,
        (event) => {
          const dataTransfer = event.dataTransfer;
          const draggedKey = dataTransfer?.getData(DRAG_BLOCK_MIME);

          if (!draggedKey) {
            return false;
          }

          const draggedNode = $getNodeByKey(draggedKey);
          const targetNode =
            getTopLevelNodeFromEventTarget(event.target) ?? (latestTargetKeyRef.current ? $getNodeByKey(latestTargetKeyRef.current) : null);

          latestTargetKeyRef.current = null;
          setDropLine(null);

          if (!draggedNode || !targetNode || draggedNode.is(targetNode)) {
            event.preventDefault();
            return true;
          }

          const targetElement = editor.getElementByKey(targetNode.getKey());
          const targetRect = targetElement?.getBoundingClientRect();
          const shouldInsertAfter = targetRect ? event.clientY >= targetRect.top + targetRect.height / 2 : true;

          if (shouldInsertAfter) {
            targetNode.insertAfter(draggedNode);
          } else {
            targetNode.insertBefore(draggedNode);
          }

          event.preventDefault();
          updateHandles();
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    );
  }, [editor, updateHandles]);

  useEffect(() => {
    updateHandles();

    const hideDropLine = () => setDropLine(null);
    const updateHoveredBlock = (event: MouseEvent) => {
      const target = event.target;

      if (target instanceof Element && target.closest('.ob-block-drag-handle')) {
        return;
      }

      const rootElement = editor.getRootElement();
      let nextKey =
        handlesRef.current.find((handle) => {
          const isInsideY = event.clientY >= handle.top && event.clientY <= handle.bottom;
          const isNearBlockX = event.clientX >= handle.left - 8 && event.clientX <= handle.right + 8;

          return isInsideY && isNearBlockX;
        })?.key ?? null;

      if (!nextKey && target instanceof Node && rootElement?.contains(target)) {
        try {
          nextKey = editor.getEditorState().read(() => getTopLevelNodeKeyFromEventTarget(target));
        } catch {
          nextKey = null;
        }
      }

      setHoveredBlockKey(nextKey);
    };
    const clearHoveredBlock = () => setHoveredBlockKey(null);

    window.addEventListener('resize', updateHandles);
    window.addEventListener('scroll', updateHandles, true);
    window.addEventListener('dragend', hideDropLine);
    document.addEventListener('mousemove', updateHoveredBlock);
    document.addEventListener('mouseleave', clearHoveredBlock);

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }

      window.removeEventListener('resize', updateHandles);
      window.removeEventListener('scroll', updateHandles, true);
      window.removeEventListener('dragend', hideDropLine);
      document.removeEventListener('mousemove', updateHoveredBlock);
      document.removeEventListener('mouseleave', clearHoveredBlock);
    };
  }, [updateHandles]);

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
      {handles.map((handle) => (
        <button
          key={handle.key}
          type="button"
          className={`ob-block-drag-handle ${hoveredBlockKey === handle.key ? 'visible' : ''}`}
          draggable
          aria-label="Move block"
          onDragStart={(event) => startDrag(event, handle.key)}
          onMouseEnter={() => setHoveredBlockKey(handle.key)}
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
