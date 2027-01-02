import type {
  MusicPlatform,
  PlaylistTrackEntry,
  SoundCloudItemKind,
  SpotifyItemKind,
} from '../src/types/board.ts';
import { parseMusicUrl, type ParsedMusicUrlResult } from '../src/utils/roomMusicLogic.ts';
import { sanitizePlainText } from './inputSanitizer.ts';

export interface ResolvedMusicMetadata {
  title: string;
  artist?: string;
  durationSec?: number;
  playbackYoutubeId?: string;
  fallbackYoutubeIds?: string[];
  playbackSoundCloudUrl?: string;
}

export interface ResolvedSpotifyPlaylist {
  playlistName: string;
  tracks: PlaylistTrackEntry[];
}

export type ResolvedMusicPlaylist = ResolvedSpotifyPlaylist;

export interface YouTubeSearchCandidate {
  videoId: string;
  title: string;
  channelName: string;
  durationSec: number | null;
}

interface SpotifyExtractedInfo {
  title: string;
  artist: string;
  durationMs: number | null;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SOUNDCLOUD_ALLOWED_HOSTS = new Set([
  'on.soundcloud.com',
  'soundcloud.com',
  'www.soundcloud.com',
  'm.soundcloud.com',
]);
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_SIZE = 300;
const resolutionCache = new Map<string, { value: ResolvedMusicMetadata; expiresAt: number }>();
let scClientIdCache: { value: string; expiresAt: number } | null = null;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function parseYouTubeDurationText(text: string | undefined | null): number | null {
  if (!text || typeof text !== 'string') return null;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function normalizeForMatch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s\u3040-\u30ff\u4e00-\u9faf\uac00-\ud7af]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PENALTY_KEYWORDS = [
  'slowed',
  'sped up',
  'nightcore',
  '8d audio',
  '1 hour',
  '10 hours',
  'karaoke',
  'instrumental',
  'cover',
  'reaction',
  'teaser',
  'trailer',
  'shorts',
  'remix',
  'live',
  'concert',
  'mashup',
  'piano version',
  'acoustic',
];

/**
 * Ranks YouTube search candidates against Spotify track metadata (title, artist, duration)
 * to pick the best full-length studio/official match, just like a Discord music bot.
 */
export function rankYouTubeCandidates(
  candidates: readonly YouTubeSearchCandidate[],
  target: { title: string; artist?: string; durationMs?: number | null }
): YouTubeSearchCandidate[] {
  const normTitle = normalizeForMatch(target.title);
  const normArtist = normalizeForMatch(target.artist || '');
  const titleTokens = normTitle.split(' ').filter((w) => w.length >= 2);
  const artistTokens = normArtist.split(' ').filter((w) => w.length >= 2);
  const targetSec =
    typeof target.durationMs === 'number' && target.durationMs > 0
      ? Math.round(target.durationMs / 1000)
      : null;

  const seen = new Set<string>();
  const scored: Array<{ candidate: YouTubeSearchCandidate; score: number }> = [];

  for (const cand of candidates) {
    if (!YOUTUBE_ID_RE.test(cand.videoId) || seen.has(cand.videoId)) continue;
    seen.add(cand.videoId);

    // Reject livestreams (no duration) and tiny shorts unless the Spotify track itself is short
    if (cand.durationSec === null) continue;
    if (cand.durationSec < 40 && (!targetSec || targetSec >= 60)) continue;
    if (cand.durationSec > 1800 && (!targetSec || targetSec < 900)) continue;

    const cTitle = normalizeForMatch(cand.title);
    const cChannel = normalizeForMatch(cand.channelName);
    const combined = `${cTitle} ${cChannel}`;

    let score = 0;

    // 1. Song title match
    if (normTitle && cTitle.includes(normTitle)) {
      score += 45;
    } else if (titleTokens.length > 0) {
      const matched = titleTokens.filter((tok) => cTitle.includes(tok)).length;
      score += Math.round((matched / titleTokens.length) * 32);
    }

    // 2. Artist match
    if (normArtist) {
      if (combined.includes(normArtist)) {
        score += 32;
      } else if (artistTokens.length > 0) {
        const matched = artistTokens.filter((tok) => combined.includes(tok)).length;
        score += Math.round((matched / artistTokens.length) * 22);
      }
    }

    // 3. Duration match (strongest signal against snippets, shorts, and 1-hour loops)
    if (targetSec !== null) {
      const diff = Math.abs(cand.durationSec - targetSec);
      if (diff <= 5) score += 48;
      else if (diff <= 15) score += 34;
      else if (diff <= 35) score += 16;
      else if (diff <= 60) score += 4;
      else if (diff > 120) score -= 40;
      else score -= 18;
    }

    // 4. Official / audio / lyric channel signals
    if (cChannel.endsWith('topic') || cChannel.includes('vevo')) score += 16;
    if (
      cTitle.includes('official audio') ||
      cTitle.includes('official lyric') ||
      cTitle.includes('official music video') ||
      cTitle.includes('official video')
    ) {
      score += 14;
    } else if (cTitle.includes('audio') || cTitle.includes('lyrics') || cTitle.includes('mv')) {
      score += 8;
    }

    // 5. Penalize unofficial edits/variants unless present in the original Spotify title
    for (const kw of PENALTY_KEYWORDS) {
      if (!normTitle.includes(kw) && cTitle.includes(kw)) {
        score -= 28;
      }
    }

    scored.push({ candidate: cand, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.candidate);
}

/**
 * Extracts Spotify track/episode/album/playlist metadata from Spotify's embed __NEXT_DATA__ HTML.
 */
export function parseSpotifyEmbedHtml(html: string): SpotifyExtractedInfo | null {
  const match = html.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: unknown;
                title?: unknown;
                subtitle?: unknown;
                duration?: unknown;
                artists?: Array<{ name?: unknown }>;
                trackList?: Array<{
                  title?: unknown;
                  subtitle?: unknown;
                  duration?: unknown;
                }>;
              };
            };
          };
        };
      };
    };
    const entity = parsed?.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;

    // For album/playlist embeds, resolve the lead track so full streaming still works immediately
    const leadTrack = Array.isArray(entity.trackList) ? entity.trackList[0] : undefined;
    const rawTitle =
      (typeof leadTrack?.title === 'string' && leadTrack.title.trim()) ||
      (typeof entity.name === 'string' && entity.name.trim()) ||
      (typeof entity.title === 'string' && entity.title.trim()) ||
      '';
    if (!rawTitle) return null;

    const artistList = Array.isArray(entity.artists)
      ? entity.artists
          .map((a) => (typeof a?.name === 'string' ? a.name.trim() : ''))
          .filter(Boolean)
      : [];
    const rawArtist =
      (typeof leadTrack?.subtitle === 'string' && leadTrack.subtitle.trim()) ||
      artistList.join(', ') ||
      (typeof entity.subtitle === 'string' ? entity.subtitle.trim() : '');

    const rawDuration =
      typeof leadTrack?.duration === 'number'
        ? leadTrack.duration
        : typeof entity.duration === 'number'
        ? entity.duration
        : null;

    return {
      title: sanitizePlainText(rawTitle, 90),
      artist: sanitizePlainText(rawArtist, 60),
      durationMs: rawDuration && Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : null,
    };
  } catch {
    return null;
  }
}

