import {
  $applyNodeReplacement,
  $createParagraphNode,
  DOMConversionMap,
  DOMExportOutput,
  EditorConfig,
  ElementNode,
  ElementFormatType,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  ParagraphNode,
  RangeSelection,
  SerializedElementNode,
  Spread,
  setNodeIndentFromDOM,
} from 'lexical';

const ELEMENT_FORMATS = new Set<ElementFormatType>(['', 'left', 'start', 'center', 'right', 'end', 'justify']);

const getElementFormat = (format: string): ElementFormatType => {
  return ELEMENT_FORMATS.has(format as ElementFormatType) ? (format as ElementFormatType) : '';
};

export type SerializedDivNode = Spread<
  {
    type: 'div';
    version: 1;
    className: string;
  },
  SerializedElementNode
>;

export default class DivNode extends ElementNode {
  __className: string;
  static getType(): string {
    return 'div';
  }

  static clone(node: DivNode): DivNode {
    return new DivNode(node.__className, node.__key);
  }

  constructor(className = '', key?: NodeKey) {
    super(key);
    this.__className = className;
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.className = ['editor-div', this.__className].filter(Boolean).join(' ');
    return element;
  }

  updateDOM(prevNode: DivNode, dom: HTMLElement): false {
    if (prevNode.__className !== this.__className) {
      dom.className = ['editor-div', this.__className].filter(Boolean).join(' ');
    }
    return false;
  }

  getClassName(): string { return this.getLatest().__className; }
  setClassName(className: string): void { this.getWritable().__className = className.trim(); }

  static importDOM(): DOMConversionMap | null {
    return {
      div: () => ({
        conversion: (element: HTMLElement) => {
          const div = $createDivNode(element.className);
          div.setFormat(getElementFormat(element.style.textAlign));
          setNodeIndentFromDOM(element, div);
          return { node: div };
        },
        priority: 0,
      }),
    };
  }

  exportDOM(_editor: LexicalEditor): DOMExportOutput {
    const element = document.createElement('div');
    const format = this.getFormatType();

    if (this.isEmpty()) {
      element.append(document.createElement('br'));
    }

    if (format) {
      element.style.textAlign = format;
    }
    if (this.__className) element.className = this.__className;

    return { element };
  }

  static importJSON(serializedNode: SerializedDivNode): DivNode {
    return $createDivNode(serializedNode.className ?? '').updateFromJSON(serializedNode);
  }

  exportJSON(): SerializedDivNode {
    return {
      ...super.exportJSON(),
      type: 'div',
      version: 1,
      className: this.__className,
    };
  }

  insertNewAfter(_selection: RangeSelection, restoreSelection = true): ParagraphNode {
    const paragraph = $createParagraphNode();
    paragraph.setFormat(this.getFormatType());
    paragraph.setStyle(this.getStyle());
    paragraph.setDirection(this.getDirection());
    this.insertAfter(paragraph, restoreSelection);
    return paragraph;
  }

  collapseAtStart(): true {
    const paragraph = $createParagraphNode();
    this.getChildren().forEach((child) => paragraph.append(child));
    this.replace(paragraph);
    return true;
  }
}

export function $createDivNode(className = ''): DivNode {
  return $applyNodeReplacement(new DivNode(className));
}

export function $isDivNode(node: LexicalNode | null | undefined): node is DivNode {
  return node instanceof DivNode;
}
