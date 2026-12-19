export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsApiResponse {
  found: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  trackName?: string;
  artistName?: string;
  cleanTitle: string;
  cleanArtist: string;
}

const LRC_TIMESTAMP_REGEX = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

const COVER_OR_INST_PATTERNS = [
  /\bcover\b/i,
  /커버/,
  /\binstrumental\b/i,
  /\binst\.?\b/i,
  /연주/,
  /반주/,
  /\bpiano\s*ver/i,
  /\bguitar\s*ver/i,
  /\blofi\b/i,
  /로파이/,
  /\bbgm\b/i,
  /study\s*music/i,
];

/**
 * Checks whether a YouTube track title looks like a cover or instrumental performance.
 */
export function isCoverOrInstrumentalTrack(title: string): boolean {
  return COVER_OR_INST_PATTERNS.some((pattern) => pattern.test(title));
}

/**
 * Cleans YouTube video titles & channel names by removing common noise such as
 * `[MV]`, `(Official Video)`, `Lyrics`, `가사`, `Live`, `Cover`, ` - Topic`, `Official`, etc.
 */
export function cleanTrackQuery(
  rawTitle: string,
  rawArtist: string,
): { cleanTitle: string; cleanArtist: string } {
  let title = rawTitle.trim();
  let artist = rawArtist.trim();

  // 1. Clean artist/channel suffixes first
  artist = artist
    .replace(/\s*-\s*(?:Topic|주제)\s*$/i, "")
    .replace(/\s*(?:Official|VEVO|Music|Channel|채널)\s*$/gi, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .trim();

  // 2. Strip trailing pipe/separator noise like "| 가사", "| Lyrics", "| Official MV"
  title = title.replace(/\s*[|｜]\s*.*$/, "").trim();

  // 3. Remove bracketed/parenthesized YouTube tags
  const noiseBracketRegex =
    /[\[(【「『](?:[^\]\)】」』]*(?:m\/?v|official|music\s*video|lyric|lyrics|가사|live|라이브|cover|커버|audio|오디오|color\s*coded|hd|4k|prod\.|ver\.?|remix|inst|instrumental|teaser|short|clip|stage|performance|sub|자막)[^\]\)】」』]*)[\])】」』]/gi;
  title = title.replace(noiseBracketRegex, " ");

  // 4. Remove standalone noise tokens
  title = title
    .replace(/\b(?:official\s*(?:music\s*)?video|official\s*audio|m\/?v|lyrics?|live|cover|hd|4k)\b/gi, " ")
    .replace(/(?:가사|뮤비|공식\s*영상|라이브|커버)/g, " ");

  // 5. Handle "Artist - Song Title" pattern when present
  const dashSplit = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashSplit) {
    const left = dashSplit[1].trim();
    const right = dashSplit[2].trim();
    if (left.length > 0 && right.length > 0) {
      if (!artist || artist.toLowerCase() === "youtube") {
        artist = left;
      }
      // If left matches or looks like artist name, use right as clean song title
      if (
        left.toLowerCase() === artist.toLowerCase() ||
        rawArtist.toLowerCase().includes(left.toLowerCase()) ||
        left.length <= 24
      ) {
        if (!artist) artist = left;
        title = right;
      }
    }
  }

  // 6. Remove remaining feat./ft. parentheses for cleaner lyrics lookup
  title = title
    .replace(/\(\s*(?:feat\.?|ft\.?|featuring)\s+[^)]+\)/gi, " ")
    .replace(/\[\s*(?:feat\.?|ft\.?|featuring)\s+[^\]]+\]/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    cleanTitle: title || rawTitle.trim(),
    cleanArtist: artist,
  };
}

/**
 * Checks whether a lyrics string contains valid LRC timestamps (`[mm:ss.xx]`).
 */
export function hasLrcTimestamps(text: string): boolean {
  LRC_TIMESTAMP_REGEX.lastIndex = 0;
  return LRC_TIMESTAMP_REGEX.test(text);
}

/**
 * Parses an LRC-formatted string (`[00:12.34] line`) into a sorted array of `{ time, text }`.
 * Supports multiple timestamps per line and 2- or 3-digit fractional seconds.
 */
export function parseLrcLyrics(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const rawLines = lrc.split(/\r?\n/);

  for (const raw of rawLines) {
    const timestamps: number[] = [];
    LRC_TIMESTAMP_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = LRC_TIMESTAMP_REGEX.exec(raw)) !== null) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fracRaw = match[3] ?? "0";
      const fraction =
        fracRaw.length === 3
          ? Number.parseInt(fracRaw, 10) / 1000
          : fracRaw.length === 2
            ? Number.parseInt(fracRaw, 10) / 100
            : Number.parseInt(fracRaw, 10) / 10;

      if (
        Number.isFinite(minutes) &&
        Number.isFinite(seconds) &&
        Number.isFinite(fraction)
      ) {
        timestamps.push(minutes * 60 + seconds + fraction);
      }
    }

    if (timestamps.length === 0) continue;

    const text = raw.replace(LRC_TIMESTAMP_REGEX, "").trim();
    if (!text) continue;

    for (const time of timestamps) {
      lines.push({ time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

// --- Custom User Lyrics Store (`localStorage`, keyed by videoId) ---

const CUSTOM_LYRICS_STORAGE_KEY = "moodplay_custom_lyrics_v1";
const CUSTOM_LYRICS_CHANGE_EVENT = "moodplay:custom-lyrics-change";

const EMPTY_LYRICS_MAP: Record<string, string> = {};
let cachedRaw: string | null | undefined = undefined;
let cachedMap: Record<string, string> = EMPTY_LYRICS_MAP;

function parseCustomLyricsMap(raw: string | null): Record<string, string> {
  if (!raw) return EMPTY_LYRICS_MAP;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return EMPTY_LYRICS_MAP;
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return EMPTY_LYRICS_MAP;
  }
}

export function getCustomLyricsServerSnapshot(): Record<string, string> {
  return EMPTY_LYRICS_MAP;
}

export function getCustomLyricsClientSnapshot(): Record<string, string> {
  if (typeof window === "undefined") return EMPTY_LYRICS_MAP;
  try {
    const raw = window.localStorage.getItem(CUSTOM_LYRICS_STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cachedMap = parseCustomLyricsMap(raw);
    }
    return cachedMap;
  } catch {
    return EMPTY_LYRICS_MAP;
  }
}

export function subscribeCustomLyrics(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CUSTOM_LYRICS_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(CUSTOM_LYRICS_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(CUSTOM_LYRICS_CHANGE_EVENT, handleCustom);
  };
}

export function saveCustomLyrics(videoId: string, lyricsText: string): void {
  if (typeof window === "undefined") return;
  const trimmed = lyricsText.trim();
  if (!trimmed) return;
  try {
    const current = getCustomLyricsClientSnapshot();
    const next = { ...current, [videoId]: trimmed };
    const serialized = JSON.stringify(next);
    cachedRaw = serialized;
    cachedMap = next;
    window.localStorage.setItem(CUSTOM_LYRICS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(CUSTOM_LYRICS_CHANGE_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function deleteCustomLyrics(videoId: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getCustomLyricsClientSnapshot();
    if (!(videoId in current)) return;
    const next = { ...current };
    delete next[videoId];
    const serialized = JSON.stringify(next);
    cachedRaw = serialized;
    cachedMap = next;
    window.localStorage.setItem(CUSTOM_LYRICS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(CUSTOM_LYRICS_CHANGE_EVENT));
  } catch {
    // ignore storage errors
  }
}
