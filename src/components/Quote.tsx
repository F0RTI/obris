import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, $createParagraphNode } from 'lexical';
import { $setBlocksType } from '@lexical/selection';
import { $createQuoteNode, $isQuoteNode } from '@lexical/rich-text';
import { useEffect, useState } from 'react';
import { $findMatchingParent } from '@lexical/utils';

export default function Quote() {
  const [editor] = useLexicalComposerContext();
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;

        const node = selection.anchor.getNode();
        const parent = node.getTopLevelElement();

        setIsActive($isQuoteNode(parent));
      });
    });
  }, [editor]);

  const toggleQuote = () => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;

      const node = selection.anchor.getNode();

      const quoteNode = $findMatchingParent(node, (n) => $isQuoteNode(n));

      if (quoteNode) {
        // 🔥 просто міняємо тип блока
        $setBlocksType(selection, () => $createParagraphNode());
      } else {
        $setBlocksType(selection, () => $createQuoteNode());
      }
    });
  };

  return (
    <button onClick={toggleQuote} className={'ob-toolbar-item ' + (isActive ? 'active' : '')}>
      <i className="ob-icon quote" />
    </button>
  );
}
