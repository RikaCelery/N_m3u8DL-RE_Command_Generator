const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const project = path.resolve(__dirname, '..');
const assets = {
    '/index.html': 'text/html',
    '/cli2re.html': 'text/html',
    '/generator.js': 'text/javascript',
    '/fields.mjs': 'text/javascript',
    '/cli2re.js': 'text/javascript',
    '/darkmode.js': 'text/javascript',
    '/style.css': 'text/css',
    '/button-style.css': 'text/css',
};
const pagesPrefix = '/N_m3u8DL-RE_Command_Generator';

function createPreviewServer() {
    return createServer(async (request, response) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
        }
        let url = request.url.split('?')[0];
        if (url.startsWith(pagesPrefix + '/')) url = url.slice(pagesPrefix.length);
        if (url === '/') url = '/index.html';
        if (!Object.hasOwn(assets, url)) {
            response.writeHead(404).end();
            return;
        }
        try {
            const body = await readFile(path.join(project, url.slice(1)));
            response.writeHead(200, {
                'Content-Type': assets[url] + '; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
            }).end(request.method === 'HEAD' ? undefined : body);
        } catch (error) {
            response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
        }
    });
}

if (require.main === module) {
    const port = Number(process.argv[2] ?? 8000);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        console.error('预览端口必须是 0–65535 的整数。');
        process.exitCode = 1;
    } else {
        const server = createPreviewServer();
        server.once('error', error => {
            console.error('无法启动预览：' + error.message);
            process.exitCode = 1;
        });
        server.listen(port, '127.0.0.1', () => {
            console.log('本地预览：http://127.0.0.1:' + server.address().port + '/');
        });
    }
}

module.exports = { createPreviewServer };
