import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND } from 'lexical';
import { useTranslation } from 'react-i18next';

export default function ItalicButton() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [isItalic, setIsItalic] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        if ($isRangeSelection(selection)) {
          setIsItalic(selection.hasFormat('italic'));
        }
      });
    });
  }, [editor]);

  return (
    <button
      onClick={() => {
        editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic');
      }}
      className={'ob-toolbar-item spaced ' + (isItalic ? 'active' : '')}
      aria-label={t('toolbar.format.italic')}
    >
      <i className="ob-icon italic" />
    </button>
  );
}
