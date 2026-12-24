/**
 * Helper to extract the real local filesystem path from an uploaded File object.
 * Uses Electron's contextBridge `webUtils.getPathForFile` when available,
 * falling back to legacy `file.path` if exposed.
 */
export function getLocalFilePath(file: File): string | undefined {
  try {
    const desktopApi = (window as any).loopizzDesktop;
    if (desktopApi && typeof desktopApi.getFilePath === 'function') {
      const resolved = desktopApi.getFilePath(file);
      if (resolved && typeof resolved === 'string') {
        return resolved;
      }
    }
    const legacyPath = (file as any).path;
    if (legacyPath && typeof legacyPath === 'string') {
      return legacyPath;
    }
  } catch {
    // Browser sandbox hides filesystem path; RenderPanel will stage to local server temp dir
  }
  return undefined;
}
