import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection } from 'lexical';
import { INSERT_UNORDERED_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, $isListNode } from '@lexical/list';

export default function ListButtons() {
  const [editor] = useLexicalComposerContext();

  const [isUL, setIsUL] = useState(false);
  const [isOL, setIsOL] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        if ($isRangeSelection(selection)) {
          const node = selection.anchor.getNode();
          const parent = node.getParent();

          if ($isListNode(parent)) {
            const listType = parent.getListType();
            setIsUL(listType === 'bullet');
            setIsOL(listType === 'number');
          } else {
            setIsUL(false);
            setIsOL(false);
          }
        }
      });
    });
  }, [editor]);

  return (
    <>
      <button
        className={`ob-toolbar-item ${isUL ? 'active' : ''}`}
        onClick={() => {
          editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
        }}
      >
        <i className="ob-icon list-ul" />
      </button>

      <button
        className={`ob-toolbar-item ${isOL ? 'active' : ''}`}
        onClick={() => {
          editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
        }}
      >
        <i className="ob-icon list-ol" />
      </button>
    </>
  );
}
