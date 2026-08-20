/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { $createParagraphNode, $getRoot, $isDecoratorNode, $isElementNode, LexicalNode } from 'lexical';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { mergeRegister } from '@lexical/utils';
import Link from '../components/Link';
import Bold from '../components/Bold';
import Italic from '../components/Italic';
import InsertImage from '../components/InsertImage';
import InsertTable from '../components/InsertTable';
import Mark from '../components/Mark';
import Quote from '../components/Quote';
import TextColor from '../components/TextColor';
import TextHighlightColor from '../components/TextHighlightColor';
import Underline from '../components/Underline';
import Strikethrough from '../components/Strikethrough';
import Divider from '../components/Divider';
import TextAlign from '../components/TextAlign';
import HeadingSelect from '../components/HeadingSelect';
import List from '../components/List';
import TextCase from '../components/TextCase';
import InsertGrid from '../components/InsertGrid';
import { closeEditorOverlays } from '../editorUiEvents';

import prettier from 'prettier/standalone';
import parserHtml from 'prettier/plugins/html';

import { CAN_REDO_COMMAND, CAN_UNDO_COMMAND, COMMAND_PRIORITY_LOW, REDO_COMMAND, SELECTION_CHANGE_COMMAND, UNDO_COMMAND } from 'lexical';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type ToolbarProps = {
  mode: 'editor' | 'html';
  setMode: (mode: 'editor' | 'html') => void;
  html: string;
  setHtml: (html: string) => void;
};

function normalizeTopLevelNodes(nodes: LexicalNode[]): LexicalNode[] {
  const normalized: LexicalNode[] = [];

  for (const node of nodes) {
    if ($isElementNode(node) || $isDecoratorNode(node)) {
      normalized.push(node);
      continue;
    }

    const paragraph = $createParagraphNode();
    paragraph.append(node);
    normalized.push(paragraph);
  }

  return normalized;
}

