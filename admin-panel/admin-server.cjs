/**
 * Loopizz Pro - Standalone Seller Admin Panel Server
 * --------------------------------------------------
 * COMPLETELY SEPARATED from the buyer application (never packaged into Loopizz Pro.exe).
 * Run with:
 *   npm run admin
 *   or double-click Buka_Admin_Panel.bat
 *   or build standalone exe via: npm run dist:admin
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');

const LICENSE_SECRET_SALT = 'LPZ_STUDIO_AUTH_SALT_v2_2026';
const LICENSE_REGISTRY_PATH = path.join(os.homedir(), '.loopizz_license_registry.json');
const ADMIN_PIN = String(process.env.LOOPIZZ_ADMIN_PIN || process.env.SELLER_PIN || 'M4m4yus4@82');
const VALID_TIERS = ['pro', 'studio', 'trial1h', 'trial6h', 'trial24h', 'trial3d', 'trial7d', 'trial30d'];

const activeSessions = new Set();

function verifySellerPin(entered) {
  const a = Buffer.from(String(entered || ''), 'utf8');
  const b = Buffer.from(ADMIN_PIN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getLocalMachineHwid() {
  const cpus = os.cpus() || [];
  const cpuModel = cpus[0]?.model || 'Generic-CPU';
  const cpuCores = cpus.length || 4;
  const arch = os.arch();
  const platform = os.platform();
  const hostname = os.hostname();
  const rawHardware = `${platform}:${arch}:${cpuModel}:${cpuCores}:${hostname}:LOOPIZZ_HWID_SALT_2026`;
  let hash1 = 5381;
  let hash2 = 52711;
  for (let i = 0; i < rawHardware.length; i++) {
    const ch = rawHardware.charCodeAt(i);
    hash1 = (hash1 * 33) ^ ch;
    hash2 = (hash2 * 33) ^ ch;
  }
  const p1 = Math.abs(hash1 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p2 = Math.abs(hash2 % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p3 = Math.abs((hash1 ^ hash2) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  const p4 = Math.abs(((hash1 >> 2) + (hash2 << 2)) % 0xffff).toString(16).padStart(4, '0').toUpperCase();
  return `LPZ-${p1}-${p2}-${p3}-${p4}`;
}

function generateLicenseKeyForHwid(buyerHwid, tier = 'pro') {
  const cleanHwid = String(buyerHwid || '').trim().toUpperCase();
  const safeTier = VALID_TIERS.includes(tier) ? tier : 'pro';
  const parts = cleanHwid.split('-');
  let signatureHash = 0;
  const payload = `${cleanHwid}:${safeTier}:${LICENSE_SECRET_SALT}`;
  for (let i = 0; i < payload.length; i++) {
    signatureHash = ((signatureHash << 5) - signatureHash) + payload.charCodeAt(i);
    signatureHash |= 0;
  }
  const sigCode = Math.abs(signatureHash % 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  return `LPZ-${safeTier.toUpperCase()}-${parts[1] || '88AA'}-${parts[2] || '99BB'}-${sigCode}`;
}

function readRegistry() {
  try {
    if (fs.existsSync(LICENSE_REGISTRY_PATH)) {
      return JSON.parse(fs.readFileSync(LICENSE_REGISTRY_PATH, 'utf8') || '{}');
    }
  } catch {}
  return {};
}

function writeRegistry(reg) {
  fs.writeFileSync(LICENSE_REGISTRY_PATH, JSON.stringify(reg, null, 2), 'utf8');
}

function recordGeneratedLicense(hwid, tier, licenseKey, buyerEmail = '', buyerNote = '') {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  const cleanKey = String(licenseKey || '').trim().toUpperCase();
  const cleanEmail = String(buyerEmail || '').trim();
  const cleanNote = String(buyerNote || '').trim();
  if (!cleanHwid || !cleanKey) return null;

  const reg = readRegistry();
  const existing = reg[cleanHwid] || {};
  const releasedKeys = Array.isArray(existing.releasedKeys)
    ? existing.releasedKeys.filter((k) => k !== cleanKey)
    : [];

  reg[cleanHwid] = {
    ...existing,
    email: cleanEmail || existing.email || '',
    note: cleanNote !== '' ? cleanNote : (existing.note || ''),
    lastGeneratedKey: cleanKey,
    lastGeneratedTier: tier,
    lastGeneratedAt: new Date().toISOString(),
    released: false,
    releasedKeys,
  };
  writeRegistry(reg);
  return reg[cleanHwid];
}

function listBuyers() {
  const reg = readRegistry();
  const buyers = [];
  for (const hwidKey of Object.keys(reg)) {
    const entry = reg[hwidKey];
    if (!entry || entry.released) continue;

    let licenseKey = '';
    let tier = '';
    let status = 'issued';
    let activatedAt = '';
    let expiresAt = '';

    if (entry.lifetimeActivated && entry.lifetimeKey) {
      licenseKey = entry.lifetimeKey;
      tier = entry.lifetimeTier || 'pro_single_hwid';
      status = 'active';
      activatedAt = entry.lifetimeActivatedAt || '';
    } else if (entry.trialKey) {
      licenseKey = entry.trialKey;
      tier = entry.trialTier || 'trial_6h';
      activatedAt = entry.trialActivatedAt || '';
      expiresAt = entry.trialExpiresAt || '';
      const expired = expiresAt ? Date.now() >= new Date(expiresAt).getTime() : false;
      status = expired ? 'expired' : 'active';
    } else if (entry.lastGeneratedKey) {
      licenseKey = entry.lastGeneratedKey;
      tier = entry.lastGeneratedTier || 'pro';
      status = 'issued';
      activatedAt = entry.lastGeneratedAt || '';
    }

    if (!licenseKey) continue;
    buyers.push({
      hwid: hwidKey,
      email: entry.email || '',
      note: entry.note || '',
      licenseKey,
      tier,
      status,
      activatedAt,
      expiresAt,
      generatedAt: entry.lastGeneratedAt || activatedAt || '',
    });
  }

  buyers.sort((a, b) => {
    const da = new Date(b.generatedAt || b.activatedAt || 0).getTime();
    const db = new Date(a.generatedAt || a.activatedAt || 0).getTime();
    return da - db;
  });

  return buyers;
}

function releaseBuyerLicense(hwid, licenseKey = '') {
  const cleanHwid = String(hwid || '').trim().toUpperCase();
  const cleanKey = String(licenseKey || '').trim().toUpperCase();
  if (!cleanHwid) return { success: false, message: 'HWID pembeli diperlukan.' };

  const reg = readRegistry();
  const existing = reg[cleanHwid] || {};
  const releasedKeys = new Set(Array.isArray(existing.releasedKeys) ? existing.releasedKeys : []);
  if (cleanKey) releasedKeys.add(cleanKey);
  if (existing.lifetimeKey) releasedKeys.add(existing.lifetimeKey);
  if (existing.trialKey) releasedKeys.add(existing.trialKey);
  if (existing.lastGeneratedKey) releasedKeys.add(existing.lastGeneratedKey);

  reg[cleanHwid] = {
    email: existing.email || '',
    note: existing.note || '',
    released: true,
    releasedAt: new Date().toISOString(),
    releasedKeys: Array.from(releasedKeys),
    trialUsed: false,
    usedTimedKeys: [],
    lifetimeActivated: false,
  };
  writeRegistry(reg);
  return {
    success: true,
    message: `Lisensi untuk HWID ${cleanHwid} berhasil dilepas.`,
    buyers: listBuyers(),
  };
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length > 2 * 1024 * 1024) {
        raw = raw.slice(0, 2 * 1024 * 1024);
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function isAuthorizedRequest(req, body) {
  const token = req.headers['x-admin-token'];
  if (typeof token === 'string' && activeSessions.has(token)) {
    return true;
  }
  const pin = body?.sellerPin;
  if (pin && verifySellerPin(pin)) {
    return true;
  }
  return false;
}

function applyLocalCors(req, res) {
  const origin = String(req.headers.origin || '');
  // Allow same-machine browser requests (file:// -> 'null', localhost, 127.0.0.1)
  if (!origin || origin === 'null' || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Token');
  }
}

function createAdminServer() {
  const htmlPath = path.join(__dirname, 'index.html');

  return http.createServer(async (req, res) => {
    applyLocalCors(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && (reqPath === '/' || reqPath === '/index.html')) {
      try {
        const html = fs.readFileSync(htmlPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('File admin-panel/index.html tidak ditemukan.');
      }
      return;
    }

    if (req.method === 'GET' && reqPath === '/api/admin/health') {
      return sendJson(res, 200, { success: true, service: 'loopizz-admin-panel' });
    }

    if (req.method === 'POST' && reqPath === '/api/admin/login') {
      const body = await readJsonBody(req);
      const pin = typeof body?.sellerPin === 'string' ? body.sellerPin.trim() : '';
      if (!verifySellerPin(pin)) {
        return sendJson(res, 401, {
          success: false,
          message: 'Password Keamanan Penjual salah! Akses ditolak.',
        });
      }
      const token = crypto.randomBytes(24).toString('hex');
      activeSessions.add(token);
      return sendJson(res, 200, {
        success: true,
        token,
        machineHwid: getLocalMachineHwid(),
        registryPath: LICENSE_REGISTRY_PATH,
        buyers: listBuyers(),
      });
    }

    if (req.method === 'POST' && reqPath === '/api/admin/logout') {
      const token = req.headers['x-admin-token'];
      if (typeof token === 'string') activeSessions.delete(token);
      return sendJson(res, 200, { success: true });
    }

    if (req.method === 'GET' && reqPath === '/api/admin/hwid') {
      if (!isAuthorizedRequest(req, null)) {
        return sendJson(res, 401, { success: false, message: 'Sesi admin tidak valid atau password penjual salah.' });
      }
      return sendJson(res, 200, {
        success: true,
        hwid: getLocalMachineHwid(),
        registryPath: LICENSE_REGISTRY_PATH,
      });
    }

    if (req.method === 'POST' && reqPath === '/api/admin/licenses') {
      const body = await readJsonBody(req);
      if (!isAuthorizedRequest(req, body)) {
        return sendJson(res, 401, { success: false, message: 'Sesi admin tidak valid atau password penjual salah.' });
      }
      return sendJson(res, 200, {
        success: true,
        buyers: listBuyers(),
        registryPath: LICENSE_REGISTRY_PATH,
      });
    }

    if (req.method === 'POST' && reqPath === '/api/admin/generate-license') {
      const body = await readJsonBody(req);
      if (!isAuthorizedRequest(req, body)) {
        return sendJson(res, 401, { success: false, message: 'Sesi admin tidak valid atau password penjual salah.' });
      }
      const { buyerHwid, tier = 'pro', buyerEmail = '', buyerNote = '' } = body || {};
      const cleanHwid = String(buyerHwid || '').trim().toUpperCase();
      if (!cleanHwid) {
        return sendJson(res, 400, { success: false, message: 'Hardware ID (HWID) pembeli wajib diisi.' });
      }
      const safeTier = VALID_TIERS.includes(tier) ? tier : 'pro';
      const cleanEmail = String(buyerEmail || '').trim();
      const cleanNote = String(buyerNote || '').trim();
      const licenseKey = generateLicenseKeyForHwid(cleanHwid, safeTier);
      recordGeneratedLicense(cleanHwid, safeTier, licenseKey, cleanEmail, cleanNote);

      return sendJson(res, 200, {
        success: true,
        licenseKey,
        buyerHwid: cleanHwid,
        buyerEmail: cleanEmail,
        buyerNote: cleanNote,
        tier: safeTier,
        generatedAt: new Date().toISOString(),
        buyers: listBuyers(),
      });
    }

    if (req.method === 'POST' && reqPath === '/api/admin/release-license') {
      const body = await readJsonBody(req);
      if (!isAuthorizedRequest(req, body)) {
        return sendJson(res, 401, { success: false, message: 'Sesi admin tidak valid atau password penjual salah.' });
      }
      const { buyerHwid, licenseKey = '' } = body || {};
      return sendJson(res, 200, releaseBuyerLicense(buyerHwid, licenseKey));
    }

    if (req.method === 'GET' && reqPath === '/api/admin/export-csv') {
      if (!isAuthorizedRequest(req, null)) {
        return sendJson(res, 401, { success: false, message: 'Sesi admin tidak valid atau password penjual salah.' });
      }
      const buyers = listBuyers();
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['HWID', 'Email', 'Catatan', 'Paket', 'Kunci Lisensi', 'Status', 'Dibuat Pada'];
      const rows = buyers.map((b) => [
        esc(b.hwid),
        esc(b.email),
        esc(b.note),
        esc(b.tier),
        esc(b.licenseKey),
        esc(b.status),
        esc(b.generatedAt || b.activatedAt),
      ].join(','));
      const csv = [header.join(','), ...rows].join('\r\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="loopizz_daftar_lisensi_pembeli.csv"',
      });
      res.end('\uFEFF' + csv);
      return;
    }

    return sendJson(res, 404, { success: false, message: 'Endpoint tidak ditemukan.' });
  });
}

function findAvailablePort(startPort) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(findAvailablePort(startPort + 1)));
    tester.once('listening', () => {
      const { port } = tester.address();
      tester.close(() => resolve(port));
    });
    tester.listen(startPort, '127.0.0.1');
  });
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {}
}

async function startAdminServer(options = {}) {
  const preferredPort = Number(options.port || process.env.ADMIN_PORT || 3099);
  const port = await findAvailablePort(preferredPort);
  const server = createAdminServer();
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${port}`;
      console.log('========================================================');
      console.log('  LOOPIZZ PRO - ADMIN PANEL PENJUAL (TERPISAH)');
      console.log(`  URL      : ${url}`);
      console.log(`  Database : ${LICENSE_REGISTRY_PATH}`);
      console.log('  JANGAN tutup jendela ini selama Admin Panel digunakan.');
      console.log('  JANGAN bagikan folder admin-panel atau .exe ini ke pembeli!');
      console.log('========================================================');
      if (options.autoOpen !== false && process.env.LOOPIZZ_ADMIN_NO_OPEN !== '1') {
        openBrowser(url);
      }
      resolve({ server, port, url });
    });
  });
}

if (require.main === module) {
  startAdminServer({ autoOpen: true }).catch((err) => {
    console.error('[Loopizz Admin Error]', err);
    process.exit(1);
  });
}

module.exports = {
  startAdminServer,
  generateLicenseKeyForHwid,
  getLocalMachineHwid,
};
