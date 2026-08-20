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

export type SerializedSmallNode = Spread<
  {
    type: 'small';
    version: 1;
  },
  SerializedElementNode
>;

export default class SmallNode extends ElementNode {
  static getType(): string {
    return 'small';
  }

  static clone(node: SmallNode): SmallNode {
    return new SmallNode(node.__key);
  }

  constructor(key?: NodeKey) {
    super(key);
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('small');
    element.className = 'editor-small';
    return element;
  }

  updateDOM(): false {
    return false;
  }

  static importDOM(): DOMConversionMap | null {
    return {
      small: () => ({
        conversion: () => ({ node: new SmallNode() }),
        priority: 2,
      }),
    };
  }

  exportDOM(_editor: LexicalEditor): DOMExportOutput {
    const element = document.createElement('small');
    return { element };
  }

  static importJSON(_serializedNode: SerializedSmallNode): SmallNode {
    return $createSmallNode();
  }

  exportJSON(): SerializedSmallNode {
    return {
      ...super.exportJSON(),
      type: 'small',
      version: 1,
    };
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

export function $createSmallNode(): SmallNode {
  return $applyNodeReplacement(new SmallNode());
}

export function $isSmallNode(node: LexicalNode | null | undefined): node is SmallNode {
  return node instanceof SmallNode;
}
