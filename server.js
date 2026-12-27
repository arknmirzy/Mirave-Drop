const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { isIP } = require('net');

const app = express();
const PORT = process.env.PORT || 3030;
const MIRAVE_PIN = (process.env.MIRAVE_PIN || '').trim();

const IS_VERCEL = process.env.VERCEL === '1';
const UPLOAD_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'mirave-drop-uploads') : path.join(__dirname, 'uploads');
const DATA_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'mirave-drop-data') : path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'items.json');
const MAX_ITEMS = 500;
const MAX_SSE_CLIENTS = 50;
const MAX_TEXT_LENGTH = 500_000;
const ITEM_ID_RE = /^[a-f0-9]{16}$/;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

app.disable('x-powered-by');

// Security headers (CSP, clickjacking, MIME sniffing, referrer, permissions)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  );
  next();
});

// Hanya terima alamat yang memang milik mesin ini (mencegah DNS rebinding)
function hostAllowed(req) {
  if (IS_VERCEL) return true;
  try {
    const h = new URL(`http://${req.headers.host || ""}`).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || isIP(h) || h.endsWith(".local") || h === os.hostname().toLowerCase()) return true;
    return (process.env.ALLOWED_HOSTS || "").split(",").map((s) => s.trim().toLowerCase()).includes(h);
  } catch {
    return false;
  }
}

// Origin harus sama persis dengan alamat server, kecuali didaftarkan di CORS_ORIGINS
function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  const extra = (process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (extra.includes(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const reqHost = String((IS_VERCEL && req.headers["x-forwarded-host"]) || req.headers.host || "")
      .split(",")[0].trim().toLowerCase();
    return u.host.toLowerCase() === reqHost;
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  if (!hostAllowed(req)) return res.status(403).json({ error: "Host not allowed." });
  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin, req)) {
    return res.status(403).json({ error: "Origin not allowed." });
  }
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Device-Name, X-Mirave-Pin");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  if (["POST", "PUT", "DELETE", "PATCH"].includes(req.method)) {
    const fetchSite = req.headers["sec-fetch-site"];
    if (fetchSite === "cross-site" && !origin) {
      return res.status(403).json({ error: "Cross-site request blocked." });
    }
  }
  next();
});

// Sliding-window rate limiter
const rateBuckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of rateBuckets.entries()) {
    if (now > b.resetAt) rateBuckets.delete(k);
  }
}, 60_000).unref();

