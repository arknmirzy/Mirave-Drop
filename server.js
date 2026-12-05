const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3030;

const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'items.json');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ----------------------------------------------------
// Persistence (items.json)
// ----------------------------------------------------
let items = [];

function loadItems() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Verify file-type items still exist on disk
        items = parsed.filter(it => it.type !== 'file' || (it.storedName && fs.existsSync(path.join(UPLOAD_DIR, it.storedName))));
      }
    }
  } catch (err) {
    console.warn('Failed to load items.json:', err.message);
    items = [];
  }
}

function saveItems() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save items.json:', err.message);
  }
}

loadItems();

// ----------------------------------------------------
// Helpers: LAN IP, Device Name, SSE Broadcast
// ----------------------------------------------------
function getLanIp() {
  const nets = os.networkInterfaces();
  const virtualRe = /vethernet|wsl|hyper-v|docker|br-|veth|virbr|vmnet|vboxnet|tailscale|zerotier|tun|tap|utun|awdl|llw/i;
  const preferredRe = /^(en0|en1|enp|eno|eth|wlan|wlp|wi-fi|ethernet)/i;
  let best = null;
  let fallback = '127.0.0.1';

  for (const name of Object.keys(nets)) {
    const isVirtual = virtualRe.test(name);
    const isPreferred = preferredRe.test(name);
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        const isPrivate = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(net.address);
        if (!isVirtual && isPrivate) {
          if (isPreferred || net.address.startsWith('192.168.')) {
            return net.address;
          }
          if (!best) best = net.address;
        }
        if (fallback === '127.0.0.1') fallback = net.address;
      }
    }
  }
  return best || fallback;
}

function detectDevice(req) {
  const rawCustom = (req.headers['x-device-name'] || req.query?.name || '').toString().trim().slice(0, 40);
  if (rawCustom) return rawCustom;

  const uaRaw = (req.headers['user-agent'] || '').toString();
  const ua = uaRaw.toLowerCase();
  const ip = getClientIp(req);
  const hostSuffix = (ip === '127.0.0.1') ? ` (${os.hostname()})` : '';

  if (/iphone/.test(ua)) return 'iPhone';
  if (/ipad/.test(ua)) return 'iPad';
  if (/android/.test(ua)) {
    // Extract device model from Android UA (e.g. "Android 14; SM-S918B Build/...")
    const m = uaRaw.match(/Android\s*[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
    const model = m && m[1] ? m[1].trim() : '';
    if (model && !/^k$/i.test(model) && model.length >= 3 && model.length <= 28) {
      return `Android (${model})`;
    }
    return 'Android';
  }
  if (/mobile/.test(ua)) return 'Mobile';
  if (/macintosh|mac os/.test(ua)) return `Mac${hostSuffix}`;
  if (/windows/.test(ua)) return `Windows PC${hostSuffix}`;
  if (/linux/.test(ua)) return `Linux PC${hostSuffix}`;
  return `Perangkat${hostSuffix}`;
}

function detectBrowser(req) {
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  if (/edg\//.test(ua)) return 'Edge';
  if (/opr\/|opera/.test(ua)) return 'Opera';
  if (/firefox\//.test(ua)) return 'Firefox';
  if (/chrome\/|crios\//.test(ua)) return 'Chrome';
  if (/safari\//.test(ua)) return 'Safari';
  return 'Browser';
}

function getClientIp(req) {
  const raw = (req.ip || req.socket?.remoteAddress || '').toString();
  const clean = raw.replace(/^::ffff:/, '');
  return clean === '::1' ? '127.0.0.1' : (clean || 'LAN');
}

const sseClients = new Map(); // res -> { id, device, browser, kind, ip, connectedAt }

function getConnectedDevices() {
  return Array.from(sseClients.values());
}

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients.keys()) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

// ----------------------------------------------------
// Multer Upload Storage
// ----------------------------------------------------
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 16);
    const uid = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${uid}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024 // 2 GB max per file
  }
});

function sanitizeDisplayName(name = 'file') {
  // Handle UTF-8 filenames sent by browsers
  let decoded = name;
  try {
    decoded = Buffer.from(name, 'latin1').toString('utf8');
  } catch {}
  return decoded.replace(/[\r\n\x00-\x1f\x7f]/g, '').trim() || 'file';
}

function getFileCategory(mime = '', filename = '') {
  const lower = filename.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/.test(lower)) return 'image';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v)$/.test(lower)) return 'video';
  if (mime.startsWith('audio/') || /\.(mp3|flac|wav|m4a|ogg|aac|opus)$/.test(lower)) return 'audio';
  if (mime === 'application/pdf' || /\.pdf$/.test(lower)) return 'pdf';
  if (/\.(zip|rar|7z|tar|gz|apk|ipa|exe|dmg|deb)$/.test(lower)) return 'archive';
  return 'doc';
}

