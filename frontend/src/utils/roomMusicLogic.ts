import { assetUrl } from './assetUrl';
import { ANVA_CONFIG } from '../config/anvaConfig.ts';
import type {
  MusicPlatform,
  RoomMusicSkipVoteState,
  SoundCloudItemKind,
  SpotifyItemKind,
} from '../types/board.ts';

export interface DefaultWorldTrack {
  id: string;
  title: string;
  artist: string;
  src: string;
}

/**
 * Extensible default Anva World soundtrack playlist.
 * Loops seamlessly whenever no NOTRI room track is playing.
 */
export const DEFAULT_WORLD_PLAYLIST: readonly DefaultWorldTrack[] = [
  {
    id: 'anva_world_ost_01',
    title: 'Anva Horizon',
    artist: 'Anva World OST',
    src: assetUrl('/audio/anva_world_horizon.mp3'),
  },
  {
    id: 'anva_world_ost_02',
    title: 'Welcome to Anva World',
    artist: 'Anva World OST',
    src: assetUrl('/audio/welcome_to_anva_world.mp3'),
  },
];

export function pickRandomDefaultWorldTrack(excludeId?: string): DefaultWorldTrack {
  const candidates =
    excludeId && DEFAULT_WORLD_PLAYLIST.length > 1
      ? DEFAULT_WORLD_PLAYLIST.filter((track) => track.id !== excludeId)
      : DEFAULT_WORLD_PLAYLIST;
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] ?? DEFAULT_WORLD_PLAYLIST[0];
}

export const ROOM_MUSIC_MAX_QUEUE = 20;

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_KINDS = new Set<SpotifyItemKind>(['track', 'episode', 'playlist', 'album', 'artist']);
const SOUNDCLOUD_SEGMENT_RE = /^[A-Za-z0-9._-]{1,120}$/;
const SOUNDCLOUD_SECRET_RE = /^s-[A-Za-z0-9_-]{4,40}$/;
const SOUNDCLOUD_SHORTLINK_RE = /^[A-Za-z0-9_-]{4,32}$/;
const SOUNDCLOUD_RESERVED_FIRST = new Set([
  'discover',
  'stream',
  'upload',
  'search',
  'you',
  'charts',
  'stations',
  'messages',
  'notifications',
  'settings',
  'people',
  'pages',
  'terms-of-use',
  'pro',
  'go',
  'mobile',
  'jobs',
  'imprint',
  'popular',
  'tags',
  'feed',
]);
const SOUNDCLOUD_RESERVED_SECOND = new Set([
  'sets',
  'tracks',
  'popular-tracks',
  'albums',
  'reposts',
  'likes',
  'followers',
  'following',
  'comments',
  'recommended',
]);

