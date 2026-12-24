const fs = require('fs');
const path = require('path');

function chmodExecutableIfExists(filePath, label) {
  try {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return;
    fs.chmodSync(filePath, 0o755);
    console.log(`[afterPack] chmod 755 -> ${label || filePath}`);
  } catch (err) {
    console.warn(`[afterPack] Gagal chmod ${filePath}: ${err.message}`);
  }
}

function walkAndChmodMediaTools(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) return;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        walkAndChmodMediaTools(fullPath);
      } else if (entry.isFile() && /^(ffmpeg|ffprobe)$/i.test(entry.name)) {
        chmodExecutableIfExists(fullPath, entry.name);
      }
    }
  } catch (err) {
    console.warn(`[afterPack] Gagal memindai ${dirPath}: ${err.message}`);
  }
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName === 'win32') {
    return;
  }

  const appOutDir = context.appOutDir;
  const resourcesDirs = [];

  if (context.electronPlatformName === 'darwin') {
    const productFilename = context.packager.appInfo.productFilename;
    resourcesDirs.push(path.join(appOutDir, `${productFilename}.app`, 'Contents', 'Resources'));
  } else {
    resourcesDirs.push(path.join(appOutDir, 'resources'));
  }

  for (const resDir of resourcesDirs) {
    if (!fs.existsSync(resDir)) continue;

    // 1. Custom bundled extraResources ffmpeg binaries
    walkAndChmodMediaTools(path.join(resDir, 'ffmpeg'));

    // 2. Unpacked static ffmpeg/ffprobe binaries
    const unpackedNodeModules = path.join(resDir, 'app.asar.unpacked', 'node_modules');
    chmodExecutableIfExists(
      path.join(unpackedNodeModules, 'ffmpeg-static', 'ffmpeg'),
      'ffmpeg-static/ffmpeg'
    );
    walkAndChmodMediaTools(path.join(unpackedNodeModules, 'ffprobe-static', 'bin'));
  }
};
