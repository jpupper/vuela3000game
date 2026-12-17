const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '8000', 10);
const CONFIG_FILE = path.join(ROOT, 'config.json');
const RANKINGS_FILE = path.join(ROOT, 'rankings.json');
const RANKINGS_BACKUP_FILE = path.join(ROOT, 'rankings.backup.json');
const CUSTOM_SHIP_DIR = path.join(ROOT, 'img', 'vuelapelucas');
const CUSTOM_SHIP_FILE = path.join(CUSTOM_SHIP_DIR, 'custom-ship.png');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.frag': 'text/plain; charset=utf-8',
    '.vert': 'text/plain; charset=utf-8',
    '.glsl': 'text/plain; charset=utf-8',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg'
};

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload, null, 2);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function readBody(req, maxBytes = 15 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', chunk => {
            total += chunk.length;
            if (total > maxBytes) {
                reject(new Error('Body demasiado grande'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

function readJsonFile(filePath, fallback) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        const raw = fs.readFileSync(filePath, 'utf8');
        if (!raw.trim()) return fallback;
        return JSON.parse(raw);
    } catch (e) {
        console.error('[Server] Error leyendo', filePath, e.message);
        return fallback;
    }
}

function writeJsonFile(filePath, data) {
    const tmp = filePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, filePath);
}

const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    // --- API: config.json ---
    if (pathname === '/api/config') {
        if (req.method === 'GET') {
            const cfg = readJsonFile(CONFIG_FILE, null);
            return sendJson(res, 200, { ok: true, config: cfg });
        }
        if (req.method === 'POST') {
            try {
                const raw = await readBody(req);
                const parsed = JSON.parse(raw);
                const toSave = parsed && typeof parsed === 'object' && parsed.config ? parsed.config : parsed;
                writeJsonFile(CONFIG_FILE, toSave);
                return sendJson(res, 200, { ok: true, file: 'config.json' });
            } catch (e) {
                return sendJson(res, 400, { ok: false, error: e.message });
            }
        }
        return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    }

    // --- API: rankings.json (persistencia historica forever + backup automatico) ---
    if (pathname === '/api/rankings') {
        if (req.method === 'GET') {
            let rankings = readJsonFile(RANKINGS_FILE, null);
            if (!Array.isArray(rankings)) {
                rankings = readJsonFile(RANKINGS_BACKUP_FILE, []);
            }
            rankings = Array.isArray(rankings) ? rankings : [];
            rankings.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
            return sendJson(res, 200, { ok: true, rankings });
        }
        if (req.method === 'POST') {
            try {
                const raw = await readBody(req);
                const parsed = JSON.parse(raw);
                const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.rankings) ? parsed.rankings : []);
                if (fs.existsSync(RANKINGS_FILE)) {
                    try { fs.copyFileSync(RANKINGS_FILE, RANKINGS_BACKUP_FILE); } catch (_) {}
                }
                list.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
                writeJsonFile(RANKINGS_FILE, list);
                return sendJson(res, 200, { ok: true, file: 'rankings.json', count: list.length, rankings: list });
            } catch (e) {
                return sendJson(res, 400, { ok: false, error: e.message });
            }
        }
        return sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    }

    // --- API: agregar 1 puntaje de forma atomica (nunca pisa ni borra registros previos) ---
    if (pathname === '/api/rankings/add' && req.method === 'POST') {
        try {
            const raw = await readBody(req);
            const parsed = JSON.parse(raw);
            const name = String(parsed.name || 'AAA').toUpperCase().slice(0, 12);
            const score = Number(parsed.score) || 0;

            let existing = readJsonFile(RANKINGS_FILE, null);
            if (!Array.isArray(existing)) {
                existing = readJsonFile(RANKINGS_BACKUP_FILE, []);
            }
            if (!Array.isArray(existing)) existing = [];

            if (fs.existsSync(RANKINGS_FILE)) {
                try { fs.copyFileSync(RANKINGS_FILE, RANKINGS_BACKUP_FILE); } catch (_) {}
            }

            existing.push({
                name,
                score,
                date: new Date().toISOString()
            });
            existing.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
            writeJsonFile(RANKINGS_FILE, existing);

            return sendJson(res, 200, {
                ok: true,
                file: 'rankings.json',
                count: existing.length,
                rankings: existing
            });
        } catch (e) {
            return sendJson(res, 400, { ok: false, error: e.message });
        }
    }

    // --- API: guardar PNG de nave personalizada en disco ---
    if (pathname === '/api/custom-ship' && req.method === 'POST') {
        try {
            const raw = await readBody(req);
            const parsed = JSON.parse(raw);
            const dataUrl = String(parsed.dataUrl || '');
            const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (!match) {
                return sendJson(res, 400, { ok: false, error: 'Formato de imagen invalido' });
            }
            const extMap = { png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp', gif: 'gif' };
            const ext = extMap[match[1].toLowerCase()] || 'png';
            const filename = 'custom-ship.' + ext;
            const outPath = path.join(CUSTOM_SHIP_DIR, filename);
            fs.mkdirSync(CUSTOM_SHIP_DIR, { recursive: true });
            fs.writeFileSync(outPath, Buffer.from(match[2], 'base64'));
            return sendJson(res, 200, { ok: true, path: 'img/vuelapelucas/' + filename });
        } catch (e) {
            return sendJson(res, 400, { ok: false, error: e.message });
        }
    }

    // --- Archivos estaticos ---
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        return res.end('Method not allowed');
    }

    let relPath = pathname === '/' ? '/index.html' : pathname;
    const resolved = path.normalize(path.join(ROOT, relPath));
    if (!resolved.startsWith(ROOT)) {
        res.writeHead(403);
        return res.end('Forbidden');
    }

    fs.stat(resolved, (err, stat) => {
        if (err) {
            res.writeHead(404);
            return res.end('Not found');
        }
        const target = stat.isDirectory() ? path.join(resolved, 'index.html') : resolved;
        const ext = path.extname(target).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';

        res.writeHead(200, {
            'Content-Type': mime,
            'Cache-Control': ext === '.json' || ext === '.js' || ext === '.frag' ? 'no-cache' : 'public, max-age=60'
        });
        if (req.method === 'HEAD') return res.end();
        const stream = fs.createReadStream(target);
        stream.on('error', () => {
            if (!res.headersSent) res.writeHead(500);
            res.end();
        });
        stream.pipe(res);
    });
});

server.listen(PORT, () => {
    console.log(`VuelaGame servidor Node activo en http://localhost:${PORT}`);
    console.log(`Config JSON   : ${CONFIG_FILE}`);
    console.log(`Rankings JSON : ${RANKINGS_FILE}`);
});
