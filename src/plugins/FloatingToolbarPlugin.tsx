import { useEffect, useRef, useState, useCallback, useLayoutEffect } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, COMMAND_PRIORITY_LOW, SELECTION_CHANGE_COMMAND } from 'lexical';
import { createPortal } from 'react-dom';

import Link from '../components/Link';
import Bold from '../components/Bold';
import Italic from '../components/Italic';
import Underline from '../components/Underline';
import Strikethrough from '../components/Strikethrough';
import Divider from '../components/Divider';
import TextAlign from '../components/TextAlign';
import HeadingSelect from '../components/HeadingSelect';
import Quote from '../components/Quote';
import Mark from '../components/Mark';
import TextColor from '../components/TextColor';
import TextHighlightColor from '../components/TextHighlightColor';
import { useCloseEditorOverlays } from '../editorUiEvents';

function getFocusRect(selection: Selection): DOMRect | null {
  const { focusNode, focusOffset } = selection;
  if (!focusNode) {
    return null;
  }

  try {
    const range = document.createRange();
    range.setStart(focusNode, focusOffset);
    range.collapse(true);

    const rect = range.getBoundingClientRect();
    if (rect.width !== 0 || rect.height !== 0) {
      return rect;
    }

    const clientRect = range.getClientRects()[0];
    return clientRect ?? null;
  } catch {
    return null;
  }
}

function isSelectionBackward(selection: Selection): boolean {
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;

  if (!anchorNode || !focusNode || anchorNode === focusNode) {
    return anchorNode === focusNode && focusOffset < anchorOffset;
  }

  const range = document.createRange();
  range.setStart(anchorNode, anchorOffset);
  range.setEnd(focusNode, focusOffset);

  const backward = range.collapsed;
  range.detach();
  return backward;
}

export default function FloatingToolbarPlugin() {
  const [editor] = useLexicalComposerContext();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  useCloseEditorOverlays((target) => {
    if (target === 'all' || target === 'floating-toolbar') {
      setVisible(false);
    }
  });

  const updatePosition = useCallback(() => {
    const domSelection = window.getSelection();
    if (!domSelection || domSelection.rangeCount === 0) {
      return;
    }

    const rootElement = editor.getRootElement();
    if (!rootElement) {
      return;
    }

    const anchorNode = domSelection.anchorNode;
    const focusNode = domSelection.focusNode;
    if ((!anchorNode || !rootElement.contains(anchorNode)) && (!focusNode || !rootElement.contains(focusNode))) {
      return;
    }

    const focusRect = getFocusRect(domSelection);
    const range = domSelection.getRangeAt(0);
    const rect = focusRect ?? range.getBoundingClientRect();
    const toolbarWidth = ref.current?.offsetWidth || 320;
    const toolbarHeight = ref.current?.offsetHeight || 50;
    const padding = 8;
    const currentLeft = position.left || window.scrollX + window.innerWidth / 2;
    const selectionBackward = isSelectionBackward(domSelection);

    let left = currentLeft;
    left = Math.max(left, toolbarWidth / 2 + padding);
    left = Math.min(left, window.innerWidth - toolbarWidth / 2 - padding);

    let top = selectionBackward ? rect.top + window.scrollY - toolbarHeight - padding : rect.bottom + window.scrollY + padding;
    top = Math.max(top, window.scrollY + padding);

    setPosition({
      top,
      left,
    });
  }, [editor, position.left]);

  useEffect(() => {
    const unregister = editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        const selection = $getSelection();

        if (!$isRangeSelection(selection) || selection.isCollapsed()) {
          setVisible(false);
          return false;
        }

        setVisible(true);
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );

    const unregisterUpdate = editor.registerUpdateListener(() => {
      updatePosition();
    });

    const onSelectionChange = () => {
      updatePosition();
    };

    document.addEventListener('selectionchange', onSelectionChange);

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      unregister();
      unregisterUpdate();
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [editor, updatePosition]);

  useLayoutEffect(() => {
    if (visible) {
      updatePosition();
    }
  }, [visible, updatePosition]);

  if (!visible) return null;

  return createPortal(
    <div
      className="ob-floating-toolbar"
      ref={ref}
      style={{
        position: 'absolute',
        top: position.top,
        left: position.left,
        transform: 'translateX(-50%)',
        zIndex: 8500,
      }}
    >
      <Bold />
      <Italic />
      <Underline />
      <Strikethrough />
      <Link onModalOpen={() => setVisible(false)} />
      <Divider />
      <Quote />
      <Mark />
      <TextColor />
      <TextHighlightColor />
      <Divider />
      <TextAlign align="left" icon="left-align" />
      <TextAlign align="center" icon="center-align" />
      <TextAlign align="right" icon="right-align" />
      <TextAlign align="justify" icon="justify-align" />
      <HeadingSelect />
    </div>,
    document.body,
  );
}
