export function formatSecondsToTime(totalSeconds: number, includeHours = false): string {
  if (isNaN(totalSeconds) || totalSeconds < 0) return '00:00';

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const pad = (num: number) => num.toString().padStart(2, '0');

  if (hours > 0 || includeHours) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.trim().split(':').map(Number);
  if (parts.some(isNaN)) return 0;

  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 1) {
    return parts[0];
  }
  return 0;
}

export interface TrackTimestamp {
  trackNumber: number;
  title: string;
  artist?: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  startFormatted: string;
  endFormatted: string;
}

export function getEffectiveTrackDuration(track: {
  duration: number;
  trimStartSec?: number;
  trimEndSec?: number;
  speed?: number;
}): number {
  const rawDur = track.duration || 180;
  const start = Math.max(0, track.trimStartSec || 0);
  const end = track.trimEndSec && track.trimEndSec > start ? Math.min(rawDur, track.trimEndSec) : rawDur;
  const speed = track.speed && track.speed > 0 ? track.speed : 1.0;
  return Math.max(0.5, (end - start) / speed);
}

export function computeTrackTimestamps(
  tracks: { name: string; artist?: string; duration: number; trimStartSec?: number; trimEndSec?: number; speed?: number }[]
): TrackTimestamp[] {
  let accumulated = 0;
  return tracks.map((track, idx) => {
    const startSec = accumulated;
    const duration = getEffectiveTrackDuration(track);
    const endSec = startSec + duration;
    accumulated = endSec;

    return {
      trackNumber: idx + 1,
      title: track.name || `Track ${idx + 1}`,
      artist: track.artist,
      startSec,
      endSec,
      durationSec: duration,
      startFormatted: formatSecondsToTime(startSec, accumulated > 3600),
      endFormatted: formatSecondsToTime(endSec, accumulated > 3600),
    };
  });
}

export function generateYouTubeChaptersText(timestamps: TrackTimestamp[]): string {
  if (!timestamps.length) return '';
  return timestamps
    .map(t => `${t.startFormatted} ${t.artist ? `${t.artist} - ` : ''}${t.title}`)
    .join('\n');
}
