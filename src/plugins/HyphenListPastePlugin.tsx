import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createListItemNode, $createListNode } from '@lexical/list';
import { useEffect } from 'react';
import { $createParagraphNode, $createTextNode, $getSelection, $isRangeSelection, COMMAND_PRIORITY_HIGH, PASTE_COMMAND } from 'lexical';
import type { LexicalNode } from 'lexical';

const HYPHEN_LIST_ITEM = /^[\t ]*[-\u2013\u2014]\s+(.+?)\s*$/;

function hasHyphenListItems(text: string): boolean {
  return text.split(/\r\n?|\n/).some((line) => HYPHEN_LIST_ITEM.test(line));
}

function createNodesWithHyphenLists(text: string): LexicalNode[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const nodes: LexicalNode[] = [];
  let list = $createListNode('bullet');

  const appendList = () => {
    if (list.getChildrenSize() > 0) {
      nodes.push(list);
      list = $createListNode('bullet');
    }
  };

  for (const line of lines) {
    const item = line.match(HYPHEN_LIST_ITEM)?.[1];
    if (item !== undefined) {
      list.append($createListItemNode().append($createTextNode(item)));
      continue;
    }

    appendList();
    nodes.push($createParagraphNode().append($createTextNode(line)));
  }

  appendList();
  return nodes;
}

/** Converts plain-text Word lists written with a dash into native unordered lists. */
export default function HyphenListPastePlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      PASTE_COMMAND,
      (event) => {
        if (!(event instanceof ClipboardEvent)) {
          return false;
        }

        const text = event.clipboardData?.getData('text/plain') ?? '';
        if (!hasHyphenListItems(text)) {
          return false;
        }

        event.preventDefault();
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return;
          }

          selection.insertNodes(createNodesWithHyphenLists(text));
        });

        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );
  }, [editor]);

  return null;
}
