import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createParagraphNode, $getRoot, $getSelection, $isRangeSelection } from 'lexical';
import { $setBlocksType } from '@lexical/selection';
import { $createHeadingNode, $isHeadingNode, type HeadingTagType } from '@lexical/rich-text';
import { useTranslation } from 'react-i18next';
import { $createSmallNode } from '../nodes/SmallNode';

type BlockType = 'p' | 'small' | HeadingTagType;

export default function HeadingSelect() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [value, setValue] = useState<BlockType>('p');

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          return;
        }

        const anchorNode = selection.anchor.getNode();
        if (anchorNode === $getRoot()) {
          setValue('p');
          return;
        }

        const topLevel = anchorNode.getTopLevelElementOrThrow();

        if ($isHeadingNode(topLevel)) {
          setValue(topLevel.getTag());
        } else if (topLevel.getType() === 'small') {
          setValue('small');
        } else {
          setValue('p');
        }
      });
    });
  }, [editor]);

  const applyBlockType = (tag: BlockType) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) {
        return;
      }

      if (tag === 'p') {
        $setBlocksType(selection, () => $createParagraphNode());
      } else if (tag === 'small') {
        $setBlocksType(selection, () => $createSmallNode());
      } else {
        $setBlocksType(selection, () => $createHeadingNode(tag));
      }
    });
  };

  return (
    <div className="ob-toolbar-item ob-toolbar-item-select">
      <select
        value={value}
        onChange={(event) => {
          const nextValue = event.target.value as BlockType;
          setValue(nextValue);
          applyBlockType(nextValue);
        }}
        className="ob-toolbar-select"
      >
        <option value="p">{t('toolbar.heading.p')}</option>
        <option value="small">{t('toolbar.heading.small')}</option>
        <option value="h1">{t('toolbar.heading.h1')}</option>
        <option value="h2">{t('toolbar.heading.h2')}</option>
        <option value="h3">{t('toolbar.heading.h3')}</option>
        <option value="h4">{t('toolbar.heading.h4')}</option>
        <option value="h5">{t('toolbar.heading.h5')}</option>
        <option value="h6">{t('toolbar.heading.h6')}</option>
      </select>
    </div>
  );
}
