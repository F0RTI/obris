/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */

import { useEffect, useState } from 'react';

import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';

import { AutoFocusPlugin } from '@lexical/react/LexicalAutoFocusPlugin';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { TablePlugin } from '@lexical/react/LexicalTablePlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { AutoLinkPlugin } from '@lexical/react/LexicalAutoLinkPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';

import { TableCellNode, TableNode, TableRowNode } from '@lexical/table';
import { LinkNode, AutoLinkNode } from '@lexical/link';
import { HeadingNode } from '@lexical/rich-text';
import { ListNode, ListItemNode } from '@lexical/list';
import { $createMarkNode, MarkNode } from '@lexical/mark';
import { QuoteNode } from '@lexical/rich-text';
import FloatingToolbarPlugin from './plugins/FloatingToolbarPlugin';
import HyphenListPastePlugin from './plugins/HyphenListPastePlugin';

import CodeMirror from '@uiw/react-codemirror';
import { html as htmlLang } from '@codemirror/lang-html';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { $isMarkNode } from '@lexical/mark';

import {
  $isTextNode,
  DOMConversionMap,
  DOMExportOutput,
  DOMExportOutputMap,
  isHTMLElement,
  Klass,
  LexicalEditor,
  LexicalNode,
  ParagraphNode,
  TextNode,
} from 'lexical';

import ExampleTheme from './ExampleTheme';
import ToolbarPlugin from './plugins/ToolbarPlugin';
import TreeViewPlugin from './plugins/TreeViewPlugin';
import { exportResponsiveTable } from './tableHtml';
import BlockDragDropPlugin from './plugins/BlockDragDropPlugin';
import { parseAllowedColor, parseAllowedFontSize } from './styleConfig';
import SmallNode from './nodes/SmallNode';
import DivNode from './nodes/DivNode';
import { BootstrapColumnNode, BootstrapRowNode, $createBootstrapColumnNode, $createBootstrapRowNode } from './nodes/BootstrapGridNodes';
import DocumentEndPlugin from './plugins/DocumentEndPlugin';
import GridPropertiesPlugin from './plugins/GridPropertiesPlugin';
import ColumnDragDropPlugin from './plugins/ColumnDragDropPlugin';
import ImageNode from './nodes/ImageNode';
import i18n from './i18n';
import { useTranslation } from 'react-i18next';

const removeDefaultTextAlign = (element: Element): void => {
  if (!(element instanceof HTMLElement)) {
    return;
  }

  if (element.style.textAlign === 'left') {
    element.style.removeProperty('text-align');
  }

  if (element.getAttribute('style')?.trim() === '') {
    element.removeAttribute('style');
  }
};

const removeStylesExportDOM = (editor: LexicalEditor, target: LexicalNode): DOMExportOutput => {
  const output = target.exportDOM(editor);

  if (output && isHTMLElement(output.element)) {
    const elements = [output.element, ...output.element.querySelectorAll('*')];

    for (const el of elements) {
      // прибираємо класи
      el.removeAttribute('class');
      removeDefaultTextAlign(el);

      // прибираємо value тільки для <ul>
      if (el.tagName === 'LI' && el.parentElement?.tagName === 'UL') {
        el.removeAttribute('value');
      }
    }
  }

  return output;
};

const exportMap: DOMExportOutputMap = new Map<Klass<LexicalNode>, (editor: LexicalEditor, target: LexicalNode) => DOMExportOutput>([
  [ParagraphNode, removeStylesExportDOM],
  [TableNode, exportResponsiveTable],
  [HeadingNode, removeStylesExportDOM],
  [ListNode, removeStylesExportDOM],
  [LinkNode, removeStylesExportDOM],
  [AutoLinkNode, removeStylesExportDOM],
  [
    ListItemNode,
    (editor, target) => {
      const output = target.exportDOM(editor);

      if (output?.element instanceof HTMLElement) {
        output.element.removeAttribute('value');
        output.element.removeAttribute('class');
        removeDefaultTextAlign(output.element);
      }

      return output;
    },
  ],
  [QuoteNode, removeStylesExportDOM],
  [DivNode, (editor, target) => target.exportDOM(editor)],
  [
    TextNode,
    (_editor, target) => {
      const textNode = target as TextNode;

      const text = textNode.getTextContent();
      const format = textNode.getFormat();
      const inlineStyle = getTextInlineStyle(textNode.getStyle());

      let el: HTMLElement | Text = document.createTextNode(text);

      if (inlineStyle) {
        const span = document.createElement('span');
        span.setAttribute('style', inlineStyle);
        span.appendChild(el);
        el = span;
      }

      if (format & 1) {
        const b = document.createElement('b');
        b.appendChild(el);
        el = b;
      }

      if (format & 2) {
        const i = document.createElement('i');
        i.appendChild(el);
        el = i;
      }

      if (textNode.hasFormat('underline')) {
        const u = document.createElement('u');
        u.appendChild(el);
        el = u;
      }

      if (textNode.hasFormat('superscript')) {
        const sup = document.createElement('sup');
        sup.appendChild(el);
        el = sup;
      }

      const parent = target.getParent();

      if ($isMarkNode(parent)) {
        const mark = document.createElement('mark');
        mark.appendChild(el);
        return { element: mark };
      }

      return { element: el };
    },
  ],
]);

