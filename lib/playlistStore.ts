import { PLAYLIST_PRESETS } from "./presets";
import type { PlaylistData, SavedPlaylist, Track } from "./youtube";

const ACTIVE_STORAGE_KEY = "moodplay_active_playlist_v6";
const FAVORITES_STORAGE_KEY = "moodplay_favorites_v1";
const ACTIVE_CHANGE_EVENT = "moodplay:active-playlist-change";
const FAVORITES_CHANGE_EVENT = "moodplay:favorites-change";

const FIRST_PRESET = PLAYLIST_PRESETS[0];

const DEFAULT_PLAYLIST_DATA: PlaylistData = {
  id: FIRST_PRESET.listId,
  title: FIRST_PRESET.title,
  tracks: [FIRST_PRESET.previewTrack],
};

const EMPTY_FAVORITES: SavedPlaylist[] = [];

let cachedActiveRaw: string | null = null;
let cachedActiveData: PlaylistData = DEFAULT_PLAYLIST_DATA;

let cachedFavRaw: string | null = null;
let cachedFavList: SavedPlaylist[] = EMPTY_FAVORITES;

function isValidTrack(item: unknown): item is Track {
  return (
    typeof item === "object" &&
    item !== null &&
    typeof (item as Track).id === "string" &&
    typeof (item as Track).title === "string" &&
    typeof (item as Track).author === "string"
  );
}

function parseActivePlaylist(raw: string | null): PlaylistData {
  if (!raw) return DEFAULT_PLAYLIST_DATA;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      Array.isArray((parsed as PlaylistData).tracks)
    ) {
      const data = parsed as PlaylistData;
      const validTracks = data.tracks.filter(isValidTrack);
      if (validTracks.length > 0) {
        return {
          id: typeof data.id === "string" ? data.id : FIRST_PRESET.listId,
          title:
            typeof data.title === "string" && data.title.trim()
              ? data.title.trim()
              : FIRST_PRESET.title,
          tracks: validTracks,
        };
      }
    }
  } catch {
    // ignore malformed data
  }
  return DEFAULT_PLAYLIST_DATA;
}

function parseFavorites(raw: string | null): SavedPlaylist[] {
  if (!raw) return EMPTY_FAVORITES;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return EMPTY_FAVORITES;
    return parsed.filter(
      (item): item is SavedPlaylist =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SavedPlaylist).id === "string" &&
        typeof (item as SavedPlaylist).title === "string" &&
        Array.isArray((item as SavedPlaylist).tracks) &&
        (item as SavedPlaylist).tracks.length > 0,
    );
  } catch {
    return EMPTY_FAVORITES;
  }
}

export function getActivePlaylistServerSnapshot(): PlaylistData {
  return DEFAULT_PLAYLIST_DATA;
}

export function getActivePlaylistClientSnapshot(): PlaylistData {
  if (typeof window === "undefined") return DEFAULT_PLAYLIST_DATA;
  try {
    const raw = window.localStorage.getItem(ACTIVE_STORAGE_KEY);
    if (raw !== cachedActiveRaw) {
      cachedActiveRaw = raw;
      cachedActiveData = parseActivePlaylist(raw);
    }
    return cachedActiveData;
  } catch {
    return DEFAULT_PLAYLIST_DATA;
  }
}

export function subscribeActivePlaylist(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ACTIVE_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(ACTIVE_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(ACTIVE_CHANGE_EVENT, handleCustom);
  };
}

export function writeActivePlaylist(next: PlaylistData): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    cachedActiveRaw = serialized;
    cachedActiveData = next;
    window.localStorage.setItem(ACTIVE_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(ACTIVE_CHANGE_EVENT));
  } catch {
    // ignore quota errors
  }
}

export function getFavoritesServerSnapshot(): SavedPlaylist[] {
  return EMPTY_FAVORITES;
}

export function getFavoritesClientSnapshot(): SavedPlaylist[] {
  if (typeof window === "undefined") return EMPTY_FAVORITES;
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (raw !== cachedFavRaw) {
      cachedFavRaw = raw;
      cachedFavList = parseFavorites(raw);
    }
    return cachedFavList;
  } catch {
    return EMPTY_FAVORITES;
  }
}

export function subscribeFavorites(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === FAVORITES_STORAGE_KEY) {
      callback();
    }
  };
  const handleCustom = () => callback();

  window.addEventListener("storage", handleStorage);
  window.addEventListener(FAVORITES_CHANGE_EVENT, handleCustom);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(FAVORITES_CHANGE_EVENT, handleCustom);
  };
}

export function writeFavorites(next: SavedPlaylist[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(next);
    cachedFavRaw = serialized;
    cachedFavList = next;
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(FAVORITES_CHANGE_EVENT));
  } catch {
    // ignore quota errors
  }
}
