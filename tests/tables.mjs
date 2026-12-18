// Run from the repository root with Microsoft Edge installed:
// npm install --prefix tests --no-save playwright-core
// node tests/tables.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
const server = await createServer({ server: { host: '127.0.0.1', port: 5298 } });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1450, height: 850 } });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(server.resolvedUrls.local[0]);
  const input = p.locator('.ob-input');
  await input.click({ position: { x: 40, y: 40 } });
  p.setDefaultTimeout(12000);
  // Simulate Word's HTML clipboard data without touching the system clipboard.
  await input.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData(
      'text/html',
      '<div class="WordSection1"><p>Before</p><table class="MsoTableGrid" style="width:2400pt"><tr><th rowspan="2">First</th><th colspan="13"><b>Title</b></th></tr><tr>' +
        Array.from({ length: 13 }, (_, i) => '<td width="999" style="width:999px"><p class="MsoNormal">Cell' + i + '<o:p>&nbsp;</o:p></p></td>').join('') +
        '</tr></table><p>After</p></div>',
    );
    dt.setData('text/plain', 'Before First Title After');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const table = input.locator('table');
  await table.waitFor();

  const outline = p.locator('.ob-grid-structure-panel');
  assert.equal(await outline.locator('.ob-document-structure-select').count(), 3);
  await table.hover();
  const handles = p.locator('.ob-block-drag-handle');
  await handles.nth(1).click();
  await input.locator('.table-responsive.ob-grid-selected').waitFor();
  await outline.locator('.is-selected .ob-document-structure-toggle[aria-expanded="false"]').waitFor();
  await p.locator('.ob-table-properties [data-action=rowBelow]').waitFor();
  assert.equal(await p.locator('.ob-cell-toolbar').count(), 0);
  const toggle = outline.locator('.ob-document-structure-toggle').first();
  await toggle.click();
  assert.equal(await outline.locator('.ob-outline-icon').count(), 5);
  await outline.locator('.ob-document-structure-toggle').nth(1).click();
  assert.equal(await outline.locator('.ob-outline-icon').count(), 7);
  await outline.locator('.ob-document-structure-toggle').nth(2).click();
  assert.equal(await outline.locator('.ob-outline-icon').count(), 8);
  await toggle.click();
  assert.equal(await outline.locator('.ob-document-structure-select').count(), 3);
  await toggle.click();
  await table.locator('td').first().click();
  const active = outline.locator('.is-selected');
  const parents = outline.locator('.is-ancestor');
  await active.filter({ hasText: 'Cell0' }).waitFor();
  assert.equal(await parents.count(), 3);
  await table.locator('th').first().click();
  await active.filter({ hasText: 'First' }).waitFor();
  assert.equal(await parents.count(), 3);
  assert.equal(await outline.getByText('Cell0', { exact: true }).count(), 0);
  await input.locator(':scope > p').last().click();
  await active.filter({ hasText: 'After' }).waitFor();
  assert.equal(await parents.count(), 0);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await table.locator('td').first().click();
  for (const width of [1450, 700]) {
    await p.setViewportSize({ width, height: 850 });
    await p.waitForTimeout(350);
    const sizes = await table.evaluate((t) => [
      t.offsetWidth,
      t.parentElement.clientWidth,
      t.parentElement.scrollWidth,
      document.documentElement.scrollWidth,
      document.querySelector('.ob-input').scrollWidth,
    ]);
    console.log(width, sizes);
    assert(sizes[3] <= width && sizes[4] <= 800 && sizes[2] > sizes[1]);
  }
  await p.setViewportSize({ width: 1450, height: 850 });
  const mode = p.locator('.ob-toolbar-right button').first();
  await mode.click();
  await p.locator('.cm-content').waitFor();
  const code = await p.locator('.cm-content').innerText();

  assert(code.includes('table-responsive') && code.includes('table table-bordered'));
  await mode.click();
  await table.waitFor();
  assert.equal(await input.locator('.table-responsive').count(), 1);
  assert.equal(await table.locator('td').count(), 13);
  assert.equal(await table.locator('[rowspan="2"]').count(), 1);
  assert.equal(await table.locator('[colspan="13"]').count(), 1);
  assert.equal(await table.locator('strong,b').count(), 1);
  await p.reload({ timeout: 60000 });
  await input.click({ position: { x: 45, y: 42 } });
  await p.locator('.ob-toolbar i.table').click();
  const form = p
    .locator('.ob-popover-section')
    .filter({ has: p.locator('input[type=number]') })
    .last();
  await form.locator('input[type=number]').first().fill('3');
  await form.locator('input[type=number]').last().fill('4');
  await form.locator('.ob-popover-actions button').click();
  await table.waitFor();
  assert.equal(await table.locator('tr').count(), 3);
  assert.equal(await input.locator(':scope > .table-responsive + p').count(), 0);
  await table.locator('td').first().click();
  // Enter and Backspace must move the handles without reselecting the table.
  const initialHeight = await table.evaluate((element) => element.offsetHeight);
  const checkHandles = async (expanded) => {
    await p.waitForFunction(
      (expandedHeight) => {
        const table = document.querySelector('.ob-input table');
        const column = document.querySelector('.ob-table-resize-handle');
        const rows = document.querySelectorAll('.ob-table-row-resize-handle');
        if (!table || !column || rows.length !== table.rows.length) return false;
        const rect = table.getBoundingClientRect();
        const line = column.getBoundingClientRect();
        return (
          (expandedHeight.grown ? table.offsetHeight > expandedHeight.base : table.offsetHeight === expandedHeight.base) &&
          Math.abs(rect.bottom - line.bottom) < 1 &&
          Array.from(rows).every((handle, index) => {
            const bounds = handle.getBoundingClientRect();
            return Math.abs(bounds.top + bounds.height / 2 - table.rows[index].getBoundingClientRect().bottom) < 1;
          })
        );
      },
      { grown: expanded, base: initialHeight },
      { timeout: 3000 },
    );
  };
  await checkHandles(false);
  await p.keyboard.press('Enter');
  await checkHandles(true);
  await p.keyboard.press('Backspace');
  await checkHandles(false);
  const buttons = p.locator('.ob-table-properties button');
  await buttons.nth(1).click();
  await table.locator('tr').nth(3).waitFor();
  await table.locator('td').first().click();
  await buttons.nth(3).click();
  await table.locator('tr').first().locator('td,th').nth(4).waitFor();
  await buttons.nth(4).click();
  assert.equal(await table.locator('tr').count(), 3);
  await table.locator('td').first().click();
  await buttons.nth(5).click();
  assert.equal(await table.locator('tr').first().locator('td,th').count(), 4);
  const clickEnd = async () => {
    const rect = await input.boundingBox();
    await p.mouse.click(rect.x + 45, rect.y + rect.height - 20);
  };
  const menu = p.locator('.ob-cell-toolbar');
  await table.locator('td').last().click();
  await menu.waitFor();
  await p.keyboard.type('Clear me');
  await menu.locator('[data-action=clearCell]').click();
  assert.equal(await table.locator('td').last().textContent(), '');
  await table.locator('td').last().click();
  await menu.locator('[data-action=headerRow]').click();
  assert.equal(await table.locator('tr').last().locator('th').count(), 4);
  const cells = table.locator('tr').nth(1).locator('td,th');
  const a = await cells.nth(0).boundingBox();
  const b = await cells.nth(1).boundingBox();
  await p.mouse.move(a.x + 34, a.y + 15);
  await p.mouse.down();
  await p.mouse.move(b.x + 20, b.y + 15, { steps: 8 });
  await p.mouse.up();
  await menu.locator('[data-action=merge]').click();
  await table.locator('[colspan="2"]').waitFor();
  await table.locator('[colspan="2"]').click();
  await menu.locator('[data-action=unmerge]').click();
  await table.locator('[colspan="2"]').waitFor({ state: 'detached' });
  await p.mouse.click(280, 450);
  await menu.waitFor({ state: 'hidden' });
  await table.locator('td').first().click();
  await menu.waitFor();
  await clickEnd();
  await menu.waitFor({ state: 'hidden' });
  await input.locator(':scope > .table-responsive + p').waitFor();
  await clickEnd();
  await p.keyboard.type('End');
  assert.deepEqual(await input.locator(':scope > p').allTextContents(), ['', 'End']);
  await outline.locator('.ob-document-structure-select').first().click();
  await p.keyboard.type('Start');
  assert.equal(await input.locator(':scope > p').first().textContent(), 'Start');

  await mode.click();
  await p.locator('.cm-content').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.insertText('<p>Before</p><div class="row g-3"><div class="col"><p>Column</p></div></div><p>After</p>');
  await mode.click();
  const grid = input.locator('.ob-grid-row');
  assert.equal(await grid.evaluate((el) => getComputedStyle(el, '::before').content), 'none');
  assert.equal(await outline.locator('.ob-document-structure-toggle').first().getAttribute('aria-expanded'), 'false');
  await grid.getByText('Column', { exact: true }).click();
  await active.filter({ hasText: 'Column' }).waitFor();
  assert.equal(await parents.count(), 2);
  await input.locator(':scope > p').last().click();
  await active.filter({ hasText: 'After' }).waitFor();
  assert.equal(await parents.count(), 0);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await grid.hover();
  await handles.nth(1).click();
  await input.locator('.ob-grid-row.ob-grid-selected').waitFor();
  await outline.locator('.is-selected .ob-document-structure-toggle').waitFor();
  const gutter = p.locator('.ob-properties-panel select').first();
  assert.equal(await gutter.inputValue(), '3');
  await gutter.selectOption('4');
  await input.locator('.ob-grid-row.g-4').waitFor();
  const before = input.locator(':scope > p').first();
  await before.hover();
  await handles.first().click();
  await outline.locator('.is-selected').filter({ hasText: 'Before' }).waitFor();
  await input.locator('p.ob-grid-selected').waitFor();
  assert.equal(await gutter.count(), 0);
  await before.hover();
  await handles.first().dragTo(input.locator(':scope > p').last(), { targetPosition: { x: 40, y: 17 } });
  await input.locator(':scope > p').last().filter({ hasText: 'Before' }).waitFor();
  for (const [text, suffix] of [
    ['Before', ''],
    ['BeforeAfter', 'After'],
  ]) {
    await mode.click();
    await p.locator('.cm-content').click();
    await p.keyboard.press('Control+a');
    await p.keyboard.insertText('<p>' + text + '</p>');
    await mode.click();
    await input.locator('p').first().click();
    await p.keyboard.press('End');
    if (suffix) {
      await p.keyboard.press('Home');
      for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight');
    }
    await p.locator('.ob-toolbar i.table').click();
    await form.locator('.ob-popover-actions button').click();
    await table.waitFor();
    assert.equal(await input.locator(':scope > p').first().innerText(), 'Before');
    const after = input.locator(':scope > .table-responsive + p');
    assert.deepEqual(await after.allTextContents(), suffix ? [suffix] : []);
  }
  for (const markup of [
    '<p>Last</p>',
    '<div class="row"><div class="col"><p>X</p></div></div>',
    '<img alt="image" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=">',
  ]) {
    await mode.click();
    await p.locator('.cm-content').click();
    await p.keyboard.press('Control+a');
    await p.keyboard.insertText(markup);
    await mode.click();
    await input.waitFor();
    if (markup.startsWith('<img')) await input.locator('img').waitFor();
    const count = await input.locator(':scope > :not([data-lexical-cursor])').count();
    const hasEmptyTail = await input.evaluate(
      (el) => el.lastElementChild.matches('p') && !el.lastElementChild.textContent && !el.lastElementChild.querySelector('img'),
    );
    await clickEnd();
    await clickEnd();
    await p.keyboard.type('New');
    assert.equal(await input.locator(':scope > :not([data-lexical-cursor])').count(), count + (hasEmptyTail ? 0 : 1));
    assert.equal(await input.locator(':scope > p:last-child').textContent(), 'New');
  }
  await mode.click();
  await p.locator('.cm-content').click();
  await p.keyboard.press('Control+a');
  await p.keyboard.insertText('<p><br></p>');
  await mode.click();
  await input.click({ position: { x: 45, y: 34 } });
  await p.locator('.ob-toolbar [aria-label*="Bootstrap"]').click();
  await p.locator('.ob-popover-actions button').last().click();
  const columns = input.locator('.ob-grid-column');
  await columns.nth(2).waitFor();
  assert.equal(await columns.locator(':scope > p').count(), 3);
  await p.keyboard.type('First');
  assert.equal(await columns.first().textContent(), 'First');
  await mode.click();
  await p.locator('.cm-content').waitFor();
  await mode.click();
  await columns.nth(2).waitFor();
  assert.equal(await columns.locator(':scope > p').count(), 3);
  await columns.nth(1).click({ position: { x: 30, y: 46 } });
  await p.keyboard.type('Second');
  assert.equal(await columns.nth(1).textContent(), 'Second');
  const tree = p.locator('.ob-grid-structure-panel');
  await tree.locator('.ob-document-structure-toggle').last().click();
  await tree.locator('.ob-document-structure-select').last().click();
  await p.keyboard.type('Third');
  assert.deepEqual(await columns.allTextContents(), ['First', 'Second', 'Third']);
  {
    await mode.click();
    await p.locator('.cm-content').click();
    await p.keyboard.press('Control+a');
    await p.keyboard.insertText(
      '<p>Start</p><table><tr><td>Alpha</td><td>Beta</td></tr><tr><td>Gamma</td><td>Delta</td></tr></table><div class="row"><div class="col"><p><br></p></div><div class="col"><p>Stay</p></div></div><p>End</p>',
    );
    await mode.click();
    const slots = input.locator('td');
    await slots.nth(3).waitFor();
    const start = await slots.first().boundingBox();
    const finish = await slots.last().boundingBox();
    await p.mouse.move(start.x + 44, start.y + 18);
    await p.mouse.down();
    await p.mouse.move(finish.x + 48, finish.y + 18, { steps: 12 });
    await p.mouse.up();
    const selectedCells = p.locator('.ob-grid-structure-panel .is-selected');
    await selectedCells.nth(3).waitFor();
    assert.equal(await selectedCells.count(), 4);
    await input.locator(':scope > p').first().click();
    const innerHandle = p.locator('.ob-nested-handle.visible');
    const col = input.locator('.ob-grid-column').first();
    const move = async (source, target) => {
      await source.hover();
      await innerHandle.waitFor();
      await innerHandle.dragTo(target, { targetPosition: { x: 48, y: 6 } });
    };
    await move(slots.first().locator('p'), col);
    assert.equal(await col.textContent(), 'Alpha');
    assert.equal(await slots.first().textContent(), '');
    await move(col.locator('p'), slots.first());
    assert.equal(await slots.first().textContent(), 'Alpha');
    assert.equal(await col.textContent(), '');
    await move(slots.first().locator('p'), input.locator(':scope > p').last());
    const moved = input.locator(':scope > p').filter({ hasText: 'Alpha' });
    await moved.waitFor();
    await moved.hover();
    await p.locator('.ob-block-drag-handle.visible:not(.ob-nested-handle)').dragTo(slots.first(), { targetPosition: { x: 40, y: 12 } });
    assert.equal(await slots.first().textContent(), 'Alpha');
    assert.equal(await moved.count(), 0);
    console.log('Drag and selection passed');
    const item = (name) => tree.locator('.ob-document-structure-select').filter({hasText: name}).first();
    const expand = async (name) => {
      const toggle = item(name).locator('..').locator('.ob-document-structure-toggle');
      if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    };
    await item('End').dragTo(item('Start'), {targetPosition: {x: 25, y: 3}});
    assert.equal(await input.locator(':scope > p').first().textContent(), 'End');
    await p.keyboard.press('Control+z');
    assert.equal(await input.locator(':scope > p').first().textContent(), 'Start');
    await expand('Таблиця');
    await expand('Рядок 1');
    await expand('Клітинка 1');
    await expand('Сітка');
    await item('Alpha').dragTo(item('Комірка'));
    assert.equal(await col.textContent(), 'Alpha');
    assert.equal(await slots.first().textContent(), '');
    await expand('Таблиця');
    await expand('Рядок 1');
    await item('Alpha').dragTo(item('Клітинка 1'));
    assert.equal(await slots.first().textContent(), 'Alpha');
    assert.equal(await col.textContent(), '');
    console.log('Outline moves passed');
  }
  assert.deepEqual(errors, []);
  console.log('Table checks passed');
} finally {
  await browser.close();
  await server.close();
}
