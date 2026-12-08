const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { parseHelp, renderFields } = require('../scripts/update-fields.cjs');

const fixture = [
    '\x1b[1m选项：\x1b[0m',
    '  --thread-count <number>            线程数 [default: 8]',
    '  --save-pattern <pattern>           命名模板',
    '  --auto-select                      自动选择 [default:',
    '                                     False]',
    '  --no-ansi-color                    关闭颜色',
    '  -H, --header <header>              HTTP 请求头',
    '                                     --key example is a continuation',
    '  --log-level <INFO|WARN>            级别 [default: INFO]',
    '  --custom-hls-key <FILE|HEX|BASE64>  输入值',
    '  --future-value <value>...          新增且可重复',
    '  -?, -h, --help                     显示帮助',
    '  --version                          版本',
    'Examples:',
    '  --not-a-field <example>            示例而已',
].join('\r\n');

test('parses help metadata, ignores continuations and command-only actions', () => {
    const fields = Object.fromEntries(parseHelp(fixture).map(field => [field.flag, field]));
    assert.deepEqual(Object.keys(fields), ['--thread-count', '--save-pattern', '--auto-select',
        '--no-ansi-color', '--header', '--log-level', '--custom-hls-key', '--future-value']);
    assert.equal(fields['--thread-count'].defaultValue, '按运行设备的 CPU 线程数');
    assert.equal(fields['--auto-select'].type, 'boolean');
    assert.equal(fields['--auto-select'].defaultValue, 'False');
    assert.equal(fields['--no-ansi-color'].type, 'flag');
    assert.deepEqual(fields['--header'].aliases, ['-H']);
    assert.equal(fields['--header'].multiple, true);
    assert.deepEqual(fields['--log-level'].choices, ['INFO', 'WARN']);
    assert.equal(fields['--custom-hls-key'].type, 'text');
    assert.equal(fields['--future-value'].multiple, true);
});

test('rejects invalid, empty or duplicate help without producing a schema', () => {
    assert.throws(() => renderFields('not help', 'test'), /Options/);
    assert.throws(() => renderFields('Options:\n  --help  help', 'test'), /没有解析/);
    assert.throws(() => renderFields('Options:\n  --foo  F\n  --foo  F', 'test'), /重复/);
});

test('generates shell-safe commands and emits only selected fields', async () => {
    const { buildCommand } = await import('../generator.js');
    const fields = parseHelp(fixture);
    const values = new Map([
        ['--save-pattern', "it's $(literal)"],
        ['--auto-select', 'false'],
        ['--header', 'X-One: a\r\n\r\nX-Two: b'],
        ['--no-ansi-color', true],
        ['--log-level', 'WARN'],
    ]);
    const suffix = " --auto-select false --no-ansi-color --header 'X-One: a' --header 'X-Two: b' --log-level 'WARN'";
    assert.equal(buildCommand('https://example.com/a?x=1&y=2', 'powershell', fields, values),
        "N_m3u8DL-RE 'https://example.com/a?x=1&y=2' --save-pattern 'it''s $(literal)'" + suffix);
    assert.equal(buildCommand('a b.m3u8', 'bash', fields, values),
        "N_m3u8DL-RE 'a b.m3u8' --save-pattern 'it'\\''s $(literal)'" + suffix);
    assert.equal(buildCommand('', 'bash', fields, values), '');
    assert.equal(buildCommand('index.m3u8', 'bash', fields, new Map()), "N_m3u8DL-RE 'index.m3u8'");
});

test('the shipped schema includes new upstream flags and the page uses the generator', async () => {
    const { default: schema } = await import('../fields.mjs');
    assert.equal(new Set(schema.fields.map(field => field.flag)).size, schema.fields.length);
    for (const flag of ['--save-pattern', '--log-file-path', '--save-name', '--skip-download']) {
        assert.ok(schema.fields.some(field => field.flag === flag), flag);
    }
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(html, /<script type="module" src="generator.js">/);
    assert.match(html, /id="fields"/);
});

test('the maintenance command generates reproducible data and preserves it on a parse error', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 're-help-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const script = path.join(dir, 'scripts', 'update-fields.cjs');
    const generated = path.join(dir, 'fields.mjs');
    const help = path.join(dir, 'help.txt');
    fs.mkdirSync(path.dirname(script));
    fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'update-fields.cjs'), script);
    fs.writeFileSync(help, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(fixture, 'utf16le')]));
    const run = (...args) => spawnSync(process.execPath,
        [script, '--help-file', help, '--version', 'test', ...args], { encoding: 'utf8' });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const original = fs.readFileSync(generated, 'utf8');
    assert.equal(original, renderFields(fixture, 'test'));
    assert.equal(run('--check').status, 0);
    fs.writeFileSync(generated, 'stale');
    assert.equal(run('--check').status, 1);
    assert.equal(fs.readFileSync(generated, 'utf8'), 'stale');
    fs.writeFileSync(generated, original);
    fs.writeFileSync(help, 'unparseable output');
    assert.equal(run().status, 1);
    assert.equal(fs.readFileSync(generated, 'utf8'), original);
});

test('the page script renders the schema and updates the command on input', async () => {
    const { default: schema } = await import('../fields.mjs');
    const node = () => ({
        children: [], value: '', listeners: {},
        append(...items) { this.children.push(...items); },
        prepend(item) { this.children.unshift(item); },
        add(item) { this.children.push(item); },
        setAttribute() {},
        addEventListener(name, fn) { this.listeners[name] = fn; },
    });
    const ids = ['generator_body', 'output', 'input', 'shell', 'field-filter', 'copy',
        'copy-status', 'schema-version', 'fields'];
    const elements = Object.fromEntries(ids.map(id => [id, node()]));
    elements.shell.value = 'powershell';
    const document = {
        getElementById: id => elements[id],
        createElement: node,
        createDocumentFragment: node,
    };
    const src = fs.readFileSync(path.join(__dirname, '..', 'generator.js'), 'utf8');
    vm.runInNewContext(src.replace(/^import .*$/m, '').replace(/^export /m, ''), {
        schema, document, Option: function (text, value) { Object.assign(this, { text, value }); },
    });
    const cards = elements.fields.children[0].children;
    assert.equal(cards.length, schema.fields.length);
    const pattern = cards.find(card => card.children[0].textContent === '--save-pattern');
    pattern.children[2].value = '<SaveName>_<Resolution>';
    elements.input.value = 'https://example.com/video.m3u8';
    elements.generator_body.listeners.input();
    assert.equal(elements.output.value,
        "N_m3u8DL-RE 'https://example.com/video.m3u8' --save-pattern '<SaveName>_<Resolution>'");
    assert.equal(elements.copy.disabled, false);
    elements['field-filter'].value = 'save-pattern';
    elements['field-filter'].listeners.input();
    assert.equal(cards.filter(card => !card.hidden).length, 1);
});
