import schema from './fields.mjs';

function quote(value, shell) {
    if (shell === 'powershell') {
        // PowerShell treats smart single quotes as quotes too.
        return "'" + value.replace(/['‘’]/g, char => char + char) + "'";
    }
    return "'" + value.replace(/'/g, "'\\''") + "'";
}

function singleArgument(value) {
    return value.replace(/[\r\n]+/g, '');
}

export function buildCommand(input, shell, fields, values) {
    input = singleArgument(input);
    if (!input.trim()) return '';
    const args = ['N_m3u8DL-RE', quote(input.trim(), shell)];
    for (const field of fields) {
        const value = values.get(field.flag);
        if (field.type === 'flag') {
            if (value === true) args.push(field.flag);
        } else if (field.type === 'boolean') {
            if (value === 'true' || value === 'false') args.push(field.flag, value);
        } else if (value) {
            const parts = field.multiple ? value.split(/\r?\n/).filter(line => line.trim()) : [singleArgument(value)];
            for (const part of parts) args.push(field.flag, quote(part, shell));
        }
    }
    return args.join(' ');
}

function init() {
    const byId = id => document.getElementById(id);
    const form = byId('generator_body');
    const output = byId('output');
    const input = byId('input');
    const shell = byId('shell');
    const filter = byId('field-filter');
    const copy = byId('copy');
    const status = byId('copy-status');
    const controls = new Map();
    byId('schema-version').textContent = '参数来源：N_m3u8DL-RE ' + schema.version.split('+')[0]
        + ' · ' + schema.fields.length + ' 项';

    function create(tag, text) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    const list = document.createDocumentFragment();
    const labels = new Map();
    for (const [index, field] of schema.fields.entries()) {
        const card = create('div');
        card.className = 'input-box';
        const label = create('label', [field.flag, ...field.aliases].join(', '));
        // Don't repeat a long, unbroken list that is already visible in the select.
        const choiceList = field.type === 'choice' ? '(' + field.choices.join('|') + ')' : '';
        const descriptionText = choiceList ? field.description.replace(choiceList, '').trim() : field.description;
        const description = create('small', descriptionText);
        description.className = 'description';
        description.id = 'param-description-' + index;
        const id = 'param-' + index;
        let control;
        if (field.type === 'flag') {
            control = create('input');
            control.type = 'checkbox';
            label.prepend(control);
        } else if (field.type === 'boolean' || field.type === 'choice') {
            control = create('select');
            control.add(new Option(field.defaultValue ? '默认：' + field.defaultValue : '默认（不传）', ''));
            const options = field.type === 'boolean' ? ['true', 'false'] : field.choices;
            for (const choice of options) control.add(new Option(choice, choice));
        } else {
            control = create('textarea');
            control.className = 'wrapped-value';
            control.rows = field.multiple ? 3 : 2;
            control.wrap = 'soft';
            control.spellcheck = false;
            control.setAttribute('autocapitalize', 'off');
            if (!field.multiple) control.setAttribute('data-single-argument', '');
            control.placeholder = field.multiple ? '每行一个值'
                : field.defaultValue ? '默认：' + field.defaultValue : '<' + field.argument + '>';
        }
        control.id = id;
        control.setAttribute('aria-describedby', description.id);
        label.htmlFor = id;
        controls.set(field.flag, control);
        labels.set(card, [field.flag, ...field.aliases, field.description].join(' ').toLowerCase());
        card.append(label, description);
        if (field.type !== 'flag') card.append(control);
        list.append(card);
    }
    byId('fields').append(list);

    function refresh() {
        const values = new Map(schema.fields.map(field => {
            const control = controls.get(field.flag);
            return [field.flag, field.type === 'flag' ? control.checked : control.value];
        }));
        output.value = buildCommand(input.value, shell.value, schema.fields, values);
        copy.disabled = !output.value;
        status.textContent = '';
    }
    form.addEventListener('input', event => {
        const control = event?.target;
        if (control?.hasAttribute('data-single-argument') && /[\r\n]/.test(control.value)) {
            const position = singleArgument(control.value.slice(0, control.selectionStart)).length;
            control.value = singleArgument(control.value);
            control.setSelectionRange(position, position);
        }
        refresh();
    });
    form.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing && event.target.hasAttribute('data-single-argument')) {
            event.preventDefault();
        }
    });
    form.addEventListener('change', refresh);
    form.addEventListener('submit', event => event.preventDefault());
    filter.addEventListener('input', () => {
        const query = filter.value.trim().toLowerCase();
        for (const [card, label] of labels) card.hidden = !label.includes(query);
    });
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(output.value);
            status.textContent = '已复制。';
        } catch {
            output.focus();
            output.select();
            status.textContent = '命令已选中，请手动复制。';
        }
    });
    refresh();
}

if (typeof document !== 'undefined') init();
