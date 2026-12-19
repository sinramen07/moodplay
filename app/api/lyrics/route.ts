import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { cleanTrackQuery } from "@/lib/lyrics";

interface LrclibItem {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

async function queryLrclib(params: URLSearchParams): Promise<LrclibItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(
      `https://lrclib.net/api/search?${params.toString()}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "MoodPlay/1.0 (https://moodplay.app)",
        },
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as LrclibItem[]) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function pickBestLyricsMatch(
  items: LrclibItem[],
  targetDurationSec: number | null,
): LrclibItem | null {
  const withLyrics = items.filter(
    (item) =>
      !item.instrumental &&
      (Boolean(item.syncedLyrics?.trim()) || Boolean(item.plainLyrics?.trim())),
  );
  if (withLyrics.length === 0) return null;

  const scoreItem = (item: LrclibItem): number => {
    let score = 0;
    if (item.syncedLyrics?.trim()) score += 100;
    else if (item.plainLyrics?.trim()) score += 40;

    if (
      targetDurationSec &&
      targetDurationSec > 0 &&
      typeof item.duration === "number" &&
      item.duration > 0
    ) {
      const diff = Math.abs(item.duration - targetDurationSec);
      if (diff <= 3) score += 30;
      else if (diff <= 8) score += 18;
      else if (diff <= 20) score += 6;
      else score -= 15;
    }

    return score;
  };

  let best = withLyrics[0];
  let bestScore = scoreItem(best);

  for (let i = 1; i < withLyrics.length; i++) {
    const candidate = withLyrics[i];
    const s = scoreItem(candidate);
    if (s > bestScore) {
      best = candidate;
      bestScore = s;
    }
  }

  return best;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawTitle = searchParams.get("title")?.trim() ?? "";
  const rawArtist = searchParams.get("artist")?.trim() ?? "";
  const durationRaw = Number(searchParams.get("duration") ?? "");
  const targetDuration =
    Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null;

  if (!rawTitle) {
    return NextResponse.json(
      { found: false, cleanTitle: "", cleanArtist: "" },
      { status: 400 },
    );
  }

  const { cleanTitle, cleanArtist } = cleanTrackQuery(rawTitle, rawArtist);

  // Build progressive search queries from most specific to broader fallback
  const attempts: URLSearchParams[] = [];

  if (cleanTitle && cleanArtist) {
    const p1 = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist,
    });
    attempts.push(p1);

    const p2 = new URLSearchParams({ q: `${cleanTitle} ${cleanArtist}` });
    attempts.push(p2);
  }

  if (cleanTitle) {
    attempts.push(new URLSearchParams({ track_name: cleanTitle }));
    attempts.push(new URLSearchParams({ q: cleanTitle }));
  }

  let bestMatch: LrclibItem | null = null;

  for (const params of attempts) {
    const results = await queryLrclib(params);
    const match = pickBestLyricsMatch(results, targetDuration);
    if (match) {
      bestMatch = match;
      // Stop immediately if we found synced lyrics; otherwise keep checking if next attempt has synced
      if (match.syncedLyrics?.trim()) {
        break;
      }
    }
  }

  if (!bestMatch) {
    return NextResponse.json(
      {
        found: false,
        cleanTitle,
        cleanArtist,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=300",
        },
      },
    );
  }

  return NextResponse.json(
    {
      found: true,
      syncedLyrics: bestMatch.syncedLyrics?.trim() || null,
      plainLyrics: bestMatch.plainLyrics?.trim() || null,
      trackName: bestMatch.trackName || cleanTitle,
      artistName: bestMatch.artistName || cleanArtist,
      cleanTitle,
      cleanArtist,
    },
    {
      status: 200,
      headers: {
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
