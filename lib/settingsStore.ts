import { analyzeImageColorAndLuminance } from "./color";

export type BackgroundStyle =
  | "one-tone"
  | "blur-ambient"
  | "minimal-dark"
  | "custom-image";
export type UiThemeMode = "dark" | "light";
export type ThumbnailSize = "sm" | "md" | "lg";
export type ThumbnailAlign = "left" | "center" | "right";

export interface DisplaySettings {
  backgroundStyle: BackgroundStyle;
  /** Automatically adapt UI text/icons/surfaces based on background luminance */
  autoUiTheme: boolean;
  /** Fixed UI theme used when autoUiTheme is turned off */
  manualUiTheme: UiThemeMode;
  showEqualizer: boolean;
  showShortcutHint: boolean;
  thumbnailSize: ThumbnailSize;
  thumbnailAlign: ThumbnailAlign;
  /** Blur intensity in pixels (0 ~ 40) for custom uploaded background */
  customBgBlur: number;
  /** Average perceived luminance (0 ~ 255) of uploaded custom photo */
  customBgLuminance: number | null;
  /** Harmonized dominant tone hex of uploaded custom photo */
  customBgTone: string | null;
}

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  backgroundStyle: "one-tone",
  autoUiTheme: true,
  manualUiTheme: "dark",
  showEqualizer: true,
  showShortcutHint: true,
  thumbnailSize: "md",
  thumbnailAlign: "center",
  customBgBlur: 3,
  customBgLuminance: null,
  customBgTone: null,
};

const SETTINGS_STORAGE_KEY = "moodplay_display_settings_v1";
const SETTINGS_CHANGE_EVENT = "moodplay:display-settings-change";

const CUSTOM_BG_STORAGE_KEY = "moodplay_custom_bg_v1";
const CUSTOM_BG_CHANGE_EVENT = "moodplay:custom-bg-change";

/** Keep compressed Data URL safely under typical 5MB localStorage quota */
const MAX_DATA_URL_CHARS = 3_800_000;

const VALID_BG_STYLES = new Set<BackgroundStyle>([
  "one-tone",
  "blur-ambient",
  "minimal-dark",
  "custom-image",
]);
const VALID_UI_THEMES = new Set<UiThemeMode>(["dark", "light"]);
const VALID_SIZES = new Set<ThumbnailSize>(["sm", "md", "lg"]);
const VALID_ALIGNS = new Set<ThumbnailAlign>(["left", "center", "right"]);

let cachedRaw: string | null | undefined = undefined;
let cachedAlign: ThumbnailAlign = DEFAULT_DISPLAY_SETTINGS.thumbnailAlign;
let sessionThumbnailAlign: ThumbnailAlign =
  DEFAULT_DISPLAY_SETTINGS.thumbnailAlign;
let cachedSettings: DisplaySettings = DEFAULT_DISPLAY_SETTINGS;

let cachedCustomBgRaw: string | null | undefined = undefined;
let cachedCustomBg: string | null = null;

function clampBlur(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_DISPLAY_SETTINGS.customBgBlur;
  }
  return Math.max(0, Math.min(40, Math.round(value)));
}

function parseLuminance(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseSettings(
  raw: string | null,
  align: ThumbnailAlign = DEFAULT_DISPLAY_SETTINGS.thumbnailAlign,
): DisplaySettings {
  if (!raw) {
    return align === DEFAULT_DISPLAY_SETTINGS.thumbnailAlign
      ? DEFAULT_DISPLAY_SETTINGS
      : { ...DEFAULT_DISPLAY_SETTINGS, thumbnailAlign: align };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<DisplaySettings> | null;
    if (!parsed || typeof parsed !== "object") {
      return align === DEFAULT_DISPLAY_SETTINGS.thumbnailAlign
        ? DEFAULT_DISPLAY_SETTINGS
        : { ...DEFAULT_DISPLAY_SETTINGS, thumbnailAlign: align };
    }

    return {
      backgroundStyle:
        parsed.backgroundStyle && VALID_BG_STYLES.has(parsed.backgroundStyle)
          ? parsed.backgroundStyle
          : DEFAULT_DISPLAY_SETTINGS.backgroundStyle,
      autoUiTheme:
        typeof parsed.autoUiTheme === "boolean"
          ? parsed.autoUiTheme
          : DEFAULT_DISPLAY_SETTINGS.autoUiTheme,
      manualUiTheme:
        parsed.manualUiTheme && VALID_UI_THEMES.has(parsed.manualUiTheme)
          ? parsed.manualUiTheme
          : DEFAULT_DISPLAY_SETTINGS.manualUiTheme,
      showEqualizer:
        typeof parsed.showEqualizer === "boolean"
          ? parsed.showEqualizer
          : DEFAULT_DISPLAY_SETTINGS.showEqualizer,
      showShortcutHint:
        typeof parsed.showShortcutHint === "boolean"
          ? parsed.showShortcutHint
          : DEFAULT_DISPLAY_SETTINGS.showShortcutHint,
      thumbnailSize:
        parsed.thumbnailSize && VALID_SIZES.has(parsed.thumbnailSize)
          ? parsed.thumbnailSize
          : DEFAULT_DISPLAY_SETTINGS.thumbnailSize,
      // Always initialize thumbnailAlign to center on fresh page load/revisit
      thumbnailAlign: align,
      customBgBlur: clampBlur(parsed.customBgBlur),
      customBgLuminance: parseLuminance(parsed.customBgLuminance),
      customBgTone:
        typeof parsed.customBgTone === "string" &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.customBgTone)
          ? parsed.customBgTone
          : null,
    };
  } catch {
    return align === DEFAULT_DISPLAY_SETTINGS.thumbnailAlign
      ? DEFAULT_DISPLAY_SETTINGS
      : { ...DEFAULT_DISPLAY_SETTINGS, thumbnailAlign: align };
  }
}