let limiterCount = 0;
function rateLimit(maxReqs, windowMs) {
  const limiterId = ++limiterCount; // satu ember per pembatas, bukan per alamat URL
  return (req, res, next) => {
    const ip = getClientIp(req);
    const key = `${ip}:${limiterId}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > maxReqs) {
      return res.status(429).json({ error: "Too many requests, try again shortly." });
    }
    next();
  };
}

// Ruang pribadi per PIN. MIRAVE_PIN (opsional) menjadi kode akses tambahan ke server.
const SESSION_COOKIE = "mirave_drop_session";

function loadSecret() {
  if (process.env.MIRAVE_SECRET) return process.env.MIRAVE_SECRET;
  // Di Vercel tiap instance harus memakai kunci yang sama, kalau tidak sesi hilang saat refresh
  if (IS_VERCEL) {
    const seed = `${process.env.VERCEL_PROJECT_ID || ""}:${process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_URL || ""}`;
    return crypto.createHash("sha256").update(`mirave:${seed}`).digest("hex");
  }
  const file = path.join(DATA_DIR, "secret");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    const secret = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  }
}
const SERVER_SECRET = loadSecret();
const sign = (room) => crypto.createHmac("sha256", SERVER_SECRET + MIRAVE_PIN).update(room).digest("hex");

function safeEqual(x, y) {
  const a = Buffer.from(String(x));
  const b = Buffer.from(String(y));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sessionRoom(req) {
  const found = String(req.headers.cookie || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!found) return "";
  const [room, signature] = found.slice(SESSION_COOKIE.length + 1).split(".");
  return /^[a-f0-9]{32}$/.test(room) && signature && safeEqual(signature, sign(room)) ? room : "";
}

function weakPin(pin) {
  return /^(.)\1+$/.test(pin) || "01234567890".includes(pin) || "09876543210".includes(pin);
}

// Maksimal 10 percobaan masuk per 10 menit untuk tiap alamat IP
const loginAttempts = new Map();
function tooManyAttempts(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  let a = loginAttempts.get(ip);
  if (!a || now > a.resetAt) a = { count: 0, resetAt: now + 10 * 60_000 };
  a.count += 1;
  if (loginAttempts.size > 5000) loginAttempts.clear();
  loginAttempts.set(ip, a);
  return a.count > 10;
}

function requireRoom(req, res, next) {
  if (sessionRoom(req)) return next();
  res.status(401).json({ error: "Enter your PIN first." });
}

function setSessionCookie(res, value, maxAge) {
  const secure = IS_VERCEL ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
}

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny' }));
app.get("/api/session", (req, res) => {
  res.json({ ok: Boolean(sessionRoom(req)), access: Boolean(MIRAVE_PIN) });
});
// Daftar ruang yang sudah dibuat. Di Vercel tidak ada penyimpanan tetap, jadi tidak diperiksa.
const ROOMS_FILE = path.join(DATA_DIR, "rooms.json");
function readRooms() {
  try {
    return new Set(JSON.parse(fs.readFileSync(ROOMS_FILE, "utf8")));
  } catch {
    return new Set();
  }
}
const roomExists = (room) => readRooms().has(room) || (loadItems(), items.some((it) => it.roomId === room));

function checkPinRequest(req, res) {
  if (tooManyAttempts(req)) {
    res.status(429).json({ error: "Too many attempts. Wait 10 minutes." });
    return "";
  }
  const pin = String(req.body?.pin ?? "");
  if (MIRAVE_PIN && !safeEqual(req.body?.access ?? "", MIRAVE_PIN)) {
    res.status(401).json({ error: "Wrong server access code." });
    return "";
  }
  if (pin.length < 6 || pin.length > 64 || weakPin(pin)) {
    res.status(400).json({ error: "PIN needs at least 6 characters and can't be a sequence or one repeated character." });
    return "";
  }
  return crypto.scryptSync(pin, SERVER_SECRET, 16).toString("hex");
}

app.post("/api/register", express.json({ limit: "1kb" }), (req, res) => {
  const room = checkPinRequest(req, res);
  if (!room) return;
  if (!IS_VERCEL) {
    if (roomExists(room)) return res.status(409).json({ error: "This PIN is already in use. Pick another one or sign in." });
    const rooms = readRooms().add(room);
    if (rooms.size > 1000) return res.status(429).json({ error: "Too many PINs on this server." });
    fs.writeFileSync(ROOMS_FILE, JSON.stringify([...rooms]), { mode: 0o600 });
  }
  res.json({ ok: true });
});

app.post("/api/login", express.json({ limit: "1kb" }), (req, res) => {
  const room = checkPinRequest(req, res);
  if (!room) return;
  if (!IS_VERCEL && !roomExists(room)) {
    return res.status(404).json({ error: "PIN not found. Create it first." });
  }
  // File lama (sebelum ada PIN) dipindahkan ke ruang pertama yang masuk dari komputer server
  if (!IS_VERCEL && getClientIp(req) === "127.0.0.1") {
    loadItems();
    const old = items.filter((it) => (it.roomId || "lan") === "lan");
    if (old.length) {
      old.forEach((it) => { it.roomId = room; });
      saveItems();
    }
  }
  setSessionCookie(res, `${room}.${sign(room)}`, 30 * 24 * 3600);
  res.json({ ok: true });
});
app.post("/api/logout", (req, res) => {
  setSessionCookie(res, "", 0);
  res.json({ ok: true });
});
app.use('/api', rateLimit(900, 60_000), requireRoom);

// Batas total ruang disk agar upload tidak bisa memenuhi penyimpanan
const MAX_DISK_BYTES = (Number(process.env.MIRAVE_MAX_DISK_GB) || 10) * 1024 ** 3;

function diskUsed() {
  let total = 0;
  for (const dir of [UPLOAD_DIR]) {
    try {
      for (const name of fs.readdirSync(dir)) total += fs.statSync(path.join(dir, name)).size;
    } catch {}
  }
  return total;
}

function checkDisk(req, res, next) {
  if (diskUsed() + (Number(req.headers["content-length"]) || 0) > MAX_DISK_BYTES) {
    return res.status(413).json({ error: "Storage is full. Delete old files first." });
  }
  next();
}

// ----------------------------------------------------
// Persistence (items.json)
// ----------------------------------------------------
let items = [];
let lastLoadedMtime = 0;

function loadItems(force = false) {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const stat = fs.statSync(DATA_FILE);
      if (!force && stat.mtimeMs <= lastLoadedMtime) return;
      lastLoadedMtime = stat.mtimeMs;
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Verify file-type items still exist on disk and keep newest-first order
        items = parsed
          .filter(it => it.type !== 'file' || (it.storedName && fs.existsSync(path.join(UPLOAD_DIR, it.storedName))))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      }
    }
  } catch (err) {
    console.warn('Failed to load items.json:', err.message);
    if (force) items = [];
  }
}

function saveItems() {
  try {
    items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(items, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
    try { lastLoadedMtime = fs.statSync(DATA_FILE).mtimeMs; } catch {}
  } catch (err) {
    console.error('Failed to save items.json:', err.message);
  }
}

function toPublicItem(it) {
  if (!it) return null;
  const { storedName, ...pub } = it;
  return pub;
}

loadItems(true);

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
  const fwd = IS_VERCEL ? (req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '') : '';
  const firstFwd = typeof fwd === 'string' ? fwd.split(',')[0].trim() : '';
  const raw = (firstFwd || req.ip || req.socket?.remoteAddress || '').toString();
  const clean = raw.replace(/^::ffff:/, '');
  return clean === '::1' ? '127.0.0.1' : (clean || 'LAN');
}

const sseClients = new Map(); // res -> { id, roomId, device, browser, kind, ip, connectedAt }

function getRoomId(req) {
  return sessionRoom(req);
}

// Beberapa tab dari perangkat yang sama dihitung sekali
function getConnectedDevices(roomId = 'lan') {
  const byId = new Map();
  for (const c of sseClients.values()) {
    if ((c.roomId || 'lan') === roomId) byId.set(c.id, c);
  }
  return Array.from(byId.values());
}

function broadcast(roomId, event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [res, info] of sseClients.entries()) {
    if ((info.roomId || 'lan') !== roomId) continue;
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
  let decoded = String(name || 'file');
  if (/[ÃÂÐÑ]/.test(decoded)) {
    try {
      const utf8 = Buffer.from(decoded, 'latin1').toString('utf8');
      if (!utf8.includes('\uFFFD')) decoded = utf8;
    } catch {}
  }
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
app.get('/api/info', async (req, res) => {
  loadItems();
  const roomId = getRoomId(req);
  const lanIp = getLanIp();
  const host = req.headers.host || '';
  const lanUrl = IS_VERCEL && host
    ? `https://${host}/?room=${encodeURIComponent(roomId)}`
    : `http://${lanIp}:${PORT}`;
  const localUrl = IS_VERCEL && host ? lanUrl : `http://localhost:${PORT}`;
  let qrSvg = '';
  try {
    qrSvg = await QRCode.toString(lanUrl, {
      type: 'svg',
      margin: 2,
      width: 180,
      color: { dark: '#09090b', light: '#ffffff' }
    });
  } catch {}

  const roomDevices = getConnectedDevices(roomId);
  const roomItemsCount = items.filter((it) => (it.roomId || 'lan') === roomId).length;
  res.json({
    lanIp: IS_VERCEL && host ? host : lanIp,
    port: IS_VERCEL ? 443 : PORT,
    lanUrl,
    localUrl,
    qrSvg,
    roomId,
    cloud: IS_VERCEL,
    clientCount: roomDevices.length,
    devices: roomDevices,
    itemCount: roomItemsCount
  });
});