export default function ToolbarPlugin({ mode, setMode, html, setHtml }: ToolbarProps) {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const toolbarRef = useRef(null);
  const lastOverlayCloseScrollPositionRef = useRef(0);
  const lastFloatingToolbarCloseScrollPositionRef = useRef(0);
  const lastImageToolbarCloseScrollPositionRef = useRef(0);
  const lastOverlayCloseScrollPositionsRef = useRef(new WeakMap<EventTarget, number>());
  const lastFloatingToolbarCloseScrollPositionsRef = useRef(new WeakMap<EventTarget, number>());
  const lastImageToolbarCloseScrollPositionsRef = useRef(new WeakMap<EventTarget, number>());
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const closeOverlaysBeforeToolbarAction = useCallback(() => {
    // closeEditorOverlays();
    // проблема з тим що зразу закриває попап після відкриття і не можна редагувати
  }, []);

  const formatHtml = async (code: string): Promise<string> => {
    try {
      return await prettier.format(code, {
        parser: 'html',
        plugins: [parserHtml],
        printWidth: 60,
        tabWidth: 2,
        useTabs: false,
        htmlWhitespaceSensitivity: 'ignore',
      });
    } catch {
      return code;
    }
  };

  const getFormattedEditorHtml = async (): Promise<string> => {
    let htmlString = '';

    editor.getEditorState().read(() => {
      htmlString = $generateHtmlFromNodes(editor, null);
    });

    return formatHtml(htmlString);
  };

  const toggleMode = async () => {
    if (mode === 'editor') {
      closeEditorOverlays('all');
      const formatted = await getFormattedEditorHtml();
      setHtml(formatted);

      setMode('html');
    } else {
      editor.update(() => {
        const parser = new DOMParser();
        const dom = parser.parseFromString(html, 'text/html');

        const nodes = normalizeTopLevelNodes($generateNodesFromDOM(editor, dom.body));

        const root = $getRoot();
        root.clear();
        root.append(...nodes);
      });

      setMode('editor');
    }
  };

  const copyHtml = async () => {
    const formatted = mode === 'editor' ? await getFormattedEditorHtml() : await formatHtml(html);

    setHtml(formatted);
    await navigator.clipboard.writeText(formatted);
  };

  useEffect(() => {
    const overlayScrollThreshold = 80;
    const floatingToolbarScrollThreshold = 180;
    const imageToolbarScrollThreshold = 180;
    lastOverlayCloseScrollPositionRef.current = window.scrollY;
    lastFloatingToolbarCloseScrollPositionRef.current = window.scrollY;
    lastImageToolbarCloseScrollPositionRef.current = window.scrollY;

    const onScroll = (event: Event) => {
      const target = event.target;
      const isElementTarget = target instanceof Element;

      if (isElementTarget && target.closest('.ob-popover')) {
        return;
      }

      const nextScrollPosition = isElementTarget ? target.scrollTop + target.scrollLeft : window.scrollY;
      const previousOverlayScrollPosition = isElementTarget
        ? (lastOverlayCloseScrollPositionsRef.current.get(target) ?? 0)
        : lastOverlayCloseScrollPositionRef.current;
      const previousFloatingToolbarScrollPosition = isElementTarget
        ? (lastFloatingToolbarCloseScrollPositionsRef.current.get(target) ?? 0)
        : lastFloatingToolbarCloseScrollPositionRef.current;
      const previousImageToolbarScrollPosition = isElementTarget
        ? (lastImageToolbarCloseScrollPositionsRef.current.get(target) ?? 0)
        : lastImageToolbarCloseScrollPositionRef.current;

      if (Math.abs(nextScrollPosition - previousOverlayScrollPosition) >= overlayScrollThreshold) {
        if (isElementTarget) {
          lastOverlayCloseScrollPositionsRef.current.set(target, nextScrollPosition);
        } else {
          lastOverlayCloseScrollPositionRef.current = nextScrollPosition;
        }

        closeEditorOverlays('overlays');
      }

      if (Math.abs(nextScrollPosition - previousFloatingToolbarScrollPosition) >= floatingToolbarScrollThreshold) {
        if (isElementTarget) {
          lastFloatingToolbarCloseScrollPositionsRef.current.set(target, nextScrollPosition);
        } else {
          lastFloatingToolbarCloseScrollPositionRef.current = nextScrollPosition;
        }

        closeEditorOverlays('floating-toolbar');
      }

      if (Math.abs(nextScrollPosition - previousImageToolbarScrollPosition) >= imageToolbarScrollThreshold) {
        if (isElementTarget) {
          lastImageToolbarCloseScrollPositionsRef.current.set(target, nextScrollPosition);
        } else {
          lastImageToolbarCloseScrollPositionRef.current = nextScrollPosition;
        }

        closeEditorOverlays('image-toolbar');
      }
    };

    window.addEventListener('scroll', onScroll, true);

    return () => {
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {}, { editor });
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        (_payload, _newEditor) => {
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        CAN_UNDO_COMMAND,
        (payload) => {
          setCanUndo(payload);
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        CAN_REDO_COMMAND,
        (payload) => {
          setCanRedo(payload);
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
    );
  }, [editor]);

  return (
    <>
      <div className="ob-toolbar" ref={toolbarRef} onMouseDownCapture={closeOverlaysBeforeToolbarAction}>
        <div style={{ display: mode === 'editor' ? 'flex' : 'none' }}>
          <button
            disabled={!canUndo}
            onClick={() => {
              editor.dispatchCommand(UNDO_COMMAND, undefined);
            }}
            className="ob-toolbar-item spaced"
            aria-label={t('toolbar.undo')}
          >
            <i className="ob-icon undo" />
          </button>
          <button
            disabled={!canRedo}
            onClick={() => {
              editor.dispatchCommand(REDO_COMMAND, undefined);
            }}
            className="ob-toolbar-item"
            aria-label={t('toolbar.redo')}
          >
            <i className="ob-icon redo" />
          </button>

          <Divider />
          <Bold />
          <Italic />
          <Underline />
          <Strikethrough />
          <Link enableDoubleClickEdit openModalAtSelection={false} />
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
          <Divider />
          <List />
          <Divider />
          <InsertImage />
          <InsertGrid />
          <InsertTable />
          <Divider />
          <TextCase type="lower" icon="ob-case-lower" />
          <TextCase type="upper" icon="ob-case-upper" />
          <TextCase type="sentence" icon="ob-case-sentence" />
          {/* <button onClick={insertAlert} className="ob-toolbar-item">
            Alert
          </button> */}
          <Divider />
        </div>
        <div className="ob-toolbar-right">
          <button onClick={toggleMode} className="ob-toolbar-item">
            {mode === 'editor' ? t('app.html') : t('app.editor')}
          </button>
          <button onClick={copyHtml} className="ob-toolbar-item" type="button">
            <i className="ob-icon ob-copy"></i>
          </button>
        </div>
      </div>
    </>
  );
}
