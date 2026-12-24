const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');

const ROOT_DIR = __dirname;
const IS_WIN = process.platform === 'win32';
const NPM_CMD = IS_WIN ? 'npm.cmd' : 'npm';

function log(msg) {
  console.log(`[Loopizz Portable] ${msg}`);
}

function findAvailablePort(startPort) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      resolve(findAvailablePort(startPort + 1));
    });
    tester.once('listening', () => {
      const { port } = tester.address();
      tester.close(() => resolve(port));
    });
    tester.listen(startPort, '127.0.0.1');
  });
}

function waitForServer(port, timeoutMs = 45000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Server lokal timeout di port ${port}`));
        return;
      }
      const req = http.get(`http://127.0.0.1:${port}/api/ffmpeg/check`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve(true);
        } else {
          setTimeout(check, 350);
        }
      });
      req.on('error', () => {
        setTimeout(check, 350);
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
    };
    check();
  });
}

function resolveElectronBinary() {
  try {
    const electronPath = require('electron');
    if (typeof electronPath === 'string' && fs.existsSync(electronPath)) {
      return electronPath;
    }
  } catch {}

  const winExe = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (fs.existsSync(winExe)) return winExe;

  const macBin = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron');
  if (fs.existsSync(macBin)) return macBin;

  const linuxBin = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist', 'electron');
  if (fs.existsSync(linuxBin)) return linuxBin;

  return null;
}

function openInDefaultBrowser(url) {
  try {
    if (IS_WIN) {
      spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (e) {
    log(`Buka manual browser Anda ke: ${url}`);
  }
}

async function main() {
  process.chdir(ROOT_DIR);
  console.log('========================================================');
  console.log('  LOOPIZZ PRO v3.0 - DIRECT PORTABLE DESKTOP LAUNCHER   ');
  console.log('========================================================');

  // 1. Ensure dependencies exist
  const nodeModulesDir = path.join(ROOT_DIR, 'node_modules');
  if (!fs.existsSync(nodeModulesDir)) {
    log('node_modules belum ada. Menginstall dependencies utama...');
    const res = spawnSync(NPM_CMD, ['install', '--legacy-peer-deps'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: IS_WIN,
    });
    if (res.status !== 0) {
      throw new Error('Gagal menjalankan npm install. Pastikan koneksi internet aktif.');
    }
  }

  // 2. Ensure Electron exists (one-time install only if missing)
  let electronBin = resolveElectronBinary();
  if (!electronBin) {
    log('Electron belum terpasang. Menginstall Electron (hanya 1x saja)...');
    const res = spawnSync(NPM_CMD, ['install', '-D', 'electron', '--legacy-peer-deps'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: IS_WIN,
    });
    if (res.status === 0) {
      electronBin = resolveElectronBinary();
    }
  }

  // 3. Pick free port (prefers 3000)
  const port = await findAvailablePort(3000);
  log(`Menjalankan engine server Loopizz Pro di http://127.0.0.1:${port} ...`);

  const childEnv = {
    ...process.env,
    PORT: String(port),
    LOOPIZZ_DEV_MODE: '1',
  };

  // Start local Vite + Express dev server safely (supports folder paths with spaces)
  const serverProc = spawn(NPM_CMD, ['run', 'dev'], {
    cwd: ROOT_DIR,
    env: childEnv,
    stdio: 'inherit',
    shell: IS_WIN,
  });

  let isShuttingDown = false;
  const shutdown = () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    try {
      if (serverProc && !serverProc.killed) {
        if (IS_WIN && serverProc.pid) {
          spawnSync('taskkill', ['/pid', String(serverProc.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
          serverProc.kill('SIGTERM');
        }
      }
    } catch {}
  };

  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
  });

  serverProc.on('exit', (code) => {
    if (!isShuttingDown) {
      log(`Server berhenti (exit code: ${code}).`);
      process.exit(code || 0);
    }
  });

  // 4. Wait until Vite + Express responds
  await waitForServer(port);
  log('Server siap!');

  // 5. Launch Electron desktop window (or open browser fallback)
  if (electronBin && fs.existsSync(electronBin)) {
    log('Membuka jendela desktop Loopizz Pro (tanpa build .exe)...');
    const electronProc = spawn(
      electronBin,
      [
        '--enable-features=PlatformHEVCDecoderSupport,PlatformHEVCEncoderSupport,VaapiVideoDecoder',
        '--ignore-gpu-blocklist',
        '--enable-accelerated-video-decode',
        '--enable-gpu-rasterization',
        'electron.cjs',
      ],
      {
        cwd: ROOT_DIR,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      }
    );

    electronProc.on('exit', (code) => {
      log('Aplikasi Loopizz Pro ditutup.');
      shutdown();
      process.exit(code || 0);
    });
  } else {
    const appUrl = `http://127.0.0.1:${port}`;
    log(`Electron tidak ditemukan; membuka Loopizz Pro di browser: ${appUrl}`);
    openInDefaultBrowser(appUrl);
  }
}

main().catch((err) => {
  console.error('\n[ERROR FATAL]', err.message || err);
  process.exit(1);
});