/**
 * Extracts the playlist/album name and ALL tracks from Spotify's embed __NEXT_DATA__ HTML
 * (up to 100 tracks returned by Spotify's embed payload).
 */
export function parseSpotifyEmbedPlaylistHtml(html: string): ResolvedSpotifyPlaylist | null {
  const match = html.match(/<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                type?: unknown;
                name?: unknown;
                title?: unknown;
                trackList?: Array<{
                  uri?: unknown;
                  title?: unknown;
                  subtitle?: unknown;
                  duration?: unknown;
                  isPlayable?: unknown;
                }>;
              };
            };
          };
        };
      };
    };
    const entity = parsed?.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList) || entity.trackList.length === 0) {
      return null;
    }

    const rawPlaylistName =
      (typeof entity.name === 'string' && entity.name.trim()) ||
      (typeof entity.title === 'string' && entity.title.trim()) ||
      'Spotify Playlist';
    const playlistName = sanitizePlainText(rawPlaylistName.replace(/\u00a0/g, ' '), 90);

    const isArtistEntity =
      typeof entity.type === 'string' && entity.type.toLowerCase() === 'artist';
    const tracks: PlaylistTrackEntry[] = [];
    for (const item of entity.trackList) {
      const rawTitle = typeof item?.title === 'string' ? item.title.replace(/\u00a0/g, ' ').trim() : '';
      if (!rawTitle) continue;
      const rawArtist =
        (typeof item?.subtitle === 'string' ? item.subtitle.replace(/\u00a0/g, ' ').trim() : '') ||
        (isArtistEntity ? playlistName : '');
      const rawUri = typeof item?.uri === 'string' ? item.uri.trim() : '';
      const uriMatch = rawUri.match(/^spotify:track:([A-Za-z0-9]{22})$/);
      const rawDur =
        typeof item?.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
          ? item.duration
          : null;

      tracks.push({
        title: sanitizePlainText(rawTitle, 90),
        artist: sanitizePlainText(rawArtist, 60),
        durationMs: rawDur,
        spotifyTrackId: uriMatch?.[1],
      });
      if (tracks.length >= 100) break;
    }

    if (tracks.length === 0) return null;
    return { playlistName: playlistName || 'Spotify Playlist', tracks };
  } catch {
    return null;
  }
}

