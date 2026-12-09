// Run with: node --test tests/cli2re.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const project = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(project, 'cli2re.js'), 'utf8');
const html = fs.readFileSync(path.join(project, 'cli2re.html'), 'utf8');
const inputScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find((match) => match[1].includes('convert(e.target.value)'))[1];
const cases = [
    [
        "n_mu8dl-cli \"https://example.com/abc.m3u8\" --workDir \"%USERPROFILE%\\Downloads\\m3u8dl\" --saveName \"abc\" --enableDelAfterDone --disableDateInfo --noProxy",
        "N_m3u8DL-RE \"https://example.com/abc.m3u8\" --save-dir \"%USERPROFILE%\\Downloads\\m3u8dl\" --save-name \"abc\" --del-after-done --no-date-info --use-system-proxy False"
    ],
    [
        "N_m3u8DL-CLI \"https://example.com/v.m3u8?a=1&b=2\" --saveName \"中文 片名\"",
        "N_m3u8DL-RE \"https://example.com/v.m3u8?a=1&b=2\" --save-name \"中文 片名\" --del-after-done false"
    ],
    [
        "N_m3u8DL-CLI https://example.com/v.m3u8 --noProxy",
        "N_m3u8DL-RE https://example.com/v.m3u8 --use-system-proxy False --del-after-done false"
    ],
    [
        "\"C:\\Program Files\\N_m3u8DL-CLI.exe\" \"D:\\Video Files\\index.m3u8\" --saveName \"out\"",
        "N_m3u8DL-RE \"D:\\Video Files\\index.m3u8\" --save-name \"out\" --del-after-done false"
    ],
    [
        "N_m3u8DL-CLI\thttps://example.com/v.m3u8",
        "N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done false"
    ],
    [
        "N_m3u8DL-CLI",
        "转换后的RE命令行将会显示在这里"
    ],
    [
        "N_m3u8DL-CLI --saveName \"out\"",
        "转换后的RE命令行将会显示在这里"
    ],
    [
        "N_m3u8DL-CLI \"https://example.com/v.m3u8",
        "转换后的RE命令行将会显示在这里"
    ],
    [
        "ffmpeg https://example.com/v.m3u8",
        "转换后的RE命令行将会显示在这里"
    ],
    [
        "",
        "转换后的RE命令行将会显示在这里"
    ],
    ["& \"C:\\Tools Folder\\N_m3u8DL-CLI_v3.0.2.exe\" \"D:\\Video Files\\index.m3u8\" --saveName demo","N_m3u8DL-RE \"D:\\Video Files\\index.m3u8\" --save-name \"demo\" --del-after-done false"],
    ["\"C:\\Tools Folder\\N_m3u8DL-CLI_v3.0.2.exe\" \"D:\\Video Files\\index.m3u8\" --saveName demo","N_m3u8DL-RE \"D:\\Video Files\\index.m3u8\" --save-name \"demo\" --del-after-done false"],
    ["& \"C:\\Tools Folder\\N_m3u8DL-CLI.exe\" \"D:\\Video Files\\index.m3u8\" --saveName demo","N_m3u8DL-RE \"D:\\Video Files\\index.m3u8\" --save-name \"demo\" --del-after-done false"],
    ["N_m3u8DL-CLI https://example.com/v.m3u8 --enableDelAfterDone=true","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done"],
    ["N_m3u8DL-CLI https://example.com/v.m3u8 --enableDelAfterDone false","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done False"],
    ["N_m3u8DL-CLI https://example.com/v.m3u8 --enableDelAfterDone=invalid","N_m3u8DL-RE https://example.com/v.m3u8 --del-after-done false"],
    ["& N_m3u8DL-CLI_v3.0.2.exe --help","N_m3u8DL-RE --help"],
    ["&","转换后的RE命令行将会显示在这里"],
    ["& unrelated.exe https://example.com/v.m3u8","转换后的RE命令行将会显示在这里"]
];

function createInputHandler() {
    let onInput;
    const mockElement = () => ({ classList: { add() {} }, appendChild() {} });
    const elements = {
        input: { addEventListener(type, callback) { if (type === 'input') onInput = callback; } },
        output: {},
        'info-box': mockElement(),
    };
    const document = { getElementById: (id) => elements[id], createElement: mockElement };
    const context = vm.createContext({ document, console: { log() {} } });
    vm.runInContext(source, context, { filename: 'cli2re.js' });
    vm.runInContext(inputScript, context, { filename: 'cli2re.html' });
    return (value) => {
        onInput({ target: { value } });
        return elements.output.innerText;
    };
}

for (const [input, expected] of cases) {
    test(input || '(empty input)', () => {
        assert.equal(createInputHandler()(input), expected);
    });
}
