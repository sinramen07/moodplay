export interface Track {
  id: string;
  title: string;
  author: string;
  accentHint?: string;
}

export interface PlaylistData {
  id: string | null;
  title: string;
  tracks: Track[];
}

export interface SavedPlaylist {
  id: string;
  title: string;
  tracks: Track[];
  savedAt: number;
}

export interface MoodTheme {
  /** Solid one-tone background color (hex) */
  bg: string;
  /** Subtle secondary surface color for cards, inputs, drawers */
  surface: string;
  /** Whether the background is light (dark text) or dark (light text) */
  isLight: boolean;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
/** Pure YouTube playlist ID (PL..., UU..., OLAK..., RD..., FL..., LL..., etc., 12~64 chars) */
const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;
const PURE_PLAYLIST_ID_REGEX =
  /^(?:PL|OLAK5uy_|UU|FL|LL|RD|WL|EL|EC|TL|PU|UL)[a-zA-Z0-9_-]{10,60}$/;
const LIST_PARAM_REGEX = /(?:^|[?&#])list=([a-zA-Z0-9_-]{10,64})(?:[&#]|$)/i;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
]);

function normalizeHost(hostname: string): string {
  return hostname.replace(/^www\./i, "").toLowerCase();
}

/**
 * Extracts an 11-character YouTube video ID from standard URLs, share links,
 * shorts, embed URLs, YouTube Music links, or raw IDs.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    const host = normalizeHost(url.hostname);

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
    }

    if (ALLOWED_YOUTUBE_HOSTS.has(host)) {
      const v = url.searchParams.get("v");
      if (v && YOUTUBE_ID_REGEX.test(v)) {
        return v;
      }

      const segments = url.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        ["embed", "shorts", "live", "v"].includes(segments[0])
      ) {
        const id = segments[1];
        return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Extracts a clean YouTube playlist ID from:
 * - Full or protocol-less YouTube URLs with or without `www.`
 *   (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `music.youtube.com`, `youtu.be`)
 *   regardless of extra parameters like `&si=...`, `&feature=...`, `&index=...`
 * - Query snippets like `?list=PL...&si=...` or `list=PL...`
 * - Pure playlist ID strings directly (e.g. `PLms4f2OY0buHuV9YMshmbfLytT3F9N5hb`)
 */
export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. Direct pure playlist ID string (no URL syntax, no spaces/slashes/dots)
  if (
    PURE_PLAYLIST_ID_REGEX.test(trimmed) &&
    !trimmed.includes(".") &&
    !trimmed.includes("/") &&
    !trimmed.includes("=") &&
    !YOUTUBE_ID_REGEX.test(trimmed)
  ) {
    return trimmed;
  }

  // 2. Standard URL parsing via URL + URLSearchParams (ignores &si=, &feature=, #hash, etc.)
  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)(?:\/|\?|$)/i.test(
      trimmed,
    );

  if (looksLikeUrl) {
    try {
      const candidate = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const url = new URL(candidate);
      const host = normalizeHost(url.hostname);

      if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
        return null;
      }

      const listParam = url.searchParams.get("list")?.trim();
      if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
        return listParam;
      }

      // Also check hash query params just in case
      if (url.hash) {
        const hashParams = new URLSearchParams(
          url.hash.replace(/^#\/?/, "").replace(/^[^?]*\?/, ""),
        );
        const hashList = hashParams.get("list")?.trim();
        if (hashList && PLAYLIST_ID_REGEX.test(hashList)) {
          return hashList;
        }
      }

      return null;
    } catch {
      // Fall through to regex extraction below
    }
  }

  // 3. Query string / raw `list=...` fragment fallback using URLSearchParams + regex
  if (trimmed.includes("list=")) {
    const queryPart = trimmed.includes("?")
      ? trimmed.slice(trimmed.indexOf("?") + 1)
      : trimmed;
    try {
      const params = new URLSearchParams(queryPart);
      const listParam = params.get("list")?.trim();
      if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
        return listParam;
      }
    } catch {
      // Fallback to regex
    }

    const regexMatch = trimmed.match(LIST_PARAM_REGEX);
    if (regexMatch?.[1] && PLAYLIST_ID_REGEX.test(regexMatch[1])) {
      return regexMatch[1];
    }
  }

  return null;
}

export function isValidYouTubeId(id: string): boolean {
  return YOUTUBE_ID_REGEX.test(id);
}

export function isValidPlaylistId(id: string): boolean {
  return PLAYLIST_ID_REGEX.test(id);
}

export function getThumbnailUrl(
  videoId: string,
  quality: "maxresdefault" | "hqdefault" | "mqdefault" = "maxresdefault",
): string {
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const paddedSecs = secs.toString().padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${paddedSecs}`;
  }
  return `${mins}:${paddedSecs}`;
}

export const DEFAULT_PLAYLIST_TITLE = "MoodPlay 기본 플레이리스트";

export const DEFAULT_PLAYLIST: Track[] = [
  {
    id: "lTRiuFIWV54",
    title: "1 A.M Study Session [lofi hip hop/chill beats]",
    author: "Lofi Girl",
    accentHint: "#2b2438",
  },
  {
    id: "n61ULEU7CO0",
    title: "Best of lofi hip hop 2021 [beats to relax/study to]",
    author: "Lofi Girl",
    accentHint: "#3d2c24",
  },
  {
    id: "wAPCSnAhhC8",
    title: "2 A.M Study Session [lofi hip hop/chill beats]",
    author: "Lofi Girl",
    accentHint: "#1f2e3a",
  },
  {
    id: "f02mOEt11OQ",
    title: "coding in chicago. [lofi / chillhop / jazzhop]",
    author: "The AMP Channel",
    accentHint: "#22332c",
  },
  {
    id: "M5QY2_8704o",
    title: "Chillstep Music for Programming / Cyber / Coding",
    author: "Chill Music Lab",
    accentHint: "#252b3b",
  },
];
