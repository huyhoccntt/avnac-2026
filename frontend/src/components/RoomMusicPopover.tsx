import React, { useEffect, useRef, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  ListMusic,
  ListOrdered,
  Lock,
  Minus,
  Music,
  Plus,
  Shuffle,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { PlaylistPlayMode, RoomMusicState, RoomMusicTrack } from '../types/board';
import {
  DEFAULT_WORLD_PLAYLIST,
  parseMusicUrl,
  ROOM_MUSIC_MAX_QUEUE,
} from '../utils/roomMusicLogic';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YouTubePlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YouTubePlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YouTubePlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        CUED?: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
    SC?: {
      Widget: {
        (iframe: HTMLIFrameElement | string): SoundCloudWidgetInstance;
        Events: {
          READY: string;
          PLAY: string;
          PAUSE: string;
          FINISH: string;
          ERROR: string;
        };
      };
    };
  }
}

interface SoundCloudWidgetInstance {
  bind: (eventName: string, listener: (...args: unknown[]) => void) => void;
  unbind: (eventName: string) => void;
  load: (
    url: string,
    options?: {
      auto_play?: boolean;
      buying?: boolean;
      sharing?: boolean;
      download?: boolean;
      show_artwork?: boolean;
      show_playcount?: boolean;
      show_user?: boolean;
      hide_related?: boolean;
      visual?: boolean;
      callback?: () => void;
    }
  ) => void;
  play: () => void;
  pause: () => void;
  seekTo: (milliseconds: number) => void;
  setVolume: (volume: number) => void;
}

interface YouTubePlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  getPlayerState?: () => number;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // ignore
        }
      }
      resolve();
    };
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

let scWidgetApiPromise: Promise<void> | null = null;

function loadSoundCloudWidgetApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.SC?.Widget) return Promise.resolve();
  if (scWidgetApiPromise) return scWidgetApiPromise;

  scWidgetApiPromise = new Promise<void>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://w.soundcloud.com/player/api.js"]'
    );
    if (existing) {
      if (window.SC?.Widget) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => resolve(), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://w.soundcloud.com/player/api.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
  return scWidgetApiPromise;
}

interface RoomMusicPlayerProps {
  currentTrack: RoomMusicTrack | null;
  startedAt: number | null;
  muted: boolean;
  volume: number; // 0..1
  onTrackEnded: (trackId: string, activeSongId?: string) => void;
  onActiveStateChange?: (playing: boolean) => void;
}

/**
 * Synced room audio playback engine:
 * - YouTube & Spotify (resolved to full YouTube stream like a Discord music bot): hidden official
 *   YouTube IFrame API player with live volume/mute control, timestamp sync, automatic backup-video
 *   fallback on embed errors, and auto-advance on ENDED.
 * - Spotify fallback: compact official Spotify Embed dock ONLY if no full YouTube match could be played.
 */