app.get('/api/events', (req, res) => {
  const clientIp = getClientIp(req);
  let ipCount = 0;
  for (const info of sseClients.values()) {
    if (info.ip === clientIp) ipCount++;
  }
  if (sseClients.size >= MAX_SSE_CLIENTS || ipCount >= 12) {
    return res.status(503).json({ error: 'Too many active connections' });
  }
  const roomId = getRoomId(req);
  const rawDevId = (req.query?.deviceId || req.headers['x-mirave-device'] || '').toString().trim();
  const deviceId = /^[a-zA-Z0-9_-]{6,48}$/.test(rawDevId) ? rawDevId : '';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const device = detectDevice(req);
  const browser = detectBrowser(req);
  const kind = /iphone|ipad|android|mobile/i.test(device) ? 'mobile' : 'desktop';

  const clientInfo = {
    id: deviceId || crypto.randomBytes(6).toString('hex'),
    deviceId,
    roomId,
    device,
    browser,
    kind,
    ip: clientIp,
    connectedAt: Date.now()
  };

  sseClients.set(res, clientInfo);
  const devices = getConnectedDevices(roomId);
  res.write(`event: connected\ndata: ${JSON.stringify({ selfId: clientInfo.id, clientCount: devices.length, devices })}\n\n`);
  broadcast(roomId, 'clients', { clientCount: devices.length, devices });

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
    const leftDevices = getConnectedDevices(roomId);
    broadcast(roomId, 'clients', { clientCount: leftDevices.length, devices: leftDevices });
  });
});

