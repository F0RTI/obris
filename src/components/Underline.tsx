import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND } from 'lexical';
import { useTranslation } from 'react-i18next';

export default function UnderlineButton() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [isUnderline, setIsUnderline] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        if ($isRangeSelection(selection)) {
          setIsUnderline(selection.hasFormat('underline'));
        }
      });
    });
  }, [editor]);

  return (
    <button
      onClick={() => {
        editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline');
      }}
      className={'ob-toolbar-item spaced ' + (isUnderline ? 'active' : '')}
      aria-label={t('toolbar.format.underline')}
    >
      <i className="ob-icon underline" />
    </button>
  );
}
