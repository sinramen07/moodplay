import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { cleanTrackQuery } from "@/lib/lyrics";
import {
  extractYouTubeVideoId,
  getThumbnailUrl,
  isValidYouTubeId,
} from "@/lib/youtube";

export interface RadioItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const NON_MUSIC_KEYWORDS = [
  "브이로그",
  "vlog",
  "뉴스",
  "인터뷰",
  "리액션",
  "reaction",
  "게임",
  "예고편",
  "teaser",
  "먹방",
  "언박싱",
  "비하인드",
  "메이킹",
];

interface YouTubeApiErrorPayload {
  code?: number;
  message?: string;
  errors?: Array<{ reason?: string; message?: string }>;
}

interface YouTubeVideoSnippet {
  title?: string;
  channelTitle?: string;
  thumbnails?: {
    maxres?: { url?: string };
    high?: { url?: string };
    medium?: { url?: string };
    default?: { url?: string };
  };
}

interface YouTubeVideosResponse {
  items?: Array<{
    id?: string;
    snippet?: YouTubeVideoSnippet;
  }>;
  error?: YouTubeApiErrorPayload;
}

interface YouTubeSearchResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: YouTubeVideoSnippet;
  }>;
  error?: YouTubeApiErrorPayload;
}

class YouTubeRadioError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    });
}

function isNonMusic(title: string, channelTitle: string): boolean {
  const combined = `${title} ${channelTitle}`.toLowerCase();
  return NON_MUSIC_KEYWORDS.some((keyword) => combined.includes(keyword));
}

function mapYouTubeError(
  status: number,
  error?: YouTubeApiErrorPayload,
): YouTubeRadioError {
  const reasons = (error?.errors ?? []).map((e) => e.reason ?? "");
  const rawMessage = error?.message ?? "";

  if (
    reasons.includes("quotaExceeded") ||
    reasons.includes("dailyLimitExceeded") ||
    rawMessage.toLowerCase().includes("quota")
  ) {
    return new YouTubeRadioError(
      "YouTube API 일일 할당량(quota)을 초과했습니다. 잠시 후 또는 내일 다시 시도해 주세요.",
      429,
    );
  }

  if (
    reasons.includes("keyInvalid") ||
    rawMessage.includes("API key not valid")
  ) {
    return new YouTubeRadioError(
      "유효하지 않은 YouTube API 키입니다. .env.local의 YOUTUBE_API_KEY를 확인해 주세요.",
      400,
    );
  }

  return new YouTubeRadioError(
    "YouTube API 요청 중 오류가 발생했습니다. API 키와 네트워크 상태를 확인해 주세요.",
    status >= 400 ? status : 502,
  );
}

async function fetchSeedVideo(
  apiKey: string,
  videoId: string,
): Promise<RadioItem> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const data = (await res.json()) as YouTubeVideosResponse;

    if (!res.ok || data.error) {
      throw mapYouTubeError(res.status, data.error);
    }

    const first = data.items?.[0];
    if (!first?.snippet) {
      throw new YouTubeRadioError(
        "해당 유튜브 영상을 찾을 수 없습니다. 삭제되었거나 비공개 영상인지 확인해 주세요.",
        404,
      );
    }

    const title = decodeHtmlEntities(
      first.snippet.title?.trim() || `YouTube Video (${videoId})`,
    );
    const channelTitle = decodeHtmlEntities(
      first.snippet.channelTitle?.trim() || "YouTube",
    );
    const thumbnail =
      first.snippet.thumbnails?.medium?.url ||
      first.snippet.thumbnails?.high?.url ||
      getThumbnailUrl(videoId, "mqdefault");

    return { videoId, title, channelTitle, thumbnail };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSimilarMusic(
  apiKey: string,
  query: string,
): Promise<RadioItem[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("videoCategoryId", "10");
  url.searchParams.set("videoEmbeddable", "true");
  url.searchParams.set("maxResults", "20");
  url.searchParams.set("q", query);
  url.searchParams.set("key", apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const data = (await res.json()) as YouTubeSearchResponse;

    if (!res.ok || data.error) {
      throw mapYouTubeError(res.status, data.error);
    }

    const results: RadioItem[] = [];
    for (const item of data.items ?? []) {
      const videoId = item.id?.videoId?.trim();
      if (!videoId || !isValidYouTubeId(videoId)) continue;

      const title = decodeHtmlEntities(item.snippet?.title?.trim() ?? "");
      const channelTitle = decodeHtmlEntities(
        item.snippet?.channelTitle?.trim() || "YouTube",
      );
      if (!title || isNonMusic(title, channelTitle)) continue;

      const thumbnail =
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.high?.url ||
        getThumbnailUrl(videoId, "mqdefault");

      results.push({ videoId, title, channelTitle, thumbnail });
    }

    return results;
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request: NextRequest) {
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "YouTube API 키(YOUTUBE_API_KEY)가 설정되지 않았습니다. .env.local에 키를 추가한 뒤 서버를 재시작해 주세요.",
      },
      { status: 503 },
    );
  }

  const { searchParams } = request.nextUrl;
  const rawInput =
    searchParams.get("videoId") ?? searchParams.get("url") ?? "";
  const videoId = extractYouTubeVideoId(rawInput);

  if (!videoId || !VIDEO_ID_REGEX.test(videoId)) {
    return NextResponse.json(
      { error: "유효한 유튜브 영상 링크 또는 11자리 영상 ID를 입력해 주세요." },
      { status: 400 },
    );
  }

  try {
    // 1. Fetch seed video metadata via videos.list
    const seed = await fetchSeedVideo(apiKey, videoId);

    // 2. Clean title & artist to build similar-vibe music search query
    const { cleanTitle, cleanArtist } = cleanTrackQuery(
      seed.title,
      seed.channelTitle,
    );
    const searchQuery = cleanArtist
      ? `${cleanArtist} ${cleanTitle} OR ${cleanArtist} 노래`
      : `${cleanTitle} 노래`;

    // 3. Fetch similar music videos via search.list (videoCategoryId=10, videoEmbeddable=true)
    const similar = await fetchSimilarMusic(apiKey, searchQuery);

    // 4. Pin seed video at index 0 and deduplicate remaining items
    const seen = new Set<string>([seed.videoId]);
    const items: RadioItem[] = [seed];

    for (const candidate of similar) {
      if (seen.has(candidate.videoId)) continue;
      seen.add(candidate.videoId);
      items.push(candidate);
    }

    return NextResponse.json(
      { items },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600",
        },
      },
    );
  } catch (err) {
    if (err instanceof YouTubeRadioError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status },
      );
    }

    return NextResponse.json(
      {
        error:
          "비슷한 곡 라디오를 생성하는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 502 },
    );
  }
}