// ----------------------------------------------------
// API Endpoints
// ----------------------------------------------------
app.get('/api/info', async (_req, res) => {
  const lanIp = getLanIp();
  const lanUrl = `http://${lanIp}:${PORT}`;
  const localUrl = `http://localhost:${PORT}`;
  let qrSvg = '';
  try {
    qrSvg = await QRCode.toString(lanUrl, {
      type: 'svg',
      margin: 2,
      width: 180,
      color: { dark: '#09090b', light: '#ffffff' }
    });
  } catch {}

  res.json({
    lanIp,
    port: PORT,
    lanUrl,
    localUrl,
    qrSvg,
    clientCount: sseClients.size,
    devices: getConnectedDevices(),
    itemCount: items.length
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const device = detectDevice(req);
  const kind = /iphone|ipad|android|mobile/i.test(device) ? 'mobile' : 'desktop';
  const clientInfo = {
    id: crypto.randomBytes(6).toString('hex'),
    device,
    browser: detectBrowser(req),
    kind,
    ip: getClientIp(req),
    connectedAt: Date.now()
  };

  sseClients.set(res, clientInfo);
  const devices = getConnectedDevices();
  res.write(`event: connected\ndata: ${JSON.stringify({ selfId: clientInfo.id, clientCount: sseClients.size, devices })}\n\n`);
  broadcast('clients', { clientCount: sseClients.size, devices });

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
    broadcast('clients', { clientCount: sseClients.size, devices: getConnectedDevices() });
  });
});

app.get('/api/items', (_req, res) => {
  res.json({ items });
});

app.post('/api/upload', upload.array('files', 50), (req, res) => {
  const uploaded = req.files || [];
  if (uploaded.length === 0) {
    return res.status(400).json({ error: 'Tidak ada file yang diunggah' });
  }

  const device = detectDevice(req);
  const added = [];

  for (const f of uploaded) {
    const originalName = sanitizeDisplayName(f.originalname);
    const entry = {
      id: crypto.randomBytes(8).toString('hex'),
      type: 'file',
      name: originalName,
      storedName: f.filename,
      mimeType: f.mimetype || 'application/octet-stream',
      category: getFileCategory(f.mimetype, originalName),
      size: f.size,
      device,
      createdAt: Date.now()
    };
    items.unshift(entry);
    added.push(entry);
  }

  saveItems();
  broadcast('items_added', { items: added });
  res.json({ ok: true, items: added });
});

app.post('/api/text', (req, res) => {
  const rawText = (req.body?.text || '').toString().trim();
  if (!rawText) {
    return res.status(400).json({ error: 'Teks tidak boleh kosong' });
  }

  const isUrl = /^https?:\/\/[^\s]+$/i.test(rawText);
  const entry = {
    id: crypto.randomBytes(8).toString('hex'),
    type: 'text',
    text: rawText,
    isUrl,
    device: detectDevice(req),
    createdAt: Date.now()
  };

  items.unshift(entry);
  saveItems();
  broadcast('items_added', { items: [entry] });
  res.json({ ok: true, item: entry });
});

app.get('/api/files/:id', (req, res) => {
  const entry = items.find(it => it.id === req.params.id && it.type === 'file');
  if (!entry) {
    return res.status(404).json({ error: 'File tidak ditemukan' });
  }

  const filePath = path.join(UPLOAD_DIR, path.basename(entry.storedName));
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File sudah tidak ada di disk' });
  }

  if (req.query.download === '1') {
    return res.download(filePath, entry.name);
  }

  res.setHeader('Content-Type', entry.mimeType || 'application/octet-stream');
  res.sendFile(filePath);
});

app.delete('/api/items/:id', (req, res) => {
  const idx = items.findIndex(it => it.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Item tidak ditemukan' });
  }

  const [removed] = items.splice(idx, 1);
  if (removed.type === 'file' && removed.storedName) {
    const filePath = path.join(UPLOAD_DIR, path.basename(removed.storedName));
    if (fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
  }

  saveItems();
  broadcast('item_deleted', { id: removed.id });
  res.json({ ok: true, id: removed.id });
});

app.delete('/api/items', (_req, res) => {
  for (const it of items) {
    if (it.type === 'file' && it.storedName) {
      const filePath = path.join(UPLOAD_DIR, path.basename(it.storedName));
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch {}
      }
    }
  }
  items = [];
  saveItems();
  broadcast('items_cleared', {});
  res.json({ ok: true });
});

// ----------------------------------------------------
// Start Server
// ----------------------------------------------------
app.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp();
  console.log('');
  console.log('======================================================');
  console.log('  MIRAVE DROP - INSTANT LAN FILE & CLIPBOARD TRANSFER ');
  console.log('======================================================');
  console.log(`  Desktop (PC):  http://localhost:${PORT}`);
  console.log(`  Mobile (HP):   http://${lanIp}:${PORT}`);
  console.log('======================================================');
  console.log('');
});
