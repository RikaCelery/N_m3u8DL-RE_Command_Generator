const placeholder = '转换后的RE命令行将会显示在这里';

const valueOptions = new Map(Object.entries({
    workdir: '--save-dir',
    savename: '--save-name',
    baseurl: '--base-url',
    maxthreads: '--thread-count',
    minthreads: '--thread-count',
    retrycount: '--download-retry-count',
    timeout: '--http-request-timeout',
    usekeyfile: '--custom-hls-key',
    usekeybase64: '--custom-hls-key',
    usekeyiv: '--custom-hls-iv',
    downloadrange: '--custom-range',
    liverecdur: '--live-record-limit',
    proxyaddress: '--custom-proxy',
    headers: '--header',
}));
const switchOptions = new Map(Object.entries({
    enabledelafterdone: ['--del-after-done'],
    enablebinarymerge: ['--binary-merge'],
    enableparseonly: ['--skip-download'],
    disabledateinfo: ['--no-date-info'],
    disableintegritycheck: ['--check-segments-count', false],
    nomerge: ['--skip-merge'],
    noproxy: ['--use-system-proxy', false],
}));
const unsupported = new Map([
    ['muxsetjson', true], ['stopspeed', true], ['maxspeed', true],
    ['enablemuxfaststart', false], ['enableaudioonly', false],
    ['registerurlprotocol', false], ['unregisterurlprotocol', false],
    ['enablechacha20', false], ['chacha20keybase64', true], ['chacha20noncebase64', true],
]);

// Preserve the original spelling and quotes of arguments. Do not expand shell variables or run input.
function tokenize(line) {
    const parts = [];
    const token = /(?:"(?:\\["\\]|[^"])*"|'(?:[^']|'')*'|[^\s"'])+/y;
    let index = 0;
    while (index < line.length) {
        if (/\s/.test(line[index])) {
            index++;
            continue;
        }
        token.lastIndex = index;
        const match = token.exec(line);
        if (!match || (token.lastIndex < line.length && !/\s/.test(line[token.lastIndex]))) return null;
        parts.push(match[0]);
        index = token.lastIndex;
    }
    return parts;
}

function unquote(raw) {
    return raw.replace(/^(["'])([\s\S]*)\1$/, '$2');
}

function quote(raw) {
    if (/^(['"])[\s\S]*\1$/.test(raw)) return raw;
    return '"' + raw.replace(/"/g, '\\"') + '"';
}

function inputArgument(raw) {
    return /[&|;<>]/.test(raw) ? quote(raw) : raw;
}

function parseFlag(raw) {
    return /^--([a-z][\w-]*)(?:=(.*))?$/i.exec(raw);
}

function convert(commandLine) {
    cleanInfoBox();
    const tokens = tokenize(commandLine.trim());
    // PowerShell uses a standalone call operator before a quoted executable path.
    if (tokens?.[0] === '&') tokens.shift();
    if (!tokens?.length) return placeholder;
    const exe = unquote(tokens[0]).split(/[\\/]/).pop();
    if (!/^n_m(?:3u|u)8dl-cli(?:_v\d+\.\d+\.\d+)?(?:\.exe)?$/i.test(exe)) return placeholder;
    if (tokens.length === 2 && ['--help', '-h', '-?', '--version'].includes(tokens[1])) {
        return 'N_m3u8DL-RE ' + tokens[1];
    }
    const input = tokens[1];
    if (!input || !unquote(input) || /^--/.test(unquote(input))) return placeholder;

    const entries = [];
    for (let index = 2; index < tokens.length; index++) {
        const original = tokens[index];
        const option = parseFlag(original);
        if (!option) {
            writeInfo(original, '', 'unknown', '未识别，未复制到命令');
            continue;
        }
        const flag = '--' + option[1];
        const key = option[1].toLowerCase();
        const expectsValue = valueOptions.has(key) || unsupported.get(key);
        let raw = option[2];
        if (expectsValue && raw === undefined && tokens[index + 1] !== undefined && !/^--/.test(tokens[index + 1])) {
            raw = tokens[++index];
        }
        if (switchOptions.has(key) && raw === undefined && /^(true|false)$/i.test(tokens[index + 1] ?? '')) {
            raw = tokens[++index];
        }
        entries.push({ flag, key, raw });
    }

    const args = ['N_m3u8DL-RE', inputArgument(input)];
    const useMaxThreads = entries.some(({ key, raw }) => key === 'maxthreads' && raw && unquote(raw));
    let wroteThreadCount = false;
    let wroteCleanup = false;

    for (const { flag, key, raw } of entries) {
        if (valueOptions.has(key) && (!raw || !unquote(raw))) {
            writeInfo(flag, '', 'error', '缺少参数值');
        } else if (key === 'headers') {
            const separator = raw.startsWith("'") ? "'" : '"';
            const headers = unquote(raw).split('|');
            const valid = headers.filter(header => /^[^:\s][^:]*:/.test(header));
            for (const header of valid) {
                const escaped = separator === "'" ? header.replace(/'/g, "''") : header.replace(/"/g, '\\"');
                args.push('--header', separator + escaped + separator);
            }
            writeInfo(flag, raw, valid.length === headers.length ? 'ok' : 'error',
                valid.length === headers.length ? undefined : '跳过格式不正确的请求头');
        } else if (valueOptions.has(key)) {
            const target = valueOptions.get(key);
            if (target === '--thread-count' && (wroteThreadCount || (key === 'minthreads' && useMaxThreads))) {
                writeInfo(flag, raw, 'drop', 'RE 只有一个线程数选项，优先使用 maxThreads');
                continue;
            }
            if (target === '--thread-count') wroteThreadCount = true;
            args.push(target, quote(raw));
            writeInfo(flag, raw, 'ok');
        } else if (switchOptions.has(key)) {
            const [target, emitWhenEnabled = true] = switchOptions.get(key);
            const explicit = raw === undefined ? undefined : unquote(raw).toLowerCase();
            if (explicit !== undefined && explicit !== 'true' && explicit !== 'false') {
                writeInfo(flag, raw, 'error', '开关只能用 true 或 false');
                continue;
            }
            const enabled = explicit !== 'false';
            if (key === 'enabledelafterdone') wroteCleanup = true;
            args.push(target);
            if (!emitWhenEnabled || !enabled) {
                args.push((emitWhenEnabled === enabled) ? 'True' : 'False');
            }
            writeInfo(flag, raw ?? '', 'ok');
        } else if (unsupported.has(key)) {
            writeInfo(flag, raw ?? '', 'drop', '没有可靠的一对一转换');
        } else {
            writeInfo(flag, raw ?? '', 'unknown', '未识别，未复制到命令');
        }
    }

    // CLI keeps temporary segments by default, while RE deletes them.
    if (!wroteCleanup) args.push('--del-after-done', 'false');
    return args.join(' ');
}

function cleanInfoBox() {
    document.getElementById('info-box').innerHTML = '';
}

function writeInfo(argName, argOption, type, details) {
    const box = document.getElementById('info-box');
    const info = document.createElement('div');
    info.classList.add('info', type);
    const name = document.createElement('div');
    name.classList.add('arg-name');
    name.innerText = details ? argName + '（' + details + '）' : argName;
    const option = document.createElement('div');
    option.classList.add('arg-option');
    option.innerText = argOption;
    info.appendChild(name);
    info.appendChild(option);
    box.appendChild(info);
}
