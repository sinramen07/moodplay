import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  extractYouTubePlaylistId,
  isValidYouTubeId,
  type Track,
} from "@/lib/youtube";

const UNAVAILABLE_TITLES = new Set([
  "[Deleted video]",
  "[Private video]",
  "Deleted video",
  "Private video",
  "삭제된 동영상",
  "비공개 동영상",
  "동영상을 재생할 수 없음",
]);

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function readTextRuns(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const obj = node as {
    content?: string;
    simpleText?: string;
    runs?: Array<{ text?: string }>;
  };
  if (typeof obj.content === "string") {
    return obj.content.trim();
  }
  if (typeof obj.simpleText === "string") {
    return obj.simpleText.trim();
  }
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (typeof r?.text === "string" ? r.text : ""))
      .join("")
      .trim();
  }
  return "";
}

/**
 * Primary fetcher: YouTube Music Innertube browse API (`hl: "ko", gl: "KR"`).
 * Returns official Korean localized song titles and artist names as shown on Korean YouTube.
 */
async function fetchFromYouTubeMusicKorean(
  playlistId: string,
): Promise<{ title: string | null; tracks: Track[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(
      "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false",
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Accept-Language": "ko-KR,ko;q=0.9",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Origin: "https://music.youtube.com",
          Referer: "https://music.youtube.com/",
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB_REMIX",
              clientVersion: "1.20250601.01.00",
              hl: "ko",
              gl: "KR",
            },
          },
          browseId: `VL${playlistId}`,
        }),
      },
    );

    if (!res.ok) {
      return { title: null, tracks: [] };
    }

    const data = (await res.json()) as unknown;
    let playlistTitle: string | null = null;
    const tracks: Track[] = [];
    const seenIds = new Set<string>();

    const walk = (node: unknown, depth: number) => {
      if (!node || typeof node !== "object" || depth > 28) return;

      if (Array.isArray(node)) {
        for (const item of node) {
          walk(item, depth + 1);
        }
        return;
      }

      const record = node as Record<string, unknown>;

      if (!playlistTitle) {
        const header =
          record.musicResponsiveHeaderRenderer ??
          record.musicDetailHeaderRenderer ??
          record.musicEditablePlaylistDetailHeaderRenderer;
        if (header && typeof header === "object") {
          const titleText = readTextRuns(
            (header as { title?: unknown }).title,
          );
          if (titleText) playlistTitle = titleText;
        }
      }

      if (
        record.musicResponsiveListItemRenderer &&
        typeof record.musicResponsiveListItemRenderer === "object"
      ) {
        const item = record.musicResponsiveListItemRenderer as {
          playlistItemData?: { videoId?: string };
          flexColumns?: Array<{
            musicResponsiveListItemFlexColumnRenderer?: {
              text?: unknown;
            };
          }>;
        };

        const videoId = item.playlistItemData?.videoId?.trim();
        if (videoId && isValidYouTubeId(videoId) && !seenIds.has(videoId)) {
          const cols = item.flexColumns ?? [];
          const title = readTextRuns(
            cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text,
          );
          const rawAuthor = readTextRuns(
            cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text,
          );
          // Clean trailing bullet separators like "아티스트 • 3:14" if present
          const author =
            rawAuthor.split("•")[0]?.trim() || rawAuthor || "YouTube";

          if (title && !UNAVAILABLE_TITLES.has(title)) {
            seenIds.add(videoId);
            tracks.push({ id: videoId, title, author });
          }
        }
        return;
      }

      for (const value of Object.values(record)) {
        if (value && typeof value === "object") {
          walk(value, depth + 1);
        }
      }
    };

    walk(data, 0);
    return { title: playlistTitle, tracks };
  } catch {
    return { title: null, tracks: [] };
  } finally {
    clearTimeout(timeout);
  }
}

function extractTrackFromLockup(lockup: unknown): Track | null {
  if (!lockup || typeof lockup !== "object") return null;
  const vm = lockup as {
    contentId?: string;
    metadata?: {
      lockupMetadataViewModel?: {
        title?: { content?: string };
        metadata?: {
          contentMetadataViewModel?: {
            metadataRows?: Array<{
              metadataParts?: Array<{
                text?: { content?: string };
              }>;
            }>;
          };
        };
      };
    };
  };

  const videoId = vm.contentId?.trim();
  if (!videoId || !isValidYouTubeId(videoId)) return null;

  const meta = vm.metadata?.lockupMetadataViewModel;
  const title = readTextRuns(meta?.title);
  if (!title || UNAVAILABLE_TITLES.has(title)) {
    return null;
  }

  const author =
    meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]
      ?.metadataParts?.[0]?.text?.content?.trim() || "YouTube";

  return { id: videoId, title, author };
}

/**
 * Extracts playlist title & tracks from YouTube's ytInitialData JSON.
 * Supports both modern `lockupViewModel` and legacy `playlistVideoRenderer`.
 */
