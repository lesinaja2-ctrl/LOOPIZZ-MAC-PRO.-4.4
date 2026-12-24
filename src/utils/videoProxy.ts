export interface VideoProxyPatch {
  duration?: number;
  width?: number;
  height?: number;
  url?: string;
  localPath?: string;
  proxyStatus?: 'none' | 'checking' | 'converting' | 'ready' | 'failed';
  proxyUrl?: string;
  previewMode?: 'native' | 'direct-stream';
  previewFrameUrl?: string;
  previewStreamUrl?: string;
  previewAudioUrl?: string;
  videoCodec?: string;
  proxyError?: string;
  proxyStatusText?: string;
}

const activePreviewAborts = new Map<string, AbortController>();
const activeVirtualBridges = new Map<string, { bridgeId: string; ctrl: AbortController }>();

export function stopVirtualMediaBridge(mediaKey: string) {
  const entry = activeVirtualBridges.get(mediaKey);
  if (!entry) return;
  activeVirtualBridges.delete(mediaKey);
  try {
    entry.ctrl.abort();
  } catch {}
  try {
    void fetch(`/api/ffmpeg/virtual-media/unregister/${encodeURIComponent(entry.bridgeId)}`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

export function cancelVideoPreviewLoad(mediaKey: string) {
  const ctrl = activePreviewAborts.get(mediaKey);
  if (ctrl) {
    try {
      ctrl.abort();
    } catch {}
    activePreviewAborts.delete(mediaKey);
  }
  stopVirtualMediaBridge(mediaKey);
}

/**
 * Starts an on-demand byte-range virtual bridge so server FFmpeg reads ONLY the exact 1 MB slices
 * needed for header probing and live preview playback, with ZERO full-file upload.
 */
async function startVirtualMediaBridge(
  mediaKey: string,
  file: File
): Promise<{ virtualPath?: string; error?: string }> {
  stopVirtualMediaBridge(mediaKey);

  const regResp = await fetch('/api/ffmpeg/virtual-media/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name || 'video.mp4',
      fileSize: file.size || 0,
    }),
  });
  const regData = await regResp.json().catch(() => ({}));
  if (!regResp.ok || !regData?.success || !regData?.bridgeId || !regData?.virtualPath) {
    return { error: regData?.error || 'Gagal membuka virtual range stream.' };
  }

  const bridgeId = String(regData.bridgeId);
  const ctrl = new AbortController();
  activeVirtualBridges.set(mediaKey, { bridgeId, ctrl });

  const runPullWorker = async () => {
    while (!ctrl.signal.aborted) {
      try {
        const pullResp = await fetch(`/api/ffmpeg/virtual-media/pull/${encodeURIComponent(bridgeId)}`, {
          signal: ctrl.signal,
        });
        if (pullResp.status === 404) {
          break;
        }
        const pullData = await pullResp.json().catch(() => ({}));
        if (pullData?.closed) break;

        const tasks: Array<{ blockIndex: number; start: number; end: number }> = Array.isArray(pullData?.tasks)
          ? pullData.tasks
          : [];
        if (tasks.length > 0) {
          await Promise.all(
            tasks.map(async (task) => {
              if (ctrl.signal.aborted) return;
              const slice = file.slice(task.start, task.end);
              await fetch(
                `/api/ffmpeg/virtual-media/push/${encodeURIComponent(bridgeId)}/${task.blockIndex}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/octet-stream' },
                  body: slice,
                  signal: ctrl.signal,
                }
              ).catch(() => {});
            })
          );
        }
      } catch (err: any) {
        if (ctrl.signal.aborted || err?.name === 'AbortError') break;
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  };

  void runPullWorker();
  return { virtualPath: String(regData.virtualPath) };
}

/**
 * Registers the original H.265 / 10-bit / MKV video for zero-conversion direct frame streaming
 * (/api/ffmpeg/live-frame + /api/ffmpeg/live-stream).
 * Never converts to H.264 and NEVER uploads the entire video file before previewing.
 */
export async function requestServerVideoPreviewProxy(params: {
  mediaKey?: string;
  file?: File;
  fileName: string;
  localPath?: string;
  forceTranscode: boolean;
  onPatch: (updates: VideoProxyPatch) => void;
}): Promise<boolean> {
  const { mediaKey, file, fileName, forceTranscode, onPatch } = params;
  const nonBrowserExt = /\.(mkv|avi|flv|ts|m2ts|wmv|hevc|h265|mxf)$/i.test(fileName);
  const abortKey = mediaKey || fileName;

  const existingCtrl = activePreviewAborts.get(abortKey);
  if (existingCtrl) {
    try {
      existingCtrl.abort();
    } catch {}
    activePreviewAborts.delete(abortKey);
  }
  const ctrl = new AbortController();
  activePreviewAborts.set(abortKey, ctrl);

  let targetSourcePath = params.localPath;

  try {
    if (!targetSourcePath) {
      if (!forceTranscode && !nonBrowserExt) {
        onPatch({ proxyStatus: 'none', previewMode: 'native', proxyError: undefined, proxyStatusText: undefined });
        return true;
      }
      if (!file) {
        onPatch({
          proxyStatus: 'failed',
          proxyError: 'File sumber tidak tersedia. Silakan pilih ulang file video.',
          proxyStatusText: undefined,
        });
        return false;
      }

      onPatch({
        proxyStatus: 'converting',
        proxyError: undefined,
        proxyStatusText: 'Membuka stream langsung...',
      });

      const bridged = await startVirtualMediaBridge(abortKey, file);
      if (!bridged.virtualPath) {
        onPatch({
          proxyStatus: 'failed',
          proxyError: bridged.error || 'Gagal membuka stream virtual video.',
          proxyStatusText: undefined,
        });
        return false;
      }
      targetSourcePath = bridged.virtualPath;
    } else if (forceTranscode || nonBrowserExt) {
      onPatch({ proxyStatus: 'converting', proxyError: undefined, proxyStatusText: 'Membuka stream langsung...' });
    }

    if (ctrl.signal.aborted) return false;

    let lastErr = 'Gagal membuka stream preview langsung.';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const reqCtrl = new AbortController();
      const onParent = () => reqCtrl.abort();
      ctrl.signal.addEventListener('abort', onParent, { once: true });
      const timer = setTimeout(() => reqCtrl.abort(), 18000);
      try {
        const resp = await fetch('/api/ffmpeg/preview-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            localPath: targetSourcePath,
            originalName: fileName,
            forceTranscode,
          }),
          signal: reqCtrl.signal,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.success) {
          lastErr = data?.error || `HTTP ${resp.status}`;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 300));
            continue;
          }
          onPatch({
            proxyStatus: forceTranscode ? 'failed' : 'none',
            proxyError: forceTranscode ? lastErr : undefined,
            proxyStatusText: undefined,
          });
          return false;
        }

        const patch: VideoProxyPatch = { proxyError: undefined, proxyStatusText: undefined };
        if (data.duration && Number.isFinite(Number(data.duration)) && Number(data.duration) > 0) {
          patch.duration = Math.max(1, Math.round(Number(data.duration)));
        }
        if (data.width && data.height) {
          patch.width = Number(data.width);
          patch.height = Number(data.height);
        }
        if (data.codecName) {
          patch.videoCodec = String(data.codecName);
        }

        if (data.needsProxy && data.previewMode === 'direct-stream' && (data.streamUrl || data.frameUrl)) {
          patch.previewMode = 'direct-stream';
          patch.previewFrameUrl = data.frameUrl ? String(data.frameUrl) : undefined;
          patch.previewStreamUrl = data.streamUrl ? String(data.streamUrl) : undefined;
          patch.previewAudioUrl = data.audioUrl ? String(data.audioUrl) : undefined;
          patch.proxyStatus = 'ready';
        } else if (data.needsProxy && data.proxyUrl) {
          patch.url = String(data.proxyUrl);
          patch.proxyUrl = String(data.proxyUrl);
          patch.proxyStatus = 'ready';
        } else {
          if (!params.localPath) {
            stopVirtualMediaBridge(abortKey);
          }
          patch.previewMode = 'native';
          patch.proxyStatus = 'none';
        }
        onPatch(patch);
        return true;
      } catch (err: any) {
        if (ctrl.signal.aborted) return false;
        lastErr = err?.name === 'AbortError'
          ? 'Timeout membaca header video.'
          : err?.message || 'Koneksi ke endpoint direct preview gagal.';
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
      } finally {
        clearTimeout(timer);
        ctrl.signal.removeEventListener('abort', onParent);
      }
    }

    onPatch({
      proxyStatus: forceTranscode ? 'failed' : 'none',
      proxyError: forceTranscode ? lastErr : undefined,
      proxyStatusText: undefined,
    });
    return false;
  } catch (err: any) {
    onPatch({
      proxyStatus: forceTranscode ? 'failed' : 'none',
      proxyError: forceTranscode ? (err?.message || 'Gagal membaca preview langsung.') : undefined,
      proxyStatusText: undefined,
    });
    return false;
  } finally {
    if (activePreviewAborts.get(abortKey) === ctrl) {
      activePreviewAborts.delete(abortKey);
    }
  }
}

/**
 * Probes whether the browser/Electron <video> element decodes H.265/video natively (zero FFmpeg!).
 * Mounts a 2x2 viewport-visible probe <video> (opacity: 0.001) so Chromium NEVER suspends or
 * throttles hardware/software frame decoding like offscreen (-9999px) elements.
 */
export function probeBrowserVideoAndEnsureProxy(params: {
  mediaKey?: string;
  file: File;
  blobUrl: string;
  localPath?: string;
  fallbackDuration: number;
  onPatch: (updates: VideoProxyPatch) => void;
}) {
  const { mediaKey, file, blobUrl, localPath, fallbackDuration, onPatch } = params;
  const nonBrowserExt = /\.(mkv|avi|flv|ts|m2ts|wmv|hevc|h265|mxf)$/i.test(file.name);
  let proxyStarted = false;

  const triggerDirectReader = (forceTranscode: boolean) => {
    if (proxyStarted) return;
    proxyStarted = true;
    void requestServerVideoPreviewProxy({
      mediaKey,
      file,
      fileName: file.name,
      localPath,
      forceTranscode,
      onPatch,
    });
  };

  if (nonBrowserExt) {
    onPatch({ proxyStatus: 'converting', proxyError: undefined, proxyStatusText: 'Membuka stream langsung...' });
    triggerDirectReader(true);
    return;
  }

  // Keep inside viewport with tiny opacity so Chromium's compositor does not throttle video decoding
  const tempVideo = document.createElement('video');
  tempVideo.muted = true;
  tempVideo.playsInline = true;
  tempVideo.preload = 'auto';
  tempVideo.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-1;';
  try {
    document.body.appendChild(tempVideo);
  } catch {}

  let settled = false;
  let metaSeen = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    tempVideo.onloadedmetadata = null;
    tempVideo.onloadeddata = null;
    tempVideo.oncanplay = null;
    tempVideo.onplaying = null;
    tempVideo.ontimeupdate = null;
    tempVideo.onerror = null;
    try {
      tempVideo.pause();
      tempVideo.removeAttribute('src');
      tempVideo.load();
    } catch {}
    try {
      if (tempVideo.parentNode) tempVideo.parentNode.removeChild(tempVideo);
    } catch {}
  };

  const hasDecodedVisualFrame = () =>
    tempVideo.readyState >= 2 && tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0;

  const finishVisualCheck = (canDecodeNatively: boolean) => {
    if (settled) return;
    settled = true;
    cleanup();
    if (canDecodeNatively) {
      onPatch({ proxyStatus: 'none', previewMode: 'native', proxyError: undefined, proxyStatusText: undefined });
    } else {
      onPatch({ proxyStatus: 'converting', proxyError: undefined, proxyStatusText: 'Membuka stream langsung...' });
      triggerDirectReader(true);
    }
  };

  tempVideo.onloadedmetadata = () => {
    metaSeen = true;
    const dur = Math.max(1, Math.round(tempVideo.duration) || fallbackDuration);
    const metaPatch: VideoProxyPatch = { duration: dur };
    if (tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0) {
      metaPatch.width = tempVideo.videoWidth;
      metaPatch.height = tempVideo.videoHeight;
    }
    onPatch(metaPatch);

    if (hasDecodedVisualFrame()) {
      finishVisualCheck(true);
      return;
    }

    try {
      tempVideo.play().then(() => {
        if (hasDecodedVisualFrame()) {
          finishVisualCheck(true);
        }
      }).catch(() => {});
    } catch {}

    if (fallbackTimer) clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(() => {
      finishVisualCheck(hasDecodedVisualFrame());
    }, 3200);
  };

  const checkFrameReady = () => {
    if (hasDecodedVisualFrame()) {
      onPatch({ width: tempVideo.videoWidth, height: tempVideo.videoHeight });
      finishVisualCheck(true);
    }
  };

  tempVideo.onloadeddata = checkFrameReady;
  tempVideo.oncanplay = checkFrameReady;
  tempVideo.onplaying = checkFrameReady;
  tempVideo.ontimeupdate = checkFrameReady;

  tempVideo.onerror = () => {
    finishVisualCheck(false);
  };

  fallbackTimer = setTimeout(() => {
    if (metaSeen) {
      finishVisualCheck(hasDecodedVisualFrame());
    } else {
      settled = true;
      cleanup();
      onPatch({ proxyStatus: 'none', previewMode: 'native', proxyError: undefined, proxyStatusText: undefined });
    }
  }, 5500);

  tempVideo.src = blobUrl;
  try {
    tempVideo.load();
  } catch {}
}
