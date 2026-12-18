import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, COMMAND_PRIORITY_LOW, FORMAT_ELEMENT_COMMAND, SELECTION_CHANGE_COMMAND } from 'lexical';
import { mergeRegister } from '@lexical/utils';
import { useTranslation } from 'react-i18next';
import { $getSelectedImage } from '../nodes/ImageNode';

type Align = 'left' | 'center' | 'right' | 'justify';

type Props = {
  align: Align;
  icon: string;
};

export default function TextAlign({ align, icon }: Props) {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [active, setActive] = useState(false);

  useEffect(() => {
    const updateActiveState = () => {
      const selection = $getSelection();
      const image = $getSelectedImage();
      if (image) {
        setActive((image.getAttrs()['data-image-align'] ?? 'left') === align);
        return;
      }

      if (!$isRangeSelection(selection)) {
        setActive(false);
        return;
      }

      const node = selection.anchor.getNode();

      if (!node || node.getType() === 'root') {
        setActive(false);
        return;
      }

      const parent = node.getTopLevelElement();

      if (!parent) {
        setActive(false);
        return;
      }

      const format = parent.getFormatType?.();
      setActive(align === 'left' ? format === '' || format === 'left' : format === align);
    };

    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(updateActiveState);
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          updateActiveState();
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
    );
  }, [editor, align]);

  return (
    <button
      onClick={() => {
        editor.update(() => {
          const image = $getSelectedImage();
          if (image) {
            if (align !== 'justify') image.setAttrs({ ...image.getAttrs(), 'data-image-align': align });
            return;
          }
          editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, align === 'left' ? '' : align);
        });
      }}
      className={`ob-toolbar-item spaced ${active ? 'active' : ''}`}
      aria-label={t(`toolbar.align.${align}`)}
    >
      <i className={`ob-icon ${icon}`} />
    </button>
  );
}