export function getSettingsServerSnapshot(): DisplaySettings {
  return DEFAULT_DISPLAY_SETTINGS;
}

export function getSettingsClientSnapshot(): DisplaySettings {
  if (typeof window === "undefined") {
    return DEFAULT_DISPLAY_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw !== cachedRaw || cachedAlign !== sessionThumbnailAlign) {
      cachedRaw = raw;
      cachedAlign = sessionThumbnailAlign;
      cachedSettings = parseSettings(raw, sessionThumbnailAlign);
    }
    return cachedSettings;
  } catch {
    return DEFAULT_DISPLAY_SETTINGS;
  }
}

export function subscribeSettings(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SETTINGS_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(SETTINGS_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(SETTINGS_CHANGE_EVENT, handleCustom);
  };
}

export function writeSettings(next: DisplaySettings): void {
  if (typeof window === "undefined") return;
  try {
    const nextAlign = VALID_ALIGNS.has(next.thumbnailAlign)
      ? next.thumbnailAlign
      : DEFAULT_DISPLAY_SETTINGS.thumbnailAlign;
    sessionThumbnailAlign = nextAlign;

    const persisted: DisplaySettings = {
      ...next,
      thumbnailAlign: DEFAULT_DISPLAY_SETTINGS.thumbnailAlign,
    };
    const serialized = JSON.stringify(persisted);
    cachedRaw = serialized;
    cachedAlign = nextAlign;
    cachedSettings = { ...persisted, thumbnailAlign: nextAlign };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(SETTINGS_CHANGE_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function updateSettings(patch: Partial<DisplaySettings>): void {
  const current = getSettingsClientSnapshot();
  writeSettings({ ...current, ...patch });
}

// --- Custom Background Image Store (localStorage) ---

export function getCustomBgServerSnapshot(): string | null {
  return null;
}

export function getCustomBgClientSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_BG_STORAGE_KEY);
    if (raw !== cachedCustomBgRaw) {
      cachedCustomBgRaw = raw;
      cachedCustomBg = raw && raw.startsWith("data:image/") ? raw : null;
    }
    return cachedCustomBg;
  } catch {
    return null;
  }
}

export function subscribeCustomBg(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CUSTOM_BG_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(CUSTOM_BG_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(CUSTOM_BG_CHANGE_EVENT, handleCustom);
  };
}

export function clearCustomBackgroundImage(): void {
  if (typeof window === "undefined") return;
  try {
    cachedCustomBgRaw = null;
    cachedCustomBg = null;
    window.localStorage.removeItem(CUSTOM_BG_STORAGE_KEY);
    window.dispatchEvent(new Event(CUSTOM_BG_CHANGE_EVENT));
  } catch {
    // ignore storage errors
  }
}

function renderResizedJpeg(
  img: HTMLImageElement,
  maxWidth: number,
  quality: number,
): string {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const scale = naturalW > maxWidth ? maxWidth / naturalW : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("브라우저 Canvas 컨텍스트를 생성하지 못했습니다.");
  }

  ctx.fillStyle = "#111113";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Resizes an uploaded image file on HTML5 Canvas (max width 1920px, JPEG quality 0.75),
 * computes its average perceived luminance (0~255), and persists the Data URL in `localStorage`.
 */
export async function compressAndSaveCustomBackground(
  file: File,
): Promise<
  | { ok: true; dataUrl: string; luminance: number; toneHex: string }
  | { ok: false; error: string }
> {
  if (typeof window === "undefined") {
    return {
      ok: false,
      error: "브라우저 환경에서만 이미지를 저장할 수 있습니다.",
    };
  }

  if (!file.type.startsWith("image/")) {
    return {
      ok: false,
      error: "이미지 파일(JPG, PNG, WebP 등)만 업로드할 수 있습니다.",
    };
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("이미지 파일을 불러올 수 없습니다."));
      el.src = objectUrl;
    });

    const { luminance, bgHex: toneHex } = analyzeImageColorAndLuminance(img);

    let dataUrl = renderResizedJpeg(img, 1920, 0.75);

    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      dataUrl = renderResizedJpeg(img, 1440, 0.6);
    }

    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      return {
        ok: false,
        error:
          "압축 후에도 이미지 용량이 브라우저 저장 한도(5MB)를 초과합니다. 다른 사진을 선택해 주세요.",
      };
    }

    try {
      window.localStorage.setItem(CUSTOM_BG_STORAGE_KEY, dataUrl);
      cachedCustomBgRaw = dataUrl;
      cachedCustomBg = dataUrl;
      window.dispatchEvent(new Event(CUSTOM_BG_CHANGE_EVENT));
      return { ok: true, dataUrl, luminance, toneHex };
    } catch {
      return {
        ok: false,
        error:
          "브라우저 저장 공간(5MB)이 부족해 이미지를 저장하지 못했습니다. 더 작은 이미지를 선택해 주세요.",
      };
    }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "이미지를 처리하는 중 오류가 발생했습니다.",
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
