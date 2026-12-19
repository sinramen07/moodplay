import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getFallbackTheme } from "@/lib/color";
import { getThumbnailUrl } from "@/lib/youtube";

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

interface YouTubeOEmbedPayload {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const videoId = (
    searchParams.get("videoId") ??
    searchParams.get("v") ??
    ""
  ).trim();

  if (!VIDEO_ID_PATTERN.test(videoId)) {
    return NextResponse.json(
      { error: "유효한 11자리 YouTube videoId가 필요합니다." },
      { status: 400 },
    );
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
  const fallbackTheme = getFallbackTheme(videoId);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(oembedUrl, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Accept-Language": "ko-KR,ko;q=0.9",
        Cookie: "PREF=hl=ko&gl=KR",
      },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return NextResponse.json(
        {
          videoId,
          id: videoId,
          title: `YouTube Video (${videoId})`,
          author_name: "YouTube",
          author: "YouTube",
          thumbnailUrl: getThumbnailUrl(videoId, "maxresdefault"),
          fallbackTheme,
          embeddable: response.status !== 401 && response.status !== 403,
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "public, max-age=300, s-maxage=3600",
          },
        },
      );
    }

    const data = (await response.json()) as YouTubeOEmbedPayload;
    const title = data.title?.trim() || `YouTube Video (${videoId})`;
    const authorName = data.author_name?.trim() || "YouTube";

    return NextResponse.json(
      {
        videoId,
        id: videoId,
        title,
        author_name: authorName,
        author: authorName,
        thumbnailUrl:
          data.thumbnail_url || getThumbnailUrl(videoId, "maxresdefault"),
        fallbackTheme,
        embeddable: true,
      },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch {
    return NextResponse.json(
      {
        videoId,
        id: videoId,
        title: `YouTube Video (${videoId})`,
        author_name: "YouTube",
        author: "YouTube",
        thumbnailUrl: getThumbnailUrl(videoId, "maxresdefault"),
        fallbackTheme,
        embeddable: true,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=60",
        },
      },
    );
  }
}
