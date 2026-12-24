const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const CUSTOM_ICNS = path.join(ROOT_DIR, 'public', 'assets', 'aistudio', 'app-icon.icns');
const FALLBACK_PNG_HIGH = path.join(
  ROOT_DIR,
  'public',
  'assets',
  'aistudio',
  'Logo__L__Biru_dengan_Ikon_Loop_Video_61ce2235.png'
);
const FALLBACK_PNG_256 = path.join(ROOT_DIR, 'public', 'assets', 'aistudio', 'app-icon-256.png');
const GENERATED_ICNS = path.join(ROOT_DIR, 'build', 'app-icon.icns');

function tryGenerateIcnsOnMac(sourcePng, outputIcns) {
  if (process.platform !== 'darwin' || !fs.existsSync(sourcePng)) {
    return false;
  }
  const tmpIconset = path.join(ROOT_DIR, 'build', 'app-icon.iconset');
  try {
    fs.rmSync(tmpIconset, { recursive: true, force: true });
    fs.mkdirSync(tmpIconset, { recursive: true });

    const sizes = [16, 32, 64, 128, 256, 512];
    for (const size of sizes) {
      const out1x = path.join(tmpIconset, `icon_${size}x${size}.png`);
      const out2x = path.join(tmpIconset, `icon_${size}x${size}@2x.png`);
      const res1 = spawnSync('sips', ['-z', String(size), String(size), sourcePng, '--out', out1x], {
        stdio: 'ignore',
      });
      const res2 = spawnSync(
        'sips',
        ['-z', String(size * 2), String(size * 2), sourcePng, '--out', out2x],
        { stdio: 'ignore' }
      );
      if (res1.status !== 0 || res2.status !== 0) {
        return false;
      }
    }

    const utilRes = spawnSync('iconutil', ['-c', 'icns', tmpIconset, '-o', outputIcns], {
      stdio: 'inherit',
    });
    fs.rmSync(tmpIconset, { recursive: true, force: true });
    return utilRes.status === 0 && fs.existsSync(outputIcns);
  } catch (err) {
    console.warn(`[dist:mac] Gagal membuat .icns otomatis: ${err.message}`);
    try {
      fs.rmSync(tmpIconset, { recursive: true, force: true });
    } catch {}
    return false;
  }
}

function resolveMacIcon() {
  if (fs.existsSync(CUSTOM_ICNS)) {
    return CUSTOM_ICNS;
  }
  if (fs.existsSync(FALLBACK_PNG_HIGH)) {
    if (tryGenerateIcnsOnMac(FALLBACK_PNG_HIGH, GENERATED_ICNS)) {
      console.log(`[dist:mac] Ikon .icns otomatis dibuat dari PNG: ${GENERATED_ICNS}`);
      return GENERATED_ICNS;
    }
    console.log(`[dist:mac] File .icns belum ada, menggunakan fallback PNG resolusi tinggi: ${FALLBACK_PNG_HIGH}`);
    return FALLBACK_PNG_HIGH;
  }
  if (fs.existsSync(FALLBACK_PNG_256)) {
    console.log(`[dist:mac] Menggunakan fallback ikon PNG 256px: ${FALLBACK_PNG_256}`);
    return FALLBACK_PNG_256;
  }
  return null;
}

function main() {
  const extraArgs = process.argv.slice(2);
  const builderArgs = ['electron-builder', '--mac', ...extraArgs];

  const macIcon = resolveMacIcon();
  const hasExplicitIconArg = extraArgs.some((a) => a.includes('mac.icon='));
  if (macIcon && !hasExplicitIconArg) {
    builderArgs.push(`-c.mac.icon=${macIcon}`);
  }

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSync(npxCmd, builderArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      CSC_IDENTITY_AUTO_DISCOVERY: process.env.CSC_IDENTITY_AUTO_DISCOVERY || 'false',
    },
  });

  if (result.error) {
    console.error('[dist:mac] Gagal menjalankan electron-builder:', result.error.message);
    process.exit(1);
  }
  process.exit(result.status ?? 0);
}

main();
