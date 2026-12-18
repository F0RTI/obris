import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createParagraphNode, $getRoot, $isParagraphNode } from 'lexical';
import { useEffect } from 'react';

export default function DocumentEndPlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    function onMouseDown(event: MouseEvent) {
      const root = editor.getRootElement();
      if (!root || event.target !== root || event.button !== 0 || event.shiftKey || !editor.isEditable()) return;
      let last = root.lastElementChild;
      if (last?.hasAttribute('data-lexical-cursor')) last = last.previousElementSibling;
      if (last && event.clientY <= last.getBoundingClientRect().bottom) return;

      event.preventDefault();
      editor.update(() => {
        const doc = $getRoot();
        const tail = doc.getLastChild();
        if ($isParagraphNode(tail) && tail.isEmpty()) {
          tail.selectStart();
          return;
        }
        const paragraph = $createParagraphNode();
        doc.append(paragraph);
        paragraph.selectStart();
      });
    }

    return editor.registerRootListener((root, previous) => {
      previous?.removeEventListener('mousedown', onMouseDown);
      root?.addEventListener('mousedown', onMouseDown);
    });
  }, [editor]);

  return null;
}