app.get('/api/items', (req, res) => {
  loadItems();
  const roomId = getRoomId(req);
  const roomItems = items
    .filter((it) => (it.roomId || 'lan') === roomId)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(toPublicItem);
  res.json({ items: roomItems });
});

app.post('/api/upload', rateLimit(40, 60_000), checkDisk, upload.array('files', 50), (req, res) => {
  const uploaded = req.files || [];
  if (uploaded.length === 0) {
    return res.status(400).json({ error: "No file was uploaded" });
  }

  loadItems();
  const roomId = getRoomId(req);
  const device = detectDevice(req);
  const added = [];

  for (const f of uploaded) {
    const originalName = sanitizeDisplayName(f.originalname);
    const entry = {
      id: crypto.randomBytes(8).toString('hex'),
      roomId,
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
    added.push(toPublicItem(entry));
  }

  if (items.length > MAX_ITEMS) {
    const removed = items.splice(MAX_ITEMS);
    for (const old of removed) {
      if (old.type === 'file' && old.storedName) {
        const oldPath = path.join(UPLOAD_DIR, path.basename(old.storedName));
        try { if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath); } catch {}
      }
    }
  }

  saveItems();
  broadcast(roomId, 'items_added', { items: added });
  res.json({ ok: true, items: added });
});

app.post('/api/text', rateLimit(60, 60_000), (req, res) => {
  const rawText = (req.body?.text || '').toString().trim();
  if (!rawText) {
    return res.status(400).json({ error: "Text can't be empty" });
  }
  if (rawText.length > MAX_TEXT_LENGTH) {
    return res.status(413).json({ error: "Text is too long (max 500 KB)" });
  }

  loadItems();
  const roomId = getRoomId(req);
  const isUrl = /^https?:\/\/[^\s]+$/i.test(rawText);
  const entry = {
    id: crypto.randomBytes(8).toString('hex'),
    roomId,
    type: 'text',
    text: rawText,
    isUrl,
    device: detectDevice(req),
    createdAt: Date.now()
  };

  items.unshift(entry);
  if (items.length > MAX_ITEMS) {
    items.length = MAX_ITEMS;
  }
  saveItems();
  const pubEntry = toPublicItem(entry);
  broadcast(roomId, 'items_added', { items: [pubEntry] });
  res.json({ ok: true, item: pubEntry });
});

