'use strict';
const http = require('http');
const fs   = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { loadRules }         = require('./rules.js');
const { createHub, MAX_MSG_BYTES, RATE } = require('./hub.js');

const DIST_DIR = path.join(__dirname, '../web/dist');
const SOLO_HTML = path.join(__dirname, '../index.html');
const RULES_JS  = path.join(__dirname, '../rules.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.mjs':  'application/javascript',
  '.css':  'text/css',
  '.svg':  'image/svg+xml',
  '.json': 'application/json',
  '.png':  'image/png',
  '.ico':  'image/x-icon',
  '.map':  'application/json'
};

function serveFile(res, filePath, mime) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime || 'application/octet-stream' });
    res.end(data);
  });
}

function startServer(port) {
  const rules = loadRules();
  const hub   = createHub({ rules });

  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];

    // /solo/ and /solo → single-player HTML
    if (url === '/solo' || url === '/solo/') {
      serveFile(res, SOLO_HTML, 'text/html; charset=utf-8');
      return;
    }

    // /solo/rules.js → root rules.js
    if (url === '/solo/rules.js') {
      serveFile(res, RULES_JS, 'application/javascript');
      return;
    }

    // /rules.js → root rules.js
    if (url === '/rules.js') {
      serveFile(res, RULES_JS, 'application/javascript');
      return;
    }

    // SPA routes: / and /r/<anything> → web/dist/index.html
    if (url === '/' || url.startsWith('/r/')) {
      if (!fs.existsSync(DIST_DIR)) {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('Build not found — run npm run build first');
        return;
      }
      serveFile(res, path.join(DIST_DIR, 'index.html'), 'text/html; charset=utf-8');
      return;
    }

    // Static assets from web/dist — prevent path traversal
    const safePath = path.resolve(DIST_DIR, '.' + url);
    if (!safePath.startsWith(DIST_DIR + path.sep) && safePath !== DIST_DIR) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Bad request');
      return;
    }

    const ext  = path.extname(safePath);
    serveFile(res, safePath, MIME[ext] || 'application/octet-stream');
  });

  // WebSocket server
  const wss        = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MSG_BYTES });
  const pingTimers = new Set(); // track all active intervals so close() can clear them

  wss.on('connection', ws => {
    // Rate limiter state
    let count       = 0;
    let windowStart = Date.now();
    let isAlive     = true;

    // Build the send function; detect replaced → close old socket proactively
    const cid = hub.open(obj => {
      try {
        ws.send(JSON.stringify(obj));
      } catch (_) { /* socket already closing */ }
      // If the hub evicted this connection (replaced by a new tab), close it
      if (obj && obj.t === 'error' && obj.code === 'replaced') {
        ws.close(1000, 'replaced');
      }
    });

    // Heartbeat: ping every 30 s, terminate if no pong within the interval
    const pingInterval = setInterval(() => {
      if (!isAlive) { ws.terminate(); return; }
      isAlive = false;
      ws.ping();
    }, 30000);
    pingTimers.add(pingInterval);

    ws.on('error', err => { /* swallow; 'close' fires next and calls hub.close */ });
    ws.on('pong', () => { isAlive = true; });

    ws.on('message', data => {
      // Rate limiting: sliding window, 1-second bucket
      const now = Date.now();
      if (now - windowStart >= 1000) {
        count       = 0;
        windowStart = now;
      }
      count++;
      if (count > RATE) {
        ws.close(1008, 'rate limit exceeded');
        return;
      }

      let obj;
      try {
        obj = JSON.parse(data.toString());
      } catch (_) {
        ws.close(1007, 'bad JSON');
        return;
      }

      // The hub contains its own errors; this is the last line of defence so
      // one bad message can never take down every room on the server.
      try { hub.message(cid, obj); }
      catch (err) { console.error('[ws] message failed:', err); }
    });

    ws.on('close', () => {
      clearInterval(pingInterval);
      pingTimers.delete(pingInterval);
      try { hub.close(cid); }
      catch (err) { console.error('[ws] close failed:', err); }
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, () => {
      const { port: actualPort } = server.address();
      resolve({
        port: actualPort,
        close: () => new Promise(res => {
          // Dispose hub (clears all game/room/seat timers).
          hub.dispose();
          // Terminate all WS clients and clear their ping timers immediately.
          for (const ws of wss.clients) ws.terminate();
          for (const id of pingTimers) clearInterval(id);
          pingTimers.clear();
          if (server.closeAllConnections) server.closeAllConnections();
          server.close(res);
        })
      });
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8790;
  startServer(port).then(({ port: p }) => {
    console.log(`DNA Duel listening on port ${p}`);
  });
}

module.exports = { startServer };
