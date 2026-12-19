import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getThumbnailUrl, isValidYouTubeId } from "@/lib/youtube";

export interface SmartSearchItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
}

const NON_MUSIC_KEYWORDS = [
  "브이로그",
  "vlog",
  "먹방",
  "리뷰",
  "언박싱",
  "뉴스",
  "인터뷰",
  "토크",
  "해설",
  "강의",
  "리액션",
  "reaction",
  "게임",
  "예고편",
  "teaser",
  "비하인드",
  "메이킹",
];

const LESSON_KEYWORDS = [
  "tutorial",
  "강의",
  "강좌",
  "레슨",
  "lesson",
  "how to",
];

interface YouTubeSearchApiItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
}

interface YouTubeSearchApiResponse {
  items?: YouTubeSearchApiItem[];
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

class YouTubeApiError extends Error {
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

function containsBlockedKeyword(
  title: string,
  channelTitle: string,
  keywords: string[],
): boolean {
  const combined = `${title} ${channelTitle}`.toLowerCase();
  return keywords.some((keyword) => combined.includes(keyword));
}

async function fetchYouTubeSearch(
  apiKey: string,
  query: string,
  maxResults = 25,
): Promise<SmartSearchItem[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("videoEmbeddable", "true");
  url.searchParams.set("videoCategoryId", "10");
  url.searchParams.set("maxResults", String(maxResults));
  url.searchParams.set("q", query);
  url.searchParams.set("key", apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    const data = (await res.json()) as YouTubeSearchApiResponse;

    if (!res.ok || data.error) {
      const reasons = (data.error?.errors ?? []).map((e) => e.reason ?? "");
      const rawMessage = data.error?.message ?? "";

      if (
        reasons.includes("quotaExceeded") ||
        reasons.includes("dailyLimitExceeded") ||
        rawMessage.toLowerCase().includes("quota")
      ) {
        throw new YouTubeApiError(
          "YouTube API 일일 할당량(quota)을 초과했습니다. 잠시 후 또는 내일 다시 시도해 주세요.",
          429,
        );
      }

      if (
        reasons.includes("keyInvalid") ||
        rawMessage.includes("API key not valid")
      ) {
        throw new YouTubeApiError(
          "유효하지 않은 YouTube API 키입니다. .env.local의 YOUTUBE_API_KEY를 확인해 주세요.",
          400,
        );
      }

      throw new YouTubeApiError(
        "YouTube 검색 요청 중 오류가 발생했습니다. API 키 설정과 네트워크 상태를 확인해 주세요.",
        res.status >= 400 ? res.status : 502,
      );
    }

    const parsed: SmartSearchItem[] = [];
    for (const item of data.items ?? []) {
      const videoId = item.id?.videoId?.trim();
      if (!videoId || !isValidYouTubeId(videoId)) continue;

      const title = decodeHtmlEntities(item.snippet?.title?.trim() ?? "");
      const channelTitle = decodeHtmlEntities(
        item.snippet?.channelTitle?.trim() || "YouTube",
      );
      if (!title) continue;

      const thumbnail =
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.high?.url ||
        getThumbnailUrl(videoId, "mqdefault");

      parsed.push({
        videoId,
        title,
        channelTitle,
        thumbnail,
      });
    }

    return parsed;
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
          "YouTube API 키(YOUTUBE_API_KEY)가 설정되지 않았습니다. .env.local 파일에 키를 입력한 뒤 서버를 재시작해 주세요.",
      },
      { status: 503 },
    );
  }

  const { searchParams } = request.nextUrl;
  const mode = searchParams.get("mode")?.trim();
  const q = searchParams.get("q")?.trim() ?? "";
  const instrument = searchParams.get("instrument")?.trim() ?? "";

  if (mode !== "artist" && mode !== "instrument") {
    return NextResponse.json(
      { error: "유효한 검색 모드(artist 또는 instrument)를 지정해 주세요." },
      { status: 400 },
    );
  }

  try {
    const merged: SmartSearchItem[] = [];

    if (mode === "artist") {
      if (!q) {
        return NextResponse.json(
          { error: "가수명을 입력해 주세요." },
          { status: 400 },
        );
      }

      // Run official/live songs and cover YouTubers in parallel, then merge & deduplicate
      const [originals, covers] = await Promise.all([
        fetchYouTubeSearch(apiKey, `${q} 노래 OR 라이브`, 25),
        fetchYouTubeSearch(apiKey, `${q} cover OR 커버`, 25),
      ]);

      const seen = new Set<string>();
      const pushUnique = (item: SmartSearchItem) => {
        if (seen.has(item.videoId)) return;
        if (
          containsBlockedKeyword(
            item.title,
            item.channelTitle,
            NON_MUSIC_KEYWORDS,
          )
        ) {
          return;
        }
        seen.add(item.videoId);
        merged.push(item);
      };

      // Interleave 2 original/live tracks + 1 cover track for a balanced listening experience
      let oi = 0;
      let ci = 0;
      while (oi < originals.length || ci < covers.length) {
        for (let step = 0; step < 2 && oi < originals.length; step++) {
          pushUnique(originals[oi++]);
        }
        if (ci < covers.length) {
          pushUnique(covers[ci++]);
        }
      }
    } else {
      if (!instrument) {
        return NextResponse.json(
          { error: "악기를 선택하거나 직접 입력해 주세요." },
          { status: 400 },
        );
      }

      const query = q
        ? `${q} ${instrument} cover`
        : `${instrument} cover 노래`;

      const rawItems = await fetchYouTubeSearch(apiKey, query, 25);
      const blockedKeywords = [...NON_MUSIC_KEYWORDS, ...LESSON_KEYWORDS];
      const seen = new Set<string>();

      for (const item of rawItems) {
        if (seen.has(item.videoId)) continue;
        if (
          containsBlockedKeyword(item.title, item.channelTitle, blockedKeywords)
        ) {
          continue;
        }
        seen.add(item.videoId);
        merged.push(item);
      }
    }

    return NextResponse.json(
      { items: merged },
      {
        status: 200,
        headers: {
          "Cache-Control":
            merged.length > 0
              ? "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600"
              : "no-store",
        },
      },
    );
  } catch (err) {
    if (err instanceof YouTubeApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status },
      );
    }

    return NextResponse.json(
      {
        error:
          "YouTube 검색 서버와 통신하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 502 },
    );
  }
}