// Only safe raster/media/pdf types can be previewed inline; HTML/SVG/scripts are forced as download
const SAFE_INLINE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/flac',
  'audio/aac',
  'audio/webm',
  'audio/opus',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'application/pdf'
]);

const EXT_MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf'
};

app.get('/api/files/:id', (req, res) => {
  if (!ITEM_ID_RE.test(req.params.id || '')) {
    return res.status(400).json({ error: "Invalid file ID" });
  }
  loadItems();
  const roomId = getRoomId(req);
  const entry = items.find(it => it.id === req.params.id && it.type === 'file' && (it.roomId || 'lan') === roomId);
  if (!entry) {
    return res.status(404).json({ error: "File not found" });
  }

  const filePath = path.resolve(UPLOAD_DIR, path.basename(entry.storedName));
  if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File is no longer on disk" });
  }

  const rawMime = (entry.mimeType || '').toLowerCase().split(';')[0].trim();
  const extMime = EXT_MIME_MAP[path.extname(entry.name || '').toLowerCase()] || '';
  const mimeLower = (SAFE_INLINE_MIMES.has(rawMime) ? rawMime : extMime) || rawMime || 'application/octet-stream';
  const safeInline = SAFE_INLINE_MIMES.has(mimeLower);

  if (req.query.download === '1' || !safeInline) {
    res.setHeader('Content-Security-Policy', 'sandbox');
    return res.download(filePath, entry.name);
  }

  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'");
  res.setHeader('Content-Type', mimeLower);
  res.sendFile(filePath);
});

app.delete('/api/items/:id', (req, res) => {
  if (!ITEM_ID_RE.test(req.params.id || '')) {
    return res.status(400).json({ error: "Invalid item ID" });
  }
  loadItems();
  const roomId = getRoomId(req);
  const idx = items.findIndex(it => it.id === req.params.id && (it.roomId || 'lan') === roomId);
  if (idx === -1) {
    return res.status(404).json({ error: "Item not found" });
  }

  const [removed] = items.splice(idx, 1);
  if (removed.type === 'file' && removed.storedName) {
    const filePath = path.resolve(UPLOAD_DIR, path.basename(removed.storedName));
    if (filePath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch {}
    }
  }

  saveItems();
  broadcast(roomId, 'item_deleted', { id: removed.id });
  res.json({ ok: true, id: removed.id });
});

app.delete('/api/items', (req, res) => {
  loadItems();
  const roomId = getRoomId(req);
  const remaining = [];
  for (const it of items) {
    if ((it.roomId || 'lan') !== roomId) {
      remaining.push(it);
      continue;
    }
    if (it.type === 'file' && it.storedName) {
      const filePath = path.join(UPLOAD_DIR, path.basename(it.storedName));
      if (fs.existsSync(filePath)) {
        try { fs.unlinkSync(filePath); } catch {}
      }
    }
  }
  items = remaining;
  saveItems();
  broadcast(roomId, 'items_cleared', {});
  res.json({ ok: true });
});

// Global error handler (prevent stack trace / internal path leaks)
app.use((err, _req, res, _next) => {
  console.error('Server error:', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: "File is larger than the 2 GB limit" });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: "Invalid JSON" });
  }
  res.status(err.status || 500).json({ error: "Server error" });
});

// ----------------------------------------------------
// Start Server
// ----------------------------------------------------
if (!IS_VERCEL) {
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
}

module.exports = app;
