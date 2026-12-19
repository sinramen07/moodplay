"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertCircle,
  Compass,
  Disc3,
  ExternalLink,
  FileText,
  ListMusic,
  Loader2,
  PanelRightClose,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  useYouTubePlayer,
  type YouTubePlayerError,
} from "@/hooks/useYouTubePlayer";
import {
  extractImageColorAndLuminance,
  extractMoodThemeFromImage,
  getFallbackTheme,
  getHexLuminance,
  isLightLuminance,
} from "@/lib/color";
import {
  cleanTrackQuery,
  deleteCustomLyrics,
  getCustomLyricsClientSnapshot,
  getCustomLyricsServerSnapshot,
  isCoverOrInstrumentalTrack,
  saveCustomLyrics,
  subscribeCustomLyrics,
  type LyricsApiResponse,
} from "@/lib/lyrics";
import {
  getActivePlaylistClientSnapshot,
  getActivePlaylistServerSnapshot,
  getFavoritesClientSnapshot,
  getFavoritesServerSnapshot,
  subscribeActivePlaylist,
  subscribeFavorites,
  writeActivePlaylist,
  writeFavorites,
} from "@/lib/playlistStore";
import {
  DISCOVERY_PRESETS,
  KOREA_TOP_100_PRESET,
  PLAYLIST_PRESETS,
  type PlaylistPreset,
} from "@/lib/presets";
import {
  clearCustomBackgroundImage,
  DEFAULT_DISPLAY_SETTINGS,
  getCustomBgClientSnapshot,
  getCustomBgServerSnapshot,
  getSettingsClientSnapshot,
  getSettingsServerSnapshot,
  subscribeCustomBg,
  subscribeSettings,
  updateSettings,
  writeSettings,
  type UiThemeMode,
} from "@/lib/settingsStore";
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  formatTime,
  getThumbnailUrl,
  type MoodTheme,
  type SavedPlaylist,
  type Track,
} from "@/lib/youtube";
import {
  DiscoveryView,
  type SmartSearchRequest,
} from "./DiscoveryView";
import { LyricsPanel } from "./LyricsPanel";
import { PlaylistSidebar } from "./PlaylistSidebar";
import { SettingsPopover } from "./SettingsPopover";
import { ThumbnailArt } from "./ThumbnailArt";
import { VerticalEqualizer } from "./VerticalEqualizer";

const MAX_PLAYLIST_TRACKS = 100;

const ALL_KNOWN_PRESETS: PlaylistPreset[] = [
  KOREA_TOP_100_PRESET,
  ...DISCOVERY_PRESETS,
];

