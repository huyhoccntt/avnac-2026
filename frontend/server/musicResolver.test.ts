import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  fetchSoundCloudPlaylist,
  fetchSpotifyPlaylist,
  parseSoundCloudHydrationHtml,
  parseSpotifyEmbedHtml,
  parseSpotifyEmbedPlaylistHtml,
  parseYouTubeDurationText,
  parseYouTubeSearchHtml,
  rankYouTubeCandidates,
  resolveMusicTrackMetadata,
} from './musicResolver.ts';
import { evaluateSkipVotes, parseMusicUrl } from '../src/utils/roomMusicLogic.ts';
import { getNotriVoteWeight } from '../src/utils/notriLogic.ts';
import { AccountDatabase } from './accountDatabase.ts';

test('musicResolver: parses Spotify embed __NEXT_DATA__ for both track and playlist', () => {
  const trackHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              name: 'Nơi Này Có Anh',
              artists: [{ name: 'Sơn Tùng M-TP' }],
              duration: 260000,
            },
          },
        },
      },
    },
  })}</script></body></html>`;

  const parsed = parseSpotifyEmbedHtml(trackHtml);
  assert.deepEqual(parsed, {
    title: 'Nơi Này Có Anh',
    artist: 'Sơn Tùng M-TP',
    durationMs: 260000,
  });

  const playlistHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              name: 'Chill Mix',
              trackList: [
                { title: 'Idol', subtitle: 'YOASOBI', duration: 213000 },
                { title: 'Racing Into The Night', subtitle: 'YOASOBI', duration: 261000 },
              ],
            },
          },
        },
      },
    },
  })}</script></body></html>`;

  const parsedPl = parseSpotifyEmbedHtml(playlistHtml);
  assert.deepEqual(parsedPl, {
    title: 'Idol',
    artist: 'YOASOBI',
    durationMs: 213000,
  });
});

test('musicResolver: parses YouTube search HTML and ranks exact full audio above slowed/shorts/1-hour loops', () => {
  assert.equal(parseYouTubeDurationText('3:34'), 214);
  assert.equal(parseYouTubeDurationText('1:02:15'), 3735);
  assert.equal(parseYouTubeDurationText('LIVE'), null);

  const ytHtml = `<html><script>var ytInitialData = ${JSON.stringify({
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'aaaaaaaaaaa',
                        title: { runs: [{ text: 'Never Gonna Give You Up (Slowed + Reverb)' }] },
                        lengthText: { simpleText: '4:30' },
                        ownerText: { runs: [{ text: 'Slowed Vibes' }] },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'bbbbbbbbbbb',
                        title: { runs: [{ text: 'Never Gonna Give You Up 1 Hour Loop' }] },
                        lengthText: { simpleText: '1:00:00' },
                        ownerText: { runs: [{ text: 'Loop Channel' }] },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'dQw4w9WgXcQ',
                        title: { runs: [{ text: 'Rick Astley - Never Gonna Give You Up (Official Audio)' }] },
                        lengthText: { simpleText: '3:34' },
                        ownerText: { runs: [{ text: 'Rick Astley' }] },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'ccccccccccc',
                        title: { runs: [{ text: 'Rick Astley - Never Gonna Give You Up Lyrics' }] },
                        lengthText: { simpleText: '3:33' },
                        ownerText: { runs: [{ text: 'Lyrics Hub' }] },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  })};</script></html>`;

  const parsed = parseYouTubeSearchHtml(ytHtml);
  assert.equal(parsed.length, 4);

  const ranked = rankYouTubeCandidates(parsed, {
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
    durationMs: 213560,
  });

  // 1-hour loop rejected (>1800s); official audio wins #1, lyrics backup is #2, slowed is ranked last
  assert.equal(ranked[0]?.videoId, 'dQw4w9WgXcQ');
  assert.equal(ranked[1]?.videoId, 'ccccccccccc');
  assert.ok(!ranked.some((c) => c.videoId === 'bbbbbbbbbbb'));
});