export type ParsedMusicUrlResult =
  | {
      ok: true;
      platform: MusicPlatform;
      sourceId: string;
      spotifyKind?: SpotifyItemKind;
      soundcloudKind?: SoundCloudItemKind;
      canonicalUrl: string;
      fallbackTitle: string;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Strictly parses and validates YouTube, Spotify, and SoundCloud URLs.
 * Rejects any unknown domain, non-HTTP(S) scheme, or malformed ID so
 * untrusted URLs can never be passed directly into iframe embeds.
 */
export function parseMusicUrl(rawInput: string): ParsedMusicUrlResult {
  const trimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!trimmed || trimmed.length > 512) {
    return {
      ok: false,
      error: 'Vui lòng dán đường dẫn YouTube, Spotify hoặc SoundCloud hợp lệ.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Đường dẫn không hợp lệ. Hãy sao chép nguyên link https:// từ YouTube, Spotify hoặc SoundCloud.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      error: 'Chỉ hỗ trợ đường dẫn https:// từ YouTube, Spotify hoặc SoundCloud.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  // YouTube
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = segments[0] ?? '';
    } else if (segments[0] === 'watch') {
      videoId = parsed.searchParams.get('v') ?? '';
    } else if (
      segments[0] === 'shorts' ||
      segments[0] === 'embed' ||
      segments[0] === 'live'
    ) {
      videoId = segments[1] ?? '';
    } else if (parsed.searchParams.has('v')) {
      videoId = parsed.searchParams.get('v') ?? '';
    }

    if (!YOUTUBE_ID_RE.test(videoId)) {
      return {
        ok: false,
        error: 'Link YouTube không hợp lệ hoặc thiếu mã video (11 ký tự).',
      };
    }

    return {
      ok: true,
      platform: 'youtube',
      sourceId: videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      fallbackTitle: `YouTube Track (${videoId})`,
    };
  }

  // Spotify
  if (host === 'open.spotify.com') {
    // Support optional locale prefix like /intl-vi/track/{id}
    const cleanSegments =
      segments[0] && segments[0].startsWith('intl-') ? segments.slice(1) : segments;
    const kindCandidate = cleanSegments[0]?.toLowerCase() as SpotifyItemKind | undefined;
    const itemId = cleanSegments[1] ?? '';

    if (!kindCandidate || !SPOTIFY_KINDS.has(kindCandidate) || !SPOTIFY_ID_RE.test(itemId)) {
      return {
        ok: false,
        error: 'Link Spotify cần là link bài hát (track), tập (episode), album, playlist hoặc nghệ sĩ (artist) hợp lệ.',
      };
    }

    return {
      ok: true,
      platform: 'spotify',
      sourceId: itemId,
      spotifyKind: kindCandidate,
      canonicalUrl: `https://open.spotify.com/${kindCandidate}/${itemId}`,
      fallbackTitle: `Spotify ${kindCandidate[0].toUpperCase()}${kindCandidate.slice(1)}`,
    };
  }

  // SoundCloud mobile share shortlinks (e.g. https://on.soundcloud.com/AbCdEf123)
  if (host === 'on.soundcloud.com') {
    const code = segments[0] ?? '';
    if (segments.length !== 1 || !SOUNDCLOUD_SHORTLINK_RE.test(code)) {
      return {
        ok: false,
        error: 'Link rút gọn SoundCloud (on.soundcloud.com) không hợp lệ.',
      };
    }
    return {
      ok: true,
      platform: 'soundcloud',
      sourceId: code,
      soundcloudKind: 'shortlink',
      canonicalUrl: `https://on.soundcloud.com/${code}`,
      fallbackTitle: 'SoundCloud Track',
    };
  }

  // SoundCloud tracks & playlists/sets (soundcloud.com / m.soundcloud.com)
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    const artist = segments[0] ?? '';
    const second = segments[1] ?? '';
    const third = segments[2] ?? '';
    const fourth = segments[3] ?? '';

    const isSafeSegment = (s: string) =>
      SOUNDCLOUD_SEGMENT_RE.test(s) && s !== '.' && s !== '..' && !s.includes('..');

    if (
      !artist ||
      !second ||
      !isSafeSegment(artist) ||
      !isSafeSegment(second) ||
      SOUNDCLOUD_RESERVED_FIRST.has(artist.toLowerCase())
    ) {
      return {
        ok: false,
        error: 'Link SoundCloud cần là link bài hát hoặc playlist (/sets/...) hợp lệ.',
      };
    }

    // Playlist / Set: /{artist}/sets/{slug}[/s-{secret}]
    if (second.toLowerCase() === 'sets') {
      if (!third || !isSafeSegment(third)) {
        return {
          ok: false,
          error: 'Link playlist SoundCloud thiếu tên danh sách phát (/sets/...).',
        };
      }
      if (segments.length > 4 || (fourth && !SOUNDCLOUD_SECRET_RE.test(fourth))) {
        return {
          ok: false,
          error: 'Link playlist SoundCloud không hợp lệ.',
        };
      }
      const pathSlug = fourth ? `${artist}/sets/${third}/${fourth}` : `${artist}/sets/${third}`;
      return {
        ok: true,
        platform: 'soundcloud',
        sourceId: pathSlug,
        soundcloudKind: 'playlist',
        canonicalUrl: `https://soundcloud.com/${pathSlug}`,
        fallbackTitle: `SoundCloud Playlist (${third.replace(/[-_]+/g, ' ')})`,
      };
    }

    // Single track: /{artist}/{trackSlug}[/s-{secret}]
    if (SOUNDCLOUD_RESERVED_SECOND.has(second.toLowerCase())) {
      return {
        ok: false,
        error: 'Link SoundCloud cần trỏ tới bài hát cụ thể hoặc playlist (/sets/...).',
      };
    }
    if (segments.length > 3 || (third && !SOUNDCLOUD_SECRET_RE.test(third))) {
      return {
        ok: false,
        error: 'Link bài hát SoundCloud không hợp lệ.',
      };
    }
    const pathSlug = third ? `${artist}/${second}/${third}` : `${artist}/${second}`;
    return {
      ok: true,
      platform: 'soundcloud',
      sourceId: pathSlug,
      soundcloudKind: 'track',
      canonicalUrl: `https://soundcloud.com/${pathSlug}`,
      fallbackTitle: second.replace(/[-_]+/g, ' '),
    };
  }

  return {
    ok: false,
    error:
      'Chỉ hỗ trợ liên kết từ YouTube (youtube.com, youtu.be), Spotify (open.spotify.com) và SoundCloud (soundcloud.com).',
  };
}

/**
 * Computes required skip votes mirroring the existing Vote Xóa Ảnh (>70%) rule:
 * - For >= 3 members in room: strictly > 70% (`Math.floor(memberCount * 0.7) + 1`).
 * - For 1–2 members in room: 100% of present members (`1` or `2`).
 */
export function computeSkipRequiredVotes(roomMemberCount: number): number {
  const safeCount = Math.max(1, Math.floor(roomMemberCount));
  if (safeCount < ANVA_CONFIG.imageModeration.deleteVoteMinMembers) {
    return safeCount;
  }
  return Math.floor(safeCount * ANVA_CONFIG.imageModeration.deleteVoteThresholdRatio) + 1;
}

export function evaluateSkipVotes(
  trackId: string,
  voterIds: Iterable<string>,
  roomMemberCount: number,
  status: 'active' | 'skipped' | 'ended' = 'active',
  voterWeights?: ReadonlyMap<string, number> | Record<string, number>
): RoomMusicSkipVoteState {
  const uniqueVoters = Array.from(new Set(voterIds));
  const safeMemberCount = Math.max(1, Math.floor(roomMemberCount));
  const requiredVotes = computeSkipRequiredVotes(safeMemberCount);
  let voteCount = 0;
  for (const uid of uniqueVoters) {
    let rawWeight: number | undefined;
    if (voterWeights) {
      if (typeof (voterWeights as ReadonlyMap<string, number>).get === 'function') {
        rawWeight = (voterWeights as ReadonlyMap<string, number>).get(uid);
      } else {
        rawWeight = (voterWeights as Record<string, number>)[uid];
      }
    }
    const weight =
      typeof rawWeight === 'number' && Number.isFinite(rawWeight) && rawWeight >= 1
        ? Math.floor(rawWeight)
        : 1;
    voteCount += weight;
  }
  const ratio = Math.min(1, voteCount / safeMemberCount);
  return {
    trackId,
    voterIds: uniqueVoters,
    voteCount,
    requiredVotes,
    roomMemberCount: safeMemberCount,
    ratio,
    status,
  };
}