export function MoodPlayer() {
  const activePlaylist = useSyncExternalStore(
    subscribeActivePlaylist,
    getActivePlaylistClientSnapshot,
    getActivePlaylistServerSnapshot,
  );
  const favorites = useSyncExternalStore(
    subscribeFavorites,
    getFavoritesClientSnapshot,
    getFavoritesServerSnapshot,
  );
  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettingsClientSnapshot,
    getSettingsServerSnapshot,
  );
  const customBgImage = useSyncExternalStore(
    subscribeCustomBg,
    getCustomBgClientSnapshot,
    getCustomBgServerSnapshot,
  );
  const customLyricsMap = useSyncExternalStore(
    subscribeCustomLyrics,
    getCustomLyricsClientSnapshot,
    getCustomLyricsServerSnapshot,
  );

  const tracks = activePlaylist.tracks;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [view, setView] = useState<"discovery" | "player">("discovery");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Lyrics & missing-lyrics floating notice state
  const [isLyricsOpen, setIsLyricsOpen] = useState(false);
  const [editingLyricsVideoId, setEditingLyricsVideoId] = useState<
    string | null
  >(null);
  const [lyricsCache, setLyricsCache] = useState<
    Record<string, LyricsApiResponse>
  >({});
  const [loadingLyricsVideoId, setLoadingLyricsVideoId] = useState<
    string | null
  >(null);
  const [lyricsNotice, setLyricsNotice] = useState<{
    videoId: string;
    message: string;
    cleanTitle: string;
  } | null>(null);
  const lyricsNoticeTimerRef = useRef<number | null>(null);
  const lyricsAbortRef = useRef<AbortController | null>(null);

  // Playlist loading & bottom toast state
  const [isLoadingPlaylist, setIsLoadingPlaylist] = useState(false);
  const [isSearchingSmart, setIsSearchingSmart] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Scrubber drag state
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekDraft, setSeekDraft] = useState(0);

  // One-tone themes cached by videoId
  const [themeByVideoId, setThemeByVideoId] = useState<
    Record<string, MoodTheme>
  >({});

  // Runtime refs
  const oembedCacheRef = useRef<Map<string, { title: string; author: string }>>(
    new Map(),
  );
  const pendingTitleByListIdRef = useRef<Map<string, string>>(new Map());
  const activeHydrationTokenRef = useRef(0);
  const latestRequestedListIdRef = useRef<string | null>(
    activePlaylist.id ?? PLAYLIST_PRESETS[0].listId,
  );
  const loadTimeoutRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const autoSkipTimerRef = useRef<number | null>(null);
  const consecutiveErrorsRef = useRef(0);

  const safeIndex =
    tracks.length > 0 ? Math.min(currentIndex, tracks.length - 1) : 0;
  const currentTrack = tracks[safeIndex] ?? PLAYLIST_PRESETS[0].previewTrack;

  const extractedTheme: MoodTheme =
    themeByVideoId[currentTrack.id] ??
    getFallbackTheme(currentTrack.id, currentTrack.accentHint);

  const isCustomPhotoActive =
    settings.backgroundStyle === "custom-image" && Boolean(customBgImage);

  // Backfill average luminance & dominant tone asynchronously if a saved photo lacks metadata
  useEffect(() => {
    if (
      !customBgImage ||
      (settings.customBgLuminance !== null && settings.customBgTone !== null)
    ) {
      return;
    }
    let active = true;
    void extractImageColorAndLuminance(customBgImage).then(
      ({ luminance, bgHex }) => {
        if (active) {
          updateSettings({
            customBgLuminance: luminance,
            customBgTone: bgHex,
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [customBgImage, settings.customBgLuminance, settings.customBgTone]);

  // Compute automatic UI theme from active background luminance (`0.299*R + 0.587*G + 0.114*B >= 150`)
  // Works consistently across one-tone, blur-ambient, minimal-dark, and custom user photos
  const autoDetectedUiTheme: UiThemeMode = (() => {
    if (settings.backgroundStyle === "minimal-dark") {
      return "dark";
    }
    if (isCustomPhotoActive) {
      const lum = settings.customBgLuminance ?? 80;
      return isLightLuminance(lum) ? "light" : "dark";
    }
    return isLightLuminance(getHexLuminance(extractedTheme.bg))
      ? "light"
      : "dark";
  })();

  const uiTheme: UiThemeMode = settings.autoUiTheme
    ? autoDetectedUiTheme
    : settings.manualUiTheme;

  const isLightUi = uiTheme === "light";

  const activeToneHex =
    settings.backgroundStyle === "minimal-dark"
      ? "#111113"
      : isCustomPhotoActive
        ? (settings.customBgTone ?? (isLightUi ? "#e7e7eb" : "#121216"))
        : extractedTheme.bg;

  const theme: MoodTheme =
    settings.backgroundStyle === "minimal-dark"
      ? { bg: "#111113", surface: "#1a1a1e", isLight: isLightUi }
      : isCustomPhotoActive
        ? {
            bg: activeToneHex,
            surface: isLightUi ? "#dcdce2" : "#1c1c22",
            isLight: isLightUi,
          }
        : settings.backgroundStyle === "blur-ambient"
          ? {
              bg: extractedTheme.bg,
              surface: extractedTheme.surface,
              isLight: isLightUi,
            }
          : { ...extractedTheme, isLight: isLightUi };

  const favoriteKey = activePlaylist.id ?? PLAYLIST_PRESETS[0].listId;
  const isCurrentFavorited = favorites.some((fav) => fav.id === favoriteKey);

  // Keep fresh refs for async YouTube IFrame callbacks
  const safeIndexRef = useRef(safeIndex);
  const tracksRef = useRef(tracks);
  const activePlaylistRef = useRef(activePlaylist);
  const playTrackFnRef = useRef<
    ((index: number, videoId: string) => void) | null
  >(null);
  const loadSingleTrackFnRef = useRef<
    ((videoId: string, autoplay: boolean) => void) | null
  >(null);
  const recoveredToSingleModeRef = useRef(
    Boolean(activePlaylist.id?.startsWith("smart:")),
  );

  useEffect(() => {
    tracksRef.current = tracks;
    safeIndexRef.current = safeIndex;
    activePlaylistRef.current = activePlaylist;
  }, [tracks, safeIndex, activePlaylist]);

  const showToast = useCallback((message: string, durationMs = 3600) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const clearAutoSkip = useCallback(() => {
    if (autoSkipTimerRef.current !== null) {
      window.clearTimeout(autoSkipTimerRef.current);
      autoSkipTimerRef.current = null;
    }
  }, []);

  const clearLoadTimeout = useCallback(() => {
    if (loadTimeoutRef.current !== null) {
      window.clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
  }, []);

  const clearLyricsNoticeTimer = useCallback(() => {
    if (lyricsNoticeTimerRef.current !== null) {
      window.clearTimeout(lyricsNoticeTimerRef.current);
      lyricsNoticeTimerRef.current = null;
    }
  }, []);

  const showMissingLyricsNotice = useCallback(
    (track: Track, cleanTitle?: string) => {
      clearLyricsNoticeTimer();
      const cleaned =
        cleanTitle || cleanTrackQuery(track.title, track.author).cleanTitle;
      const message = isCoverOrInstrumentalTrack(track.title)
        ? "연주/커버 곡으로 가사가 제공되지 않을 수 있습니다."
        : "등록된 가사가 없는 곡입니다.";
      setLyricsNotice({
        videoId: track.id,
        message,
        cleanTitle: cleaned,
      });
      lyricsNoticeTimerRef.current = window.setTimeout(() => {
        setLyricsNotice((prev) => (prev?.videoId === track.id ? null : prev));
        lyricsNoticeTimerRef.current = null;
      }, 3800);
    },
    [clearLyricsNoticeTimer],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      clearAutoSkip();
      clearLoadTimeout();
      clearLyricsNoticeTimer();
      lyricsAbortRef.current?.abort();
    };
  }, [clearAutoSkip, clearLoadTimeout, clearLyricsNoticeTimer]);

  const handleTrackEnded = useCallback(() => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const nextIdx = (safeIndexRef.current + 1) % list.length;
    setCurrentIndex(nextIdx);
    playTrackFnRef.current?.(nextIdx, list[nextIdx].id);
  }, []);

  const handlePlaybackStarted = useCallback(() => {
    consecutiveErrorsRef.current = 0;
    clearAutoSkip();
  }, [clearAutoSkip]);

  // Fetch tracks via /api/playlist (Korean YouTube Music API primary + HTML/Atom fallback)
  const fetchPlaylistFromServer = useCallback(
    async (
      listId: string,
      options?: {
        knownTitle?: string;
        forceReplaceTracks?: boolean;
        autoplayTrackOnRecover?: boolean;
      },
    ): Promise<Track[]> => {
      try {
        const res = await fetch(
          `/api/playlist?list=${encodeURIComponent(listId)}`,
          { cache: "no-store" },
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          title?: string;
          tracks?: Track[];
        };

        if (data.title && !options?.knownTitle) {
          pendingTitleByListIdRef.current.set(listId, data.title);
        }

        const serverTracks = Array.isArray(data.tracks)
          ? data.tracks.slice(0, MAX_PLAYLIST_TRACKS)
          : [];

        for (const t of serverTracks) {
          if (!oembedCacheRef.current.has(t.id)) {
            oembedCacheRef.current.set(t.id, {
              title: t.title,
              author: t.author,
            });
          }
        }

        if (
          latestRequestedListIdRef.current === listId ||
          activePlaylistRef.current.id === listId
        ) {
          const isSameList = activePlaylistRef.current.id === listId;
          const nextTitle =
            options?.knownTitle ||
            (data.title && data.title !== "." ? data.title : null) ||
            (isSameList ? activePlaylistRef.current.title : "YouTube 재생목록");
          const shouldReplace =
            serverTracks.length > 0 &&
            (options?.forceReplaceTracks ||
              !isSameList ||
              activePlaylistRef.current.tracks.length <= 1);

          if (shouldReplace || nextTitle !== activePlaylistRef.current.title) {
            if (shouldReplace) {
              recoveredToSingleModeRef.current = true;
              clearLoadTimeout();
              setIsLoadingPlaylist(false);
            }
            writeActivePlaylist({
              id: listId,
              title: nextTitle,
              tracks: shouldReplace
                ? serverTracks
                : activePlaylistRef.current.tracks,
            });
          }

          if (options?.autoplayTrackOnRecover && serverTracks.length > 0) {
            setCurrentIndex(0);
            loadSingleTrackFnRef.current?.(serverTracks[0].id, true);
          }
        }

        return serverTracks;
      } catch {
        return [];
      }
    },
    [clearLoadTimeout],
  );

  // Error handling for private playlists / blocked embeds (100, 101, 150, 153, etc.)
  const handlePlayerError = useCallback(
    (error: YouTubePlayerError) => {
      clearLoadTimeout();
      setIsLoadingPlaylist(false);

      const list = tracksRef.current;
      const currentListId = activePlaylistRef.current.id;

      if (!error.videoId && currentListId && !recoveredToSingleModeRef.current) {
        recoveredToSingleModeRef.current = true;
        if (list.length > 1) {
          const targetIdx = Math.min(safeIndexRef.current, list.length - 1);
          loadSingleTrackFnRef.current?.(list[targetIdx].id, true);
          return;
        }
        void fetchPlaylistFromServer(currentListId, {
          forceReplaceTracks: true,
          autoplayTrackOnRecover: true,
        });
        return;
      }

      const maxSkipAttempts = Math.min(list.length, 6);

      if (
        error.isSkipable &&
        list.length > 1 &&
        consecutiveErrorsRef.current < maxSkipAttempts
      ) {
        consecutiveErrorsRef.current += 1;
        showToast(error.message, 3400);

        clearAutoSkip();
        autoSkipTimerRef.current = window.setTimeout(() => {
          const latestList = tracksRef.current;
          if (latestList.length <= 1) return;
          const nextIdx = (safeIndexRef.current + 1) % latestList.length;
          setCurrentIndex(nextIdx);
          if (recoveredToSingleModeRef.current) {
            loadSingleTrackFnRef.current?.(latestList[nextIdx].id, true);
          } else {
            playTrackFnRef.current?.(nextIdx, latestList[nextIdx].id);
          }
        }, 1200);
        return;
      }

      clearAutoSkip();
      showToast(
        error.code === 2
          ? "비공개 재생목록이거나 불러올 수 없는 주소입니다."
          : "외부 임베드가 차단된 영상입니다. 다른 곡이나 재생목록을 선택해 주세요.",
        4500,
      );
    },
    [clearAutoSkip, clearLoadTimeout, fetchPlaylistFromServer, showToast],
  );

  // Called when YouTube IFrame API's getPlaylist() returns video IDs (dynamic mix fallback)
  const handlePlaylistResolved = useCallback(
    (listId: string, videoIds: string[]) => {
      clearLoadTimeout();
      setIsLoadingPlaylist(false);
      setPlaylistError(null);

      const limitedIds = videoIds.slice(0, MAX_PLAYLIST_TRACKS);
      if (limitedIds.length === 0) return;

      const presetMatch = ALL_KNOWN_PRESETS.find((p) => p.listId === listId);
      const existingTracksMap = new Map(
        activePlaylistRef.current.tracks.map((t) => [t.id, t]),
      );

      const resolvedTitle =
        pendingTitleByListIdRef.current.get(listId) ??
        presetMatch?.title ??
        (activePlaylistRef.current.id === listId
          ? activePlaylistRef.current.title
          : "YouTube 재생목록");

      const initialTracks: Track[] = limitedIds.map((id, idx) => {
        const cached = oembedCacheRef.current.get(id);
        if (cached) {
          return { id, title: cached.title, author: cached.author };
        }
        const existing = existingTracksMap.get(id);
        if (existing) {
          return existing;
        }
        return {
          id,
          title: `트랙 ${idx + 1} 불러오는 중…`,
          author: "YouTube",
        };
      });

      writeActivePlaylist({
        id: listId,
        title: resolvedTitle,
        tracks: initialTracks,
      });

      const token = ++activeHydrationTokenRef.current;
      void (async () => {
        const working = [...initialTracks];
        const batchSize = 5;

        for (let i = 0; i < limitedIds.length; i += batchSize) {
          if (activeHydrationTokenRef.current !== token) return;

          const chunk = limitedIds.slice(i, i + batchSize);
          const uncached = chunk.filter((id) => !oembedCacheRef.current.has(id));
          if (uncached.length === 0) continue;

          const results = await Promise.all(
            uncached.map(async (videoId) => {
              try {
                const res = await fetch(
                  `/api/oembed?videoId=${encodeURIComponent(videoId)}`,
                );
                if (!res.ok) return null;
                const data = (await res.json()) as {
                  title?: string;
                  author_name?: string;
                  author?: string;
                };
                if (!data.title) return null;
                return {
                  videoId,
                  title: data.title,
                  author: data.author_name || data.author || "YouTube",
                };
              } catch {
                return null;
              }
            }),
          );

          if (activeHydrationTokenRef.current !== token) return;

          let changed = false;
          for (const item of results) {
            if (!item) continue;
            oembedCacheRef.current.set(item.videoId, {
              title: item.title,
              author: item.author,
            });
            for (let k = 0; k < working.length; k++) {
              if (working[k].id === item.videoId) {
                working[k] = {
                  ...working[k],
                  title: item.title,
                  author: item.author,
                };
                changed = true;
              }
            }
          }

          if (changed) {
            const latestTitle =
              pendingTitleByListIdRef.current.get(listId) ?? resolvedTitle;
            writeActivePlaylist({
              id: listId,
              title: latestTitle,
              tracks: [...working],
            });
          }
        }
      })();
    },
    [clearLoadTimeout],
  );

  const handlePlaylistIndexChange = useCallback((idx: number) => {
    setCurrentIndex((prev) => (prev === idx ? prev : idx));
  }, []);

  const {
    iframeRef,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    isMuted,
    volume,
    togglePlay,
    seekTo,
    seekBy,
    loadTrack,
    loadPlaylist,
    playVideoAt,
    toggleMute,
    setVolume,
    adjustVolume,
  } = useYouTubePlayer({
    initialPlaylistId: activePlaylist.id?.startsWith("smart:")
      ? null
      : (activePlaylist.id ?? PLAYLIST_PRESETS[0].listId),
    initialVideoId: currentTrack.id,
    onEnded: handleTrackEnded,
    onPlaylistResolved: handlePlaylistResolved,
    onPlaylistIndexChange: handlePlaylistIndexChange,
    onPlayerError: handlePlayerError,
    onPlaybackStarted: handlePlaybackStarted,
  });

  useEffect(() => {
    playTrackFnRef.current = (index: number, videoId: string) => {
      if (recoveredToSingleModeRef.current) {
        loadTrack(videoId, true);
      } else {
        playVideoAt(index, videoId);
      }
    };
    loadSingleTrackFnRef.current = loadTrack;
  }, [playVideoAt, loadTrack]);

  // Load any playlist by ID or URL and switch to player view
  const loadPlaylistById = useCallback(
    async (
      listId: string,
      options?: {
        autoplay?: boolean;
        startIndex?: number;
        knownTitle?: string;
        previewTrack?: Track;
        openPlayerView?: boolean;
      },
    ): Promise<boolean> => {
      const autoplay = options?.autoplay ?? true;
      const startIndex = Math.max(0, options?.startIndex ?? 0);
      latestRequestedListIdRef.current = listId;
      consecutiveErrorsRef.current = 0;
      clearAutoSkip();
      clearLoadTimeout();
      setIsLoadingPlaylist(true);
      setPlaylistError(null);

      if (options?.openPlayerView !== false) {
        setView("player");
      }

      if (options?.knownTitle) {
        pendingTitleByListIdRef.current.set(listId, options.knownTitle);
      }

      if (options?.previewTrack) {
        writeActivePlaylist({
          id: listId,
          title: options.knownTitle || "YouTube 재생목록",
          tracks: [options.previewTrack],
        });
      }

      setCurrentIndex(startIndex);

      if (typeof window !== "undefined") {
        const nextUrl = `${window.location.pathname}?list=${encodeURIComponent(listId)}`;
        window.history.replaceState(null, "", nextUrl);
      }

      const serverTracks = await fetchPlaylistFromServer(listId, {
        knownTitle: options?.knownTitle,
        forceReplaceTracks: true,
      });

      if (serverTracks.length > 0) {
        const clampedStart = Math.min(startIndex, serverTracks.length - 1);
        recoveredToSingleModeRef.current = true;
        clearLoadTimeout();
        setIsLoadingPlaylist(false);
        setCurrentIndex(clampedStart);
        loadTrack(serverTracks[clampedStart].id, autoplay);
        return true;
      }

      // Fallback for dynamic playlists (e.g. RD Mix) via YouTube IFrame API getPlaylist() + /api/oembed
      recoveredToSingleModeRef.current = false;
      loadPlaylist(listId, { autoplay, index: startIndex });

      loadTimeoutRef.current = window.setTimeout(() => {
        setIsLoadingPlaylist((loading) => {
          if (loading) {
            const msg =
              "비공개 재생목록이거나 영상을 불러올 수 없습니다. 공개/일부공개 목록인지 확인해 주세요.";
            setPlaylistError(msg);
            showToast(msg, 4000);
          }
          return false;
        });
      }, 6500);

      return true;
    },
    [
      clearAutoSkip,
      clearLoadTimeout,
      fetchPlaylistFromServer,
      loadPlaylist,
      loadTrack,
      showToast,
    ],
  );

  // Generate a similar-music radio/mix queue from a single YouTube video link (`/api/radio`)
  const handleLoadRadioFromVideo = useCallback(
    async (videoId: string): Promise<boolean> => {
      setIsLoadingPlaylist(true);
      setPlaylistError(null);

      try {
        const res = await fetch(
          `/api/radio?videoId=${encodeURIComponent(videoId)}`,
          { cache: "no-store" },
        );
        const data = (await res.json()) as {
          items?: Array<{
            videoId: string;
            title: string;
            channelTitle: string;
            thumbnail: string;
          }>;
          error?: string;
        };

        if (!res.ok || data.error) {
          const msg = data.error || "비슷한 곡 라디오를 생성하지 못했습니다.";
          setPlaylistError(msg);
          showToast(msg, 4500);
          return false;
        }

        const items = Array.isArray(data.items) ? data.items : [];
        if (items.length === 0) {
          const msg = "비슷한 음악 영상을 찾지 못했습니다.";
          setPlaylistError(msg);
          showToast(msg, 3800);
          return false;
        }

        const nextTracks: Track[] = items.map((item) => ({
          id: item.videoId,
          title: item.title,
          author: item.channelTitle,
        }));

        const radioId = `smart:radio:${videoId}`;
        const radioTitle = `라디오 · ${items[0].title}`;

        latestRequestedListIdRef.current = radioId;
        recoveredToSingleModeRef.current = true;
        consecutiveErrorsRef.current = 0;
        clearAutoSkip();
        clearLoadTimeout();

        writeActivePlaylist({
          id: radioId,
          title: radioTitle,
          tracks: nextTracks,
        });
        setCurrentIndex(0);
        setView("player");

        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }

        loadTrack(nextTracks[0].id, true);
        showToast(
          `비슷한 곡 라디오 (${nextTracks.length}곡) 재생을 시작합니다.`,
          2600,
        );
        return true;
      } catch {
        const msg = "네트워크 오류로 비슷한 곡 라디오를 불러오지 못했습니다.";
        setPlaylistError(msg);
        showToast(msg, 4000);
        return false;
      } finally {
        setIsLoadingPlaylist(false);
      }
    },
    [clearAutoSkip, clearLoadTimeout, loadTrack, showToast],
  );

  const handleLoadPlaylistUrl = useCallback(
    async (rawInput: string): Promise<boolean> => {
      const listId = extractYouTubePlaylistId(rawInput);
      if (listId) {
        const preset = ALL_KNOWN_PRESETS.find((p) => p.listId === listId);
        return loadPlaylistById(listId, {
          autoplay: true,
          knownTitle: preset?.title,
          previewTrack: preset?.previewTrack,
          openPlayerView: true,
        });
      }

      const videoId = extractYouTubeVideoId(rawInput);
      if (videoId) {
        return handleLoadRadioFromVideo(videoId);
      }

      setPlaylistError(
        "올바른 유튜브 재생목록 URL(list=PL...) 또는 단일 곡 링크를 입력해 주세요.",
      );
      return false;
    },
    [loadPlaylistById, handleLoadRadioFromVideo],
  );

  const handleSelectPreset = useCallback(
    (preset: PlaylistPreset, startIndex = 0) => {
      void loadPlaylistById(preset.listId, {
        autoplay: true,
        startIndex,
        knownTitle: preset.title,
        previewTrack: preset.previewTrack,
        openPlayerView: true,
      });
    },
    [loadPlaylistById],
  );

  // Smart Search via Google YouTube Data API v3 (`/api/search`)
  const handleRunSmartSearch = useCallback(
    async (req: SmartSearchRequest): Promise<boolean> => {
      setIsSearchingSmart(true);
      setPlaylistError(null);

      try {
        const params = new URLSearchParams({
          mode: req.mode,
          q: req.q,
        });
        if (req.mode === "instrument" && req.instrument) {
          params.set("instrument", req.instrument);
        }

        const res = await fetch(`/api/search?${params.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as {
          items?: Array<{
            videoId: string;
            title: string;
            channelTitle: string;
            thumbnail: string;
          }>;
          error?: string;
        };

        if (!res.ok || data.error) {
          showToast(
            data.error || "스마트 재생목록을 생성하지 못했습니다.",
            4500,
          );
          return false;
        }

        const items = Array.isArray(data.items) ? data.items : [];
        if (items.length === 0) {
          showToast(
            "조건에 맞는 음악 영상을 찾지 못했습니다. 다른 검색어로 시도해 주세요.",
            3800,
          );
          return false;
        }

        const nextTracks: Track[] = items.map((item) => ({
          id: item.videoId,
          title: item.title,
          author: item.channelTitle,
        }));

        const smartId =
          req.mode === "artist"
            ? `smart:artist:${req.q.toLowerCase()}`
            : `smart:instrument:${(req.instrument ?? "").toLowerCase()}:${(req.q || "all").toLowerCase()}`;

        const smartTitle =
          req.mode === "artist"
            ? `가수 · ${req.q}`
            : req.q
              ? `${req.instrument} 커버 · ${req.q}`
              : `${req.instrument} 커버 모음`;

        latestRequestedListIdRef.current = smartId;
        recoveredToSingleModeRef.current = true;
        consecutiveErrorsRef.current = 0;
        clearAutoSkip();
        clearLoadTimeout();

        writeActivePlaylist({
          id: smartId,
          title: smartTitle,
          tracks: nextTracks,
        });
        setCurrentIndex(0);
        setView("player");

        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }

        loadTrack(nextTracks[0].id, true);
        showToast(
          `${smartTitle} (${nextTracks.length}곡) 재생을 시작합니다.`,
          2600,
        );
        return true;
      } catch {
        showToast(
          "네트워크 오류로 스마트 재생목록을 불러오지 못했습니다.",
          4000,
        );
        return false;
      } finally {
        setIsSearchingSmart(false);
      }
    },
    [clearAutoSkip, clearLoadTimeout, loadTrack, showToast],
  );

  // If visited directly with `?list=...`, jump straight into player view and load that playlist
  const urlListCheckedRef = useRef(false);
  useEffect(() => {
    if (urlListCheckedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const sharedList = params.get("list");
    const validSharedListId = sharedList
      ? extractYouTubePlaylistId(sharedList)
      : null;

    if (validSharedListId) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (!cancelled) {
          urlListCheckedRef.current = true;
          setView("player");
          const preset = ALL_KNOWN_PRESETS.find(
            (p) => p.listId === validSharedListId,
          );
          if (
            validSharedListId !== activePlaylist.id ||
            activePlaylist.tracks.length <= 1
          ) {
            void loadPlaylistById(validSharedListId, {
              autoplay: false,
              knownTitle: preset?.title,
              previewTrack: preset?.previewTrack,
              openPlayerView: true,
            });
          }
        }
      });
      return () => {
        cancelled = true;
      };
    }

    urlListCheckedRef.current = true;

    // Quietly hydrate default playlist tracks in the background for instant sidebar readiness
    const currentListId = activePlaylist.id;
    if (
      currentListId &&
      !currentListId.startsWith("smart:") &&
      activePlaylist.tracks.length <= 1
    ) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (!cancelled) {
          void fetchPlaylistFromServer(currentListId, {
            forceReplaceTracks: true,
          });
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [
    activePlaylist.id,
    activePlaylist.tracks.length,
    fetchPlaylistFromServer,
    loadPlaylistById,
  ]);

  // Extract one-tone background color asynchronously from same-origin proxied thumbnail (CORS-free)
  useEffect(() => {
    let active = true;
    const targets: Track[] = [currentTrack];

    if (tracks.length > 1) {
      const nextTrack = tracks[(safeIndex + 1) % tracks.length];
      if (nextTrack) targets.push(nextTrack);
      const prevTrack = tracks[(safeIndex - 1 + tracks.length) % tracks.length];
      if (prevTrack && prevTrack.id !== nextTrack?.id) targets.push(prevTrack);
    }

    for (const target of targets) {
      if (themeByVideoId[target.id]) continue;

      extractMoodThemeFromImage(
        `/api/thumbnail?v=${encodeURIComponent(target.id)}`,
        target.id,
        target.accentHint,
      ).then((extracted) => {
        if (!active) return;
        setThemeByVideoId((prev) =>
          prev[target.id] ? prev : { ...prev, [target.id]: extracted },
        );
      });
    }

    return () => {
      active = false;
    };
  }, [currentTrack, safeIndex, tracks, themeByVideoId]);

  const handleSelectTrack = useCallback(
    (index: number) => {
      if (index < 0 || index >= tracks.length) return;
      consecutiveErrorsRef.current = 0;
      clearAutoSkip();
      setCurrentIndex(index);
      setView("player");
      if (recoveredToSingleModeRef.current) {
        loadTrack(tracks[index].id, true);
      } else {
        playVideoAt(index, tracks[index].id);
      }
    },
    [tracks, playVideoAt, loadTrack, clearAutoSkip],
  );

  const handleReorderTracks = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= tracks.length ||
        toIndex >= tracks.length
      ) {
        return;
      }

      const nextTracks = [...tracks];
      const [moved] = nextTracks.splice(fromIndex, 1);
      nextTracks.splice(toIndex, 0, moved);

      // Keep currentIndex pointing at the same currently playing track without interrupting playback
      let nextCurrentIndex = safeIndex;
      if (safeIndex === fromIndex) {
        nextCurrentIndex = toIndex;
      } else if (fromIndex < safeIndex && toIndex >= safeIndex) {
        nextCurrentIndex = safeIndex - 1;
      } else if (fromIndex > safeIndex && toIndex <= safeIndex) {
        nextCurrentIndex = safeIndex + 1;
      }

      recoveredToSingleModeRef.current = true;
      writeActivePlaylist({
        ...activePlaylist,
        tracks: nextTracks,
      });
      setCurrentIndex(nextCurrentIndex);

      // Keep saved favorite in sync if this playlist is currently starred
      if (isCurrentFavorited) {
        writeFavorites(
          favorites.map((fav) =>
            fav.id === favoriteKey ? { ...fav, tracks: nextTracks } : fav,
          ),
        );
      }
    },
    [
      tracks,
      safeIndex,
      activePlaylist,
      isCurrentFavorited,
      favorites,
      favoriteKey,
    ],
  );

  const handlePrevTrack = useCallback(() => {
    if (tracks.length === 0) return;
    consecutiveErrorsRef.current = 0;
    clearAutoSkip();
    if (currentTime > 3 && tracks.length > 1) {
      seekTo(0);
      return;
    }
    const prevIdx = (safeIndex - 1 + tracks.length) % tracks.length;
    setCurrentIndex(prevIdx);
    if (recoveredToSingleModeRef.current) {
      loadTrack(tracks[prevIdx].id, true);
    } else {
      playVideoAt(prevIdx, tracks[prevIdx].id);
    }
  }, [
    tracks,
    currentTime,
    safeIndex,
    seekTo,
    playVideoAt,
    loadTrack,
    clearAutoSkip,
  ]);

  const handleNextTrack = useCallback(() => {
    if (tracks.length === 0) return;
    consecutiveErrorsRef.current = 0;
    clearAutoSkip();
    const nextIdx = (safeIndex + 1) % tracks.length;
    setCurrentIndex(nextIdx);
    if (recoveredToSingleModeRef.current) {
      loadTrack(tracks[nextIdx].id, true);
    } else {
      playVideoAt(nextIdx, tracks[nextIdx].id);
    }
  }, [tracks, safeIndex, playVideoAt, loadTrack, clearAutoSkip]);

  const handleToggleFavorite = useCallback(() => {
    if (isCurrentFavorited) {
      writeFavorites(favorites.filter((fav) => fav.id !== favoriteKey));
      showToast("즐겨찾기에서 제거했습니다.", 2000);
      return;
    }

    const nextSaved: SavedPlaylist = {
      id: favoriteKey,
      title: activePlaylist.title,
      tracks: activePlaylist.tracks,
      savedAt: Date.now(),
    };
    writeFavorites([nextSaved, ...favorites]);
    showToast("현재 재생목록을 즐겨찾기에 저장했습니다.", 2200);
  }, [isCurrentFavorited, favorites, favoriteKey, activePlaylist, showToast]);

  const handleSelectFavorite = useCallback(
    (saved: SavedPlaylist) => {
      if (saved.id.startsWith("smart:")) {
        latestRequestedListIdRef.current = saved.id;
        recoveredToSingleModeRef.current = true;
        consecutiveErrorsRef.current = 0;
        clearAutoSkip();
        clearLoadTimeout();

        writeActivePlaylist({
          id: saved.id,
          title: saved.title,
          tracks: saved.tracks,
        });
        setCurrentIndex(0);
        setView("player");
        if (typeof window !== "undefined") {
          window.history.replaceState(null, "", window.location.pathname);
        }
        loadTrack(saved.tracks[0].id, true);
        return;
      }

      writeActivePlaylist({
        id: saved.id,
        title: saved.title,
        tracks: saved.tracks,
      });
      void loadPlaylistById(saved.id, {
        autoplay: true,
        knownTitle: saved.title,
        openPlayerView: true,
      });
    },
    [clearAutoSkip, clearLoadTimeout, loadPlaylistById, loadTrack],
  );

  const handleDeleteFavorite = useCallback(
    (savedId: string) => {
      writeFavorites(favorites.filter((fav) => fav.id !== savedId));
    },
    [favorites],
  );

  // Clean up pending lyrics requests/timers whenever track changes,
  // and automatically fetch lyrics for the new track if lyrics mode is active
  const durationRef = useRef(duration);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  const lyricsCacheRef = useRef(lyricsCache);
  useEffect(() => {
    lyricsCacheRef.current = lyricsCache;
  }, [lyricsCache]);

  const customLyricsMapRef = useRef(customLyricsMap);
  useEffect(() => {
    customLyricsMapRef.current = customLyricsMap;
  }, [customLyricsMap]);

  const requestLyricsForTrack = useCallback(
    async (track: Track, notifyIfMissing: boolean) => {
      if (customLyricsMapRef.current[track.id]) {
        clearLyricsNoticeTimer();
        setLyricsNotice(null);
        return;
      }

      const cached = lyricsCacheRef.current[track.id];
      if (cached) {
        if (!cached.found && notifyIfMissing) {
          showMissingLyricsNotice(track, cached.cleanTitle);
        }
        return;
      }

      lyricsAbortRef.current?.abort();
      const controller = new AbortController();
      lyricsAbortRef.current = controller;
      setLoadingLyricsVideoId(track.id);

      try {
        const params = new URLSearchParams({
          title: track.title,
          artist: track.author,
        });
        if (durationRef.current > 0) {
          params.set("duration", String(Math.round(durationRef.current)));
        }

        const res = await fetch(`/api/lyrics?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as LyricsApiResponse;
        if (controller.signal.aborted) return;

        setLyricsCache((prev) => ({ ...prev, [track.id]: data }));
        setLoadingLyricsVideoId((prev) => (prev === track.id ? null : prev));

        if (!data.found && notifyIfMissing) {
          showMissingLyricsNotice(track, data.cleanTitle);
        }
      } catch {
        if (controller.signal.aborted) return;
        const { cleanTitle, cleanArtist } = cleanTrackQuery(
          track.title,
          track.author,
        );
        const fallback: LyricsApiResponse = {
          found: false,
          cleanTitle,
          cleanArtist,
        };
        setLyricsCache((prev) => ({ ...prev, [track.id]: fallback }));
        setLoadingLyricsVideoId((prev) => (prev === track.id ? null : prev));
        if (notifyIfMissing) {
          showMissingLyricsNotice(track, cleanTitle);
        }
      }
    },
    [clearLyricsNoticeTimer, showMissingLyricsNotice],
  );

  // Track-change cleanup & automatic lyrics sync when lyrics mode is active
  useEffect(() => {
    clearLyricsNoticeTimer();
    lyricsAbortRef.current?.abort();

    if (!isLyricsOpen || view !== "player") return;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void requestLyricsForTrack(currentTrack, true);
      }
    });

    return () => {
      cancelled = true;
      clearLyricsNoticeTimer();
      lyricsAbortRef.current?.abort();
    };
  }, [
    currentTrack,
    isLyricsOpen,
    view,
    clearLyricsNoticeTimer,
    requestLyricsForTrack,
  ]);

  const currentCustomLyrics = customLyricsMap[currentTrack.id] ?? null;
  const currentFetchedLyrics = lyricsCache[currentTrack.id] ?? null;
  const isLoadingCurrentLyrics = loadingLyricsVideoId === currentTrack.id;
  const isEditingCurrentLyrics = editingLyricsVideoId === currentTrack.id;
  const activeLyricsNotice =
    view === "player" && lyricsNotice?.videoId === currentTrack.id
      ? lyricsNotice
      : null;

  const hasDisplayableLyrics =
    Boolean(currentCustomLyrics) || Boolean(currentFetchedLyrics?.found);

  const showLyricsBox =
    view === "player" &&
    isLyricsOpen &&
    (isEditingCurrentLyrics || isLoadingCurrentLyrics || hasDisplayableLyrics);

  const handleToggleLyrics = useCallback(() => {
    if (showLyricsBox) {
      setIsLyricsOpen(false);
      setEditingLyricsVideoId(null);
      clearLyricsNoticeTimer();
      setLyricsNotice(null);
      return;
    }

    if (isLyricsOpen) {
      // Already in lyrics mode for a track with no lyrics: re-trigger the floating notice cleanly
      const cached = lyricsCacheRef.current[currentTrack.id];
      if (cached && !cached.found && !customLyricsMapRef.current[currentTrack.id]) {
        showMissingLyricsNotice(currentTrack, cached.cleanTitle);
      } else {
        void requestLyricsForTrack(currentTrack, true);
      }
      return;
    }

    setIsLyricsOpen(true);
  }, [
    showLyricsBox,
    isLyricsOpen,
    clearLyricsNoticeTimer,
    showMissingLyricsNotice,
    requestLyricsForTrack,
    currentTrack,
  ]);

  // Global keyboard shortcuts:
  // - Space: play/pause
  // - Up/Down: volume ±5%
  // - Left/Right: background blur ±1px while Settings is open, otherwise seek ±10s
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          Boolean(
            target.closest("input, textarea, select, [contenteditable='true']"),
          ))
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        adjustVolume(5);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        adjustVolume(-5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        if (isSettingsOpen) {
          const currentBlur = getSettingsClientSnapshot().customBgBlur;
          updateSettings({ customBgBlur: Math.max(0, currentBlur - 1) });
        } else {
          seekBy(-10);
        }
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        if (isSettingsOpen) {
          const currentBlur = getSettingsClientSnapshot().customBgBlur;
          updateSettings({ customBgBlur: Math.min(40, currentBlur + 1) });
        } else {
          seekBy(10);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePlay, seekBy, adjustVolume, isSettingsOpen]);

  const displayedTime = isSeeking ? seekDraft : currentTime;
  const progressPercent =
    duration > 0
      ? Math.min(100, Math.max(0, (displayedTime / duration) * 100))
      : 0;
  const effectiveVolume = isMuted ? 0 : volume;

  const primaryText = "text-[var(--ui-fg)]";
  const secondaryText = "text-[var(--ui-fg-muted)]";
  const subtleHover =
    "hover:bg-[var(--ui-surface)] active:bg-[var(--ui-surface-hover)]";
  const playButtonClass =
    "bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] hover:opacity-90 shadow-black/25";
  const trackBgClass = "bg-[var(--ui-surface)]";
  const trackFillClass = "bg-[var(--ui-accent)]";
  const pillBorderClass =
    "border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-hover)] text-[var(--ui-fg)]";
  const toastClass = isLightUi
    ? "bg-zinc-900/90 text-white border-black/15"
    : "bg-neutral-950/85 text-white border-white/15";

  const desktopSidebarShift = isSidebarOpen ? "md:pr-80 lg:pr-96" : "";
  const effectiveCustomBgBlur =
    view === "discovery" ? 20 : settings.customBgBlur;

  const desktopThumbnailSide: "left" | "center" | "right" = showLyricsBox
    ? settings.thumbnailAlign === "right"
      ? "right"
      : "left"
    : settings.thumbnailAlign;

  // On mobile (< md), lyrics stack below the player so keep thumbnail centered
  const mobileThumbnailSide: "left" | "center" | "right" = showLyricsBox
    ? "center"
    : settings.thumbnailAlign;

  const stageAlignClass =
    settings.thumbnailAlign === "left"
      ? "items-start sm:pl-6 md:pl-10"
      : settings.thumbnailAlign === "right"
        ? "items-end sm:pr-6 md:pr-10"
        : "items-center";

  const mobileColumnAlignClass =
    mobileThumbnailSide === "left"
      ? "items-start text-left"
      : mobileThumbnailSide === "right"
        ? "items-end text-right"
        : "items-center text-center";

  const desktopColumnAlignClass =
    desktopThumbnailSide === "left"
      ? "md:items-start md:text-left"
      : desktopThumbnailSide === "right"
        ? "md:items-end md:text-right"
        : "md:items-center md:text-center";

  const columnAlignClass = `${mobileColumnAlignClass} ${desktopColumnAlignClass}`;

  const channelJustifyClass = [
    mobileThumbnailSide === "left"
      ? "justify-start"
      : mobileThumbnailSide === "right"
        ? "justify-end"
        : "justify-center",
    desktopThumbnailSide === "left"
      ? "md:justify-start"
      : desktopThumbnailSide === "right"
        ? "md:justify-end"
        : "md:justify-center",
  ].join(" ");

  const VolumeIcon =
    effectiveVolume === 0
      ? VolumeX
      : effectiveVolume < 50
        ? Volume1
        : Volume2;

  return (
    <div
      data-ui-theme={uiTheme}
      style={{ backgroundColor: theme.bg }}
      className={[
        "relative flex w-full flex-col select-none",
        view === "player"
          ? "h-dvh overflow-hidden"
          : "min-h-dvh overflow-x-hidden",
        "transition-colors duration-1000 ease-in-out",
        primaryText,
      ].join(" ")}
    >
      {/* Blur Ambient Background Layer (active when backgroundStyle === "blur-ambient") */}
      <div
        aria-hidden="true"
        className={[
          "pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-1000 ease-in-out",
          settings.backgroundStyle === "blur-ambient"
            ? "opacity-100"
            : "opacity-0",
        ].join(" ")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={getThumbnailUrl(currentTrack.id, "hqdefault")}
          alt=""
          className="h-full w-full object-cover scale-[2.2] blur-[90px] saturate-150 opacity-75 transition-all duration-1000 ease-in-out"
        />
        <div
          className={[
            "absolute inset-0 transition-colors duration-1000 ease-in-out",
            isLightUi ? "bg-white/25" : "bg-black/45",
          ].join(" ")}
        />
      </div>
      {/* Custom Uploaded Photo Background Layer (active when backgroundStyle === "custom-image") */}
      {customBgImage && (
        <div
          aria-hidden="true"
          data-custom-bg-layer={isCustomPhotoActive ? "active" : "inactive"}
          className={[
            "pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700 ease-in-out",
            isCustomPhotoActive ? "opacity-100" : "opacity-0",
          ].join(" ")}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={customBgImage}
            alt=""
            style={{
              filter: `blur(${effectiveCustomBgBlur}px)`,
              transform:
                effectiveCustomBgBlur > 0 ? "scale(1.08)" : "scale(1)",
            }}
            className="h-full w-full object-cover transition-[filter,transform] duration-700 ease-out"
          />
          <div
            className={[
              "absolute inset-0 transition-colors duration-1000 ease-in-out",
              isLightUi ? "bg-white/25" : "bg-black/45",
            ].join(" ")}
          />
        </div>
      )}

      {/* Minimal Top Bar (2-row on mobile to prevent text wrapping/overflow, 1-row on sm+) */}
      <header
        className={[
          "fixed inset-x-0 top-0 z-20 flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-8 sm:py-5",
          "transition-[padding] duration-500 ease-out",
          desktopSidebarShift,
        ].join(" ")}
      >
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            setView("discovery");
          }}
          className="self-start sm:self-auto shrink-0 whitespace-nowrap text-xs font-medium tracking-[0.22em] uppercase opacity-75 hover:opacity-100 transition-colors duration-1000 cursor-pointer"
        >
          moodplay
        </button>

        <div className="flex w-full sm:flex-1 items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center shrink-0">
            {view === "player" ? (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView("discovery");
                }}
                aria-label="차트 및 분위기 탐색 화면으로 이동"
                className={`inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors duration-1000 cursor-pointer ${pillBorderClass}`}
              >
                <Compass className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span>탐색</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView("player");
                }}
                aria-label="플레이어 화면으로 이동"
                className={`inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors duration-1000 cursor-pointer ${pillBorderClass}`}
              >
                <Disc3
                  className={`h-3.5 w-3.5 shrink-0 opacity-80 ${isPlaying ? "animate-spin" : ""}`}
                />
                <span>플레이어</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {view === "player" && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleLyrics();
                }}
                aria-label={showLyricsBox ? "가사 닫기" : "가사 보기"}
                aria-pressed={showLyricsBox}
                title="가사"
                className={[
                  "inline-flex h-8 sm:h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-medium transition-colors duration-1000 cursor-pointer",
                  showLyricsBox
                    ? "border-transparent bg-[var(--ui-accent)] text-[var(--ui-accent-fg)]"
                    : pillBorderClass,
                ].join(" ")}
              >
                <FileText className="h-3.5 w-3.5 shrink-0 opacity-85" />
                <span>가사</span>
              </button>
            )}

            <SettingsPopover
              isOpen={isSettingsOpen}
              onOpenChange={setIsSettingsOpen}
              settings={settings}
              effectiveUiTheme={uiTheme}
              activeToneHex={activeToneHex}
              customBgImage={customBgImage}
              pillBorderClass={pillBorderClass}
              onUpdate={updateSettings}
              onResetCustomBg={() => {
                clearCustomBackgroundImage();
                updateSettings({
                  backgroundStyle: "one-tone",
                  customBgBlur: DEFAULT_DISPLAY_SETTINGS.customBgBlur,
                  customBgLuminance: null,
                  customBgTone: null,
                });
              }}
              onResetAll={() => {
                clearCustomBackgroundImage();
                writeSettings(DEFAULT_DISPLAY_SETTINGS);
              }}
            />

            <button
              type="button"
              data-sidebar-toggle="true"
              onClick={(e) => {
                e.currentTarget.blur();
                setIsSidebarOpen((prev) => !prev);
              }}
              aria-label={isSidebarOpen ? "재생목록 닫기" : "재생목록 열기"}
              aria-expanded={isSidebarOpen}
              className={`inline-flex h-8 sm:h-9 shrink-0 whitespace-nowrap items-center gap-1.5 sm:gap-2 rounded-full border px-2.5 sm:px-3.5 text-xs font-medium transition-colors duration-1000 cursor-pointer ${pillBorderClass}`}
            >
              {isSidebarOpen ? (
                <PanelRightClose className="h-3.5 w-3.5 shrink-0 opacity-85" />
              ) : (
                <ListMusic className="h-3.5 w-3.5 shrink-0 opacity-85" />
              )}
              <span>재생목록</span>
              <span className="tabular-nums opacity-60">
                {safeIndex + 1}/{tracks.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Viewport: First-Entry Discovery View OR Minimal 3-Tier One-Tone Player */}
      {view === "discovery" ? (
        <main
          className={[
            "relative z-10 flex-1 transition-[padding] duration-500 ease-out",
            desktopSidebarShift,
          ].join(" ")}
        >
          <DiscoveryView
            theme={theme}
            isLoadingPlaylist={isLoadingPlaylist}
            isSearchingSmart={isSearchingSmart}
            hasActiveTrack={tracks.length > 0}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onSubmitPlaylistUrl={handleLoadPlaylistUrl}
            onRunSmartSearch={handleRunSmartSearch}
            onSelectPreset={handleSelectPreset}
            onOpenPlayer={() => setView("player")}
          />
        </main>
      ) : (
        <main
          className={[
            "relative z-10 flex flex-1 flex-col justify-center overflow-hidden px-5 pt-24 pb-6 sm:px-8 sm:pt-16 sm:pb-10",
            "transition-[padding] duration-500 ease-out",
            desktopSidebarShift,
          ].join(" ")}
        >
          <div
            className={[
              "mx-auto flex w-full max-w-5xl transition-all duration-500 ease-out",
              showLyricsBox
                ? desktopThumbnailSide === "right"
                  ? "flex-col md:flex-row-reverse items-center justify-center gap-3.5 sm:gap-5 md:gap-8 lg:gap-12"
                  : "flex-col md:flex-row items-center justify-center gap-3.5 sm:gap-5 md:gap-8 lg:gap-12"
                : `flex-col ${stageAlignClass}`,
            ].join(" ")}
          >
            <div
              className={[
                "flex w-full max-w-md flex-col",
                showLyricsBox ? "md:max-w-sm shrink-0" : "",
                columnAlignClass,
              ].join(" ")}
            >
              {/* 1. Thumbnail Card + Directional Vertical Equalizer */}
              <div className="relative inline-flex items-center">
                {settings.showEqualizer && desktopThumbnailSide === "right" && (
                  <VerticalEqualizer
                    side="left"
                    isPlaying={isPlaying}
                    hideOnMobile={showLyricsBox}
                  />
                )}

                <ThumbnailArt
                  key={currentTrack.id}
                  videoId={currentTrack.id}
                  title={currentTrack.title}
                  isPlaying={isPlaying}
                  isLight={theme.isLight}
                  size={settings.thumbnailSize}
                  compact={showLyricsBox}
                  onTogglePlay={togglePlay}
                />

                {settings.showEqualizer && desktopThumbnailSide === "left" && (
                  <VerticalEqualizer
                    side="right"
                    isPlaying={isPlaying}
                    hideOnMobile={showLyricsBox}
                  />
                )}
              </div>

              {/* 2. Track Title & Channel Name (+ Center Inline Equalizer when Centered) */}
              <div
                className={[
                  "w-full max-w-xs sm:max-w-sm md:max-w-md px-1",
                  showLyricsBox ? "mt-3 sm:mt-4 md:mt-5" : "mt-4 sm:mt-5",
                ].join(" ")}
              >
                <h1
                  title={currentTrack.title}
                  className="truncate text-lg sm:text-xl font-semibold tracking-tight transition-colors duration-1000 ease-in-out"
                >
                  {currentTrack.title}
                </h1>
                <div className={`mt-1.5 flex items-center gap-2 ${channelJustifyClass}`}>
                  {settings.showEqualizer &&
                    (mobileThumbnailSide === "center" ||
                      desktopThumbnailSide === "center") && (
                      <span
                        aria-label={
                          isPlaying
                            ? "재생 중 이퀄라이저"
                            : "일시정지 이퀄라이저"
                        }
                        className={[
                          "h-3.5 items-end gap-[2px] text-[var(--ui-accent)] opacity-85 transition-colors duration-1000 ease-in-out",
                          mobileThumbnailSide === "center" &&
                          desktopThumbnailSide !== "center"
                            ? "inline-flex md:hidden"
                            : "inline-flex",
                        ].join(" ")}
                      >
                        <span
                          className={`w-[3.5px] rounded-full bg-current origin-bottom ${
                            isPlaying ? "h-full eq-bar-1" : "h-[38%] opacity-60"
                          }`}
                        />
                        <span
                          className={`w-[3.5px] rounded-full bg-current origin-bottom ${
                            isPlaying ? "h-full eq-bar-2" : "h-[70%] opacity-60"
                          }`}
                        />
                        <span
                          className={`w-[3.5px] rounded-full bg-current origin-bottom ${
                            isPlaying ? "h-full eq-bar-3" : "h-[45%] opacity-60"
                          }`}
                        />
                      </span>
                    )}
                  <p
                    title={currentTrack.author}
                    className={`truncate text-sm font-normal transition-colors duration-1000 ease-in-out ${secondaryText}`}
                  >
                    {currentTrack.author}
                  </p>
                </div>
              </div>

            {/* 3. Playback Controls Row (Directly Below Title) */}
            <div
              className={[
                "flex items-center justify-center gap-3 sm:gap-5",
                showLyricsBox ? "mt-3 sm:mt-4 md:mt-5" : "mt-4 sm:mt-5",
              ].join(" ")}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handlePrevTrack();
                }}
                aria-label="이전 곡"
                title="이전 곡"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-1000 cursor-pointer active:scale-95 ${subtleHover}`}
              >
                <SkipBack className="h-5 w-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  seekBy(-10);
                }}
                aria-label="10초 되감기"
                title="10초 되감기 (←)"
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-1000 cursor-pointer active:scale-95 ${subtleHover}`}
              >
                <RotateCcw className="h-5 w-5" strokeWidth={1.8} />
                <span className="pointer-events-none absolute mt-[1px] text-[8px] font-bold leading-none tabular-nums">
                  10
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  togglePlay();
                }}
                aria-label={isPlaying ? "일시정지" : "재생"}
                title={isPlaying ? "일시정지 (Space)" : "재생 (Space)"}
                className={[
                  "inline-flex h-14 w-14 items-center justify-center rounded-full shadow-xl",
                  "transition-colors duration-1000 ease-in-out cursor-pointer active:scale-95",
                  playButtonClass,
                ].join(" ")}
              >
                {isBuffering ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="h-6 w-6 translate-x-[1.5px] fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  seekBy(10);
                }}
                aria-label="10초 앞으로"
                title="10초 앞으로 (→)"
                className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-1000 cursor-pointer active:scale-95 ${subtleHover}`}
              >
                <RotateCw className="h-5 w-5" strokeWidth={1.8} />
                <span className="pointer-events-none absolute mt-[1px] text-[8px] font-bold leading-none tabular-nums">
                  10
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleNextTrack();
                }}
                aria-label="다음 곡"
                title="다음 곡"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-1000 cursor-pointer active:scale-95 ${subtleHover}`}
              >
                <SkipForward className="h-5 w-5 fill-current" />
              </button>
            </div>

            {/* Thin Progress Slider & Timestamps */}
            <div className="mt-4 w-full max-w-xs sm:max-w-sm px-1">
              <div className="group relative flex h-5 items-center">
                <div
                  className={`h-[3px] w-full overflow-hidden rounded-full transition-colors duration-1000 group-hover:h-[5px] ${trackBgClass}`}
                >
                  <div
                    style={{ width: `${progressPercent}%` }}
                    className={`h-full rounded-full transition-colors duration-1000 ease-in-out ${trackFillClass}`}
                  />
                </div>

                <div
                  style={{ left: `${progressPercent}%` }}
                  className={[
                    "pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm",
                    "transition-colors duration-1000",
                    isSeeking
                      ? "opacity-100 scale-110"
                      : "opacity-0 group-hover:opacity-100",
                    trackFillClass,
                  ].join(" ")}
                />

                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.5}
                  value={duration > 0 ? displayedTime : 0}
                  disabled={duration <= 0}
                  aria-label="재생 위치 조절"
                  onPointerDown={() => {
                    setIsSeeking(true);
                    setSeekDraft(currentTime);
                  }}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSeekDraft(val);
                    if (!isSeeking) {
                      seekTo(val);
                    }
                  }}
                  onPointerUp={(e) => {
                    const val = Number((e.target as HTMLInputElement).value);
                    setIsSeeking(false);
                    seekTo(val);
                  }}
                  onKeyUp={(e) => {
                    const val = Number((e.target as HTMLInputElement).value);
                    setIsSeeking(false);
                    seekTo(val);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                />
              </div>

              <div
                className={`mt-1 flex items-center justify-between text-[11px] font-medium tabular-nums transition-colors duration-1000 ease-in-out ${secondaryText}`}
              >
                <span>{formatTime(displayedTime)}</span>
                <span>{duration > 0 ? formatTime(duration) : "--:--"}</span>
              </div>
            </div>

            {/* Inline Main-Screen Volume Control (No Sidebar Needed) */}
            <div className="mt-3 sm:mt-3.5 flex w-full max-w-[210px] items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleMute();
                }}
                aria-label={effectiveVolume === 0 ? "음소거 해제" : "음소거"}
                title={effectiveVolume === 0 ? "음소거 해제" : "음소거"}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-1000 cursor-pointer ${subtleHover}`}
              >
                <VolumeIcon className="h-4 w-4 opacity-80" />
              </button>

              <div className="group relative flex h-5 flex-1 items-center">
                <div
                  className={`h-[3px] w-full overflow-hidden rounded-full transition-colors duration-1000 group-hover:h-[5px] ${trackBgClass}`}
                >
                  <div
                    style={{ width: `${effectiveVolume}%` }}
                    className={`h-full rounded-full transition-colors duration-1000 ease-in-out ${trackFillClass}`}
                  />
                </div>

                <div
                  style={{ left: `${effectiveVolume}%` }}
                  className={[
                    "pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm",
                    "transition-colors duration-1000 opacity-85 group-hover:opacity-100",
                    trackFillClass,
                  ].join(" ")}
                />

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={effectiveVolume}
                  aria-label="볼륨 조절"
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>

              <span
                className={`w-8 shrink-0 text-right text-[11px] font-medium tabular-nums transition-colors duration-1000 ease-in-out ${secondaryText}`}
              >
                {effectiveVolume}%
              </span>
            </div>
            </div>

            {/* Solid Theme-Adaptive Synced Lyrics Box */}
            {showLyricsBox && (
              <div className="w-full max-w-md md:max-w-lg flex-1">
                <LyricsPanel
                  key={currentTrack.id}
                  videoId={currentTrack.id}
                  trackTitle={currentTrack.title}
                  cleanTitle={
                    currentFetchedLyrics?.cleanTitle ||
                    cleanTrackQuery(currentTrack.title, currentTrack.author)
                      .cleanTitle
                  }
                  currentTime={currentTime}
                  syncedLyrics={currentFetchedLyrics?.syncedLyrics ?? null}
                  plainLyrics={currentFetchedLyrics?.plainLyrics ?? null}
                  customLyrics={currentCustomLyrics}
                  isLoading={isLoadingCurrentLyrics}
                  isEditing={isEditingCurrentLyrics}
                  onStartEdit={() => setEditingLyricsVideoId(currentTrack.id)}
                  onCancelEdit={() => {
                    setEditingLyricsVideoId(null);
                    if (!hasDisplayableLyrics) {
                      setIsLyricsOpen(false);
                    }
                  }}
                  onSaveCustomLyrics={(text) => {
                    saveCustomLyrics(currentTrack.id, text);
                    setEditingLyricsVideoId(null);
                    clearLyricsNoticeTimer();
                    setLyricsNotice(null);
                    showToast("가사를 브라우저에 저장했습니다.", 2200);
                  }}
                  onDeleteCustomLyrics={() => {
                    deleteCustomLyrics(currentTrack.id);
                    showToast("저장된 가사를 삭제했습니다.", 2000);
                  }}
                  onSeekTo={seekTo}
                />
              </div>
            )}
          </div>
        </main>
      )}

      {/* Floating Missing-Lyrics Reference Notice (Auto-dismisses after ~3.8s, interactive fallback buttons) */}
      <div
        aria-live="polite"
        className={[
          "pointer-events-none fixed inset-x-0 bottom-14 z-30 flex justify-center px-4",
          "transition-[padding] duration-500 ease-out",
          desktopSidebarShift,
        ].join(" ")}
      >
        {activeLyricsNotice && (
          <div
            role="status"
            data-lyrics-notice="visible"
            style={{ backgroundColor: theme.surface }}
            onMouseEnter={clearLyricsNoticeTimer}
            onMouseLeave={() => {
              clearLyricsNoticeTimer();
              lyricsNoticeTimerRef.current = window.setTimeout(() => {
                setLyricsNotice((prev) =>
                  prev?.videoId === activeLyricsNotice.videoId ? null : prev,
                );
                lyricsNoticeTimerRef.current = null;
              }, 2600);
            }}
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-2xl border border-[var(--ui-border)] px-4 py-2.5 text-xs text-[var(--ui-fg)] shadow-2xl backdrop-blur-xl transition-all duration-500 ease-out"
          >
            <span className="font-medium">{activeLyricsNotice.message}</span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clearLyricsNoticeTimer();
                  setLyricsNotice(null);
                  setIsLyricsOpen(true);
                  setEditingLyricsVideoId(currentTrack.id);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--ui-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ui-accent-fg)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Pencil className="h-3 w-3" />
                <span>직접 가사 입력</span>
              </button>

              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(
                  `${activeLyricsNotice.cleanTitle} 가사`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-surface-hover)] transition-colors"
              >
                <span>가사 검색하기</span>
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>

              <button
                type="button"
                onClick={() => {
                  clearLyricsNoticeTimer();
                  setLyricsNotice(null);
                }}
                aria-label="가사 안내 닫기"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-[var(--ui-surface)] transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5 opacity-75" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Toast for Private Playlist / Blocked Embed Errors (101, 150, 153, etc.) */}
      <div
        aria-live="polite"
        className={[
          "pointer-events-none fixed inset-x-0 bottom-11 z-30 flex justify-center px-4",
          "transition-[padding] duration-500 ease-out",
          desktopSidebarShift,
        ].join(" ")}
      >
        <div
          role="status"
          className={[
            "flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-xl backdrop-blur-md",
            "transition-all duration-300 ease-out",
            toastClass,
            toastMessage
              ? "translate-y-0 opacity-100"
              : "translate-y-3 opacity-0",
          ].join(" ")}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 opacity-85" />
          <span>{toastMessage}</span>
        </div>
      </div>

      {/* Subtle Desktop Shortcut Hint (Player View Only, Controlled by Settings) */}
      {view === "player" && settings.showShortcutHint && (
        <footer
          className={[
            "pointer-events-none fixed inset-x-0 bottom-4 z-10 hidden sm:flex justify-center",
            "transition-[padding] duration-500 ease-out",
            desktopSidebarShift,
          ].join(" ")}
        >
          <p className="text-[11px] tracking-wide opacity-35">
            Space 재생 · 일시정지 &nbsp;·&nbsp; ← / → 10초 이동 &nbsp;·&nbsp; ↑ / ↓ 볼륨
          </p>
        </footer>
      )}

      {/* Responsive Translucent Sidebar (PC) / Slide Overlay Drawer (Mobile) */}
      <PlaylistSidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        iframeRef={iframeRef}
        playlistId={activePlaylist.id}
        playlistTitle={activePlaylist.title}
        tracks={tracks}
        currentIndex={safeIndex}
        isPlaying={isPlaying}
        showEqualizer={settings.showEqualizer}
        isLoadingPlaylist={isLoadingPlaylist}
        playlistError={playlistError}
        theme={theme}
        favorites={favorites}
        isCurrentFavorited={isCurrentFavorited}
        onClearPlaylistError={() => setPlaylistError(null)}
        onLoadPlaylistUrl={handleLoadPlaylistUrl}
        onSelectTrack={handleSelectTrack}
        onReorderTracks={handleReorderTracks}
        onToggleFavorite={handleToggleFavorite}
        onSelectFavorite={handleSelectFavorite}
        onDeleteFavorite={handleDeleteFavorite}
      />
    </div>
  );
}
