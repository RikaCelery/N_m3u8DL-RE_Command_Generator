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

test('iPhone-size WebKit: long labels, descriptions and text values wrap without changing arguments', { timeout: 30000 }, async t => {
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await webkit.launch();
    t.after(() => browser.close());
    const phone = devices['iPhone 13'];
    for (const width of [320, 375, 390]) {
        const context = await browser.newContext({ ...phone, viewport: { width, height: 780 } });
        t.after(() => context.close());
        await context.route('**/*', route => route.request().url().startsWith(origin + '/')
            ? route.continue() : route.abort());
        const page = await context.newPage();
        await page.goto(origin + '/');
        const url = page.getByLabel('链接或文件', { exact: true });
        const filename = page.getByLabel('--save-name', { exact: true });
        const headers = page.getByLabel('--header, -H', { exact: true });
        const output = page.getByLabel('生成的命令', { exact: true });
        const longUrl = 'https://example.com/a.m3u8?q=' + 'a'.repeat(290) + '&other=1';
        const longName = 'file-' + 'b'.repeat(210);
        const headerOne = 'X-One: ' + 'c'.repeat(180);
        await url.fill(longUrl);
        await filename.fill(longName);
        await headers.fill(headerOne + '\nX-Two: second');
        assert.equal(await output.evaluate(el => el.value),
            "N_m3u8DL-RE '" + longUrl + "' --save-name '" + longName
            + "' --header '" + headerOne + "' --header 'X-Two: second'");
        for (const locator of [url, filename, headers, output]) {
            const size = await locator.evaluate(el => ({
                wrap: el.getAttribute('wrap'),
                scroll: el.scrollWidth,
                client: el.clientWidth,
                scrollHeight: el.scrollHeight,
                clientHeight: el.clientHeight,
            }));
            assert.equal(size.wrap, 'soft');
            assert.ok(size.scroll <= size.client + 1, JSON.stringify({ width, size }));
            assert.ok(size.scrollHeight >= size.clientHeight, JSON.stringify({ width, size }));
        }
        await filename.fill('part-one\npart-two');
        await filename.press('Enter');
        assert.equal(await filename.evaluate(el => el.value), 'part-onepart-two');
        assert.doesNotMatch(await output.evaluate(el => el.value), /\n/);
        const overflow = await page.locator('#fields .input-box :is(label, .description)').evaluateAll(items =>
            items.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
        assert.deepEqual(overflow, []);
        const panel = await page.locator('main').evaluate(el => [el.scrollWidth, el.clientWidth]);
        assert.ok(panel[0] <= panel[1] + 1, JSON.stringify({ width, panel }));
    }
});
