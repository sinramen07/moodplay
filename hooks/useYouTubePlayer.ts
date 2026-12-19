"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  loadPlaylist: (options: {
    list: string;
    listType: "playlist";
    index?: number;
  }) => void;
  cuePlaylist: (options: {
    list: string;
    listType: "playlist";
    index?: number;
  }) => void;
  playVideoAt: (index: number) => void;
  getPlaylist: () => string[] | null;
  getPlaylistIndex: () => number;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getIframe: () => HTMLIFrameElement;
  destroy: () => void;
}

interface YTPlayerEvent {
  target: YTPlayer;
  data: number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      host?: string;
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayer }) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    },
  ) => YTPlayer;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubePlayerError {
  code: number;
  message: string;
  isSkipable: boolean;
  videoId?: string;
}

/**
 * Privacy-enhanced cookieless embed host — behaves consistently across normal
 * tabs (with signed-in YouTube cookies/extensions) and incognito tabs.
 */
const YOUTUBE_EMBED_HOST = "https://www.youtube-nocookie.com";

let apiLoadPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser only"));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) {
        resolve(window.YT);
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

function classifyYouTubeError(
  code: number,
  videoId?: string,
): YouTubePlayerError {
  switch (code) {
    case 101:
    case 150:
      return {
        code,
        videoId,
        message: `외부 임베드가 차단된 영상입니다(오류 ${code}). 다음 곡으로 이동합니다.`,
        isSkipable: true,
      };
    case 153:
      return {
        code,
        videoId,
        message:
          "임베드 재생이 제한된 영상입니다(오류 153). 다음 곡으로 이동합니다.",
        isSkipable: true,
      };
    case 100:
      return {
        code,
        videoId,
        message:
          "비공개이거나 삭제된 영상입니다(오류 100). 다음 곡으로 이동합니다.",
        isSkipable: true,
      };
    case 2:
      return {
        code,
        videoId,
        message: "비공개 재생목록이거나 잘못된 요청입니다(오류 2).",
        isSkipable: false,
      };
    case 5:
      return {
        code,
        videoId,
        message:
          "플레이어에서 재생할 수 없는 영상입니다(오류 5). 다음 곡으로 이동합니다.",
        isSkipable: true,
      };
    default:
      return {
        code,
        videoId,
        message: `영상을 재생할 수 없습니다(오류 ${code}). 다음 곡으로 이동합니다.`,
        isSkipable: true,
      };
  }
}

function makeIdsSignature(ids: string[]): string {
  return `${ids.length}:${ids[0] ?? ""}:${ids[ids.length - 1] ?? ""}`;
}

type PendingAction =
  | { type: "video"; videoId: string; autoplay: boolean }
  | { type: "playlist"; listId: string; autoplay: boolean; index: number };

interface UseYouTubePlayerOptions {
  initialPlaylistId: string | null;
  initialVideoId: string;
  onEnded: () => void;
  onPlaylistResolved: (listId: string, videoIds: string[]) => void;
  onPlaylistIndexChange?: (index: number) => void;
  onPlayerError?: (error: YouTubePlayerError) => void;
  onPlaybackStarted?: () => void;
}

