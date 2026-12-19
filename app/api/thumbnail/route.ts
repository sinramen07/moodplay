import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getThumbnailUrl, isValidYouTubeId } from "@/lib/youtube";

export async function GET(request: NextRequest) {
  const videoId = request.nextUrl.searchParams.get("v")?.trim() ?? "";

  if (!isValidYouTubeId(videoId)) {
    return NextResponse.json(
      { error: "Invalid video ID" },
      { status: 400 },
    );
  }

  // mqdefault.jpg is pure 16:9 (320x180) without 4:3 black letterbox bars,
  // making it ideal for fast and accurate color sampling.
  const candidates = [
    getThumbnailUrl(videoId, "mqdefault"),
    getThumbnailUrl(videoId, "hqdefault"),
  ];

  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (res.ok) {
        const buffer = await res.arrayBuffer();
        const contentType = res.headers.get("content-type") || "image/jpeg";
        return new NextResponse(buffer, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control":
              "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
          },
        });
      }
    } catch {
      // Try next candidate
    }
  }

  return NextResponse.json(
    { error: "Thumbnail unavailable" },
    { status: 404 },
  );
}