function extractFromInitialData(data: unknown): {
  title: string | null;
  tracks: Track[];
} {
  let playlistTitle: string | null = null;
  const tracks: Track[] = [];
  const seenIds = new Set<string>();

  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 28) return;

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, depth + 1);
      }
      return;
    }

    const record = node as Record<string, unknown>;

    if (
      !playlistTitle &&
      record.playlistMetadataRenderer &&
      typeof record.playlistMetadataRenderer === "object"
    ) {
      const meta = record.playlistMetadataRenderer as { title?: string };
      if (typeof meta.title === "string" && meta.title.trim()) {
        playlistTitle = meta.title.trim();
      }
    }

    if (
      !playlistTitle &&
      record.playlistHeaderRenderer &&
      typeof record.playlistHeaderRenderer === "object"
    ) {
      const header = record.playlistHeaderRenderer as { title?: unknown };
      const text = readTextRuns(header.title);
      if (text) playlistTitle = text;
    }

    if (
      record.lockupViewModel &&
      typeof record.lockupViewModel === "object"
    ) {
      const track = extractTrackFromLockup(record.lockupViewModel);
      if (track && !seenIds.has(track.id)) {
        seenIds.add(track.id);
        tracks.push(track);
      }
      return;
    }

    if (
      record.playlistVideoRenderer &&
      typeof record.playlistVideoRenderer === "object"
    ) {
      const renderer = record.playlistVideoRenderer as {
        videoId?: string;
        title?: unknown;
        shortBylineText?: unknown;
        isPlayable?: boolean;
      };
      const videoId = renderer.videoId;
      if (
        typeof videoId === "string" &&
        isValidYouTubeId(videoId) &&
        !seenIds.has(videoId) &&
        renderer.isPlayable !== false
      ) {
        const title = readTextRuns(renderer.title);
        const author = readTextRuns(renderer.shortBylineText) || "YouTube";
        if (title && !UNAVAILABLE_TITLES.has(title)) {
          seenIds.add(videoId);
          tracks.push({ id: videoId, title, author });
        }
      }
      return;
    }

    for (const value of Object.values(record)) {
      if (value && typeof value === "object") {
        walk(value, depth + 1);
      }
    }
  };

  walk(data, 0);
  return { title: playlistTitle, tracks };
}

function parseYtInitialDataFromHtml(html: string): unknown | null {
  const markers = [
    "var ytInitialData = ",
    'window["ytInitialData"] = ',
    "ytInitialData = ",
  ];

  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) continue;

    const jsonStart = html.indexOf("{", startIdx + marker.length);
    if (jsonStart === -1) continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = jsonStart; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
      } else if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(jsonStart, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
  }

  return null;
}

async function fetchFromPlaylistHtml(
  playlistId: string,
): Promise<{ title: string | null; tracks: Track[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=ko&gl=KR`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "ko-KR,ko;q=0.9",
          Cookie: "PREF=hl=ko&gl=KR; SOCS=CAI",
        },
      },
    );

    if (!res.ok) {
      return { title: null, tracks: [] };
    }

    const html = await res.text();
    const initialData = parseYtInitialDataFromHtml(html);
    if (!initialData) {
      return { title: null, tracks: [] };
    }

    return extractFromInitialData(initialData);
  } catch {
    return { title: null, tracks: [] };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchFromAtomFeed(
  playlistId: string,
): Promise<{ title: string | null; tracks: Track[] }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/atom+xml,application/xml,text/xml",
          "Accept-Language": "ko-KR,ko;q=0.9",
        },
      },
    );

    if (!res.ok) {
      return { title: null, tracks: [] };
    }

    const xml = await res.text();
    const feedTitleMatch = xml.match(/<feed[\s\S]*?<title>([\s\S]*?)<\/title>/);
    const playlistTitle = feedTitleMatch?.[1]
      ? decodeXmlEntities(feedTitleMatch[1].trim())
      : null;

    const tracks: Track[] = [];
    const seen = new Set<string>();
    const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
    let match: RegExpExecArray | null;

    while ((match = entryRegex.exec(xml)) !== null) {
      const entry = match[1];
      const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
      const authorMatch = entry.match(
        /<author>\s*<name>([\s\S]*?)<\/name>/,
      );

      const id = idMatch?.[1]?.trim();
      if (id && isValidYouTubeId(id) && !seen.has(id)) {
        seen.add(id);
        tracks.push({
          id,
          title: titleMatch?.[1]
            ? decodeXmlEntities(titleMatch[1].trim())
            : `YouTube Video (${id})`,
          author: authorMatch?.[1]
            ? decodeXmlEntities(authorMatch[1].trim())
            : "YouTube",
        });
      }
    }

    return { title: playlistTitle, tracks };
  } catch {
    return { title: null, tracks: [] };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request: NextRequest) {
  const rawInput =
    request.nextUrl.searchParams.get("list") ??
    request.nextUrl.searchParams.get("url") ??
    "";

  const playlistId = extractYouTubePlaylistId(rawInput);

  if (!playlistId) {
    return NextResponse.json(
      {
        error:
          "올바른 유튜브 재생목록 주소(list=PL...) 또는 재생목록 ID를 입력해 주세요.",
      },
      { status: 400 },
    );
  }

  // 1. Primary: Korean YouTube Music API (returns official Korean song titles & artist names)
  let result = await fetchFromYouTubeMusicKorean(playlistId);

  // 2. Fallback: YouTube Playlist HTML (`hl=ko&gl=KR`) for UU... channel upload lists, etc.
  if (result.tracks.length === 0) {
    result = await fetchFromPlaylistHtml(playlistId);
  }

  // 3. Fallback: YouTube Atom feed
  if (result.tracks.length === 0) {
    result = await fetchFromAtomFeed(playlistId);
  }

  return NextResponse.json(
    {
      id: playlistId,
      title: result.title || "YouTube 재생목록",
      tracks: result.tracks,
      source: result.tracks.length > 0 ? "server" : "iframe-fallback",
    },
    {
      status: 200,
      headers: {
        "Cache-Control":
          result.tracks.length > 0
            ? "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400"
            : "no-store",
      },
    },
  );
}
