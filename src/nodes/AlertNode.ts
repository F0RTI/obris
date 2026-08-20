import { ElementNode } from 'lexical';
import type { DOMConversionMap } from 'lexical';

export default class AlertNode extends ElementNode {
  static getType(): string {
    return 'alert';
  }

  static clone(node: AlertNode): AlertNode {
    return new AlertNode(node.__key);
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'alert';
    return div;
  }

  updateDOM(): boolean {
    return false;
  }

  static importDOM(): DOMConversionMap<any> {
    return {
      div: (node: HTMLElement) => {
        if (node.classList.contains('alert')) {
          return {
            conversion: () => ({ node: new AlertNode() }),
            priority: 1,
          };
        }
        return null;
      },
    };
  }

  exportDOM() {
    const element = document.createElement('div');
    element.className = 'alert';
    return { element };
  }
}
