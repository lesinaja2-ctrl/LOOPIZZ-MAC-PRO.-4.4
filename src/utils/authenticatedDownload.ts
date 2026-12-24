// Authenticated chunked media downloader for AI Studio / Cloud Run preview & desktop browsers.
// Uses HTTP Range requests (16 MB chunks) with credentials: 'include' so:
// 1. Cross-origin iframe downloads NEVER get intercepted into an 11 KB cookie_check.html file.
// 2. Large HD videos (>32 MB) NEVER hit Google Cloud Run's 32 MB single-response limit.
// 3. Content-Type is strictly validated against text/html before saving to disk.

export interface AuthenticatedDownloadOptions {
  dirHandle?: any | null;
  fileHandle?: any | null;
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void;
}

const CHUNK_BYTES = 16 * 1024 * 1024; // 16 MB per Range slice (safely below Cloud Run's 32 MB cap)

function parseContentRangeTotal(contentRange: string | null): number {
  if (!contentRange) return 0;
  const match = /\/(\d+)$/.exec(contentRange.trim());
  return match ? parseInt(match[1], 10) : 0;
}

function assertNotHtmlResponse(resp: Response, fallbackError: string) {
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    throw new Error(
      'Sesi preview mengembalikan halaman HTML bukan file video. Coba refresh halaman preview lalu unduh kembali.'
    );
  }
  if (!resp.ok && resp.status !== 206) {
    throw new Error(`${fallbackError} (HTTP ${resp.status})`);
  }
}

export async function downloadAuthenticatedMedia(
  url: string,
  fallbackFileName: string,
  options: AuthenticatedDownloadOptions = {}
): Promise<{ fileName: string; totalBytes: number; savedVia: 'dirHandle' | 'fileHandle' | 'blob' }> {
  const { dirHandle, fileHandle, onProgress } = options;

  // Step 1: Fetch first chunk (bytes 0 .. CHUNK_BYTES - 1) via authenticated fetch
  const firstResp = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Range: `bytes=0-${CHUNK_BYTES - 1}`,
    },
  });

  if (firstResp.status === 404) {
    throw new Error('File hasil render tidak ditemukan di server (mungkin server baru restart). Silakan render ulang.');
  }
  assertNotHtmlResponse(firstResp, 'Gagal mengunduh file hasil render');

  const contentType = firstResp.headers.get('content-type') || 'application/octet-stream';
  const serverFileNameHeader = firstResp.headers.get('x-file-name');
  let finalFileName = fallbackFileName;
  if (serverFileNameHeader) {
    try {
      const decoded = decodeURIComponent(serverFileNameHeader);
      if (decoded.trim()) finalFileName = decoded;
    } catch {}
  }

  const firstBuf = new Uint8Array(await firstResp.arrayBuffer());
  if (firstBuf.byteLength === 0) {
    throw new Error('Data video yang diterima kosong (0 byte).');
  }

  // Extra safety check: inspect leading bytes to ensure we NEVER save an HTML document as an MP4/video
  if (!contentType.includes('subrip') && !contentType.includes('text/plain')) {
    const headText = new TextDecoder('utf-8', { fatal: false })
      .decode(firstBuf.subarray(0, Math.min(256, firstBuf.byteLength)))
      .trimStart()
      .toLowerCase();
    if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
      throw new Error(
        'Server preview mengembalikan halaman HTML alih-alih file video. Coba klik tombol Simpan lagi atau refresh preview.'
      );
    }
  }

  const rangeTotal = parseContentRangeTotal(firstResp.headers.get('content-range'));
  const xFileSize = parseInt(firstResp.headers.get('x-file-size') || '0', 10) || 0;
  const contentLen = parseInt(firstResp.headers.get('content-length') || '0', 10) || 0;
  const totalBytes = Math.max(rangeTotal, xFileSize, contentLen, firstBuf.byteLength);
  const isPartial = firstResp.status === 206 && firstBuf.byteLength < totalBytes;

  // Decide whether we can stream chunks directly to a local file handle (zero extra RAM)
  let writable: any = null;
  let savedVia: 'dirHandle' | 'fileHandle' | 'blob' = 'blob';
  if (dirHandle) {
    try {
      const fh = await dirHandle.getFileHandle(finalFileName, { create: true });
      writable = await fh.createWritable();
      savedVia = 'dirHandle';
    } catch {
      writable = null;
    }
  }
  if (!writable && fileHandle) {
    try {
      writable = await fileHandle.createWritable();
      savedVia = 'fileHandle';
    } catch {
      writable = null;
    }
  }

  const chunks: BlobPart[] = [];
  let loadedBytes = firstBuf.byteLength;

  try {
    if (writable) {
      await writable.write(firstBuf);
    } else {
      chunks.push(firstBuf);
    }
    onProgress?.(Math.min(100, Math.round((loadedBytes / Math.max(1, totalBytes)) * 100)), loadedBytes, totalBytes);

    // Step 2: Fetch remaining Range chunks sequentially until EOF
    if (isPartial) {
      while (loadedBytes < totalBytes) {
        const start = loadedBytes;
        const end = Math.min(totalBytes - 1, start + CHUNK_BYTES - 1);
        const chunkResp = await fetch(url, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            Range: `bytes=${start}-${end}`,
          },
        });
        assertNotHtmlResponse(chunkResp, 'Gagal mengunduh potongan video');
        const buf = new Uint8Array(await chunkResp.arrayBuffer());
        if (buf.byteLength === 0) break;

        if (writable) {
          await writable.write(buf);
        } else {
          chunks.push(buf);
        }
        loadedBytes += buf.byteLength;
        onProgress?.(
          Math.min(100, Math.round((loadedBytes / Math.max(1, totalBytes)) * 100)),
          loadedBytes,
          totalBytes
        );
      }
    }

    if (writable) {
      await writable.close();
      return { fileName: finalFileName, totalBytes: loadedBytes, savedVia };
    }

    // Step 3: Trigger local Blob download (blob: URL never triggers proxy/auth redirect!)
    const blob = new Blob(chunks, { type: contentType });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = finalFileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    }, 60000);

    return { fileName: finalFileName, totalBytes: loadedBytes, savedVia: 'blob' };
  } catch (err) {
    if (writable) {
      try {
        await writable.abort();
      } catch {}
    }
    throw err;
  }
}
