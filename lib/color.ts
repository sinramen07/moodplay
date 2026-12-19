import type { MoodTheme } from "./youtube";

export interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

/** Luminance threshold (0~255): >= 150 switches to light UI theme (dark text), < 150 to dark UI theme (white text) */
export const LIGHT_LUMINANCE_THRESHOLD = 150;

const CURATED_FALLBACK_HEXES = [
  "#2a2638", // muted plum
  "#22303c", // deep slate blue
  "#382a23", // warm espresso
  "#23332c", // deep forest sage
  "#352834", // dusty burgundy
  "#293236", // petrol gray
  "#3a3225", // muted ochre
  "#262b3b", // midnight indigo
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "");
  const normalized =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = Number.parseInt(normalized, 16);
  if (Number.isNaN(num)) {
    return { r: 36, g: 38, b: 46 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Perceived brightness / relative luminance on 0~255 scale:
 * `0.299 * R + 0.587 * G + 0.114 * B`
 */
export function calculatePerceivedLuminance({ r, g, b }: RGB): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function getHexLuminance(hex: string): number {
  return calculatePerceivedLuminance(hexToRgb(hex));
}

export function isLightLuminance(
  luminance: number,
  threshold = LIGHT_LUMINANCE_THRESHOLD,
): boolean {
  return luminance >= threshold;
}

/**
 * Computes average perceived luminance (0~255) AND a harmonized dominant hex tone
 * from an already-loaded HTMLImageElement on a tiny 32x32 offscreen canvas.
 */
export function analyzeImageColorAndLuminance(img: HTMLImageElement): {
  luminance: number;
  bgHex: string;
  surfaceHex: string;
} {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return { luminance: 80, bgHex: "#1c1c22", surfaceHex: "#25252d" };
  }

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  let lumSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    lumSum += calculatePerceivedLuminance({ r, g, b });
    rSum += r;
    gSum += g;
    bSum += b;
    count++;
  }

  if (count === 0) {
    return { luminance: 80, bgHex: "#1c1c22", surfaceHex: "#25252d" };
  }

  const luminance = Math.round(lumSum / count);
  const avgRgb: RGB = {
    r: rSum / count,
    g: gSum / count,
    b: bSum / count,
  };
  const hsl = rgbToHsl(avgRgb);
  const light = isLightLuminance(luminance);

  const bgRgb = hslToRgb({
    h: hsl.h,
    s: clamp(hsl.s * 0.55, 0.06, 0.35),
    l: light ? clamp(hsl.l * 0.3 + 0.62, 0.80, 0.90) : clamp(hsl.l * 0.3 + 0.12, 0.14, 0.26),
  });
  const surfaceRgb = hslToRgb({
    h: hsl.h,
    s: clamp(hsl.s * 0.55, 0.06, 0.35),
    l: light ? clamp(hsl.l * 0.3 + 0.54, 0.74, 0.85) : clamp(hsl.l * 0.3 + 0.18, 0.20, 0.32),
  });

  return {
    luminance,
    bgHex: rgbToHex(bgRgb),
    surfaceHex: rgbToHex(surfaceRgb),
  };
}

/**
 * Computes average perceived luminance (0~255) of a rendered HTMLImageElement.
 */
export function computeImageAverageLuminance(img: HTMLImageElement): number {
  return analyzeImageColorAndLuminance(img).luminance;
}

/**
 * Loads an image URL / Data URL and resolves its average perceived luminance (0~255) and dominant tones.
 */
export async function extractImageColorAndLuminance(
  imageSrc: string,
): Promise<{ luminance: number; bgHex: string; surfaceHex: string }> {
  if (typeof window === "undefined") {
    return { luminance: 80, bgHex: "#1c1c22", surfaceHex: "#25252d" };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        resolve(analyzeImageColorAndLuminance(img));
      } catch {
        resolve({ luminance: 80, bgHex: "#1c1c22", surfaceHex: "#25252d" });
      }
    };
    img.onerror = () =>
      resolve({ luminance: 80, bgHex: "#1c1c22", surfaceHex: "#25252d" });
    img.src = imageSrc;
  });
}

/**
 * Loads an image URL / Data URL and resolves its average perceived luminance (0~255).
 */
export async function extractImageAverageLuminance(
  imageSrc: string,
): Promise<number> {
  const result = await extractImageColorAndLuminance(imageSrc);
  return result.luminance;
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / delta + 2) / 6;
        break;
      case bn:
        h = ((rn - gn) / delta + 4) / 6;
        break;
    }
  }

  return { h, s, l };
}

function hslToRgb({ h, s, l }: HSL): RGB {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  return {
    r: Math.round(hue2rgb(h + 1 / 3) * 255),
    g: Math.round(hue2rgb(h) * 255),
    b: Math.round(hue2rgb(h - 1 / 3) * 255),
  };
}

/**
 * Turns any raw sampled RGB into a refined minimal One-Tone theme:
 * - Preserves the thumbnail's natural hue and light/dark mood
 * - Gently tames harsh neon saturation into calm editorial tones
 * - Uses perceived luminance (>= 150) for light/dark UI theme detection
 */
