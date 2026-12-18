import type { DOMExportOutput, LexicalEditor, LexicalNode } from 'lexical';

export function exportResponsiveTable(editor: LexicalEditor, node: LexicalNode): DOMExportOutput {
  const output = node.exportDOM(editor);
  return {
    ...output,
    after(element) {
      // Lexical finishes the colgroup, merged cells and tbody in its own callback.
      const table = output.after ? output.after.call(node, element) : element;
      if (!(table instanceof HTMLTableElement)) return table;
      table.className = 'table table-bordered';
      const group = table.querySelector(':scope > colgroup');
      if (group && !group.querySelector('col[style], col[width]')) group.remove();
      for (const row of Array.from(table.rows)) {
        row.removeAttribute('class');
        for (const cell of Array.from(row.cells)) {
          cell.removeAttribute('class');
          for (const property of ['border', 'text-align', 'background-color']) {
            cell.style.removeProperty(property);
          }
          if (cell.style.verticalAlign === 'top') cell.style.removeProperty('vertical-align');
          // Lexical exports a default pixel width even for an auto-sized cell.
          // Explicit resizing is stored in the colgroup.
          cell.style.removeProperty('width');
          if (!cell.getAttribute('style')?.trim()) cell.removeAttribute('style');
        }
      }
      // Lexical replaces the original export element with the returned node.
      const wrapper = document.createElement('div');
      wrapper.className = 'table-responsive';
      wrapper.append(table === element ? table.cloneNode(true) : table);
      return wrapper;
    },
  };
}

export function prepareTables(body: HTMLElement) {
  const tables = body.querySelectorAll('table');
  if (!tables.length) return false;
  for (const wrapper of body.querySelectorAll('div.table-responsive, div[class*="WordSection"]')) {
    if (wrapper.querySelector('table')) wrapper.replaceWith(...wrapper.childNodes);
  }
  for (const table of tables) {
    if (!table.matches('[class*="Mso"], [style*="mso-"]') && !table.querySelector('[class*="Mso"], [style*="mso-"]')) continue;
    // Word's print dimensions and spacer markup should not dictate the web layout.
    for (const part of [table, ...table.querySelectorAll('colgroup, col, tr, th, td')]) {
      part.removeAttribute('style');
      part.removeAttribute('width');
      part.removeAttribute('height');
      part.removeAttribute('nowrap');
    }
    for (const spacer of table.getElementsByTagName('o:p')) {
      if (!spacer.textContent?.trim()) spacer.textContent = '';
    }
  }
  return true;
}
