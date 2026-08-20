import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND } from 'lexical';
import { useTranslation } from 'react-i18next';

export default function Strikethrough() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        if ($isRangeSelection(selection)) {
          setIsActive(selection.hasFormat('strikethrough'));
        }
      });
    });
  }, [editor]);

  return (
    <button
      onClick={() => {
        editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough');
      }}
      className={'ob-toolbar-item spaced ' + (isActive ? 'active' : '')}
      aria-label={t('toolbar.format.strikethrough')}
    >
      <i className="ob-icon strikethrough" />
    </button>
  );
}