export function formatTrackDisplayTitle(title: string, artist?: string): string {
  return formatDisplayTitle(title, artist);
}

/**
 * Resolves a single playlist track entry to full YouTube playback IDs (cached by Spotify track ID
 * or title+artist so switching/re-playing songs is instant).
 */
export async function resolvePlaylistTrackStream(
  entry: PlaylistTrackEntry
): Promise<ResolvedMusicMetadata> {
  // SoundCloud playlist song: play original SoundCloud audio directly via hidden SC.Widget
  // unless SoundCloud marks it as Go+ preview-only (SNIP), in which case upgrade to full YouTube!
  if (entry.soundcloudUrl && !entry.soundcloudIsPreview) {
    let title = entry.title;
    let artist = entry.artist;
    if (!title) {
      const oe = await fetchJsonWithTimeout(
        `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(entry.soundcloudUrl)}`,
        3200
      );
      const rawTitle = typeof oe?.title === 'string' ? oe.title.trim() : '';
      const rawAuthor = typeof oe?.author_name === 'string' ? oe.author_name.trim() : '';
      if (rawTitle) {
        title = sanitizePlainText(rawTitle, 90);
        entry.title = title;
      }
      if (rawAuthor) {
        artist = sanitizePlainText(rawAuthor, 60);
        entry.artist = artist;
      }
    }
    const displayTitle = formatDisplayTitle(title || 'SoundCloud Track', artist);
    return {
      title: displayTitle || 'SoundCloud Track',
      artist: artist || undefined,
      durationSec:
        entry.durationMs && entry.durationMs > 0 ? Math.round(entry.durationMs / 1000) : undefined,
      playbackSoundCloudUrl: entry.soundcloudUrl,
    };
  }

  const displayTitle = formatDisplayTitle(entry.title, entry.artist);
  if (entry.playbackYoutubeId) {
    return {
      title: displayTitle,
      artist: entry.artist || undefined,
      durationSec: entry.durationMs ? Math.round(entry.durationMs / 1000) : undefined,
      playbackYoutubeId: entry.playbackYoutubeId,
      fallbackYoutubeIds: entry.fallbackYoutubeIds,
      playbackSoundCloudUrl: entry.soundcloudUrl,
    };
  }

  const cacheKey = entry.spotifyTrackId
    ? `spotify:track:${entry.spotifyTrackId}`
    : entry.soundcloudUrl
    ? `soundcloud:preview:${entry.soundcloudUrl}`
    : `spotify:query:${normalizeForMatch(entry.title)}:${normalizeForMatch(entry.artist)}`;
  const cached = getCachedResolution(cacheKey);
  if (cached) {
    entry.playbackYoutubeId = cached.playbackYoutubeId;
    entry.fallbackYoutubeIds = cached.fallbackYoutubeIds;
    return cached;
  }

  const queryBase = entry.artist ? `${entry.title} ${entry.artist}` : entry.title;
  let ranked = await searchYouTubeIdsForQuery(`${queryBase} official audio`, {
    title: entry.title,
    artist: entry.artist,
    durationMs: entry.durationMs,
  });
  if (ranked.length === 0 && entry.artist) {
    ranked = await searchYouTubeIdsForQuery(queryBase, {
      title: entry.title,
      artist: entry.artist,
      durationMs: entry.durationMs,
    });
  }

  const videoIds = ranked.map((c) => c.videoId).slice(0, 4);
  const resolved: ResolvedMusicMetadata = {
    title: displayTitle,
    artist: entry.artist || undefined,
    durationSec:
      entry.durationMs && entry.durationMs > 0
        ? Math.round(entry.durationMs / 1000)
        : ranked[0]?.durationSec ?? undefined,
    playbackYoutubeId: videoIds[0],
    fallbackYoutubeIds: videoIds.length > 1 ? videoIds.slice(1) : undefined,
    playbackSoundCloudUrl: videoIds.length === 0 ? entry.soundcloudUrl : undefined,
  };

  if (resolved.playbackYoutubeId) {
    entry.playbackYoutubeId = resolved.playbackYoutubeId;
    entry.fallbackYoutubeIds = resolved.fallbackYoutubeIds;
    setCachedResolution(cacheKey, resolved);
  }
  return resolved;
}