const getExtraStyles = (element: HTMLElement): string => {
  let extraStyles = '';
  const fontSize = parseAllowedFontSize(element.style.fontSize);
  const backgroundColor = parseAllowedColor(element.style.backgroundColor);
  const color = parseAllowedColor(element.style.color);

  if (fontSize !== '' && fontSize !== '15px') {
    extraStyles += `font-size: ${fontSize};`;
  }
  if (backgroundColor !== '' && backgroundColor !== 'rgb(255, 255, 255)') {
    extraStyles += `background-color: ${backgroundColor};`;
  }
  if (color !== '' && color !== 'rgb(0, 0, 0)') {
    extraStyles += `color: ${color};`;
  }

  return extraStyles;
};

const getTextInlineStyle = (style: string): string => {
  const probe = document.createElement('span');
  probe.style.cssText = style;
  let inlineStyle = '';

  const color = parseAllowedColor(probe.style.color);
  const backgroundColor = parseAllowedColor(probe.style.backgroundColor);

  if (color !== '' && color !== 'rgb(0, 0, 0)') {
    inlineStyle += `color: ${color};`;
  }

  if (backgroundColor !== '' && backgroundColor !== 'rgb(255, 255, 255)') {
    inlineStyle += `background-color: ${backgroundColor};`;
  }

  return inlineStyle;
};

const getImageAttrs = (image: HTMLImageElement): Record<string, string> => {
  const attrs: Record<string, string> = {};

  for (const attr of image.attributes) {
    attrs[attr.name] = attr.value;
  }

  if (image.style.width) {
    attrs.width = image.style.width;
  }

  if (image.style.height) {
    attrs.height = image.style.height;
  }

  return attrs;
};

const getGridWidths = (element: HTMLElement): Record<string, number> => {
  const widths: Record<string, number> = {};
  const classes = element.className;
  for (const match of classes.matchAll(/(?:^|\s)col(?:-(sm|md|lg|xl|xxl))?-(?:[1-9]|1[0-2])(?=\s|$)/g)) {
    const width = Number(match[0].match(/-(\d+)$/)?.[1]);
    if (width) {
      widths[match[1] ?? 'xs'] = width;
    }
  }
  return widths;
};

const getGridGutter = (element: HTMLElement): number => {
  const gutter = element.className.match(/(?:^|\s)g-([0-5])(?=\s|$)/)?.[1];
  return gutter ? Number(gutter) : 0;
};

