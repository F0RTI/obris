import { $createParagraphNode, $getNodeByKey, $getSelection, $isNodeSelection, DecoratorNode, type DOMExportOutput, type NodeKey, type ParagraphNode, type RangeSelection } from 'lexical';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalNodeSelection } from '@lexical/react/useLexicalNodeSelection';
import { useRef, useState, type JSX, type PointerEvent } from 'react';

type ImageAttrs = Record<string, string>;

export function $getSelectedImage() {
  const selection = $getSelection();
  if (!$isNodeSelection(selection)) return null;
  const nodes = selection.getNodes();
  return nodes.length === 1 && nodes[0] instanceof ImageNode ? nodes[0] : null;
}

function imageMargins(attrs: ImageAttrs) {
  const align = attrs['data-image-align'];
  return {
    marginLeft: align === 'center' || align === 'right' ? 'auto' : '0',
    marginRight: align === 'right' ? '0' : 'auto',
  };
}

type SerializedImageNode = {
  type: 'image';
  version: 1;
  attrs: ImageAttrs;
  caption?: string;
  keepRatio?: boolean;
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

function imageDimension(value: string | undefined) {
  return value && /^\d+$/.test(value) ? Number(value) : value || 'auto';
}

function getImagePreviewStyle(attrs: ImageAttrs): JSX.IntrinsicElements['img']['style'] {
  return {
    maxWidth: '100%',
    width: imageDimension(attrs.width),
    height: imageDimension(attrs.height),
  };
}

const directions = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'] as const;
type ResizeDirection = (typeof directions)[number];

function ImageComponent({
  attrs,
  caption,
  nodeKey,
  keepRatio,
}: {
  attrs: ImageAttrs;
  caption: string;
  nodeKey: NodeKey;
  keepRatio: boolean;
}): JSX.Element {
  const [isSelected] = useLexicalNodeSelection(nodeKey);
  const [editor] = useLexicalComposerContext();
  const drag = useRef<{ x: number; y: number; width: number; height: number; direction: ResizeDirection; limit: number } | null>(null);
  const [preview, setPreview] = useState<{ width: number; height: number } | null>(null);

  const startResize = (event: PointerEvent<HTMLSpanElement>, direction: ResizeDirection) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const block = editor.getElementByKey(nodeKey);
    const root = editor.getRootElement();
    const image = block?.querySelector('img');
    if (!block || !root || !image) return;
    const rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const container = block.parentElement ?? root;
    const style = getComputedStyle(container);
    const available = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const rootStyle = getComputedStyle(root);
    const pageWidth = root.clientWidth - parseFloat(rootStyle.paddingLeft) - parseFloat(rootStyle.paddingRight);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
      direction,
      limit: Math.floor(Math.min(available, pageWidth)),
    };
  };

  const resize = (event: PointerEvent<HTMLSpanElement>, commit: boolean) => {
    const start = drag.current;
    if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = start.direction === 'n' || start.direction === 's' ? 0 : (event.clientX - start.x) * (start.direction.endsWith('w') ? -1 : 1);
    const dy = start.direction === 'e' || start.direction === 'w' ? 0 : (event.clientY - start.y) * (start.direction.startsWith('n') ? -1 : 1);
    const ratio = start.width / start.height;
    const delta = keepRatio && Math.abs(dy) > Math.abs(dx) ? dy * ratio : dx;
    const width = Math.min(start.limit, Math.max(16, Math.round(start.width + delta)));
    const height = keepRatio ? Math.max(1, Math.round(width / ratio)) : Math.max(16, Math.round(start.height + dy));
    if (!commit) {
      setPreview({ width, height });
      return;
    }
    drag.current = null;
    setPreview(null);
    if ((!dx && !dy) || width <= 0 || (width === Math.round(start.width) && height === Math.round(start.height))) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (!(node instanceof ImageNode)) return;
      const next = { ...node.getAttrs(), width: String(width) } as ImageAttrs;
      if (!keepRatio || (next.height && next.height !== 'auto')) next.height = String(height);
      node.setAttrs(next);
    });
  };
  const imageClassName = `editor-image ${isSelected ? 'editor-image-selected' : ''}`.trim();
  const imageProps = {
    ...attrs,
    className: imageClassName,
    draggable: true,
    style: getImagePreviewStyle(attrs),
  };

  const relativeWidth = !preview && attrs.width?.endsWith('%') ? 'var(--image-inner-width, var(--image-width))' : undefined;
  const frame = (
    <div className={relativeWidth ? 'editor-image-frame is-relative' : 'editor-image-frame'} style={{ ...(!caption && imageMargins(attrs)), width: relativeWidth && (caption ? '100%' : relativeWidth) }}>
      <img {...imageProps} style={{ ...imageProps.style, ...(relativeWidth && { width: '100%' }), ...preview }} />
      {isSelected &&
        directions.map((direction) => (
          <span
            key={direction}
            data-direction={direction}
            className={direction.length === 1 ? 'editor-image-edge' : 'editor-image-resize'}
            title="Змінити розмір"
            onPointerDown={(event) => startResize(event, direction)}
            onPointerMove={(event) => resize(event, false)}
            onPointerUp={(event) => resize(event, true)}
            onLostPointerCapture={() => {
              drag.current = null;
              setPreview(null);
            }}
            onClick={(event) => event.stopPropagation()}
          />
        ))}
    </div>
  );
  if (!caption) return frame;
  return (
    <figure className="editor-image-figure" style={{ ...imageMargins(attrs), width: relativeWidth }}>
      {frame}
      <figcaption className="editor-image-caption">{caption}</figcaption>
    </figure>
  );
}

