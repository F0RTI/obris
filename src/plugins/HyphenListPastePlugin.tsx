import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $generateNodesFromDOM } from '@lexical/html';
import { $createListItemNode, $createListNode } from '@lexical/list';
import { useEffect } from 'react';
import { $createParagraphNode, $createTextNode, $getSelection, $isDecoratorNode, $isElementNode, $isRangeSelection, COMMAND_PRIORITY_HIGH, PASTE_COMMAND } from 'lexical';
import type { LexicalNode } from 'lexical';

// A backslash is accepted because some Word/Markdown pipelines escape a dash as `\-`.
const HYPHEN_LIST_ITEM = /^[^\S\r\n]*(?:\\?[-\u2013\u2014])\s+(.+?)\s*$/;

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

function normalizeTopLevelNodes(nodes: LexicalNode[]): LexicalNode[] {
  return nodes.flatMap((node) => {
    if ($isElementNode(node) || $isDecoratorNode(node)) {
      return [node];
    }

    return [$createParagraphNode().append(node)];
  });
}

/** Removes only the dash used as a list marker, retaining the element and its inline formatting. */
function removeHyphenMarker(element: Element): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let textNode: Text | null;

  while ((textNode = walker.nextNode() as Text | null) !== null) {
    const match = textNode.data.match(/^[^\S\r\n]*(?:\\?[-\u2013\u2014])\s+/);
    if (match !== null) {
      textNode.data = textNode.data.slice(match[0].length);
      return;
    }

    if (textNode.data.trim() !== '') {
      return;
    }
  }
}

/** Turns consecutive dash-prefixed Word paragraphs into a semantic HTML list without flattening their content. */
function convertHyphenParagraphsToLists(body: HTMLElement): void {
  const blocks = Array.from(body.children);

  for (let index = 0; index < blocks.length;) {
    const block = blocks[index];
    const isListItem = block.matches('p, div') && HYPHEN_LIST_ITEM.test(block.textContent ?? '');
    if (!isListItem) {
      index += 1;
      continue;
    }

    const list = document.createElement('ul');
    block.before(list);

    while (index < blocks.length) {
      const itemBlock = blocks[index];
      if (!itemBlock.matches('p, div') || !HYPHEN_LIST_ITEM.test(itemBlock.textContent ?? '')) {
        break;
      }

      const item = document.createElement('li');
      removeHyphenMarker(itemBlock);
      item.append(...Array.from(itemBlock.childNodes));
      list.append(item);
      itemBlock.remove();
      index += 1;
    }
  }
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

        const html = event.clipboardData?.getData('text/html') ?? '';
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

          if (html.trim() !== '') {
            const dom = new DOMParser().parseFromString(html, 'text/html');
            convertHyphenParagraphsToLists(dom.body);
            selection.insertNodes(normalizeTopLevelNodes($generateNodesFromDOM(editor, dom.body)));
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