export const RoomMusicPlayer: React.FC<RoomMusicPlayerProps> = ({
  currentTrack,
  startedAt,
  muted,
  volume,
  onTrackEnded,
  onActiveStateChange,
}) => {
  const { t } = useLanguage();
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytInitializingRef = useRef(false);
  const scContainerRef = useRef<HTMLDivElement | null>(null);
  const scWidgetRef = useRef<SoundCloudWidgetInstance | null>(null);
  const scReadyRef = useRef(false);
  const scInitializingRef = useRef(false);
  const scLoadedPlaybackKeyRef = useRef('');
  const isMountedRef = useRef(true);
  const loadedPlaybackKeyRef = useRef('');
  const loadedAtRef = useRef(0);
  const endedEmittedKeyRef = useRef('');
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);
  const currentTrackRef = useRef(currentTrack);
  const startedAtRef = useRef(startedAt);
  const onTrackEndedRef = useRef(onTrackEnded);
  const onActiveStateChangeRef = useRef(onActiveStateChange);

  const activeSongKey = currentTrack?.activeSongId || currentTrack?.id || '';

  const [fallbackState, setFallbackState] = useState<{ trackKey: string; index: number }>({
    trackKey: '',
    index: 0,
  });

  const youtubeCandidates = React.useMemo<string[]>(() => {
    if (!currentTrack) return [];
    if (currentTrack.platform === 'youtube') {
      return [currentTrack.sourceId];
    }
    if (
      (currentTrack.platform === 'spotify' || currentTrack.platform === 'soundcloud') &&
      currentTrack.playbackYoutubeId
    ) {
      return [currentTrack.playbackYoutubeId, ...(currentTrack.fallbackYoutubeIds ?? [])];
    }
    return [];
  }, [
    activeSongKey,
    currentTrack?.platform,
    currentTrack?.sourceId,
    currentTrack?.playbackYoutubeId,
    currentTrack?.fallbackYoutubeIds,
  ]);

  const effectiveFallbackIdx =
    activeSongKey && fallbackState.trackKey === activeSongKey ? fallbackState.index : 0;
  const activeYoutubeId = youtubeCandidates[effectiveFallbackIdx] ?? null;
  const useYouTubeEngine = Boolean(activeYoutubeId);
  const activeSoundCloudUrl =
    !useYouTubeEngine && currentTrack?.platform === 'soundcloud'
      ? currentTrack.playbackSoundCloudUrl || currentTrack.canonicalUrl
      : null;
  const useSoundCloudEngine = Boolean(activeSoundCloudUrl);
  const useSpotifyEmbedFallback = Boolean(
    currentTrack && currentTrack.platform === 'spotify' && !useYouTubeEngine
  );

  const youtubeCandidatesRef = useRef(youtubeCandidates);
  const fallbackIdxRef = useRef(effectiveFallbackIdx);
  const activeYoutubeIdRef = useRef(activeYoutubeId);
  const activeSoundCloudUrlRef = useRef(activeSoundCloudUrl);
  const activeSongKeyRef = useRef(activeSongKey);
  youtubeCandidatesRef.current = youtubeCandidates;
  fallbackIdxRef.current = effectiveFallbackIdx;
  activeYoutubeIdRef.current = activeYoutubeId;
  activeSoundCloudUrlRef.current = activeSoundCloudUrl;
  activeSongKeyRef.current = activeSongKey;
  mutedRef.current = muted;
  volumeRef.current = volume;
  currentTrackRef.current = currentTrack;
  startedAtRef.current = startedAt;
  onTrackEndedRef.current = onTrackEnded;
  onActiveStateChangeRef.current = onActiveStateChange;

  const emitTrackEndedOnce = React.useCallback(() => {
    const activeTrack = currentTrackRef.current;
    const activeKey = activeTrack?.activeSongId || activeTrack?.id || '';
    if (!activeTrack || !activeKey) return;
    if (Date.now() - loadedAtRef.current < 2000) return;
    if (endedEmittedKeyRef.current === activeKey) return;
    endedEmittedKeyRef.current = activeKey;
    onActiveStateChangeRef.current?.(false);
    onTrackEndedRef.current(activeTrack.id, activeTrack.activeSongId);
  }, []);

  // Track component lifetime (never invalidated when advancing songs inside a playlist)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
        ytInitializingRef.current = false;
        loadedPlaybackKeyRef.current = '';
      }
      if (scWidgetRef.current) {
        try {
          scWidgetRef.current.pause();
        } catch {
          // ignore
        }
        scWidgetRef.current = null;
        scReadyRef.current = false;
        scInitializingRef.current = false;
        scLoadedPlaybackKeyRef.current = '';
      }
      if (scContainerRef.current) {
        scContainerRef.current.innerHTML = '';
      }
    };
  }, []);

  // Mount & sync YouTube IFrame API player whenever a YouTube track or resolved Spotify/SC-Go+ stream is active
  useEffect(() => {
    if (!useYouTubeEngine || !activeYoutubeId || !currentTrack) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.stopVideo();
          ytPlayerRef.current.destroy();
        } catch {
          // ignore cleanup errors
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
        ytInitializingRef.current = false;
        loadedPlaybackKeyRef.current = '';
      }
      if (!useSpotifyEmbedFallback && !useSoundCloudEngine) {
        onActiveStateChangeRef.current?.(false);
      }
      return;
    }

    let effectAborted = false;
    const playbackKey = `${activeSongKey}:${activeYoutubeId}`;
    const computeElapsedSec = () =>
      startedAtRef.current && startedAtRef.current > 0
        ? Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000))
        : 0;

    void loadYouTubeIframeApi().then(() => {
      if (effectAborted || !isMountedRef.current || !ytContainerRef.current || !window.YT?.Player) {
        return;
      }

      const applyAudioSettings = (player: YouTubePlayerInstance) => {
        const pct = Math.round(Math.max(0, Math.min(1, volumeRef.current)) * 100);
        try {
          player.setVolume(pct);
          if (mutedRef.current || pct === 0) {
            player.mute();
          } else {
            player.unMute();
          }
        } catch {
          // ignore
        }
      };

      if (ytPlayerRef.current && ytReadyRef.current) {
        if (loadedPlaybackKeyRef.current === playbackKey) {
          return;
        }
        loadedPlaybackKeyRef.current = playbackKey;
        loadedAtRef.current = Date.now();
        try {
          ytPlayerRef.current.loadVideoById({
            videoId: activeYoutubeId,
            startSeconds: computeElapsedSec(),
          });
          applyAudioSettings(ytPlayerRef.current);
          if (mutedRef.current || volumeRef.current <= 0) {
            ytPlayerRef.current.pauseVideo();
          } else {
            ytPlayerRef.current.playVideo();
          }
        } catch {
          // ignore
        }
        return;
      }

      // If a YT.Player is already initializing, let onReady load the latest activeYoutubeIdRef
      if (ytPlayerRef.current && ytInitializingRef.current) {
        return;
      }

      const initialVideoId = activeYoutubeId;
      loadedPlaybackKeyRef.current = playbackKey;
      loadedAtRef.current = Date.now();
      ytInitializingRef.current = true;
      ytContainerRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      ytContainerRef.current.appendChild(mountNode);

      ytPlayerRef.current = new window.YT.Player(mountNode, {
        height: '200',
        width: '200',
        videoId: initialVideoId,
        playerVars: {
          autoplay: mutedRef.current ? 0 : 1,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          start: computeElapsedSec(),
        },
        events: {
          onReady: (ev) => {
            if (!isMountedRef.current) {
              try {
                ev.target.destroy();
              } catch {
                // ignore
              }
              return;
            }
            ytReadyRef.current = true;
            ytInitializingRef.current = false;
            const latestVideoId = activeYoutubeIdRef.current;
            const latestSongKey = activeSongKeyRef.current;
            if (latestVideoId && latestVideoId !== initialVideoId) {
              loadedPlaybackKeyRef.current = `${latestSongKey}:${latestVideoId}`;
              loadedAtRef.current = Date.now();
              try {
                ev.target.loadVideoById({
                  videoId: latestVideoId,
                  startSeconds: computeElapsedSec(),
                });
              } catch {
                // ignore
              }
            }
            applyAudioSettings(ev.target);
            if (!mutedRef.current && volumeRef.current > 0) {
              try {
                ev.target.playVideo();
              } catch {
                // autoplay policy may wait for click
              }
            } else {
              try {
                ev.target.pauseVideo();
              } catch {
                // ignore
              }
            }
          },
          onStateChange: (ev) => {
            if (!isMountedRef.current) return;
            const YTState = window.YT?.PlayerState;
            const endedCode = YTState?.ENDED ?? 0;
            const playingCode = YTState?.PLAYING ?? 1;
            const cuedCode = YTState?.CUED ?? 5;
            if (ev.data === playingCode) {
              onActiveStateChangeRef.current?.(!mutedRef.current && volumeRef.current > 0);
            } else if (ev.data === cuedCode && !mutedRef.current && volumeRef.current > 0) {
              try {
                ev.target.playVideo();
              } catch {
                // ignore
              }
            } else if (ev.data === endedCode) {
              emitTrackEndedOnce();
            }
          },
          onError: () => {
            if (!isMountedRef.current) return;
            const activeTrack = currentTrackRef.current;
            const activeKey = activeTrack?.activeSongId || activeTrack?.id || '';
            const nextIdx = fallbackIdxRef.current + 1;
            if (activeTrack && nextIdx < youtubeCandidatesRef.current.length) {
              setFallbackState({ trackKey: activeKey, index: nextIdx });
              return;
            }
            if (activeTrack?.platform === 'spotify' || activeTrack?.platform === 'soundcloud') {
              // All YouTube matches failed/blocked embedding -> gracefully fall back to Spotify embed / SC.Widget
              setFallbackState({
                trackKey: activeKey,
                index: youtubeCandidatesRef.current.length,
              });
              return;
            }
            onActiveStateChangeRef.current?.(false);
          },
        },
      });
    });

    return () => {
      effectAborted = true;
    };
  }, [
    activeSongKey,
    activeYoutubeId,
    emitTrackEndedOnce,
    startedAt,
    useSoundCloudEngine,
    useSpotifyEmbedFallback,
    useYouTubeEngine,
  ]);

  // Mount & sync hidden SoundCloud Widget API player for native full-length SoundCloud tracks & playlists
  useEffect(() => {
    if (!useSoundCloudEngine || !activeSoundCloudUrl || !currentTrack) {
      if (scWidgetRef.current) {
        try {
          scWidgetRef.current.pause();
        } catch {
          // ignore
        }
        scWidgetRef.current = null;
        scReadyRef.current = false;
        scInitializingRef.current = false;
        scLoadedPlaybackKeyRef.current = '';
      }
      if (scContainerRef.current) {
        scContainerRef.current.innerHTML = '';
      }
      if (!useYouTubeEngine && !useSpotifyEmbedFallback) {
        onActiveStateChangeRef.current?.(false);
      }
      return;
    }

    let effectAborted = false;
    const scPlaybackKey = `${activeSongKey}:${activeSoundCloudUrl}`;
    const computeElapsedMs = () =>
      startedAtRef.current && startedAtRef.current > 0
        ? Math.max(0, Date.now() - startedAtRef.current)
        : 0;

    const applyScAudio = (widget: SoundCloudWidgetInstance) => {
      const pct = Math.round(Math.max(0, Math.min(1, volumeRef.current)) * 100);
      try {
        widget.setVolume(mutedRef.current ? 0 : pct);
        if (mutedRef.current || pct === 0) {
          widget.pause();
          onActiveStateChangeRef.current?.(false);
        } else {
          widget.play();
        }
      } catch {
        // ignore
      }
    };

    void loadSoundCloudWidgetApi().then(() => {
      if (effectAborted || !isMountedRef.current || !scContainerRef.current || !window.SC?.Widget) {
        return;
      }

      if (scWidgetRef.current && scReadyRef.current) {
        if (scLoadedPlaybackKeyRef.current === scPlaybackKey) {
          return;
        }
        scLoadedPlaybackKeyRef.current = scPlaybackKey;
        loadedAtRef.current = Date.now();
        try {
          const elapsedMs = computeElapsedMs();
          scWidgetRef.current.load(activeSoundCloudUrl, {
            auto_play: !mutedRef.current && volumeRef.current > 0,
            buying: false,
            sharing: false,
            download: false,
            show_artwork: false,
            show_playcount: false,
            show_user: false,
            hide_related: true,
            visual: false,
            callback: () => {
              if (!isMountedRef.current || !scWidgetRef.current) return;
              applyScAudio(scWidgetRef.current);
              if (elapsedMs > 2000) {
                try {
                  scWidgetRef.current.seekTo(elapsedMs);
                } catch {
                  // ignore
                }
              }
            },
          });
        } catch {
          // ignore
        }
        return;
      }

      if (scWidgetRef.current && scInitializingRef.current) {
        return;
      }

      const initialUrl = activeSoundCloudUrl;
      scLoadedPlaybackKeyRef.current = scPlaybackKey;
      loadedAtRef.current = Date.now();
      scInitializingRef.current = true;
      scContainerRef.current.innerHTML = '';
      const iframe = document.createElement('iframe');
      iframe.title = 'SoundCloud Room Player';
      iframe.width = '200';
      iframe.height = '200';
      iframe.allow = 'autoplay';
      iframe.src =
        `https://w.soundcloud.com/player/?url=${encodeURIComponent(initialUrl)}` +
        `&auto_play=${mutedRef.current || volumeRef.current <= 0 ? 'false' : 'true'}` +
        `&buying=false&sharing=false&download=false&show_artwork=false&show_playcount=false&show_user=false&hide_related=true&visual=false`;
      scContainerRef.current.appendChild(iframe);

      const widget = window.SC.Widget(iframe);
      scWidgetRef.current = widget;
      const Events = window.SC.Widget.Events;

      widget.bind(Events.READY, () => {
        if (!isMountedRef.current) return;
        scReadyRef.current = true;
        scInitializingRef.current = false;
        const latestUrl = activeSoundCloudUrlRef.current;
        const latestSongKey = activeSongKeyRef.current;
        const elapsedMs = computeElapsedMs();
        if (latestUrl && latestUrl !== initialUrl) {
          scLoadedPlaybackKeyRef.current = `${latestSongKey}:${latestUrl}`;
          loadedAtRef.current = Date.now();
          try {
            widget.load(latestUrl, {
              auto_play: !mutedRef.current && volumeRef.current > 0,
              buying: false,
              sharing: false,
              download: false,
              show_artwork: false,
              show_playcount: false,
              show_user: false,
              hide_related: true,
              visual: false,
              callback: () => {
                if (!isMountedRef.current) return;
                applyScAudio(widget);
                if (elapsedMs > 2000) {
                  try {
                    widget.seekTo(elapsedMs);
                  } catch {
                    // ignore
                  }
                }
              },
            });
          } catch {
            // ignore
          }
          return;
        }
        applyScAudio(widget);
        if (elapsedMs > 2000) {
          try {
            widget.seekTo(elapsedMs);
          } catch {
            // ignore
          }
        }
      });

      widget.bind(Events.PLAY, () => {
        if (!isMountedRef.current) return;
        onActiveStateChangeRef.current?.(!mutedRef.current && volumeRef.current > 0);
      });

      widget.bind(Events.FINISH, () => {
        if (!isMountedRef.current) return;
        emitTrackEndedOnce();
      });

      widget.bind(Events.ERROR, () => {
        if (!isMountedRef.current) return;
        onActiveStateChangeRef.current?.(false);
      });
    });

    return () => {
      effectAborted = true;
    };
  }, [
    activeSongKey,
    activeSoundCloudUrl,
    emitTrackEndedOnce,
    startedAt,
    useSoundCloudEngine,
    useSpotifyEmbedFallback,
    useYouTubeEngine,
  ]);

  // Live volume & mute sync for active SoundCloud Widget player
  useEffect(() => {
    const widget = scWidgetRef.current;
    if (!widget || !scReadyRef.current || !useSoundCloudEngine) return;
    const pct = Math.round(Math.max(0, Math.min(1, volume)) * 100);
    try {
      widget.setVolume(muted ? 0 : pct);
      if (muted || pct === 0) {
        widget.pause();
        onActiveStateChangeRef.current?.(false);
      } else {
        widget.play();
        onActiveStateChangeRef.current?.(true);
      }
    } catch {
      // ignore
    }
  }, [muted, useSoundCloudEngine, volume]);

  // Safety watchdog: catches missed YouTube ENDED state transitions in background/throttled tabs
  useEffect(() => {
    if (!useYouTubeEngine || !activeSongKey) return;
    const timer = window.setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        const state = player.getPlayerState?.();
        const endedCode = window.YT?.PlayerState?.ENDED ?? 0;
        const pausedCode = window.YT?.PlayerState?.PAUSED ?? 2;
        if (state === endedCode) {
          emitTrackEndedOnce();
          return;
        }
        if (!mutedRef.current && volumeRef.current > 0 && state === pausedCode) {
          const duration = player.getDuration?.();
          const currentTime = player.getCurrentTime?.();
          if (
            typeof duration === 'number' &&
            Number.isFinite(duration) &&
            duration >= 10 &&
            typeof currentTime === 'number' &&
            Number.isFinite(currentTime) &&
            currentTime >= duration - 0.35
          ) {
            emitTrackEndedOnce();
          }
        }
      } catch {
        // ignore transient iframe API read errors
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [activeSongKey, emitTrackEndedOnce, useYouTubeEngine]);

  // Live volume & mute sync for active YouTube player (handles both YouTube & resolved Spotify tracks)
  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || !ytReadyRef.current || !useYouTubeEngine) return;
    const pct = Math.round(Math.max(0, Math.min(1, volume)) * 100);
    try {
      player.setVolume(pct);
      if (muted || pct === 0) {
        player.mute();
        player.pauseVideo();
        onActiveStateChangeRef.current?.(false);
      } else {
        player.unMute();
        player.playVideo();
        onActiveStateChangeRef.current?.(true);
      }
    } catch {
      // ignore
    }
  }, [muted, useYouTubeEngine, volume]);

  // Notify playing indicator when Spotify embed fallback is mounted & unmuted
  useEffect(() => {
    if (useSpotifyEmbedFallback) {
      onActiveStateChangeRef.current?.(!muted && volume > 0);
    }
  }, [muted, useSpotifyEmbedFallback, volume]);

  const spotifyEmbedSrc =
    useSpotifyEmbedFallback && currentTrack && currentTrack.spotifyKind
      ? `https://open.spotify.com/embed/${currentTrack.spotifyKind}/${currentTrack.sourceId}?utm_source=generator&theme=0`
      : null;

  return (
    <>
      {/* Hidden YouTube audio playback mount (200x200 offscreen prevents Chrome from throttling 1x1 iframes) */}
      <div
        ref={ytContainerRef}
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] -top-[9999px] h-[200px] w-[200px] opacity-[0.001] overflow-hidden"
      />

      {/* Hidden SoundCloud Widget audio playback mount */}
      <div
        ref={scContainerRef}
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] -top-[9999px] h-[200px] w-[200px] opacity-[0.001] overflow-hidden"
      />

      {/* Compact Spotify Embed dock when a Spotify track is active & audio is unmuted */}
      {spotifyEmbedSrc && !muted && volume > 0 && currentTrack && (
        <div
          data-testid="room-spotify-dock"
          className="fixed left-3 bottom-16 z-30 w-[290px] sm:w-[310px] bg-white border border-[#111827] shadow-xl overflow-hidden"
        >
          <div className="px-2.5 py-1 bg-[#111827] text-white flex items-center justify-between gap-2 text-[10px] font-mono-tech">
            <span className="truncate font-bold uppercase tracking-wider text-emerald-400">
              SPOTIFY // {currentTrack.addedByName}
            </span>
            <button
              type="button"
              onClick={() => onTrackEnded(currentTrack.id, currentTrack.activeSongId)}
              title={t('Kết thúc bài Spotify để chuyển bài tiếp theo', 'Finish Spotify track and play next')}
              className="text-slate-300 hover:text-white underline cursor-pointer shrink-0"
            >
              {t('Đã xong', 'Done')}
            </button>
          </div>
          <iframe
            title={`Spotify Player - ${currentTrack.title}`}
            src={spotifyEmbedSrc}
            width="100%"
            height="80"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="block border-0 bg-[#111827]"
          />
        </div>
      )}
    </>
  );
};