export default class ImageNode extends DecoratorNode<JSX.Element> {
  __attrs: ImageAttrs;
  __caption: string;
  __keepRatio: boolean;

  static getType(): string {
    return 'image';
  }

  static clone(node: ImageNode): ImageNode {
    return new ImageNode({ ...node.__attrs }, node.__caption, node.__key, node.__keepRatio);
  }

  static importJSON(serializedNode: SerializedImageNode): ImageNode {
    return new ImageNode(serializedNode.attrs, serializedNode.caption ?? '', undefined, serializedNode.keepRatio);
  }

  constructor(attrs: ImageAttrs, caption = '', key?: NodeKey, keepRatio = true) {
    super(key);
    this.__attrs = attrs;
    this.__caption = caption;
    this.__keepRatio = keepRatio;
  }

  getKeepRatio(): boolean {
    return this.getLatest().__keepRatio;
  }

  setKeepRatio(value: boolean): void {
    this.getWritable().__keepRatio = value;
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
      keepRatio: this.__keepRatio,
      ...(this.__caption ? { caption: this.__caption } : {}),
    };
  }

  createDOM(): HTMLElement {
    const block = document.createElement('div');
    block.className = 'editor-image-block';
    block.style.setProperty('--image-width', this.__attrs.width ?? '');
    return block;
  }

  updateDOM(previous: ImageNode, block: HTMLElement): false {
    if (previous.__attrs.width !== this.__attrs.width) block.style.setProperty('--image-width', this.__attrs.width ?? '');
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
      if (this.__attrs['data-image-align']) Object.assign(img.style, {display: 'block', maxWidth: '100%', ...imageMargins(this.__attrs)});
      return { element: img };
    }

    const figure = document.createElement('figure');
    if (this.__attrs['data-image-align']) {
      const width = this.__attrs.width;
      Object.assign(figure.style, {width: width?.endsWith('%') ? width : 'fit-content', maxWidth: '100%', ...imageMargins(this.__attrs)});
      Object.assign(img.style, {display: 'block', maxWidth: '100%', margin: '0'});
      if (width?.endsWith('%')) img.style.width = '100%';
    }
    const figcaption = document.createElement('figcaption');
    figcaption.textContent = this.__caption;

    figure.append(img, figcaption);
    return { element: figure };
  }

  decorate(): JSX.Element {
    const attrs = this.__attrs;
    const caption = this.__caption.trim();
    return <ImageComponent attrs={attrs} caption={caption} nodeKey={this.__key} keepRatio={this.__keepRatio} />;
  }
}