const constructImportMap = (): DOMConversionMap => {
  const importMap: DOMConversionMap = {};

  for (const [tag, fn] of Object.entries(TextNode.importDOM() || {})) {
    importMap[tag] = (importNode) => {
      const importer = fn(importNode);
      if (!importer) {
        return null;
      }

      return {
        ...importer,
        conversion: (element) => {
          const output = importer.conversion(element);
          if (output === null || output.forChild === undefined || output.after !== undefined || output.node !== null) {
            return output;
          }

          const extraStyles = getExtraStyles(element);
          if (!extraStyles) {
            return output;
          }

          const { forChild } = output;
          return {
            ...output,
            forChild: (child, parent) => {
              const textNode = forChild(child, parent);
              if ($isTextNode(textNode)) {
                textNode.setStyle(textNode.getStyle() + extraStyles);
              }
              return textNode;
            },
          };
        },
      };
    };
  }

  const importParagraph = ParagraphNode.importDOM()?.p;
  importMap.p = (element) => {
    const onlyFigure = element.children.length === 1 && element.children[0].tagName === 'FIGURE';
    if (!onlyFigure && importParagraph && element.parentElement?.matches('.col, [class^="col-"], [class*=" col-"]')) {
      return importParagraph(element);
    }
    return {
      conversion: () => (onlyFigure ? { node: null } : null),
      priority: 1,
    };
  };

  importMap.mark = () => ({
    conversion: () => ({
      node: $createMarkNode(['html-mark']),
    }),
    priority: 1,
  });

  importMap.img = () => ({
    conversion: (node: HTMLElement) => {
      if (node.parentElement?.tagName === 'FIGURE') {
        return null;
      }

      const attrs = getImageAttrs(node as HTMLImageElement);

      if (!attrs.src) return null;

      return {
        node: new ImageNode(attrs),
      };
    },
    priority: 1,
  });

  importMap.figure = () => ({
    conversion: (node: HTMLElement) => {
      const image = node.querySelector(':scope > img');

      if (!(image instanceof HTMLImageElement) || !image.getAttribute('src')) {
        return null;
      }

      const attrs = getImageAttrs(image);
      if (attrs['data-image-align'] && node.style.width.endsWith('%')) attrs.width = node.style.width;

      const figcaption = node.querySelector(':scope > figcaption');
      const caption = figcaption?.textContent?.trim() ?? '';

      return {
        node: new ImageNode(attrs, caption),
      };
    },
    priority: 2,
  });

  importMap.div = () => ({
    conversion: (node: HTMLElement) => {
      if (node.classList.contains('row')) {
        return { node: $createBootstrapRowNode(getGridGutter(node)) };
      }

      if (node.classList.contains('col') || /(^|\s)col-(?:sm-|md-|lg-|xl-|xxl-)?(?:[1-9]|1[0-2])(?=\s|$)/.test(node.className)) {
        return { node: $createBootstrapColumnNode(getGridWidths(node)) };
      }

      return null;
    },
    priority: 4,
  });

  return importMap;
};

const editorConfig = {
  html: {
    export: exportMap,
    import: constructImportMap(),
  },
  namespace: 'React.js Demo',
  nodes: [
    ParagraphNode,
    TextNode,
    ImageNode,
    TableNode,
    TableCellNode,
    TableRowNode,
    LinkNode,
    AutoLinkNode,
    HeadingNode,
    ListNode,
    ListItemNode,
    MarkNode,
    QuoteNode,
    SmallNode,
    DivNode,
    BootstrapRowNode,
    BootstrapColumnNode,
  ],
  onError(error: Error) {
    throw error;
  },
  theme: ExampleTheme,
};

type AppProps = {
  locale?: 'en' | 'uk';
};

export default function App({ locale = 'uk' }: AppProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'editor' | 'html'>('editor');
  const [html, setHtml] = useState('');

  useEffect(() => {
    void i18n.changeLanguage(locale);
  }, [locale]);

  return (
    <LexicalComposer initialConfig={editorConfig}>
      <div className="ob-container" data-mode={mode}>
        <ToolbarPlugin mode={mode} setMode={setMode} html={html} setHtml={setHtml} />

        <div className="ob-inner">
          {mode === 'editor' ? (
            <>
              <div className="ob-document-page">
                <RichTextPlugin
                  contentEditable={<ContentEditable className="ob-input" />}
                  aria-placeholder={t('app.placeholder')}
                  placeholder={<div className="editor-placeholder">{t('app.placeholder')}</div>}
                  ErrorBoundary={LexicalErrorBoundary}
                />
              </div>
              <TablePlugin hasHorizontalScroll hasCellMerge hasCellBackgroundColor={false} />
              <HistoryPlugin />
              <FloatingToolbarPlugin />
              <BlockDragDropPlugin />
              <ColumnDragDropPlugin />
              <DocumentEndPlugin />
              <GridPropertiesPlugin />
              <AutoFocusPlugin />
              <TreeViewPlugin />
              <ListPlugin />
              <HyphenListPastePlugin />
              <LinkPlugin />
              <AutoLinkPlugin
                matchers={[
                  (text) => {
                    const urlRegex = /(https?:\/\/[^\s]+)/;
                    const match = text.match(urlRegex);

                    if (match && match.index !== undefined) {
                      return {
                        index: match.index,
                        length: match[0].length,
                        text: match[0],
                        url: match[0],
                      };
                    }

                    return null;
                  },
                ]}
              />
            </>
          ) : (
            <>
              <CodeMirror
                value={html}
                className="ob-code-editor"
                height="100%"
                autoFocus
                extensions={[htmlLang(), EditorView.lineWrapping, keymap.of(defaultKeymap)]}
                onChange={(value) => setHtml(value)}
              />
            </>
          )}
        </div>
      </div>
    </LexicalComposer>
  );
}