/**
 * Fetches full playlist/album track list from Spotify embed in a single request (no YouTube
 * flood upfront; individual tracks are resolved lazily on play + 1-ahead prewarm).
 */
export async function fetchSpotifyPlaylist(
  spotifyKind: 'playlist' | 'album' | 'artist',
  sourceId: string
): Promise<ResolvedSpotifyPlaylist | null> {
  const embedUrl = `https://open.spotify.com/embed/${spotifyKind}/${sourceId}`;
  const html = await fetchTextWithTimeout(embedUrl, 5000);
  if (!html) return null;
  return parseSpotifyEmbedPlaylistHtml(html);
}

export interface SoundCloudHydratedTrack {
  id?: number;
  title: string;
  artist: string;
  durationMs: number | null;
  permalinkUrl: string;
  isPreviewOnly: boolean;
}

export interface SoundCloudHydratedPlaylistItem {
  id?: number;
  track?: SoundCloudHydratedTrack;
}

export interface SoundCloudHydrationResult {
  kind: 'track' | 'playlist';
  track?: SoundCloudHydratedTrack;
  playlistName?: string;
  playlistItems?: SoundCloudHydratedPlaylistItem[];
  scriptUrls: string[];
}

function isSafeSoundCloudTrackUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    return h === 'soundcloud.com' || h === 'www.soundcloud.com' || h === 'api.soundcloud.com';
  } catch {
    return false;
  }
}

function parseSoundCloudRawTrackObject(raw: Record<string, unknown>): SoundCloudHydratedTrack | null {
  const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!rawTitle) return null;
  const userObj =
    raw.user && typeof raw.user === 'object' ? (raw.user as Record<string, unknown>) : null;
  const rawArtist = typeof userObj?.username === 'string' ? userObj.username.trim() : '';
  const dur =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? raw.duration
      : null;
  const fullDur =
    typeof raw.full_duration === 'number' &&
    Number.isFinite(raw.full_duration) &&
    raw.full_duration > 0
      ? raw.full_duration
      : null;
  const policy = typeof raw.policy === 'string' ? raw.policy.toUpperCase() : '';
  const isPreviewOnly =
    policy === 'SNIP' || Boolean(fullDur && dur && fullDur - dur > 5000);
  const trackId =
    typeof raw.id === 'number' && Number.isFinite(raw.id) && raw.id > 0 ? Math.floor(raw.id) : undefined;
  const permalinkUrl = isSafeSoundCloudTrackUrl(raw.permalink_url)
    ? raw.permalink_url.trim()
    : trackId
    ? `https://api.soundcloud.com/tracks/${trackId}`
    : '';
  if (!permalinkUrl) return null;

  return {
    id: trackId,
    title: sanitizePlainText(rawTitle, 90),
    artist: sanitizePlainText(rawArtist, 60),
    durationMs: fullDur ?? dur,
    permalinkUrl,
    isPreviewOnly,
  };
}

/**
 * Parses SoundCloud's SSR `window.__sc_hydration` JSON payload for both single tracks and playlists.
 */
