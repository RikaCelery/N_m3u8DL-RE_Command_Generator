const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { devices, webkit } = require('playwright');
const { createPreviewServer } = require('../scripts/preview.cjs');

test('iPhone-size WebKit: HLS encryption select and explanation fit inside their card', { timeout: 30000 }, async t => {
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await webkit.launch();
    t.after(() => browser.close());
    const { default: schema } = await import('../fields.mjs');
    const hls = schema.fields.find(field => field.flag === '--custom-hls-method');
    const phone = devices['iPhone 13'];
    for (const width of [320, 375, 390]) {
        await t.test(width + ' px', async t => {
            const context = await browser.newContext({ ...phone, viewport: { width, height: 780 } });
            t.after(() => context.close());
            await context.route('**/*', route => route.request().url().startsWith(origin + '/')
                ? route.continue() : route.abort());
            const page = await context.newPage();
            await page.goto(origin + '/N_m3u8DL-RE_Command_Generator/');
            const field = page.getByLabel(hls.flag, { exact: true });
            await field.waitFor();
            assert.deepEqual(await field.locator('option').evaluateAll(opts => opts.map(opt => opt.value)),
                ['', ...hls.choices]);
            assert.doesNotMatch(await field.evaluate(el => el.previousElementSibling.textContent), /AES_128\|/);
            const measure = () => field.evaluate(el => {
                const card = el.closest('.input-box');
                const panel = el.closest('main');
                const rect = el.getBoundingClientRect();
                const frame = card.getBoundingClientRect();
                const note = el.previousElementSibling;
                return {
                    selectFits: rect.left >= frame.left - 1 && rect.right <= frame.right + 1,
                    descriptionFits: note.scrollWidth <= note.clientWidth + 1,
                    panelFits: panel.scrollWidth <= panel.clientWidth + 1,
                    viewportFits: document.documentElement.scrollWidth <= innerWidth,
                    font: parseFloat(getComputedStyle(el).fontSize),
                };
            });
            assert.deepEqual(await measure(), { selectFits: true, descriptionFits: true, panelFits: true, viewportFits: true, font: 16 });
            await page.getByLabel('链接或文件', { exact: true }).fill('https://example.com/test.m3u8');
            await field.selectOption('SAMPLE_AES_CTR');
            assert.match(await page.locator('#output').evaluate(el => el.value), /--custom-hls-method 'SAMPLE_AES_CTR'$/);
            assert.ok((await measure()).selectFits);
        });
    }
});