test('musicResolver live: resolves a real Spotify track URL to full YouTube playback IDs', { timeout: 15000 }, async () => {
  const resolved = await resolveMusicTrackMetadata({
    platform: 'spotify',
    sourceId: '4cOdK2wGLETKBW3PvgPWqT',
    spotifyKind: 'track',
    canonicalUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    fallbackTitle: 'Spotify Track',
  });

  assert.ok(resolved.title.toLowerCase().includes('never gonna give you up'));
  assert.ok(resolved.artist?.toLowerCase().includes('rick astley'));
  assert.ok(resolved.playbackYoutubeId && /^[A-Za-z0-9_-]{11}$/.test(resolved.playbackYoutubeId));
  assert.ok(Array.isArray(resolved.fallbackYoutubeIds) && resolved.fallbackYoutubeIds.length >= 1);
});

test('musicResolver live playlist: extracts 50 tracks from Spotify playlist, groups as 1 queue slot, supports skip-track vs skip-playlist & random mode', { timeout: 30000 }, async () => {
  // 1. Live Spotify playlist fetch
  const playlist = await fetchSpotifyPlaylist('playlist', '37i9dQZF1E4qOCdZnfD4uz');
  assert.ok(playlist, 'Must fetch Spotify playlist metadata');
  assert.ok(playlist.tracks.length >= 20, `Expected full playlist tracks, got ${playlist.tracks.length}`);
  assert.ok(playlist.tracks[0].title.length > 0);
  assert.ok(playlist.tracks[0].artist.length > 0);

  // Also test pure parseSpotifyEmbedPlaylistHtml
  const parsedMock = parseSpotifyEmbedPlaylistHtml(
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                name: 'My Mix',
                trackList: [
                  { uri: 'spotify:track:72DoSwhL22gngThjKqzoYr', title: 'Song 1', subtitle: 'Artist A', duration: 200000 },
                  { uri: 'spotify:track:26v0upjU1cQhyN8U8QbDLd', title: 'Song 2', subtitle: 'Artist B', duration: 190000 },
                ],
              },
            },
          },
        },
      },
    })}</script>`
  );
  assert.equal(parsedMock?.playlistName, 'My Mix');
  assert.equal(parsedMock?.tracks.length, 2);

  // 2. Live Server: 50-track playlist occupies 1 slot, skip 1 song advances 1/50 -> 2/50, skip playlist skips entire playlist!
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const port = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-pl-live-'));
  const dbPath = path.join(tmpDir, 'pl.db');
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const sockets: Socket[] = [];
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 12000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Playlist server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Playlist server exited early: ${code}`));
      });
    });

    const s1 = ioClient(baseUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(s1);
    await waitEvent(s1, 'connect');
    const joinP = waitEvent(s1, 'room:state');
    // 'Min' has NOTRI access to add room music
    s1.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Min', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await joinP;

    // Add 50-track Spotify playlist in 'order' mode -> plays immediately
    const add1 = await new Promise<{ ok: boolean; track?: any; error?: string }>((resolve) =>
      s1.emit(
        'music:add',
        { url: 'https://open.spotify.com/playlist/37i9dQZF1E4qOCdZnfD4uz', playMode: 'order' },
        resolve
      )
    );
    assert.equal(add1.ok, true, add1.error);
    assert.equal(add1.track.isPlaylist, true);
    assert.equal(add1.track.playlistPlayMode, 'order');
    assert.ok(add1.track.playlistTrackCount >= 20);
    assert.equal(add1.track.playlistCurrentNumber, 1);
    assert.ok(add1.track.playbackYoutubeId, '1st song of active playlist must resolve to YouTube full stream');

    // Queue a 2nd playlist in 'random' mode -> occupies ONLY 1 slot in queue (not 50!)
    const stateAfterQueueP = waitEvent<{ currentTrack: any; queue: any[]; playlistSkipVote: any }>(
      s1,
      'music:state'
    );
    const add2 = await new Promise<{ ok: boolean; track?: any; error?: string }>((resolve) =>
      s1.emit(
        'music:add',
        { url: 'https://open.spotify.com/playlist/37i9dQZF1E4qOCdZnfD4uz', playMode: 'random' },
        resolve
      )
    );
    assert.equal(add2.ok, true, add2.error);
    const stateAfterQueue = await stateAfterQueueP;
    assert.equal(stateAfterQueue.queue.length, 1, '50-track playlist must occupy only 1 queue slot');
    assert.equal(stateAfterQueue.queue[0].playlistPlayMode, 'random');
    assert.ok(stateAfterQueue.playlistSkipVote, 'Active playlist must expose playlistSkipVote');

    // Skip 1 song inside playlist #1 -> advances from song 1 to song 2 inside the SAME playlist!
    const stateAfterSongSkipP = waitEvent<{ currentTrack: any; queue: any[] }>(s1, 'music:state');
    const skipSong = await new Promise<{ ok: boolean; skipped?: boolean }>((resolve) =>
      s1.emit('music:vote-skip', { trackId: add1.track.id, scope: 'track' }, resolve)
    );
    assert.equal(skipSong.ok, true);
    assert.equal(skipSong.skipped, true);
    const stateAfterSongSkip = await stateAfterSongSkipP;
    assert.equal(stateAfterSongSkip.currentTrack.id, add1.track.id, 'Skip 1 song must stay in same playlist');
    assert.equal(stateAfterSongSkip.currentTrack.playlistCurrentNumber, 2);
    assert.notEqual(stateAfterSongSkip.currentTrack.activeSongId, add1.track.activeSongId);
    assert.ok(stateAfterSongSkip.currentTrack.playbackYoutubeId);
    assert.equal(stateAfterSongSkip.queue.length, 1);

    // Skip ENTIRE playlist #1 -> immediately advances to queued playlist #2 (random mode)!
    const stateAfterPlSkipP = waitEvent<{ currentTrack: any; queue: any[] }>(s1, 'music:state');
    const skipPl = await new Promise<{ ok: boolean; skipped?: boolean }>((resolve) =>
      s1.emit('music:vote-skip', { trackId: add1.track.id, scope: 'playlist' }, resolve)
    );
    assert.equal(skipPl.ok, true);
    assert.equal(skipPl.skipped, true);
    const stateAfterPlSkip = await stateAfterPlSkipP;
    assert.equal(stateAfterPlSkip.currentTrack.id, add2.track.id, 'Skip playlist must jump to next queue slot');
    assert.equal(stateAfterPlSkip.currentTrack.playlistPlayMode, 'random');
    assert.equal(stateAfterPlSkip.currentTrack.playlistCurrentNumber, 1);
    assert.ok(stateAfterPlSkip.currentTrack.playbackYoutubeId);
    assert.equal(stateAfterPlSkip.queue.length, 0);
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('NOTRI 2x vote weight: evaluateSkipVotes counts NOTRI voters as 2 votes', () => {
  assert.equal(getNotriVoteWeight('Min'), 1, 'Display names never grant paid membership');
  assert.equal(getNotriVoteWeight('GuestUser', { isNotri: true }), 2);
  assert.equal(getNotriVoteWeight('GuestUser', { isNotriPro: true }), 3);
  assert.equal(getNotriVoteWeight('RegularUser'), 1);

  const weights = new Map<string, number>([
    ['u_notri', 2],
    ['u_reg1', 1],
    ['u_reg2', 1],
  ]);

  // 3-member room requires 3 votes (>70%): 1 NOTRI = 2/3, + 1 regular = 3/3
  const afterNotri = evaluateSkipVotes('trk_1', ['u_notri'], 3, 'active', weights);
  assert.equal(afterNotri.voterIds.length, 1);
  assert.equal(afterNotri.voteCount, 2);
  assert.equal(afterNotri.requiredVotes, 3);
  assert.ok(afterNotri.ratio > 0.65 && afterNotri.ratio < 0.7);

  const afterNotriPlusReg = evaluateSkipVotes('trk_1', ['u_notri', 'u_reg1'], 3, 'active', weights);
  assert.equal(afterNotriPlusReg.voterIds.length, 2);
  assert.equal(afterNotriPlusReg.voteCount, 3);
  assert.equal(afterNotriPlusReg.ratio, 1);
});

test('Playlist auto-advance (track-ended + server timer) & live NOTRI 2x vote weight across music, image, and stroke-group votes', { timeout: 35000 }, async () => {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const port = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-pl-auto-'));
  const dbPath = path.join(tmpDir, 'auto.db');
  const authSecret = randomBytes(32).toString('hex');
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      APP_AUTH_SECRET: authSecret,
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
      ANVA_MUSIC_MIN_END_MS: '0',
      ANVA_MUSIC_AUTO_ADVANCE_OVERRIDE_MS: '1800',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const sockets: Socket[] = [];
  let accountDb: AccountDatabase | null = null;
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 12000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  const joinUser = async (name: string, token?: string) => {
    const sock = ioClient(baseUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(sock);
    await waitEvent(sock, 'connect');
    if (token) {
      const authResult = await new Promise<{ ok: boolean }>(resolve => sock.emit('auth:sync', { token }, resolve));
      assert.equal(authResult.ok, true);
    }
    const stateP = waitEvent(sock, 'room:state');
    sock.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name, role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await stateP;
    return sock;
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Auto-advance server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Auto-advance server exited early: ${code}`));
      });
    });

    accountDb = new AccountDatabase({ dbPath, tokenPepper: authSecret });
    const paidMin = accountDb.registerUser({
      username: 'min',
      email: 'min@walktest.example',
      password: 'LongPassword!123',
      displayName: 'Min',
    });
    accountDb.grantNotriSubscription(paidMin.user.id, 30, 'notri');

    // Min has explicit account membership. The display name by itself grants no access.
    const sNotri = await joinUser('Min', paidMin.token);
    const sBob = await joinUser('Bob');
    const sCharlie = await joinUser('Charlie');
    await joinUser('Dave');

    // 1. Add Spotify playlist -> starts at song #1
    const addRes = await new Promise<{ ok: boolean; track?: any; error?: string }>((resolve) =>
      sNotri.emit(
        'music:add',
        { url: 'https://open.spotify.com/playlist/37i9dQZF1E4qOCdZnfD4uz', playMode: 'order' },
        resolve
      )
    );
    assert.equal(addRes.ok, true, addRes.error);
    assert.equal(addRes.track.playlistCurrentNumber, 1);

    // 2. Client emits music:track-ended -> playlist advances 1 -> 2
    const afterTrackEndedP = waitEvent<{ currentTrack: any }>(sNotri, 'music:state');
    sNotri.emit('music:track-ended', {
      trackId: addRes.track.id,
      activeSongId: addRes.track.activeSongId,
    });
    const afterTrackEnded = await afterTrackEndedP;
    assert.equal(afterTrackEnded.currentTrack.id, addRes.track.id);
    assert.equal(afterTrackEnded.currentTrack.playlistCurrentNumber, 2);

    // 3. Server-side fallback timer auto-advances 2 -> 3 WITHOUT any client emitting music:track-ended!
    const afterTimerAutoAdvance = await waitEvent<{ currentTrack: any }>(sNotri, 'music:state', 10000);
    assert.equal(afterTimerAutoAdvance.currentTrack.id, addRes.track.id);
    assert.equal(afterTimerAutoAdvance.currentTrack.playlistCurrentNumber, 3);

    // 4. A NOTRI vote counts as 2. One regular vote reaches the 3-vote threshold.
    const afterNotriSkipVoteP = waitEvent<{ skipVote: any; currentTrack: any }>(sNotri, 'music:state');
    const vote1 = await new Promise<{ ok: boolean; skipped?: boolean }>((resolve) =>
      sNotri.emit('music:vote-skip', { trackId: addRes.track.id, scope: 'track' }, resolve)
    );
    assert.equal(vote1.ok, true);
    assert.equal(vote1.skipped, false);
    const afterNotriSkipVote = await afterNotriSkipVoteP;
    assert.equal(afterNotriSkipVote.skipVote.voteCount, 2, 'A verified NOTRI membership counts as two votes');
    assert.equal(afterNotriSkipVote.skipVote.requiredVotes, 3);

    const vote2 = await new Promise<{ ok: boolean; skipped?: boolean }>((resolve) =>
      sBob.emit('music:vote-skip', { trackId: addRes.track.id, scope: 'track' }, resolve)
    );
    assert.equal(vote2.ok, true);
    assert.equal(vote2.skipped, true, 'NOTRI (2) plus regular (1) satisfies the three-vote threshold');

    // 5. Live NOTRI 2x Vote Delete on Stroke Group in 4-member room (>70% = >2.8 -> 3 votes):
    //    Bob draws a stroke -> Min votes (2/4 = 50%) -> Charlie votes (3/4 = 75% > 70% starts countdown!)
    const strokeAckP = waitEvent(sNotri, 'stroke:add');
    sBob.emit('stroke:add', {
      id: 'st_notri_vote_1',
      authorId: 'ignored',
      tool: 'pen',
      color: '#111827',
      baseWidth: 4,
      opacity: 1,
      groupId: 'grp_notri_vote_1',
      isPenInput: false,
      points: [
        { x: 2400, y: 2400, pressure: 0.5, timestamp: Date.now() },
        { x: 2460, y: 2440, pressure: 0.5, timestamp: Date.now() + 10 },
      ],
    });
    await strokeAckP;

    const sgVote1 = await new Promise<{ ok: boolean; state?: any }>((resolve) =>
      sNotri.emit('stroke-group:vote-delete', { groupId: 'grp_notri_vote_1' }, resolve)
    );
    assert.equal(sgVote1.ok, true);
    assert.equal(sgVote1.state.deleteVoteCount, 2);
    assert.equal(sgVote1.state.deleteVoteRatio, 0.5);
    assert.equal(sgVote1.state.deleteCountdownEndsAt, null);

    const sgVote2 = await new Promise<{ ok: boolean; state?: any }>((resolve) =>
      sCharlie.emit('stroke-group:vote-delete', { groupId: 'grp_notri_vote_1' }, resolve)
    );
    assert.equal(sgVote2.ok, true);
    assert.equal(sgVote2.state.deleteVoteCount, 3);
    assert.equal(sgVote2.state.deleteVoteRatio, 0.75);
    assert.ok(
      sgVote2.state.deleteCountdownEndsAt !== null,
      'NOTRI (2) + Regular (1) = 3/4 (75% > 70%) must start stroke-group delete countdown'
    );
  } finally {
    for (const s of sockets) s.disconnect();
    accountDb?.close();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SoundCloud parser & hydration: validates tracks, sets, shortlinks, and Go+ preview detection', () => {
  const track = parseMusicUrl('https://soundcloud.com/forss/flickermood?si=abc123');
  assert.equal(track.ok, true);
  if (track.ok) {
    assert.equal(track.platform, 'soundcloud');
    assert.equal(track.soundcloudKind, 'track');
    assert.equal(track.canonicalUrl, 'https://soundcloud.com/forss/flickermood');
  }

  const mobile = parseMusicUrl('https://m.soundcloud.com/forss/flickermood/s-Secret99');
  assert.equal(mobile.ok, true);
  if (mobile.ok) {
    assert.equal(mobile.soundcloudKind, 'track');
    assert.equal(mobile.canonicalUrl, 'https://soundcloud.com/forss/flickermood/s-Secret99');
  }

  const setUrl = parseMusicUrl('https://soundcloud.com/forss/sets/soulhack');
  assert.equal(setUrl.ok, true);
  if (setUrl.ok) {
    assert.equal(setUrl.platform, 'soundcloud');
    assert.equal(setUrl.soundcloudKind, 'playlist');
    assert.equal(setUrl.canonicalUrl, 'https://soundcloud.com/forss/sets/soulhack');
  }

  const shortUrl = parseMusicUrl('https://on.soundcloud.com/AbCdEf123');
  assert.equal(shortUrl.ok, true);
  if (shortUrl.ok) {
    assert.equal(shortUrl.platform, 'soundcloud');
    assert.equal(shortUrl.soundcloudKind, 'shortlink');
  }

  // Reject profile / discovery / reserved pages
  assert.equal(parseMusicUrl('https://soundcloud.com/forss').ok, false);
  assert.equal(parseMusicUrl('https://soundcloud.com/discover/sets/charts-top').ok, false);
  assert.equal(parseMusicUrl('https://soundcloud.com/forss/likes').ok, false);

  // Hydration parsing: normal track vs Go+ SNIP preview track
  const allowHtml = `<script>window.__sc_hydration = ${JSON.stringify([
    {
      hydratable: 'sound',
      data: {
        id: 101,
        title: 'Underground Remix',
        user: { username: 'DJ Anva' },
        duration: 195000,
        full_duration: 195000,
        policy: 'ALLOW',
        permalink_url: 'https://soundcloud.com/djanva/underground-remix',
      },
    },
  ])};</script>`;
  const parsedAllow = parseSoundCloudHydrationHtml(allowHtml);
  assert.equal(parsedAllow?.kind, 'track');
  assert.equal(parsedAllow?.track?.isPreviewOnly, false);
  assert.equal(parsedAllow?.track?.title, 'Underground Remix');

  const snipHtml = `<script>window.__sc_hydration = ${JSON.stringify([
    {
      hydratable: 'sound',
      data: {
        id: 102,
        title: 'Go Plus Song',
        user: { username: 'Major Label' },
        duration: 30000,
        full_duration: 210000,
        policy: 'SNIP',
        permalink_url: 'https://soundcloud.com/label/go-plus-song',
      },
    },
  ])};</script>`;
  const parsedSnip = parseSoundCloudHydrationHtml(snipHtml);
  assert.equal(parsedSnip?.track?.isPreviewOnly, true);
  assert.equal(parsedSnip?.track?.durationMs, 210000);
});

test('SoundCloud live: resolves track & full hydrated playlist and plays/advances on live server', { timeout: 30000 }, async () => {
  // 1. Live track metadata
  const scTrack = await resolveMusicTrackMetadata({
    platform: 'soundcloud',
    sourceId: 'forss/flickermood',
    soundcloudKind: 'track',
    canonicalUrl: 'https://soundcloud.com/forss/flickermood',
    fallbackTitle: 'flickermood',
  });
  assert.ok(scTrack.title.toLowerCase().includes('flickermood'));
  assert.equal(scTrack.artist, 'Forss');
  assert.ok((scTrack.durationSec ?? 0) > 150);
  assert.equal(scTrack.playbackSoundCloudUrl, 'https://soundcloud.com/forss/flickermood');

  // 2. Live playlist hydration (must hydrate all 11 tracks including stubs beyond track #5)
  const scPlaylist = await fetchSoundCloudPlaylist('https://soundcloud.com/forss/sets/soulhack');
  assert.ok(scPlaylist, 'Must fetch SoundCloud playlist');
  assert.equal(scPlaylist.playlistName, 'Soulhack');
  assert.ok(scPlaylist.tracks.length >= 10, `Expected full playlist tracks, got ${scPlaylist.tracks.length}`);
  assert.ok(scPlaylist.tracks[8]?.title.length > 0, 'Stub track #9 must be hydrated with title');
  assert.ok(scPlaylist.tracks[8]?.soundcloudUrl?.startsWith('https://'));

  // 3. Live server integration: add SC single track + SC playlist (1 queue slot), advance inside SC playlist
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const pAddr = probe.address();
  assert.ok(pAddr && typeof pAddr !== 'string');
  const port = pAddr.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-sc-live-'));
  const dbPath = path.join(tmpDir, 'sc.db');
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DB_PATH: dbPath,
      ANVA_MAX_SOCKETS_PER_IP: '10',
      ANVA_MAX_JOINS_PER_WINDOW: '20',
      ANVA_MUSIC_MIN_END_MS: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const sockets: Socket[] = [];
  const waitEvent = <T = unknown>(sock: Socket, evt: string, ms = 12000) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${evt}`)), ms);
      sock.once(evt, (v: T) => {
        clearTimeout(timer);
        resolve(v);
      });
    });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('SoundCloud server startup timed out')), 12000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('server listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`SoundCloud server exited early: ${code}`));
      });
    });

    const s1 = ioClient(baseUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(s1);
    await waitEvent(s1, 'connect');
    const joinP = waitEvent(s1, 'room:state');
    s1.emit('room:join', {
      roomId: 'ANVA-PUBLIC',
      user: { name: 'Min', role: 'student', x: 2400, y: 2560, facing: 'right' },
    });
    await joinP;

    // Add SoundCloud single track
    const addSingle = await new Promise<{ ok: boolean; track?: any; error?: string }>((resolve) =>
      s1.emit('music:add', { url: 'https://soundcloud.com/forss/flickermood' }, resolve)
    );
    assert.equal(addSingle.ok, true, addSingle.error);
    assert.equal(addSingle.track.platform, 'soundcloud');
    assert.equal(addSingle.track.playbackSoundCloudUrl, 'https://soundcloud.com/forss/flickermood');

    // Queue SoundCloud playlist -> occupies 1 slot
    const addPl = await new Promise<{ ok: boolean; track?: any; error?: string }>((resolve) =>
      s1.emit(
        'music:add',
        { url: 'https://soundcloud.com/forss/sets/soulhack', playMode: 'order' },
        resolve
      )
    );
    assert.equal(addPl.ok, true, addPl.error);
    assert.equal(addPl.track.platform, 'soundcloud');
    assert.equal(addPl.track.isPlaylist, true);
    assert.ok(addPl.track.playlistTrackCount >= 10);

    // Finish single track -> advances to SoundCloud playlist song #1
    const afterSingleEndedP = waitEvent<{ currentTrack: any; queue: any[] }>(s1, 'music:state');
    s1.emit('music:track-ended', { trackId: addSingle.track.id });
    const afterSingleEnded = await afterSingleEndedP;
    assert.equal(afterSingleEnded.currentTrack.id, addPl.track.id);
    assert.equal(afterSingleEnded.currentTrack.playlistCurrentNumber, 1);
    assert.ok(afterSingleEnded.currentTrack.playbackSoundCloudUrl);
    assert.equal(afterSingleEnded.queue.length, 0);

    // Finish song #1 inside SoundCloud playlist -> advances to song #2 inside SAME playlist
    const afterPlSong1EndedP = waitEvent<{ currentTrack: any }>(s1, 'music:state');
    s1.emit('music:track-ended', {
      trackId: afterSingleEnded.currentTrack.id,
      activeSongId: afterSingleEnded.currentTrack.activeSongId,
    });
    const afterPlSong1Ended = await afterPlSong1EndedP;
    assert.equal(afterPlSong1Ended.currentTrack.id, addPl.track.id);
    assert.equal(afterPlSong1Ended.currentTrack.playlistCurrentNumber, 2);
    assert.ok(afterPlSong1Ended.currentTrack.playbackSoundCloudUrl);
    assert.notEqual(
      afterPlSong1Ended.currentTrack.playbackSoundCloudUrl,
      afterSingleEnded.currentTrack.playbackSoundCloudUrl
    );
  } finally {
    for (const s of sockets) s.disconnect();
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parseMusicUrl & parseSpotifyEmbedPlaylistHtml support Spotify Artist links (intl-vi/artist/...)', () => {
  const parsed = parseMusicUrl(
    'https://open.spotify.com/intl-vi/artist/0wxxGaOimpL4nk3lpC0WGy?si=abc'
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.platform, 'spotify');
    assert.equal(parsed.spotifyKind, 'artist');
    assert.equal(parsed.sourceId, '0wxxGaOimpL4nk3lpC0WGy');
    assert.equal(parsed.canonicalUrl, 'https://open.spotify.com/artist/0wxxGaOimpL4nk3lpC0WGy');
  }

  const fakeNextData = JSON.stringify({
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              type: 'artist',
              name: 'Superdou',
              title: 'Superdou',
              trackList: [
                {
                  uri: 'spotify:track:3NI0et0Frs0Bb0RDPGcaw1',
                  title: 'Track One',
                  subtitle: '',
                  duration: 149560,
                },
                {
                  uri: 'spotify:track:0izgfSO9ggf8h9ITmllFpW',
                  title: 'Track Two',
                  subtitle: 'Superdou, Friend',
                  duration: 197560,
                },
              ],
            },
          },
        },
      },
    },
  });
  const html = `<!doctype html><html><body><script id="__NEXT_DATA__" type="application/json">${fakeNextData}</script></body></html>`;
  const playlist = parseSpotifyEmbedPlaylistHtml(html);
  assert.ok(playlist);
  assert.equal(playlist.playlistName, 'Superdou');
  assert.equal(playlist.tracks.length, 2);
  assert.equal(playlist.tracks[0].title, 'Track One');
  assert.equal(playlist.tracks[0].artist, 'Superdou');
  assert.equal(playlist.tracks[1].artist, 'Superdou, Friend');
  assert.equal(playlist.tracks[0].spotifyTrackId, '3NI0et0Frs0Bb0RDPGcaw1');
});
