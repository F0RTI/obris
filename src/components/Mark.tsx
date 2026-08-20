import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, LexicalNode } from 'lexical';
import { $isMarkNode, $unwrapMarkNode, $wrapSelectionInMarkNode, MarkNode } from '@lexical/mark';
import { useTranslation } from 'react-i18next';

function getMarkAncestor(node: LexicalNode | null): MarkNode | null {
  let current = node;

  while (current !== null) {
    if ($isMarkNode(current)) {
      return current;
    }
    current = current.getParent();
  }

  return null;
}

export default function Mark() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          setIsActive(false);
          return;
        }

        const nodes = selection.getNodes();
        const hasMarkedNode = nodes.some((node) => getMarkAncestor(node) !== null);
        setIsActive(hasMarkedNode);
      });
    });
  }, [editor]);

  const toggleMark = () => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || selection.isCollapsed()) {
        return;
      }

      const markNodes = new Set<MarkNode>();
      for (const node of selection.getNodes()) {
        const markNode = getMarkAncestor(node);
        if (markNode !== null) {
          markNodes.add(markNode);
        }
      }

      if (markNodes.size > 0) {
        for (const markNode of markNodes) {
          $unwrapMarkNode(markNode);
        }
        return;
      }

      $wrapSelectionInMarkNode(selection, selection.isBackward(), 'highlight');
    });
  };

  return (
    <button onClick={toggleMark} className={'ob-toolbar-item ' + (isActive ? 'active' : '')} aria-label={t('toolbar.format.mark')}>
      <i className="ob-icon mark" />
    </button>
  );
}
