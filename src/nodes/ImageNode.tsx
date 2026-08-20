import { $createParagraphNode, DecoratorNode, type DOMExportOutput, type NodeKey, type ParagraphNode, type RangeSelection } from 'lexical';
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection';
import type { DragEvent, JSX } from 'react';

type ImageAttrs = Record<string, string>;

type SerializedImageNode = {
  type: 'image';
  version: 1;
  attrs: ImageAttrs;
  caption?: string;
};

function applyImageAttributes(element: HTMLElement, attrs: ImageAttrs): void {
  for (const [key, value] of Object.entries(attrs)) {
    const nextValue = value.trim();

    if (nextValue === '') {
      continue;
    }

    if (key === 'width' || key === 'height') {
      if (/^\d+$/.test(nextValue)) {
        element.setAttribute(key, nextValue);
      } else {
        element.style[key] = nextValue;
      }
      continue;
    }

    element.setAttribute(key, nextValue);
  }
}

function getImagePreviewStyle(attrs: ImageAttrs): JSX.IntrinsicElements['img']['style'] {
  return {
    maxWidth: '100%',
    ...(attrs.width ? { width: attrs.width } : {}),
    ...(attrs.height ? { height: attrs.height } : { height: 'auto' }),
  };
}

function ImageComponent({ attrs, caption, nodeKey }: { attrs: ImageAttrs; caption: string; nodeKey: NodeKey }): JSX.Element {
  const [isSelected] = useLexicalNodeSelection(nodeKey);
  const imageClassName = `editor-image ${isSelected ? 'editor-image-selected' : ''}`.trim();
  const imageProps = {
    ...attrs,
    className: imageClassName,
    draggable: true,
    onDragStart: (event: DragEvent) => {
      const dataTransfer = event.dataTransfer;

      if (dataTransfer) {
        dataTransfer.setData('application/x-lexical-drag-block', nodeKey);
        dataTransfer.setData('text/plain', '');
        dataTransfer.effectAllowed = 'move';
      }
    },
    style: getImagePreviewStyle(attrs),
  };

  if (!caption) {
    return <img {...imageProps} />;
  }

  return (
    <figure className={`editor-image-figure ${isSelected ? 'editor-image-figure-selected' : ''}`.trim()}>
      <img {...imageProps} />
      <figcaption className="editor-image-caption">{caption}</figcaption>
    </figure>
  );
}

export default class ImageNode extends DecoratorNode<JSX.Element> {
  __attrs: ImageAttrs;
  __caption: string;

  static getType(): string {
    return 'image';
  }

  static clone(node: ImageNode): ImageNode {
    return new ImageNode({ ...node.__attrs }, node.__caption, node.__key);
  }

  static importJSON(serializedNode: SerializedImageNode): ImageNode {
    return new ImageNode(serializedNode.attrs, serializedNode.caption ?? '');
  }

  constructor(attrs: ImageAttrs, caption = '', key?: NodeKey) {
    super(key);
    this.__attrs = attrs;
    this.__caption = caption;
  }

  isInline(): boolean {
    return false;
  }

  getAttrs(): ImageAttrs {
    return this.getLatest().__attrs;
  }

  getCaption(): string {
    return this.getLatest().__caption;
  }

  setAttrs(attrs: ImageAttrs): void {
    const writable = this.getWritable();
    writable.__attrs = attrs;
  }

  setCaption(caption: string): void {
    const writable = this.getWritable();
    writable.__caption = caption;
  }

  exportJSON(): SerializedImageNode {
    return {
      type: 'image',
      version: 1,
      attrs: this.__attrs,
      ...(this.__caption ? { caption: this.__caption } : {}),
    };
  }

  createDOM(): HTMLElement {
    return document.createElement('div');
  }

  updateDOM(): false {
    return false;
  }

  insertNewAfter(_selection: RangeSelection, restoreSelection = true): ParagraphNode {
    const paragraph = $createParagraphNode();
    this.insertAfter(paragraph, restoreSelection);
    return paragraph;
  }

  collapseAtStart(): true {
    const paragraph = $createParagraphNode();
    this.replace(paragraph);
    return true;
  }

  exportDOM(): DOMExportOutput {
    const img = document.createElement('img');
    applyImageAttributes(img, this.__attrs);

    if (!this.__caption.trim()) {
      return { element: img };
    }

    const figure = document.createElement('figure');
    const figcaption = document.createElement('figcaption');
    figcaption.textContent = this.__caption;

    figure.append(img, figcaption);
    return { element: figure };
  }

  decorate(): JSX.Element {
    const attrs = this.__attrs;
    const caption = this.__caption.trim();
    return <ImageComponent attrs={attrs} caption={caption} nodeKey={this.__key} />;
  }
}