export function parseSoundCloudHydrationHtml(html: string): SoundCloudHydrationResult | null {
  const scriptUrls = Array.from(
    html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"'\s<>]+\.js/g),
    (m) => m[0]
  );
  const hydMatch = html.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/i);
  if (!hydMatch?.[1]) return null;

  try {
    const entries = JSON.parse(hydMatch[1]) as Array<{
      hydratable?: string;
      data?: Record<string, unknown>;
    }>;
    if (!Array.isArray(entries)) return null;

    const playlistEntry = entries.find((e) => e?.hydratable === 'playlist' && e.data);
    if (playlistEntry?.data && Array.isArray(playlistEntry.data.tracks)) {
      const rawName =
        typeof playlistEntry.data.title === 'string' && playlistEntry.data.title.trim()
          ? playlistEntry.data.title.trim()
          : 'SoundCloud Playlist';
      const playlistItems: SoundCloudHydratedPlaylistItem[] = [];
      for (const item of playlistEntry.data.tracks.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const parsedTrack = parseSoundCloudRawTrackObject(rec);
        const numericId =
          typeof rec.id === 'number' && Number.isFinite(rec.id) && rec.id > 0
            ? Math.floor(rec.id)
            : undefined;
        if (parsedTrack) {
          playlistItems.push({ id: parsedTrack.id ?? numericId, track: parsedTrack });
        } else if (numericId) {
          playlistItems.push({ id: numericId });
        }
      }
      if (playlistItems.length > 0) {
        return {
          kind: 'playlist',
          playlistName: sanitizePlainText(rawName, 90) || 'SoundCloud Playlist',
          playlistItems,
          scriptUrls,
        };
      }
    }

    const soundEntry = entries.find((e) => e?.hydratable === 'sound' && e.data);
    if (soundEntry?.data) {
      const parsedTrack = parseSoundCloudRawTrackObject(soundEntry.data);
      if (parsedTrack) {
        return {
          kind: 'track',
          track: parsedTrack,
          scriptUrls,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function getSoundCloudPublicClientId(scriptUrls: string[]): Promise<string | null> {
  if (scClientIdCache && scClientIdCache.expiresAt > Date.now()) {
    return scClientIdCache.value;
  }
  const candidates = scriptUrls.slice(-6).reverse();
  for (const sUrl of candidates) {
    try {
      const u = new URL(sUrl);
      if (u.protocol !== 'https:' || u.hostname !== 'a-v2.sndcdn.com') continue;
    } catch {
      continue;
    }
    const js = await fetchTextWithTimeout(sUrl, 4000);
    if (!js) continue;
    const match = js.match(/client_id[:=]["']([a-zA-Z0-9]{20,40})["']/);
    if (match?.[1]) {
      scClientIdCache = { value: match[1], expiresAt: Date.now() + CACHE_TTL_MS };
      return match[1];
    }
  }
  return null;
}

/**
 * Safely follows `on.soundcloud.com` mobile share redirects (strictly bounded to SoundCloud hosts).
 */
export async function resolveSoundCloudShortlink(
  shortUrl: string
): Promise<ParsedMusicUrlResult> {
  if (!shortUrl.startsWith('https://on.soundcloud.com/')) {
    return { ok: false, error: 'Link rút gọn SoundCloud không hợp lệ.' };
  }
  let currentUrl = shortUrl;
  for (let hop = 0; hop < 3; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': BROWSER_UA },
      });
      const location = res.headers.get('location');
      if (!location || res.status < 300 || res.status >= 400) break;
      const nextParsed = new URL(location, currentUrl);
      if (
        (nextParsed.protocol !== 'https:' && nextParsed.protocol !== 'http:') ||
        !SOUNDCLOUD_ALLOWED_HOSTS.has(nextParsed.hostname.toLowerCase())
      ) {
        return { ok: false, error: 'Link rút gọn SoundCloud chuyển hướng không hợp lệ.' };
      }
      currentUrl = nextParsed.toString();
      if (nextParsed.hostname.toLowerCase() !== 'on.soundcloud.com') {
        break;
      }
    } catch {
      return { ok: false, error: 'Không thể mở rộng link rút gọn SoundCloud lúc này.' };
    } finally {
      clearTimeout(timer);
    }
  }

  const parsed = parseMusicUrl(currentUrl);
  if (!parsed.ok || parsed.platform !== 'soundcloud' || parsed.soundcloudKind === 'shortlink') {
    return {
      ok: false,
      error: 'Link rút gọn SoundCloud không trỏ tới bài hát hoặc playlist hợp lệ.',
    };
  }
  return parsed;
}

/**
 * Fetches a full SoundCloud playlist/set (hydrating stub track IDs beyond track #5 via api-v2).
 */
export async function fetchSoundCloudPlaylist(
  canonicalUrl: string
): Promise<ResolvedMusicPlaylist | null> {
  const html = await fetchTextWithTimeout(canonicalUrl, 5500);
  if (!html) return null;
  const hydrated = parseSoundCloudHydrationHtml(html);
  if (!hydrated || hydrated.kind !== 'playlist' || !hydrated.playlistItems?.length) {
    return null;
  }

  const stubIds = hydrated.playlistItems
    .filter((item) => !item.track && typeof item.id === 'number')
    .map((item) => item.id as number);

  const hydratedById = new Map<number, SoundCloudHydratedTrack>();
  if (stubIds.length > 0) {
    const clientId = await getSoundCloudPublicClientId(hydrated.scriptUrls);
    if (clientId) {
      for (let i = 0; i < stubIds.length; i += 50) {
        const chunk = stubIds.slice(i, i + 50);
        const apiUrl = `https://api-v2.soundcloud.com/tracks?ids=${chunk.join(',')}&client_id=${encodeURIComponent(clientId)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const res = await fetch(apiUrl, {
            method: 'GET',
            signal: controller.signal,
            headers: { Accept: 'application/json', 'User-Agent': BROWSER_UA },
          });
          if (res.ok) {
            const arr = (await res.json()) as unknown;
            if (Array.isArray(arr)) {
              for (const rawItem of arr) {
                if (!rawItem || typeof rawItem !== 'object') continue;
                const parsed = parseSoundCloudRawTrackObject(rawItem as Record<string, unknown>);
                if (parsed?.id) {
                  hydratedById.set(parsed.id, parsed);
                }
              }
            }
          }
        } catch {
          // Graceful fallback: remaining stubs still play via api.soundcloud.com/tracks/{id}
        } finally {
          clearTimeout(timer);
        }
      }
    }
  }

  const tracks: PlaylistTrackEntry[] = [];
  for (const item of hydrated.playlistItems) {
    const resolvedTrack = item.track ?? (item.id ? hydratedById.get(item.id) : undefined);
    if (resolvedTrack) {
      tracks.push({
        title: resolvedTrack.title,
        artist: resolvedTrack.artist,
        durationMs: resolvedTrack.durationMs,
        soundcloudUrl: resolvedTrack.permalinkUrl,
        soundcloudIsPreview: resolvedTrack.isPreviewOnly,
      });
    } else if (item.id) {
      tracks.push({
        title: '',
        artist: '',
        durationMs: null,
        soundcloudUrl: `https://api.soundcloud.com/tracks/${item.id}`,
        soundcloudIsPreview: false,
      });
    }
  }

  if (tracks.length === 0) return null;
  return {
    playlistName: hydrated.playlistName || 'SoundCloud Playlist',
    tracks,
  };
}

/**
 * Extracts YouTube video candidates from YouTube search HTML (`ytInitialData`).
 */
export function parseYouTubeSearchHtml(html: string): YouTubeSearchCandidate[] {
  const match =
    html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/i) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/i);
  if (!match?.[1]) return [];

  try {
    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: unknown;
                      title?: { runs?: Array<{ text?: unknown }>; simpleText?: unknown };
                      lengthText?: { simpleText?: unknown };
                      ownerText?: { runs?: Array<{ text?: unknown }> };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    const results: YouTubeSearchCandidate[] = [];

    for (const section of sections) {
      const items = section?.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        const v = item?.videoRenderer;
        if (!v || typeof v.videoId !== 'string' || !YOUTUBE_ID_RE.test(v.videoId)) continue;
        const title =
          Array.isArray(v.title?.runs)
            ? v.title.runs.map((r) => (typeof r?.text === 'string' ? r.text : '')).join('')
            : typeof v.title?.simpleText === 'string'
            ? v.title.simpleText
            : '';
        const channelName = Array.isArray(v.ownerText?.runs)
          ? v.ownerText.runs.map((r) => (typeof r?.text === 'string' ? r.text : '')).join('')
          : '';
        const lengthStr =
          typeof v.lengthText?.simpleText === 'string' ? v.lengthText.simpleText : null;
        results.push({
          videoId: v.videoId,
          title: title.trim(),
          channelName: channelName.trim(),
          durationSec: parseYouTubeDurationText(lengthStr),
        });
        if (results.length >= 16) return results;
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9,vi;q=0.8',
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': BROWSER_UA },
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchYouTubeIdsForQuery(
  query: string,
  target: { title: string; artist?: string; durationMs?: number | null }
): Promise<YouTubeSearchCandidate[]> {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const html = await fetchTextWithTimeout(searchUrl, 4500);
  if (!html) return [];
  const rawCandidates = parseYouTubeSearchHtml(html);
  return rankYouTubeCandidates(rawCandidates, target);
}

function getCachedResolution(cacheKey: string): ResolvedMusicMetadata | null {
  const entry = resolutionCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    resolutionCache.delete(cacheKey);
    return null;
  }
  return entry.value;
}

function setCachedResolution(cacheKey: string, value: ResolvedMusicMetadata): void {
  if (resolutionCache.size >= MAX_CACHE_SIZE) {
    const oldest = resolutionCache.keys().next().value;
    if (oldest) resolutionCache.delete(oldest);
  }
  resolutionCache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function formatDisplayTitle(title: string, artist?: string): string {
  const cleanTitle = sanitizePlainText(title, 110);
  const cleanArtist = artist ? sanitizePlainText(artist, 50) : '';
  if (!cleanArtist) return cleanTitle;
  if (normalizeForMatch(cleanTitle).includes(normalizeForMatch(cleanArtist))) {
    return cleanTitle;
  }
  return sanitizePlainText(`${cleanTitle} — ${cleanArtist}`, 110);
}

/**
 * Resolves metadata for YouTube and Spotify URLs.
 * For Spotify tracks/episodes/albums/playlists, extracts the exact song title, artist, and duration
 * then resolves matching full-length YouTube video IDs (with backups) so rooms stream full tracks
 * instead of Spotify's 30-second embed preview.
 */
export async function resolveMusicTrackMetadata(input: {
  platform: MusicPlatform;
  sourceId: string;
  spotifyKind?: SpotifyItemKind;
  soundcloudKind?: SoundCloudItemKind;
  canonicalUrl: string;
  fallbackTitle: string;
}): Promise<ResolvedMusicMetadata> {
  const cacheKey = `${input.platform}:${input.spotifyKind ?? input.soundcloudKind ?? 'v'}:${input.sourceId}`;
  const cached = getCachedResolution(cacheKey);
  if (cached) return cached;

  if (input.platform === 'youtube') {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      input.canonicalUrl
    )}&format=json`;
    const data = await fetchJsonWithTimeout(endpoint, 3200);
    const rawTitle = typeof data?.title === 'string' ? data.title.trim() : '';
    const rawAuthor = typeof data?.author_name === 'string' ? data.author_name.trim() : '';
    const resolved: ResolvedMusicMetadata = {
      title: sanitizePlainText(rawTitle, 110) || input.fallbackTitle,
      artist: rawAuthor ? sanitizePlainText(rawAuthor, 60) : undefined,
    };
    setCachedResolution(cacheKey, resolved);
    return resolved;
  }

  if (input.platform === 'soundcloud') {
    const pageHtml = await fetchTextWithTimeout(input.canonicalUrl, 5000);
    const hydrated = pageHtml ? parseSoundCloudHydrationHtml(pageHtml) : null;
    let scTrack = hydrated?.track ?? null;

    if (!scTrack) {
      const oembed = await fetchJsonWithTimeout(
        `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(input.canonicalUrl)}`,
        3200
      );
      const rawTitle = typeof oembed?.title === 'string' ? oembed.title.trim() : '';
      const rawAuthor = typeof oembed?.author_name === 'string' ? oembed.author_name.trim() : '';
      if (rawTitle) {
        scTrack = {
          title: sanitizePlainText(rawTitle, 90),
          artist: sanitizePlainText(rawAuthor, 60),
          durationMs: null,
          permalinkUrl: input.canonicalUrl,
          isPreviewOnly: false,
        };
      }
    }

    const playbackUrl = scTrack?.permalinkUrl || input.canonicalUrl;
    const displayTitle = scTrack
      ? formatDisplayTitle(scTrack.title, scTrack.artist)
      : input.fallbackTitle;

    // SoundCloud Go+ preview-only tracks (SNIP): upgrade to full-length YouTube stream
    if (scTrack?.isPreviewOnly && scTrack.title) {
      const queryBase = scTrack.artist ? `${scTrack.title} ${scTrack.artist}` : scTrack.title;
      let ranked = await searchYouTubeIdsForQuery(`${queryBase} official audio`, {
        title: scTrack.title,
        artist: scTrack.artist,
        durationMs: scTrack.durationMs,
      });
      if (ranked.length === 0 && scTrack.artist) {
        ranked = await searchYouTubeIdsForQuery(queryBase, {
          title: scTrack.title,
          artist: scTrack.artist,
          durationMs: scTrack.durationMs,
        });
      }
      const videoIds = ranked.map((c) => c.videoId).slice(0, 4);
      const resolved: ResolvedMusicMetadata = {
        title: displayTitle || input.fallbackTitle,
        artist: scTrack.artist || undefined,
        durationSec:
          scTrack.durationMs && scTrack.durationMs > 0
            ? Math.round(scTrack.durationMs / 1000)
            : ranked[0]?.durationSec ?? undefined,
        playbackYoutubeId: videoIds[0],
        fallbackYoutubeIds: videoIds.length > 1 ? videoIds.slice(1) : undefined,
        playbackSoundCloudUrl: playbackUrl,
      };
      setCachedResolution(cacheKey, resolved);
      return resolved;
    }

    // Standard full-length SoundCloud track: play exact original SoundCloud stream via hidden SC.Widget
    const resolved: ResolvedMusicMetadata = {
      title: displayTitle || input.fallbackTitle,
      artist: scTrack?.artist || undefined,
      durationSec:
        scTrack?.durationMs && scTrack.durationMs > 0
          ? Math.round(scTrack.durationMs / 1000)
          : undefined,
      playbackSoundCloudUrl: playbackUrl,
    };
    setCachedResolution(cacheKey, resolved);
    return resolved;
  }

  // Spotify: fetch embed page first to extract title + artists + durationMs
  const kind = input.spotifyKind || 'track';
  const embedUrl = `https://open.spotify.com/embed/${kind}/${input.sourceId}`;
  const embedHtml = await fetchTextWithTimeout(embedUrl, 4500);
  let info = embedHtml ? parseSpotifyEmbedHtml(embedHtml) : null;

  if (!info) {
    const oembed = await fetchJsonWithTimeout(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(input.canonicalUrl)}`,
      3200
    );
    const rawTitle = typeof oembed?.title === 'string' ? oembed.title.trim() : '';
    const rawAuthor = typeof oembed?.author_name === 'string' ? oembed.author_name.trim() : '';
    if (rawTitle) {
      info = {
        title: sanitizePlainText(rawTitle, 90),
        artist: sanitizePlainText(rawAuthor, 60),
        durationMs: null,
      };
    }
  }

  if (!info || !info.title) {
    return { title: input.fallbackTitle };
  }

  const displayTitle = formatDisplayTitle(info.title, info.artist);
  const queryBase = info.artist ? `${info.title} ${info.artist}` : info.title;
  const searchQuery = `${queryBase} official audio`;

  let ranked = await searchYouTubeIdsForQuery(searchQuery, {
    title: info.title,
    artist: info.artist,
    durationMs: info.durationMs,
  });

  if (ranked.length === 0 && info.artist) {
    ranked = await searchYouTubeIdsForQuery(queryBase, {
      title: info.title,
      artist: info.artist,
      durationMs: info.durationMs,
    });
  }

  const videoIds = ranked.map((c) => c.videoId).slice(0, 4);
  const resolved: ResolvedMusicMetadata = {
    title: displayTitle || input.fallbackTitle,
    artist: info.artist || undefined,
    durationSec:
      info.durationMs && info.durationMs > 0
        ? Math.round(info.durationMs / 1000)
        : ranked[0]?.durationSec ?? undefined,
    playbackYoutubeId: videoIds[0],
    fallbackYoutubeIds: videoIds.length > 1 ? videoIds.slice(1) : undefined,
  };

  if (resolved.playbackYoutubeId) {
    setCachedResolution(cacheKey, resolved);
  }
  return resolved;
}
