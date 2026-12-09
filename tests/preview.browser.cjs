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
                    ? 'SELECT' : 'TEXTAREA';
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

test('Chromium preview: navigate to CLI converter and exercise legacy commands', { timeout: 30000 }, async t => {
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/')
        ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    const legacy = 'N_m3u8DL-CLI "https://example.com/demo.m3u8"';
    const re = 'N_m3u8DL-RE "https://example.com/demo.m3u8"';
    const cases = [
        ['issue #20', 'n_mu8dl-cli "https://example.com/abc.m3u8" --workDir "%USERPROFILE%\\Downloads\\m3u8dl" --saveName "abc" --enableDelAfterDone --disableDateInfo --noProxy',
            'N_m3u8DL-RE "https://example.com/abc.m3u8" --save-dir "%USERPROFILE%\\Downloads\\m3u8dl" --save-name "abc" --del-after-done --no-date-info --use-system-proxy False'],
        ['several unquoted values', legacy + ' --maxThreads 32 --minThreads 8 --retryCount 3 --noProxy',
            re + ' --thread-count "32" --download-retry-count "3" --use-system-proxy False --del-after-done false'],
        ['maxThreads wins regardless of order', legacy + ' --minThreads 8 --maxThreads 32',
            re + ' --thread-count "32" --del-after-done false', ['优先使用 maxThreads']],
        ['split request headers and retain a colon inside a value', legacy + ' --headers "X-One: a|X-Two: b:c"',
            re + ' --header "X-One: a" --header "X-Two: b:c" --del-after-done false'],
        ['report a bad header', legacy + ' --headers "invalid|X-Two: b:c"',
            re + ' --header "X-Two: b:c" --del-after-done false', ['跳过格式不正确的请求头']],
        ['missing value does not swallow the next option', legacy + ' --saveName --noProxy',
            re + ' --use-system-proxy False --del-after-done false', ['缺少参数值']],
        ['parse-only and timeout', legacy + ' --enableParseOnly --timeOut 20',
            re + ' --skip-download --http-request-timeout "20" --del-after-done false'],
        ['equals syntax and explicit booleans', legacy + ' --saveName="中文 片名" --retryCount=2 --noProxy=false --enableBinaryMerge=false',
            re + ' --save-name "中文 片名" --download-retry-count "2" --use-system-proxy True --binary-merge False --del-after-done false'],
        ['unquoted URL with query parameters', 'N_m3u8DL-CLI https://example.com/a.m3u8?x=1&y=2 --noMerge',
            'N_m3u8DL-RE "https://example.com/a.m3u8?x=1&y=2" --skip-merge --del-after-done false'],
        ['single-quoted paths', "'C:\\Program Files\\N_m3u8DL-CLI.exe' 'D:\\Local Files\\test.m3u8' --saveName 'out file'",
            "N_m3u8DL-RE 'D:\\Local Files\\test.m3u8' --save-name 'out file' --del-after-done false"],
        ['unsupported and unknown options are visible', legacy + ' --enableAudioOnly --fake abc --retryCount 3',
            re + ' --download-retry-count "3" --del-after-done false', ['没有可靠的一对一转换', '未识别']],
        ['help without a URL', 'N_m3u8DL-CLI --help', 'N_m3u8DL-RE --help'],
        ['unclosed quote', 'N_m3u8DL-CLI "https://example.com/demo.m3u8',
            '转换后的RE命令行将会显示在这里'],
        ["PowerShell with the versioned Windows executable","& \"C:\\Tools Folder\\N_m3u8DL-CLI_v3.0.2.exe\" \"D:\\Video Files\\index.m3u8\" --saveName demo","N_m3u8DL-RE \"D:\\Video Files\\index.m3u8\" --save-name \"demo\" --del-after-done false"],
        ["omitted cleanup keeps temporary segments","N_m3u8DL-CLI https://example.com/v.m3u8","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done false"],
        ["explicit cleanup still deletes temporary segments","N_m3u8DL-CLI https://example.com/v.m3u8 --enableDelAfterDone=true","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done"],
        ["explicit false still keeps temporary segments","N_m3u8DL-CLI https://example.com/v.m3u8 --enableDelAfterDone false","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done False"],
    ];

    for (const prefix of ['', '/N_m3u8DL-RE_Command_Generator']) {
        await page.goto(origin + prefix + '/');
        await page.getByRole('link', { name: 'CLI 命令转 RE' }).click();
        assert.equal(page.url(), origin + prefix + '/cli2re.html');
        const input = page.getByLabel('CLI', { exact: true });
        for (const [name, command, expected, diagnostics = []] of cases) {
            await t.test((prefix ? 'Pages path / ' : 'root / ') + name, async () => {
                await input.fill(command);
                assert.equal(await page.locator('#output').innerText(), expected);
                const info = await page.locator('#info-box').innerText();
                for (const text of diagnostics) assert.ok(info.includes(text), info);
            });
        }

        const theme = page.getByRole('button', { name: '深色模式' });
        await theme.click();
        assert.equal(await theme.getAttribute('aria-pressed'), 'false');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.getByRole('link', { name: 'RE 命令生成' }).click();
        assert.equal(page.url(), origin + prefix + '/');
        await page.getByLabel('链接或文件', { exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
});

test('Chromium: the scroll container fits narrow screens, with the original theme switch', { timeout: 30000 }, async t => {
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    t.after(() => browser.close());
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/')
        ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    for (const route of ['', 'cli2re.html']) {
        await page.goto(origin + '/' + route);
        const input = page.getByLabel(route ? 'CLI' : '链接或文件', { exact: true });
        const longURL = 'https://example.com/' + 'a'.repeat(400) + '?test=1&other=2';
        await input.fill(route ? 'N_m3u8DL-CLI "' + longURL + '" --saveName ' + 'b'.repeat(240) : longURL);
        if (!route) {
            await page.getByLabel('--custom-hls-method', { exact: true }).waitFor();
            await page.getByLabel('--save-pattern', { exact: true }).fill('x'.repeat(240));
        }
        for (const width of [240, 280, 320, 375, 390, 768]) {
            await page.setViewportSize({ width, height: 760 });
            const sizes = await page.locator('main.container').evaluate(element => ({
                document: document.documentElement.scrollWidth,
                container: element.scrollWidth,
                visibleContainer: element.clientWidth,
            }));
            assert.ok(sizes.document <= width, JSON.stringify({ route, width, sizes }));
            assert.ok(sizes.container <= sizes.visibleContainer, JSON.stringify({ route, width, sizes }));
        }

        await page.setViewportSize({ width: 320, height: 760 });
        const theme = page.getByRole('button', { name: '深色模式' });
        assert.equal(await theme.locator('.moon-mask').count(), 1);
        assert.equal(await theme.locator('.circle').count(), 8);
        assert.equal(await theme.getAttribute('aria-pressed'), 'true');
        assert.equal(await theme.locator('.circle').first().evaluate(el => getComputedStyle(el).opacity), '1');
        await theme.press('Enter');
        assert.equal(await theme.getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('body').evaluate(el => el.classList.contains('dark')), false);
        assert.equal(await theme.locator('.circle').first().evaluate(el => getComputedStyle(el).opacity), '0');
        await theme.click();
        assert.equal(await theme.getAttribute('aria-pressed'), 'true');
    }
    assert.deepEqual(errors, []);
});

test('Chromium: theme animation glides, can reverse mid-flight, and respects reduced motion', { timeout: 30000 }, async t => {
    const server = createPreviewServer().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 320, height: 760 }, reducedMotion: 'no-preference' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/')
        ? route.continue() : route.abort());

    for (const route of ['', 'cli2re.html']) {
        await page.goto(origin + '/' + route);
        const theme = page.getByRole('button', { name: '深色模式' });
        const originalRect = await theme.boundingBox();
        const icon = theme.locator('.toggle-button');
        assert.equal(await icon.evaluate(el => getComputedStyle(el).transitionProperty), 'transform');
        await theme.press('Space');
        await page.waitForFunction(() => {
            const y = new DOMMatrix(getComputedStyle(document.querySelector('.toggle-button')).transform).m42;
            return y > 1 && y < 47;
        });
        await theme.press('Space');
        await page.waitForFunction(() => {
            const el = document.querySelector('.toggle-button');
            return !el.getAnimations().length && new DOMMatrix(getComputedStyle(el).transform).m42 === 0;
        });
        assert.equal(await theme.getAttribute('aria-pressed'), 'true');

        await theme.click();
        await page.waitForFunction(() => {
            const el = document.querySelector('.toggle-button');
            return !el.getAnimations().length && new DOMMatrix(getComputedStyle(el).transform).m42 === 49;
        });
        assert.equal(await theme.getAttribute('aria-pressed'), 'false');
        assert.deepEqual(await theme.boundingBox(), originalRect);

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await theme.press('Enter');
        assert.equal(await icon.evaluate(el => getComputedStyle(el).transitionProperty), 'none');
        assert.equal(await icon.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42), 0);
        assert.equal(await theme.getAttribute('aria-pressed'), 'true');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
});
