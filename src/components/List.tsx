import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createParagraphNode, $getSelection, $isElementNode, $isRangeSelection, $setSelection } from 'lexical';
import { $findMatchingParent } from '@lexical/utils';
import { INSERT_UNORDERED_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, $isListItemNode, $isListNode } from '@lexical/list';
import type { ListItemNode, ListType } from '@lexical/list';

function $convertSelectedItemsToParagraphs() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;

  const saved = selection.clone();
  const end = selection.isBackward() ? selection.anchor : selection.focus;
  const items = new Set<ListItemNode>();
  const nodes = selection.isCollapsed() ? [selection.anchor.getNode()] : selection.getNodes();
  for (const node of nodes) {
    if (!selection.isCollapsed()) {
      if (node.getKey() === end.key && end.offset === 0) continue;
      if ($isElementNode(node) && !node.isEmpty()) continue;
    }
    const item = $findMatchingParent(node, $isListItemNode);
    if (item) items.add(item);
  }

  for (const item of items) {
    // ListItemNode.replace splits the surrounding list and moves the inline content.
    const paragraph = $createParagraphNode().setFormat(item.getFormatType());
    item.replace(paragraph, true);
    for (const point of [saved.anchor, saved.focus]) {
      if (point.key === item.getKey()) point.set(paragraph.getKey(), point.offset, 'element');
    }
  }
  if (saved.anchor.getNode().isAttached() && saved.focus.getNode().isAttached()) {
    $setSelection(saved);
  }
}

export default function ListButtons() {
  const [editor] = useLexicalComposerContext();

  const [listType, setListType] = useState<ListType | null>(null);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        const list = $isRangeSelection(selection)
          ? $findMatchingParent(selection.anchor.getNode(), $isListNode)
          : null;
        setListType(list?.getListType() ?? null);
      });
    });
  }, [editor]);

  function toggleList(type: 'bullet' | 'number') {
    const insert = type === 'bullet' ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND;
    if (listType === type) {
      editor.update($convertSelectedItemsToParagraphs);
    } else {
      editor.dispatchCommand(insert, undefined);
    }
  }

  return (
    <>
      <button
        className={`ob-toolbar-item ${listType === 'bullet' ? 'active' : ''}`}
        aria-pressed={listType === 'bullet'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => toggleList('bullet')}
      >
        <i className="ob-icon list-ul" />
      </button>

      <button
        className={`ob-toolbar-item ${listType === 'number' ? 'active' : ''}`}
        aria-pressed={listType === 'number'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => toggleList('number')}
      >
        <i className="ob-icon list-ol" />
      </button>
    </>
  );
}
