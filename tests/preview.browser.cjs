const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { chromium } = require('playwright');
const { createPreviewServer } = require('../scripts/preview.cjs');

function examples(field) {
    if (field.flag === '--header') return ['X-Test: alpha', 'X-Other: beta'];
    if (field.flag === '--key') return ['00000000000000000000000000000000', '11111111111111111111111111111111'];
    if (field.flag === '--mux-import') return ['path=sample-one.m4a:lang=eng', 'path=sample-two.m4a:lang=zho'];
    if (field.flag === '--ad-keyword') return ['first', 'second'];
    const exampleByArgument = {
        number: '2', seconds: '10', SEC: '10', NUM: '2', PATH: 'test folder/tool',
        URL: 'http://127.0.0.1:8080', SPEED: '15M', 'HH:mm:ss': '00:01:00',
        yyyyMMddHHmmss: '20300101000000', RANGE: '0-10', METHOD: 'NONE',
        'FILE|HEX|BASE64': '00000000000000000000000000000000',
    };
    if (field.flag === '--save-pattern') return ['<SaveName>_<Resolution>'];
    if (field.flag === '--mux-after-done') return ['format=mp4'];
    if (/^--(?:select|drop)-/.test(field.flag)) return ['best'];
    return [exampleByArgument[field.argument] ?? 'sample value'];
}

test('Chromium preview: validate every field and both command formats', { timeout: 120000 }, async t => {
    const { default: schema } = await import('../fields.mjs');
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    t.after(() => browser.close());
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    // The preview must also work when font CDNs are unavailable.
    await context.route('**/*', route => route.request().url().startsWith(origin + '/')
        ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const nav = await page.goto(origin + '/N_m3u8DL-RE_Command_Generator/');
    assert.equal(nav.status(), 200);
    assert.match((await context.request.head(origin + '/fields.mjs')).headers()['content-type'], /^text\/javascript/);
    await page.locator('#fields > div').last().waitFor();
    const cards = page.locator('#fields > div');
    assert.equal(await cards.count(), schema.fields.length);
    const input = page.getByLabel('链接或文件', { exact: true });
    const shell = page.getByLabel('终端', { exact: true });
    const output = page.getByLabel('生成的命令', { exact: true });
    const outputValue = () => output.evaluate(el => el.value);
    const copy = page.getByRole('button', { name: '复制命令' });
    assert.equal(await copy.isEnabled(), false);
    const base = "N_m3u8DL-RE 'https://example.com/video.m3u8?x=1&y=2'";
    await input.fill('https://example.com/video.m3u8?x=1&y=2');
    assert.equal(await outputValue(), base);

    for (const [index, field] of schema.fields.entries()) {
        await t.test(field.flag, async () => {
            const card = cards.nth(index);
            const control = card.locator('input, textarea, select');
            assert.equal(await card.locator('label').textContent(), [field.flag, ...field.aliases].join(', '));
            assert.equal(await card.locator('label').evaluate(el => el.control !== null), true);
            if (field.type === 'flag') {
                assert.equal(await control.getAttribute('type'), 'checkbox');
            } else {
                const expected = field.type === 'choice' || field.type === 'boolean'
                    ? 'SELECT' : field.multiple ? 'TEXTAREA' : 'INPUT';
                assert.equal(await control.evaluate(el => el.tagName), expected);
            }
            for (const mode of ['powershell', 'bash']) {
                await shell.selectOption(mode);
                try {
                    if (field.type === 'flag') {
                        await control.check();
                        assert.equal(await outputValue(), base + ' ' + field.flag);
                    } else if (field.type === 'choice' || field.type === 'boolean') {
                        const choices = field.type === 'choice' ? field.choices : ['true', 'false'];
                        assert.deepEqual(await control.locator('option').evaluateAll(opts => opts.map(opt => opt.value)),
                            ['', ...choices]);
                        for (const choice of choices) {
                            await control.selectOption(choice);
                            const value = field.type === 'boolean' ? choice : "'" + choice + "'";
                            assert.equal(await outputValue(), base + ' ' + field.flag + ' ' + value);
                        }
                    } else {
                        const values = examples(field);
                        const expected = values.map(value => ' ' + field.flag + " '" + value + "'").join('');
                        await control.fill(values.join('\n'));
                        assert.equal(await outputValue(), base + expected);
                    }
                } finally {
                    if (field.type === 'flag') await control.uncheck();
                    else if (field.type === 'choice' || field.type === 'boolean') await control.selectOption('');
                    else await control.fill('');
                }
                assert.equal(await outputValue(), base);
            }
        });
    }

    await t.test('search, theme, mobile layout and copy', async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        const search = page.getByLabel('搜索参数', { exact: true });
        await search.fill('save-pattern');
        assert.equal(await page.locator('#fields > div:visible').count(), 1);
        const template = page.getByLabel('--save-pattern', { exact: true });
        assert.equal(await template.isVisible(), true);
        await template.fill("it's <SaveName>");
        assert.equal(await outputValue(), base + " --save-pattern 'it'\\''s <SaveName>'");
        await shell.selectOption('powershell');
        assert.equal(await outputValue(), base + " --save-pattern 'it''s <SaveName>'");
        const theme = page.getByRole('button', { name: '深色模式' });
        await theme.click();
        assert.equal(await theme.getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('body').evaluate(el => el.classList.contains('dark')), false);
        await copy.click();
        await page.getByText('已复制。', { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await outputValue());
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        const legacy = page.getByRole('link', { name: 'CLI 命令转 RE' });
        assert.equal(await legacy.getAttribute('href'), './cli2re.html');
        assert.deepEqual(errors, []);
    });
});