export function useYouTubePlayer({
  initialPlaylistId,
  initialVideoId,
  onEnded,
  onPlaylistResolved,
  onPlaylistIndexChange,
  onPlayerError,
  onPlaybackStarted,
}: UseYouTubePlayerOptions) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const onEndedRef = useRef(onEnded);
  const onPlaylistResolvedRef = useRef(onPlaylistResolved);
  const onPlaylistIndexChangeRef = useRef(onPlaylistIndexChange);
  const onPlayerErrorRef = useRef(onPlayerError);
  const onPlaybackStartedRef = useRef(onPlaybackStarted);

  const pendingActionRef = useRef<PendingAction | null>(null);
  const initialVideoIdRef = useRef(initialVideoId);
  const activePlaylistIdRef = useRef<string | null>(initialPlaylistId);
  const lastResolvedSignatureRef = useRef<string>("");
  const previousIdsSignatureRef = useRef<string>("");
  const expectNewIdsRef = useRef<boolean>(false);
  const playlistPollTimerRef = useRef<number | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolumeState] = useState(80);
  const volumeRef = useRef(80);
  const isMutedRef = useRef(false);

  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    onPlaylistResolvedRef.current = onPlaylistResolved;
  }, [onPlaylistResolved]);

  useEffect(() => {
    onPlaylistIndexChangeRef.current = onPlaylistIndexChange;
  }, [onPlaylistIndexChange]);

  useEffect(() => {
    onPlayerErrorRef.current = onPlayerError;
  }, [onPlayerError]);

  useEffect(() => {
    onPlaybackStartedRef.current = onPlaybackStarted;
  }, [onPlaybackStarted]);

  const stopPlaylistPoll = useCallback(() => {
    if (playlistPollTimerRef.current !== null) {
      window.clearInterval(playlistPollTimerRef.current);
      playlistPollTimerRef.current = null;
    }
  }, []);

  const tryReadPlaylist = useCallback(
    (player: YTPlayer, listId: string | null) => {
      if (!listId) return false;
      try {
        const ids = player.getPlaylist();
        if (!Array.isArray(ids) || ids.length === 0) {
          return false;
        }

        const idsSig = makeIdsSignature(ids);
        // When switching to a different playlist, ignore stale IDs from the previous playlist
        if (
          expectNewIdsRef.current &&
          previousIdsSignatureRef.current &&
          idsSig === previousIdsSignatureRef.current
        ) {
          return false;
        }

        expectNewIdsRef.current = false;
        previousIdsSignatureRef.current = idsSig;

        const fullSignature = `${listId}:${idsSig}`;
        if (fullSignature !== lastResolvedSignatureRef.current) {
          lastResolvedSignatureRef.current = fullSignature;
          onPlaylistResolvedRef.current(listId, ids);
        }
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const startPlaylistPoll = useCallback(
    (listId: string) => {
      stopPlaylistPoll();
      let attempts = 0;
      playlistPollTimerRef.current = window.setInterval(() => {
        attempts += 1;
        const player = playerRef.current;
        if (!player) return;
        const found = tryReadPlaylist(player, listId);
        if (found || attempts >= 24) {
          stopPlaylistPoll();
        }
      }, 350);
    },
    [stopPlaylistPoll, tryReadPlaylist],
  );

  useEffect(() => {
    let cancelled = false;
    let playerInstance: YTPlayer | null = null;
    const iframe = iframeRef.current;

    if (!iframe) return;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;

        const origin = encodeURIComponent(window.location.origin);
        // Always initialize the iframe with a concrete playable videoId instead of
        // `videoseries?list=...`, because playlists containing hidden/deleted videos
        // cause `videoseries` to fail immediately with Error 150.
        const embedUrl = `${YOUTUBE_EMBED_HOST}/embed/${encodeURIComponent(
          initialVideoIdRef.current,
        )}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&origin=${origin}`;

        // Ensure strict-origin-when-cross-origin before requesting YouTube embed
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
        if (iframe.src !== embedUrl) {
          iframe.src = embedUrl;
        }

        playerInstance = new YT.Player(iframe, {
          host: YOUTUBE_EMBED_HOST,
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerRef.current = event.target;
              event.target.setVolume(volumeRef.current);
              if (isMutedRef.current) {
                event.target.mute();
              }
              setIsReady(true);

              const dur = event.target.getDuration();
              if (Number.isFinite(dur) && dur > 0) {
                setDuration(dur);
              }

              const pending = pendingActionRef.current;
              if (pending) {
                pendingActionRef.current = null;
                if (pending.type === "video") {
                  activePlaylistIdRef.current = null;
                  if (pending.autoplay) {
                    event.target.loadVideoById(pending.videoId);
                  } else {
                    event.target.cueVideoById(pending.videoId);
                  }
                } else {
                  activePlaylistIdRef.current = pending.listId;
                  lastResolvedSignatureRef.current = "";
                  expectNewIdsRef.current = false;
                  if (pending.autoplay) {
                    event.target.loadPlaylist({
                      list: pending.listId,
                      listType: "playlist",
                      index: pending.index,
                    });
                  } else {
                    event.target.cuePlaylist({
                      list: pending.listId,
                      listType: "playlist",
                      index: pending.index,
                    });
                  }
                  startPlaylistPoll(pending.listId);
                }
                return;
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;

              if (activePlaylistIdRef.current) {
                const resolved = tryReadPlaylist(
                  event.target,
                  activePlaylistIdRef.current,
                );
                if (resolved) {
                  stopPlaylistPoll();
                }

                if (
                  state === YT.PlayerState.PLAYING ||
                  state === YT.PlayerState.CUED ||
                  state === YT.PlayerState.BUFFERING
                ) {
                  try {
                    const idx = event.target.getPlaylistIndex();
                    if (typeof idx === "number" && idx >= 0) {
                      onPlaylistIndexChangeRef.current?.(idx);
                    }
                  } catch {
                    // ignore
                  }
                }
              }

              if (state === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setIsBuffering(false);
                onPlaybackStartedRef.current?.();
                const dur = event.target.getDuration();
                if (Number.isFinite(dur) && dur > 0) {
                  setDuration(dur);
                }
              } else if (state === YT.PlayerState.PAUSED) {
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (state === YT.PlayerState.BUFFERING) {
                setIsBuffering(true);
              } else if (state === YT.PlayerState.CUED) {
                setIsPlaying(false);
                setIsBuffering(false);
                setCurrentTime(0);
                const dur = event.target.getDuration();
                setDuration(Number.isFinite(dur) && dur > 0 ? dur : 0);
              } else if (state === YT.PlayerState.ENDED) {
                setIsPlaying(false);
                setIsBuffering(false);
                onEndedRef.current();
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setIsPlaying(false);
              setIsBuffering(false);

              let failedVideoId: string | undefined;
              try {
                const list = event.target.getPlaylist();
                const idx = event.target.getPlaylistIndex();
                if (Array.isArray(list) && idx >= 0 && idx < list.length) {
                  failedVideoId = list[idx];
                }
              } catch {
                // ignore
              }

              const err = classifyYouTubeError(event.data, failedVideoId);

              console.warn(
                `[MoodPlay] YouTube Player 오류 (code: ${err.code})`,
                {
                  code: err.code,
                  videoId: failedVideoId,
                  playlistId: activePlaylistIdRef.current,
                  message: err.message,
                },
              );

              onPlayerErrorRef.current?.(err);
            },
          },
        });
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("[MoodPlay] YouTube IFrame API 로드 실패:", error);
          onPlayerErrorRef.current?.({
            code: -1,
            message: "YouTube 플레이어 API를 불러오지 못했습니다.",
            isSkipable: false,
          });
        }
      });

    return () => {
      cancelled = true;
      stopPlaylistPoll();
      playerRef.current = null;
      if (playerInstance) {
        try {
          playerInstance.destroy();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, [startPlaylistPoll, stopPlaylistPoll, tryReadPlaylist]);

  // Poll current time and duration smoothly while ready
  useEffect(() => {
    if (!isReady) return;
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;

      try {
        const time = player.getCurrentTime();
        const dur = player.getDuration();
        if (Number.isFinite(time) && time >= 0) {
          setCurrentTime(time);
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDuration(dur);
        }
      } catch {
        // ignore transient errors during track swaps
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [isReady]);

  const play = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    player.playVideo();
  }, []);

  const pause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    player.pauseVideo();
  }, []);

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
  }, [isPlaying]);

  const seekTo = useCallback(
    (seconds: number) => {
      const player = playerRef.current;
      if (!player) return;
      const maxTime = duration > 0 ? duration : Math.max(0, seconds);
      const clamped = Math.max(0, Math.min(seconds, maxTime));
      player.seekTo(clamped, true);
      setCurrentTime(clamped);
    },
    [duration],
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const player = playerRef.current;
      if (!player) return;
      let base = currentTime;
      try {
        const liveTime = player.getCurrentTime();
        if (Number.isFinite(liveTime)) {
          base = liveTime;
        }
      } catch {
        // fallback to state
      }
      const maxTime =
        duration > 0 ? duration : base + Math.max(0, deltaSeconds);
      const target = Math.max(0, Math.min(base + deltaSeconds, maxTime));
      player.seekTo(target, true);
      setCurrentTime(target);
    },
    [currentTime, duration],
  );

  const loadTrack = useCallback(
    (videoId: string, autoplay: boolean) => {
      stopPlaylistPoll();
      activePlaylistIdRef.current = null;
      expectNewIdsRef.current = false;
      setCurrentTime(0);
      setDuration(0);

      const player = playerRef.current;
      if (!player) {
        pendingActionRef.current = { type: "video", videoId, autoplay };
        return;
      }

      if (autoplay) {
        setIsBuffering(true);
        player.loadVideoById(videoId);
      } else {
        setIsPlaying(false);
        setIsBuffering(false);
        player.cueVideoById(videoId);
      }
    },
    [stopPlaylistPoll],
  );

  const loadPlaylist = useCallback(
    (listId: string, options?: { autoplay?: boolean; index?: number }) => {
      const autoplay = options?.autoplay ?? true;
      const index = options?.index ?? 0;

      stopPlaylistPoll();

      const isSwitchingList = activePlaylistIdRef.current !== listId;
      const player = playerRef.current;

      if (player && isSwitchingList) {
        try {
          const currentIds = player.getPlaylist();
          if (Array.isArray(currentIds) && currentIds.length > 0) {
            previousIdsSignatureRef.current = makeIdsSignature(currentIds);
            expectNewIdsRef.current = true;
          }
        } catch {
          expectNewIdsRef.current = false;
        }
      } else {
        expectNewIdsRef.current = false;
      }

      activePlaylistIdRef.current = listId;
      lastResolvedSignatureRef.current = "";
      setCurrentTime(0);
      setDuration(0);

      if (!player) {
        pendingActionRef.current = {
          type: "playlist",
          listId,
          autoplay,
          index,
        };
        return;
      }

      if (autoplay) {
        setIsBuffering(true);
        player.loadPlaylist({ list: listId, listType: "playlist", index });
      } else {
        setIsPlaying(false);
        setIsBuffering(false);
        player.cuePlaylist({ list: listId, listType: "playlist", index });
      }
      startPlaylistPoll(listId);
    },
    [startPlaylistPoll, stopPlaylistPoll],
  );

  const playVideoAt = useCallback((index: number, fallbackVideoId?: string) => {
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);

    const player = playerRef.current;
    if (!player) {
      if (fallbackVideoId) {
        pendingActionRef.current = {
          type: "video",
          videoId: fallbackVideoId,
          autoplay: true,
        };
      }
      return;
    }

    try {
      const list = player.getPlaylist();
      if (Array.isArray(list) && index >= 0 && index < list.length) {
        player.playVideoAt(index);
        return;
      }
    } catch {
      // fall through to loadVideoById
    }

    if (fallbackVideoId) {
      player.loadVideoById(fallbackVideoId);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.isMuted()) {
      player.unMute();
      isMutedRef.current = false;
      setIsMuted(false);
    } else {
      player.mute();
      isMutedRef.current = true;
      setIsMuted(true);
    }
  }, []);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVolume)));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    const player = playerRef.current;
    if (!player) {
      isMutedRef.current = clamped === 0;
      setIsMuted(clamped === 0);
      return;
    }
    player.setVolume(clamped);
    if (clamped === 0) {
      player.mute();
      isMutedRef.current = true;
      setIsMuted(true);
    } else {
      if (player.isMuted()) {
        player.unMute();
      }
      isMutedRef.current = false;
      setIsMuted(false);
    }
  }, []);

  const adjustVolume = useCallback(
    (delta: number) => {
      const base = isMutedRef.current ? 0 : volumeRef.current;
      setVolume(base + delta);
    },
    [setVolume],
  );

  return {
    iframeRef,
    isReady,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    isMuted,
    volume,
    play,
    pause,
    togglePlay,
    seekTo,
    seekBy,
    loadTrack,
    loadPlaylist,
    playVideoAt,
    toggleMute,
    setVolume,
    adjustVolume,
  };
}
