export interface OpenFolderResult {
  success: boolean;
  error?: string;
  headless?: boolean;
  mode?: string;
}

export function deriveFolderPath(folderPath?: string, filePath?: string): string {
  const cleanFolder = typeof folderPath === 'string' ? folderPath.trim() : '';
  if (cleanFolder) return cleanFolder;
  const cleanFile = typeof filePath === 'string' ? filePath.trim() : '';
  if (!cleanFile) return '';
  const idx = Math.max(cleanFile.lastIndexOf('\\'), cleanFile.lastIndexOf('/'));
  return idx > 0 ? cleanFile.slice(0, idx) : '';
}

export async function openLocalFolder(
  folderPath?: string,
  filePath?: string
): Promise<OpenFolderResult> {
  const effectiveFolder = deriveFolderPath(folderPath, filePath);
  const cleanFile = typeof filePath === 'string' ? filePath.trim() : '';

  if (!effectiveFolder && !cleanFile) {
    return {
      success: false,
      error: 'Lokasi folder penyimpanan tidak ditemukan untuk item ini.',
    };
  }

  try {
    const desktopBridge = (window as any).loopizzDesktop;
    if (desktopBridge && typeof desktopBridge.openFolder === 'function') {
      const ipcRes = await desktopBridge.openFolder({
        folderPath: effectiveFolder,
        filePath: cleanFile,
      });
      if (ipcRes?.success) return ipcRes;
      if (ipcRes && ipcRes.success === false && !ipcRes.headless) {
        return ipcRes;
      }
    }
  } catch {}

  try {
    const resp = await fetch('/api/system/open-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath: effectiveFolder,
        filePath: cleanFile,
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data?.success) {
      return {
        success: false,
        headless: Boolean(data?.headless),
        error: data?.error || 'Gagal membuka folder penyimpanan.',
      };
    }
    return data;
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Tidak dapat menghubungi layanan pembuka folder.',
    };
  }
}