export function buildMoodThemeFromRgb(
  raw: RGB,
  overallBrightness: number,
): MoodTheme {
  const hsl = rgbToHsl(raw);

  // Decide if the thumbnail itself feels bright/airy or rich/moody
  const preferLight = overallBrightness >= 0.58 && hsl.l >= 0.48;

  let refinedHsl: HSL;
  if (preferLight) {
    refinedHsl = {
      h: hsl.h,
      s: clamp(hsl.s * 0.52, 0.08, 0.34),
      l: clamp(hsl.l * 0.35 + 0.60, 0.80, 0.91),
    };
  } else {
    refinedHsl = {
      h: hsl.h,
      s: clamp(hsl.s * 0.68, 0.14, 0.42),
      l: clamp(hsl.l * 0.35 + 0.12, 0.14, 0.27),
    };
  }

  const bgRgb = hslToRgb(refinedHsl);
  const surfaceRgb = hslToRgb({
    h: refinedHsl.h,
    s: refinedHsl.s,
    l: preferLight
      ? clamp(refinedHsl.l - 0.06, 0.72, 0.86)
      : clamp(refinedHsl.l + 0.07, 0.18, 0.36),
  });

  const luminance = calculatePerceivedLuminance(bgRgb);

  return {
    bg: rgbToHex(bgRgb),
    surface: rgbToHex(surfaceRgb),
    isLight: isLightLuminance(luminance),
  };
}

export function getFallbackTheme(
  videoId: string,
  accentHint?: string,
): MoodTheme {
  if (accentHint && /^#[0-9a-fA-F]{6}$/.test(accentHint)) {
    const rgb = hexToRgb(accentHint);
    const luminance = calculatePerceivedLuminance(rgb);
    const isLight = isLightLuminance(luminance);
    const hsl = rgbToHsl(rgb);
    const surfaceRgb = hslToRgb({
      h: hsl.h,
      s: hsl.s,
      l: isLight
        ? clamp(hsl.l - 0.06, 0.72, 0.88)
        : clamp(hsl.l + 0.07, 0.18, 0.36),
    });
    return {
      bg: accentHint,
      surface: rgbToHex(surfaceRgb),
      isLight,
    };
  }

  let hash = 0;
  for (let i = 0; i < videoId.length; i++) {
    hash = (hash * 31 + videoId.charCodeAt(i)) >>> 0;
  }
  const hex = CURATED_FALLBACK_HEXES[hash % CURATED_FALLBACK_HEXES.length];
  return getFallbackTheme(videoId, hex);
}

/**
 * Extracts a refined one-tone MoodTheme from a same-origin image URL (e.g. /api/thumbnail?v=...)
 * using an offscreen 32x18 canvas. Zero CORS issues because the image is proxied via Next.js.
 */
export async function extractMoodThemeFromImage(
  sameOriginImageUrl: string,
  fallbackVideoId: string,
  accentHint?: string,
): Promise<MoodTheme> {
  if (typeof window === "undefined") {
    return getFallbackTheme(fallbackVideoId, accentHint);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";

    img.onload = () => {
      try {
        const width = 32;
        const height = 18;
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(getFallbackTheme(fallbackVideoId, accentHint));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);

        interface Bucket {
          weight: number;
          r: number;
          g: number;
          b: number;
        }
        const buckets: Bucket[] = Array.from({ length: 12 }, () => ({
          weight: 0,
          r: 0,
          g: 0,
          b: 0,
        }));

        let brightnessSum = 0;
        let pixelCount = 0;
        let avgR = 0;
        let avgG = 0;
        let avgB = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          const hsl = rgbToHsl({ r, g, b });
          brightnessSum += hsl.l;
          avgR += r;
          avgG += g;
          avgB += b;
          pixelCount++;

          if (hsl.l < 0.08 || hsl.l > 0.94) continue;

          const bucketIndex = Math.floor(hsl.h * 12) % 12;
          const lightnessFactor = 1 - Math.abs(hsl.l - 0.5) * 1.1;
          const weight = (0.25 + hsl.s * 2.2) * Math.max(0.15, lightnessFactor);

          buckets[bucketIndex].weight += weight;
          buckets[bucketIndex].r += r * weight;
          buckets[bucketIndex].g += g * weight;
          buckets[bucketIndex].b += b * weight;
        }

        if (pixelCount === 0) {
          resolve(getFallbackTheme(fallbackVideoId, accentHint));
          return;
        }

        const overallBrightness = brightnessSum / pixelCount;

        let bestBucket: Bucket | null = null;
        for (const bucket of buckets) {
          if (!bestBucket || bucket.weight > bestBucket.weight) {
            bestBucket = bucket;
          }
        }

        const dominantRgb: RGB =
          bestBucket && bestBucket.weight > 5
            ? {
                r: bestBucket.r / bestBucket.weight,
                g: bestBucket.g / bestBucket.weight,
                b: bestBucket.b / bestBucket.weight,
              }
            : {
                r: avgR / pixelCount,
                g: avgG / pixelCount,
                b: avgB / pixelCount,
              };

        resolve(buildMoodThemeFromRgb(dominantRgb, overallBrightness));
      } catch {
        resolve(getFallbackTheme(fallbackVideoId, accentHint));
      }
    };

    img.onerror = () => {
      resolve(getFallbackTheme(fallbackVideoId, accentHint));
    };

    img.src = sameOriginImageUrl;
  });
}