interface RoomMusicPopoverProps {
  open: boolean;
  onClose: () => void;
  musicState: RoomMusicState | null;
  selfId: string;
  canAddMusic: boolean;
  isMuted: boolean;
  volume: number; // 0..1
  onToggleMute: () => void;
  onChangeVolume: (nextVolume: number) => void;
  onAddTrack: (url: string, playMode?: PlaylistPlayMode) => Promise<{ ok: boolean; error?: string }>;
  onVoteSkip: (trackId: string, scope?: 'track' | 'playlist') => void;
  onOpenNotriUpgrade: () => void;
  activeDefaultTrack?: { id: string; title: string; artist: string; src: string };
  onSkipDefaultTrack?: () => void;
}

/**
 * Tactical Anva World Room Music & Volume Popover anchored below the header audio controls.
 */
export const RoomMusicPopover: React.FC<RoomMusicPopoverProps> = ({
  open,
  onClose,
  musicState,
  selfId,
  canAddMusic,
  isMuted,
  volume,
  onToggleMute,
  onChangeVolume,
  onAddTrack,
  onVoteSkip,
  onOpenNotriUpgrade,
  activeDefaultTrack,
  onSkipDefaultTrack,
}) => {
  const { t } = useLanguage();
  const [urlInput, setUrlInput] = useState('');
  const [playlistPlayMode, setPlaylistPlayMode] = useState<PlaylistPlayMode>('order');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const parsedDraftUrl = React.useMemo(() => parseMusicUrl(urlInput), [urlInput]);
  const isPlaylistUrlDraft =
    parsedDraftUrl.ok &&
    ((parsedDraftUrl.platform === 'spotify' &&
      (parsedDraftUrl.spotifyKind === 'playlist' ||
        parsedDraftUrl.spotifyKind === 'album' ||
        parsedDraftUrl.spotifyKind === 'artist')) ||
      (parsedDraftUrl.platform === 'soundcloud' && parsedDraftUrl.soundcloudKind === 'playlist'));

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    const handleClickOutside = (ev: MouseEvent) => {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (
        target.closest(
          '[data-testid="header-music-add-btn"], [data-testid="header-audio-toggle-btn"]'
        )
      ) {
        return;
      }
      onClose();
    };
    const handleEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, open]);

  if (!open) return null;

  const currentTrack = musicState?.currentTrack ?? null;
  const queue = musicState?.queue ?? [];
  const skipVote = musicState?.skipVote ?? null;
  const playlistSkipVote = musicState?.playlistSkipVote ?? null;
  const skipVoteCount = skipVote ? (skipVote.voteCount ?? skipVote.voterIds.length) : 0;
  const playlistSkipVoteCount = playlistSkipVote
    ? (playlistSkipVote.voteCount ?? playlistSkipVote.voterIds.length)
    : 0;
  const hasVotedSkip = Boolean(skipVote?.voterIds.includes(selfId));
  const hasVotedPlaylistSkip = Boolean(playlistSkipVote?.voterIds.includes(selfId));
  const volumePercent = Math.round((isMuted ? 0 : volume) * 100);
  const defaultTrack = activeDefaultTrack ?? DEFAULT_WORLD_PLAYLIST[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddMusic || submitting) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsed = parseMusicUrl(urlInput);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }

    const isCollection =
      (parsed.platform === 'spotify' &&
        (parsed.spotifyKind === 'playlist' || parsed.spotifyKind === 'album')) ||
      (parsed.platform === 'soundcloud' && parsed.soundcloudKind === 'playlist');

    setSubmitting(true);
    try {
      const res = await onAddTrack(
        parsed.canonicalUrl,
        isCollection ? playlistPlayMode : undefined
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể thêm bài nhạc lúc này.');
      } else {
        setUrlInput('');
        setSuccessMsg(
          isCollection
            ? t('Đã thêm nguyên Playlist vào hàng chờ phòng!', 'Added full Playlist to room queue!')
            : t('Đã thêm vào danh sách phát phòng!', 'Added to room playlist!')
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stepVolume = (delta: number) => {
    const base = isMuted ? 0 : volume;
    const next = Math.max(0, Math.min(1, Math.round((base + delta) * 100) / 100));
    onChangeVolume(next);
  };

  const VolumeIcon =
    isMuted || volumePercent === 0 ? VolumeX : volumePercent < 50 ? Volume1 : Volume2;

  return (
    <div
      ref={popoverRef}
      data-testid="room-music-popover"
      role="dialog"
      aria-label={t('Nhạc phòng & Âm lượng', 'Room Music & Volume')}
      className="absolute right-0 sm:left-0 top-full mt-2 z-50 w-[328px] sm:w-[356px] max-w-[92vw] bg-white border border-[#111827] shadow-2xl select-none text-left"
    >
      {/* Tactical corner accents */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[1px] -left-[1px] h-2.5 w-2.5 border-t-2 border-l-2 border-[#2563EB]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[1px] -right-[1px] h-2.5 w-2.5 border-b-2 border-r-2 border-[#111827]"
      />

      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#111827] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Music className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
          <span className="font-display text-xs font-bold tracking-wide truncate">
            {t('Âm thanh & Nhạc phòng', 'Room Audio & Playlist')}
          </span>
        </div>
        <button
          type="button"
          data-testid="room-music-close-btn"
          onClick={onClose}
          aria-label={t('Đóng bảng nhạc', 'Close music panel')}
          className="h-6 w-6 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Volume Control Strip */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {t('ÂM LƯỢNG', 'VOLUME')}
          </span>
          <span
            data-testid="bgm-volume-percent"
            className="font-mono-tech text-[11px] font-bold text-[#111827]"
          >
            {volumePercent}%
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="music-popover-mute-btn"
            onClick={onToggleMute}
            aria-label={isMuted ? t('Bật âm thanh', 'Unmute') : t('Tắt âm thanh', 'Mute')}
            className={`h-7 w-7 border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isMuted || volumePercent === 0
                ? 'border-slate-300 bg-white text-slate-400 hover:text-[#111827]'
                : 'border-[#111827] bg-[#111827] text-white hover:bg-[#2563EB] hover:border-[#2563EB]'
            }`}
          >
            <VolumeIcon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-testid="bgm-volume-down-btn"
            onClick={() => stepVolume(-0.1)}
            aria-label={t('Giảm âm lượng', 'Decrease volume')}
            className="h-7 w-7 border border-slate-300 bg-white hover:border-[#111827] text-[#111827] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Minus className="h-3 w-3" />
          </button>

          <div className="relative flex-1 flex items-center h-7 px-1">
            <input
              type="range"
              data-testid="bgm-volume-slider"
              min={0}
              max={100}
              step={1}
              value={volumePercent}
              onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
              aria-label={t('Thanh điều chỉnh âm lượng', 'Volume slider')}
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </div>

          <button
            type="button"
            data-testid="bgm-volume-up-btn"
            onClick={() => stepVolume(0.1)}
            aria-label={t('Tăng âm lượng', 'Increase volume')}
            className="h-7 w-7 border border-slate-300 bg-white hover:border-[#111827] text-[#111827] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Now Playing Section */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-white space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t('ĐANG PHÁT', 'NOW PLAYING')}
          </span>
          {currentTrack ? (
            <div className="flex items-center gap-1">
              {currentTrack.isPlaylist && (
                <span className="px-1.5 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider border border-blue-200 bg-blue-50 text-[#2563EB]">
                  {currentTrack.playlistCurrentNumber ?? 1}/{currentTrack.playlistTrackCount ?? 1} ·{' '}
                  {currentTrack.playlistPlayMode === 'random'
                    ? t('NGẪU NHIÊN', 'SHUFFLE')
                    : t('THỨ TỰ', 'ORDER')}
                </span>
              )}
              <span
                className={`px-1.5 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider border ${
                  currentTrack.platform === 'youtube'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : currentTrack.platform === 'soundcloud'
                    ? 'border-orange-200 bg-orange-50 text-orange-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {currentTrack.platform === 'youtube'
                  ? 'YOUTUBE'
                  : currentTrack.platform === 'soundcloud'
                  ? currentTrack.isPlaylist
                    ? 'SC · PLAYLIST'
                    : 'SOUNDCLOUD'
                  : currentTrack.isPlaylist
                  ? 'PLAYLIST'
                  : currentTrack.playbackYoutubeId
                  ? 'SPOTIFY · FULL'
                  : 'SPOTIFY'}
              </span>
            </div>
          ) : (
            <span className="px-1.5 py-0.5 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider border border-blue-200 bg-blue-50 text-[#2563EB]">
              {t('NHẠC MẶC ĐỊNH · NGẪU NHIÊN', 'DEFAULT SHUFFLE')}
            </span>
          )}
        </div>

        {currentTrack ? (
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {currentTrack.isPlaylist && currentTrack.playlistName && (
                  <p
                    className={`font-mono-tech text-[10px] font-bold truncate ${
                      currentTrack.platform === 'soundcloud' ? 'text-orange-700' : 'text-emerald-700'
                    }`}
                  >
                    {currentTrack.playlistName}
                  </p>
                )}
                <p className="text-xs font-bold text-[#111827] leading-snug line-clamp-2">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {t('Thêm bởi', 'Added by')}{' '}
                  <span className="font-semibold text-[#111827]">{currentTrack.addedByName}</span>
                </p>
              </div>
              <a
                href={currentTrack.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t('Mở liên kết gốc', 'Open original link')}
                className="h-7 w-7 border border-slate-200 hover:border-[#111827] text-slate-500 hover:text-[#111827] flex items-center justify-center shrink-0 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {skipVote && (
              currentTrack.isPlaylist && playlistSkipVote ? (
                <div className="pt-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="music-popover-vote-skip-btn"
                    onClick={() => onVoteSkip(currentTrack.id, 'track')}
                    className={`h-7 px-2 border text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      hasVotedSkip
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-[#111827] text-[#111827] hover:bg-[#111827] hover:text-white'
                    }`}
                  >
                    <SkipForward className="h-3 w-3 shrink-0" />
                    <span>
                      {t('Skip 1 bài', 'Skip Song')} ({skipVoteCount}/{skipVote.requiredVotes})
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="music-popover-vote-skip-playlist-btn"
                    onClick={() => onVoteSkip(currentTrack.id, 'playlist')}
                    className={`h-7 px-2 border text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      hasVotedPlaylistSkip
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'bg-white border-red-300 text-red-700 hover:bg-red-600 hover:border-red-600 hover:text-white'
                    }`}
                  >
                    <SkipForward className="h-3 w-3 shrink-0" />
                    <span>
                      {t('Skip playlist', 'Skip Playlist')} ({playlistSkipVoteCount}/
                      {playlistSkipVote.requiredVotes})
                    </span>
                  </button>
                </div>
              ) : (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <div className="flex-1 h-1.5 bg-slate-100 border border-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-200"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((skipVoteCount / Math.max(1, skipVote.requiredVotes)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="music-popover-vote-skip-btn"
                    onClick={() => onVoteSkip(currentTrack.id, 'track')}
                    className={`h-7 px-2.5 border text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      hasVotedSkip
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-[#111827] text-[#111827] hover:bg-[#111827] hover:text-white'
                    }`}
                  >
                    <SkipForward className="h-3 w-3" />
                    <span>
                      {t('Vote Skip', 'Vote Skip')} ({skipVoteCount}/{skipVote.requiredVotes})
                    </span>
                  </button>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 py-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                <Disc3 className="h-4 w-4 text-[#2563EB]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827] truncate">{defaultTrack.title}</p>
                <p className="text-[11px] text-slate-500 truncate">{defaultTrack.artist}</p>
              </div>
            </div>
            {onSkipDefaultTrack && DEFAULT_WORLD_PLAYLIST.length > 1 && (
              <button
                type="button"
                onClick={onSkipDefaultTrack}
                title={t('Đổi bài nhạc nền', 'Next default track')}
                aria-label={t('Đổi bài nhạc nền', 'Next default track')}
                className="h-7 w-7 border border-slate-200 hover:border-[#111827] text-slate-500 hover:text-[#111827] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add Track Form (NOTRI only) */}
      <div className="px-3.5 py-3 border-b border-slate-200 bg-white space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {t('THÊM NHẠC YT / SPOTIFY / SOUNDCLOUD', 'ADD YT / SPOTIFY / SOUNDCLOUD')}
          </span>
          <span className="font-mono-tech text-[10px] text-slate-400">
            {queue.length}/{ROOM_MUSIC_MAX_QUEUE}
          </span>
        </div>

        {canAddMusic ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                data-testid="room-music-url-input"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                  if (successMsg) setSuccessMsg(null);
                }}
                placeholder="YouTube, Spotify hoặc SoundCloud link..."
                disabled={submitting}
                className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 text-[#111827] focus:bg-white focus:border-[#2563EB] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="room-music-add-submit"
                disabled={submitting || !urlInput.trim()}
                className="h-8 px-3 bg-[#111827] hover:bg-[#2563EB] disabled:opacity-45 text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
              >
                {submitting ? '...' : t('Thêm', 'Add')}
              </button>
            </div>
            {isPlaylistUrlDraft && (
              <div
                data-testid="playlist-play-mode-selector"
                className="p-2 bg-slate-50 border border-slate-200 space-y-1.5"
              >
                <span className="block font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {t('CHẾ ĐỘ PHÁT PLAYLIST (1 SLOT HÀNG CHỜ)', 'PLAYLIST PLAYBACK MODE (1 QUEUE SLOT)')}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="playlist-mode-order-btn"
                    aria-pressed={playlistPlayMode === 'order'}
                    onClick={() => setPlaylistPlayMode('order')}
                    className={`h-7 px-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      playlistPlayMode === 'order'
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-[#111827]'
                    }`}
                  >
                    <ListOrdered className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('Theo thứ tự', 'In Order')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="playlist-mode-random-btn"
                    aria-pressed={playlistPlayMode === 'random'}
                    onClick={() => setPlaylistPlayMode('random')}
                    className={`h-7 px-2 border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      playlistPlayMode === 'random'
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-[#111827]'
                    }`}
                  >
                    <Shuffle className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('Ngẫu nhiên', 'Shuffle')}</span>
                  </button>
                </div>
              </div>
            )}
            {errorMsg && (
              <p className="text-[11px] font-semibold text-red-600 leading-snug">{errorMsg}</p>
            )}
            {successMsg && (
              <p className="text-[11px] font-semibold text-emerald-700 leading-snug">{successMsg}</p>
            )}
          </form>
        ) : (
          <div className="p-2.5 border border-slate-200 bg-slate-50 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <p className="text-[11px] text-slate-600 leading-snug">
                {t(
                  'Cần NOTRI để thêm nhạc vào phòng.',
                  'NOTRI membership required to add room music.'
                )}
              </p>
            </div>
            <button
              type="button"
              data-testid="room-music-upgrade-btn"
              onClick={() => {
                onClose();
                onOpenNotriUpgrade();
              }}
              className="h-7 px-2.5 bg-[#111827] hover:bg-[#2563EB] text-white text-[10.5px] font-bold shrink-0 transition-colors cursor-pointer"
            >
              Get NOTRI
            </button>
          </div>
        )}
      </div>

      {/* Upcoming Room Playlist */}
      <div className="px-3.5 py-2.5 bg-[#FAFBFC]">
        <div className="flex items-center gap-1.5 mb-2">
          <ListMusic className="h-3.5 w-3.5 text-slate-500" />
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {t('HÀNG CHỜ PHÒNG', 'ROOM QUEUE')} ({queue.length})
          </span>
        </div>

        {queue.length === 0 ? (
          <p className="text-[11px] text-slate-500 leading-relaxed py-1">
            {currentTrack
              ? t(
                  'Chưa có bài kế tiếp. Hết bài này phòng sẽ quay lại nhạc mặc định Anva World.',
                  'Queue empty. Default Anva World BGM will resume after this track.'
                )
              : t(
                  'Đang phát nhạc mặc định Anva World theo vòng lặp.',
                  'Looping default Anva World playlist.'
                )}
          </p>
        ) : (
          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
            {queue.map((trk, idx) => (
              <div
                key={trk.id}
                className="px-2 py-1.5 bg-white border border-slate-200 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tech text-[10px] font-bold text-slate-400 shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-[#111827] truncate">
                      {trk.isPlaylist ? trk.playlistName || trk.title : trk.title}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {trk.isPlaylist
                        ? `Playlist · ${trk.playlistTrackCount ?? 0} ${t('bài', 'songs')} · ${
                            trk.playlistPlayMode === 'random'
                              ? t('Ngẫu nhiên', 'Shuffle')
                              : t('Theo thứ tự', 'In order')
                          }`
                        : trk.platform === 'youtube'
                        ? 'YouTube'
                        : trk.platform === 'soundcloud'
                        ? 'SoundCloud'
                        : 'Spotify'}{' '}
                      · {trk.addedByName}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
