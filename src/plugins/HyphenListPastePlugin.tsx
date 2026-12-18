import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $generateNodesFromDOM } from '@lexical/html';
import { $createListItemNode, $createListNode } from '@lexical/list';
import { useEffect } from 'react';
import { $createParagraphNode, $createTextNode, $getSelection, $isDecoratorNode, $isElementNode, $isRangeSelection, COMMAND_PRIORITY_HIGH, PASTE_COMMAND } from 'lexical';
import type { LexicalNode } from 'lexical';
import { prepareTables } from '../tableHtml';

// A backslash is accepted because some Word/Markdown pipelines escape a dash as `\-`.
const HYPHEN_LIST_ITEM = /^[^\S\r\n]*(?:\\?[-\u2013\u2014])\s+(\S.*?)\s*$/;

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

type WordListInfo = { type: 'ol' | 'ul'; level: number; marker: Element | null };

function getWordListInfo(element: Element): WordListInfo | null {
  const style = element.getAttribute('style') ?? '';
  const className = element.getAttribute('class') ?? '';
  if (!/mso-list\s*:/i.test(style) && !/\bMsoListParagraph/i.test(className)) return null;

  const marker = Array.from(element.querySelectorAll('span')).find((span) =>
    /mso-list\s*:\s*ignore/i.test(span.getAttribute('style') ?? ''),
  ) ?? null;
  const markerText = marker?.textContent?.replace(/\u00a0/g, ' ').trim() ?? '';
  const level = Number(style.match(/\blevel\s*(\d+)/i)?.[1] ?? 1);
  const type = /^(?:\d+|[a-z]+)[.)]/i.test(markerText) ? 'ol' : 'ul';

  return { type, level: Math.max(1, level), marker };
}

/** Converts Word's list paragraphs into semantic HTML lists before Lexical imports them. */
function convertWordListParagraphs(body: HTMLElement): void {
  const blocks = Array.from(body.children);

  for (let index = 0; index < blocks.length;) {
    const first = blocks[index];
    const parent = first.parentNode;
    if (!getWordListInfo(first) || !parent) {
      index += 1;
      continue;
    }

    const fragment = document.createDocumentFragment();
    const stack: { list: HTMLOListElement | HTMLUListElement; lastItem: HTMLLIElement; type: 'ol' | 'ul' }[] = [];

    while (index < blocks.length) {
      const block = blocks[index];
      const info = getWordListInfo(block);
      if (!info) break;

      const level = Math.min(info.level, stack.length + 1);
      let entry = stack[level - 1];
      if (!entry || entry.type !== info.type) {
        stack.length = level - 1;
        const list = document.createElement(info.type);
        const parent = level === 1 ? fragment : stack[level - 2].lastItem;
        parent.append(list);
        entry = { list, lastItem: document.createElement('li'), type: info.type };
        stack.push(entry);
      } else {
        stack.length = level;
      }

      const item = document.createElement('li');
      info.marker?.remove();
      item.append(...Array.from(block.childNodes));
      entry.list.append(item);
      entry.lastItem = item;
      block.remove();
      index += 1;
    }

    parent.insertBefore(fragment, blocks[index] ?? null);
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

function removeBlankListItems(body: HTMLElement): boolean {
  let changed = false;
  for (const item of Array.from(body.querySelectorAll('ul > li, ol > li')).reverse()) {
    if (item.textContent?.trim() || item.querySelector('img, svg, video, audio, iframe, table, ul, ol, input, hr')) {
      continue;
    }
    const list = item.parentElement;
    item.remove();
    if (list && !list.children.length && !list.textContent?.trim()) list.remove();
    changed = true;
  }
  return changed;
}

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
        const dom = html.trim() !== '' ? new DOMParser().parseFromString(html, 'text/html') : null;
        const hasTables = dom && prepareTables(dom.body);
        if (hasTables && !$isRangeSelection($getSelection())) return false;
        const hasWordLists = dom && Array.from(dom.body.children).some((block) => getWordListInfo(block) !== null);
        const convertLists = hasWordLists || hasHyphenListItems(text);
        if (dom && convertLists) {
          convertWordListParagraphs(dom.body);
          convertHyphenParagraphsToLists(dom.body);
        }
        const removedBlankItems = dom && removeBlankListItems(dom.body);
        if (!convertLists && !removedBlankItems && !hasTables) {
          return false;
        }

        event.preventDefault();
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return;
          }

          if (dom) {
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
