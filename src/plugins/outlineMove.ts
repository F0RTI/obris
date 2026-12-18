import {
  $createNodeSelection,
  $createParagraphNode,
  $getNodeByKey,
  $isElementNode,
  $isParagraphNode,
  $isRootNode,
  $isTextNode,
  $setSelection,
  type LexicalNode,
} from 'lexical';
import { $isTableCellNode, $isTableNode, $isTableRowNode } from '@lexical/table';
import { BootstrapColumnNode, BootstrapRowNode } from '../nodes/BootstrapGridNodes';
import DivNode from '../nodes/DivNode';

export type Placement = 'before' | 'inside' | 'after';

function acceptsBlocks(node: LexicalNode | null) {
  return $isRootNode(node) || $isTableCellNode(node) || node instanceof BootstrapColumnNode || node instanceof DivNode;
}

function $canMove(source: LexicalNode, target: LexicalNode, placement: Placement) {
  if (source.is(target) || source.isParentOf(target)) return false;
  const from = source.getParent();
  const to = placement === 'inside' ? target : target.getParent();
  if (!from || !$isElementNode(to)) return false;
  if (source instanceof BootstrapColumnNode) {
    return to instanceof BootstrapRowNode && (from.is(to) || from.getChildrenSize() > 1);
  }
  if ($isTableCellNode(source) || $isTableRowNode(source)) {
    if (!from.is(to)) return false;
    const table = $isTableNode(from) ? from : from.getParent();
    // Moving across a vertical merge would change which rows its cells cover.
    return (
      $isTableNode(table) &&
      table.getChildren().every((row) => $isTableRowNode(row) && row.getChildren().every((cell) => $isTableCellNode(cell) && cell.getRowSpan() === 1))
    );
  }
  if (!acceptsBlocks(from) || !acceptsBlocks(to)) return false;
  if ($isTableNode(source) && ($isTableCellNode(to) || to.getParents().some($isTableCellNode))) return false;
  return true;
}

export function $outlinePlacement(key: string, targetKey: string, fraction: number): Placement | null {
  const source = $getNodeByKey(key);
  const target = $getNodeByKey(targetKey);
  if (!source || !target) return null;
  const side = fraction < 0.5 ? 'before' : 'after';
  const beside = $canMove(source, target, side);
  if ((!beside || (fraction > 0.25 && fraction < 0.75)) && $canMove(source, target, 'inside')) return 'inside';
  return beside ? side : null;
}

export function $moveOutlineItem(key: string, targetKey: string, placement: Placement) {
  const source = $getNodeByKey(key);
  const target = $getNodeByKey(targetKey);
  if (!source || !target || !$canMove(source, target, placement)) return;
  const from = source.getParentOrThrow();
  const block = $isTextNode(source) ? $createParagraphNode().append(source) : source;
  if (placement === 'inside' && $isElementNode(target)) {
    const first = target.getFirstChild();
    if (target.getChildrenSize() === 1 && $isParagraphNode(first) && first.isEmpty()) first.replace(block);
    else target.append(block);
  } else if (placement === 'before') target.insertBefore(block);
  else target.insertAfter(block);
  if (from.isEmpty() && acceptsBlocks(from)) from.append($createParagraphNode());
  const selection = $createNodeSelection();
  selection.add(block.getKey());
  $setSelection(selection);
}
