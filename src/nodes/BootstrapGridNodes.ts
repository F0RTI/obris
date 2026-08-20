import {
  $applyNodeReplacement,
  $createParagraphNode,
  DOMConversionMap,
  DOMExportOutput,
  EditorConfig,
  ElementNode,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  ParagraphNode,
  RangeSelection,
  SerializedElementNode,
  Spread,
} from 'lexical';

export const BREAKPOINTS = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl'] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
export type ColumnWidths = Partial<Record<Breakpoint, number>>;

const BREAKPOINT_CLASS = /(?:^|\s)col(?:-(sm|md|lg|xl|xxl))?-(?:[1-9]|1[0-2])(?=\s|$)/g;

function getWidths(element: HTMLElement): ColumnWidths {
  const widths: ColumnWidths = {};
  const classes = element.className;
  for (const match of classes.matchAll(BREAKPOINT_CLASS)) {
    const value = Number(match[0].match(/-(\d+)$/)?.[1]);
    if (value) widths[(match[1] ?? 'xs') as Breakpoint] = value;
  }
  return widths;
}

function getGutter(element: HTMLElement): number {
  const gutter = element.className.match(/(?:^|\s)g-([0-5])(?=\s|$)/)?.[1];
  return gutter ? Number(gutter) : 0;
}

function columnClassName(widths: ColumnWidths): string {
  const classes = BREAKPOINTS.flatMap((breakpoint) => {
    const width = widths[breakpoint];
    if (!width) return [];
    return [breakpoint === 'xs' ? `col-${width}` : `col-${breakpoint}-${width}`];
  });
  return ['col', ...classes, 'ob-grid-column'].join(' ');
}

export type SerializedBootstrapRowNode = Spread<{ type: 'bootstrap-row'; version: 1; gutter: number }, SerializedElementNode>;
export type SerializedBootstrapColumnNode = Spread<{ type: 'bootstrap-column'; version: 1; widths: ColumnWidths }, SerializedElementNode>;

export class BootstrapRowNode extends ElementNode {
  __gutter: number;

  static getType() {
    return 'bootstrap-row';
  }
  static clone(node: BootstrapRowNode) {
    return new BootstrapRowNode(node.__gutter, node.__key);
  }
  constructor(gutter = 0, key?: NodeKey) {
    super(key);
    this.__gutter = gutter;
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    const gutterClass = this.__gutter ? ` g-${this.__gutter}` : '';
    element.className = `row${gutterClass} ob-grid-row`;

    const handle = document.createElement('div');
    handle.className = 'ob-grid-row-handle';
    handle.setAttribute('contenteditable', 'false');
    handle.setAttribute('aria-label', 'Select grid');
    element.appendChild(handle);

    return element;
  }
  updateDOM(prevNode: BootstrapRowNode, dom: HTMLElement): boolean {
    if (prevNode.__gutter !== this.__gutter) {
      const gutterClass = this.__gutter ? ` g-${this.__gutter}` : '';
      dom.className = `row${gutterClass} ob-grid-row`;
    }
    return false;
  }
  getGutter() {
    return this.getLatest().__gutter;
  }
  setGutter(gutter: number) {
    this.getWritable().__gutter = Math.max(0, Math.min(5, gutter));
  }
  static importDOM(): DOMConversionMap | null {
    return {
      div: () => ({
        conversion: (element: HTMLElement) => (element.classList.contains('row') ? { node: $createBootstrapRowNode(getGutter(element)) } : null),
        priority: 3,
      }),
    };
  }
  exportDOM(_editor: LexicalEditor): DOMExportOutput {
    const element = document.createElement('div');
    const gutterClass = this.__gutter ? ` g-${this.__gutter}` : '';
    element.className = `row${gutterClass}`;
    return { element };
  }
  static importJSON(serializedNode: SerializedBootstrapRowNode) {
    return $createBootstrapRowNode(serializedNode.gutter).updateFromJSON(serializedNode);
  }
  exportJSON(): SerializedBootstrapRowNode {
    return { ...super.exportJSON(), type: 'bootstrap-row', version: 1, gutter: this.__gutter };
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
}

export class BootstrapColumnNode extends ElementNode {
  __widths: ColumnWidths;

  static getType() {
    return 'bootstrap-column';
  }
  static clone(node: BootstrapColumnNode) {
    return new BootstrapColumnNode(node.__widths, node.__key);
  }
  constructor(widths: ColumnWidths = {}, key?: NodeKey) {
    super(key);
    this.__widths = widths;
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.className = columnClassName(this.__widths);
    const handle = document.createElement('div');
    handle.className = 'ob-grid-column-drag-handle';
    handle.setAttribute('contenteditable', 'false');
    handle.setAttribute('draggable', 'true');
    handle.setAttribute('aria-label', 'Move column');
    element.appendChild(handle);
    return element;
  }
  updateDOM(prevNode: BootstrapColumnNode, dom: HTMLElement): boolean {
    if (prevNode.__widths !== this.__widths) dom.className = columnClassName(this.__widths);
    return false;
  }
  getWidths() {
    return this.getLatest().__widths;
  }
  setWidth(breakpoint: Breakpoint, width: number | null) {
    const writable = this.getWritable();
    const widths = { ...writable.__widths };
    if (width) widths[breakpoint] = width;
    else delete widths[breakpoint];
    writable.__widths = widths;
  }
  static importDOM(): DOMConversionMap | null {
    return {
      div: () => ({
        conversion: (element: HTMLElement) =>
          element.classList.contains('col') || /(^|\s)col-(?:sm-|md-|lg-|xl-|xxl-)?(?:[1-9]|1[0-2])(?=\s|$)/.test(element.className)
            ? { node: $createBootstrapColumnNode(getWidths(element)) }
            : null,
        priority: 4,
      }),
    };
  }
  exportDOM(_editor: LexicalEditor): DOMExportOutput {
    const element = document.createElement('div');
    element.className = columnClassName(this.__widths).replace(' ob-grid-column', '');
    return { element };
  }
  static importJSON(serializedNode: SerializedBootstrapColumnNode) {
    return $createBootstrapColumnNode(serializedNode.widths).updateFromJSON(serializedNode);
  }
  exportJSON(): SerializedBootstrapColumnNode {
    return { ...super.exportJSON(), type: 'bootstrap-column', version: 1, widths: this.__widths };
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
}

export function $createBootstrapRowNode(gutter = 0) {
  return $applyNodeReplacement(new BootstrapRowNode(gutter));
}
export function $createBootstrapColumnNode(widths: ColumnWidths = {}) {
  return $applyNodeReplacement(new BootstrapColumnNode(widths));
}
export function $isBootstrapRowNode(node: LexicalNode | null | undefined): node is BootstrapRowNode {
  return node instanceof BootstrapRowNode;
}
export function $isBootstrapColumnNode(node: LexicalNode | null | undefined): node is BootstrapColumnNode {
  return node instanceof BootstrapColumnNode;
}
