import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 5299 } });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const input = page.locator('.ob-input');
  await input.waitFor();
  const checkPlaceholder = async () => {
    const hint = await page.locator('.editor-placeholder').boundingBox();
    const paragraph = await input.locator('.editor-paragraph').first().boundingBox();
    assert(Math.abs(hint.x - paragraph.x) < 1 && Math.abs(hint.y - paragraph.y) < 1);
  };
  await checkPlaceholder();
  assert.equal(await page.locator('.ob-zoom, .ob-document-viewport').count(), 0);
  for (const width of [1450, 1280, 900, 600]) {
    await page.setViewportSize({ width, height: 800 });
    await checkPlaceholder();
    const box = await input.boundingBox();
    assert.equal(box.width, Math.min(width, 800));
    assert.equal(box.x, (width - box.width) / 2);
    const panels = page.locator('.ob-inner aside');
    assert.deepEqual(await panels.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).position)), ['fixed', 'fixed']);
    if (width <= 900) {
      const left = await panels.first().boundingBox();
      const right = await panels.last().boundingBox();
      assert(left.x + left.width > box.x && right.x < box.x + box.width);
    }
    console.log(width, 'OK');
  }
  await page.setViewportSize({ width: 1450, height: 800 });
  await input.click();
  await input.evaluate(el => {
    const data = new DataTransfer();
    data.setData('text/html', '<p>Before</p><img width="280" height="180" src="/icons/image.svg"><p>After</p>');
    data.setData('text/plain', 'Before After');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const image = input.locator('.editor-image');
  await image.click({ timeout: 5000 });
  assert.equal(await page.locator('.editor-image-resize').count(), 4);
  const resize = async (dx, dy, corner = 'se') => {
    const handle = page.locator('[data-direction="' + corner + '"]');
    await handle.hover({ timeout: 3000 });
    const box = await handle.boundingBox();
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 6 });
    await page.mouse.up();
  };
  await resize(140, 90);
  assert.equal((await image.boundingBox()).width, 420);
  assert.equal((await image.boundingBox()).height, 270);
  await input.locator('.editor-image-block.ob-grid-selected').waitFor({ timeout: 3000 });
  assert.equal(await input.locator('.editor-image-block').evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  assert.equal(await image.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
  page.setDefaultTimeout(5000);
  assert.equal(await page.locator('.ob-image-toolbar').count(), 0);
  const form = page.locator('.ob-properties-panel .ob-popover-section');
  assert.equal(await form.locator('input,select').count(), 8);
  const mode = form.locator('.ob-image-ratio button');
  assert.equal(await mode.count(), 1);
  const heightBox = await form.locator('.ob-image-ratio input').boundingBox();
  const modeBox = await mode.boundingBox();
  assert(modeBox.x >= heightBox.x + heightBox.width);
  assert(Math.abs(modeBox.y + modeBox.height / 2 - heightBox.y - heightBox.height / 2) < 2);
  assert.equal(await mode.getAttribute('aria-pressed'), 'true');
  await form.locator('input').nth(1).fill('Updated alt');
  assert.equal(await form.locator('.ob-popover-actions button').count(), 1);
  const caption = form.locator('input').nth(2);
  await caption.pressSequentially('Caption with spaces');
  assert(await caption.evaluate(el => document.activeElement === el));
  await input.locator('img[alt="Updated alt"]').waitFor();
  const label = input.locator('figcaption');
  await label.waitFor();
  assert.equal(await label.textContent(), 'Caption with spaces');
  const checkAlignment = async (align, offset) => {
    await page.locator('.ob-toolbar i.' + align + '-align').click();
    const block = await input.locator('.editor-image-block').boundingBox();
    const rect = await image.boundingBox();
    assert.equal(rect.x, block.x + (block.width - rect.width) * offset);
    assert.equal((await label.boundingBox()).x, rect.x);
  };
  await checkAlignment('center', 0.5);
  await image.hover();
  const handle = page.locator('.ob-block-drag-handle.visible');
  const grip = await handle.boundingBox();
  const picture = await image.boundingBox();
  assert(Math.abs(grip.x + grip.width + 12 - picture.x) < 1);
  assert(Math.abs(grip.y + grip.height / 2 - picture.y - picture.height / 2) < 1);
  const before = input.locator('p').filter({ hasText: 'Before' });
  await image.dragTo(before, { targetPosition: { x: 20, y: 2 } });
  await input.locator('.editor-image-block + p').filter({ hasText: 'Before' }).waitFor();
  assert.equal(await label.textContent(), 'Caption with spaces');
  await image.hover();
  await handle.dragTo(before, { targetPosition: { x: 20, y: 17 } });
  await input.locator('p + .editor-image-block').waitFor();
  await image.click();
  await checkAlignment('right', 1);
  await checkAlignment('left', 0);
  for (const [width, expected] of [['280', 280], ['50%', 380], ['120', 120]]) {
    await form.locator('input').nth(4).fill(width);
    const picture = await image.boundingBox();
    const bounds = await label.boundingBox();
    assert.equal(picture.width, expected);
    assert.equal(bounds.width, picture.width);
    assert.equal(bounds.x, picture.x);
    assert(bounds.y >= picture.y + picture.height);
  }
  await form.locator('input').nth(5).fill('80');
  await resize(850, 300);
  assert.equal((await image.boundingBox()).width, 760);
  assert.equal(await form.locator('input').nth(4).inputValue(), '760');
  assert.equal((await label.boundingBox()).width, 760);
  await resize(-460, -300);
  assert.equal((await image.boundingBox()).width, 300);
  await mode.click();
  assert.equal(await mode.getAttribute('aria-pressed'), 'false');
  for (const [edge, dx, dy, width, height] of [
    ['e', 40, 20, 340, 200], ['n', 20, -30, 340, 230],
    ['w', 40, 20, 300, 230], ['s', 20, -30, 300, 200],
  ]) {
    await resize(dx, dy, edge);
    const rect = await image.boundingBox();
    assert.deepEqual([rect.width, rect.height], [width, height]);
  }
  await resize(-40, -15, 'nw');
  assert.equal((await image.boundingBox()).width, 340);
  assert.equal((await image.boundingBox()).height, 215);
  await resize(0, 35, 'ne');
  assert.equal((await image.boundingBox()).height, 180);
  await resize(-800, 0, 'sw');
  assert.equal((await image.boundingBox()).width, 760);
  assert.equal((await image.boundingBox()).height, 180);
  await mode.click();
  await resize(380, 0, 'nw');
  assert.equal((await image.boundingBox()).height, 90);
  await resize(0, 90, 's');
  assert.equal((await image.boundingBox()).width, 760);
  await form.locator('button').last().click();
  await image.waitFor({ state: 'detached' });
  await input.click();
  await input.evaluate(el => {
    const data = new DataTransfer();
    data.setData('text/html', '<table><tr><td>Test<figure><img src="/icons/image.svg" width="383" height="220" data-image-align="center"><figcaption>Caption</figcaption></figure></td><td>B<img src="/icons/image.svg" width="40" height="40"></td></tr></table>');
    data.setData('text/plain', 'Test B');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  const cell = input.locator('td').first();
  const cellImage = cell.locator('img');
  await cellImage.click();
  assert.equal(await page.locator('.ob-properties-panel .ob-table-properties').count(), 0);
  assert(await form.isVisible());
  assert.deepEqual(await cell.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
  }), ['8px', '8px', '8px', '8px']);
  const container = cell.locator('.editor-image-block');
  assert.equal((await container.boundingBox()).width, 383);
  assert.equal((await cellImage.boundingBox()).width, 383);
  await form.locator('input').nth(4).fill('50%');
  const available = await cell.evaluate(el => el.clientWidth - 16);
  assert(Math.abs((await container.boundingBox()).width - available / 2) < 1);
  assert.equal((await container.boundingBox()).width, (await cellImage.boundingBox()).width);
  await cell.click({ position: { x: 35, y: 15 } });
  await page.locator('.ob-properties-panel .ob-table-properties').waitFor();
  assert.equal(await form.count(), 0);
  await page.setViewportSize({width: 900, height: 800});
  await page.locator('.ob-table-row-resize-handle').first().waitFor({state: 'attached'});
  for (const panel of await page.locator('.ob-inner aside').all()) {
    assert(await panel.evaluate(el => {
      const style = getComputedStyle(el);
      return style.backgroundColor === 'rgb(255, 255, 255)' &&
        Number(style.zIndex) > Number(getComputedStyle(document.querySelector('.ob-table-row-resize-handle')).zIndex);
    }));
  }
  await page.setViewportSize({width: 1450, height: 800});
  await cellImage.click();
  await page.locator('.ob-cell-toolbar [data-action="clearCell"]').click();
  await container.waitFor({state: 'detached'});
  assert.equal(await cell.textContent(), '');
  const second = input.locator('td').nth(1);
  assert.equal(await second.locator('img').count(), 1);
  assert.equal(await second.textContent(), 'B');
  await cell.click();
  await page.keyboard.type('A');
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await page.locator('.ob-cell-toolbar [data-action="merge"]').isEnabled(), true);
  await page.keyboard.press('Delete');
  await second.locator('img').waitFor({state: 'detached'});
  assert.deepEqual(await input.locator('td').allTextContents(), ['', '']);
  await cell.click();
  assert.equal(await page.locator('aside [data-action="deleteTable"]').count(), 0);
  await page.locator('.ob-cell-toolbar [data-action="deleteTable"]').click();
  await input.locator('table').waitFor({ state: 'detached' });
  const insert = page.locator('.ob-popover .ob-popover-actions button').first();
  await page.locator('.ob-toolbar i.image').click();
  await page.locator('.ob-popover input').first().fill('/icons/image.svg');
  await insert.click();
  await image.click();
  await page.locator('.ob-toolbar i.table').click();
  await insert.click();
  await input.locator('.editor-image-block + .table-responsive table').waitFor();
  await image.click();
  await page.locator('.ob-toolbar button[aria-label*="Bootstrap"]').click();
  await insert.click();
  await input.locator('.editor-image-block + .ob-grid-row').waitFor();
  await image.click();
  await page.locator('.ob-toolbar i.image').click();
  await page.locator('.ob-popover input').first().fill('/icons/image.svg');
  await insert.click();
  await input.locator('.editor-image-block + .editor-image-block').waitFor();
  console.log('Image settings and table deletion OK');
} finally {
  await browser.close();
  await server.close();
}
