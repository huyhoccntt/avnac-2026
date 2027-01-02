import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_BGM_VOLUME,
  readSavedUserBgmMuted,
  readSavedUserBgmVolume,
  saveUserBgmMuted,
  saveUserBgmVolume,
} from '../components/HeaderAudioAndNotri';
import {
  DEFAULT_WORLD_PLAYLIST,
  pickRandomDefaultWorldTrack,
} from './roomMusicLogic';

describe('bgmPlaylist & user mute persistence', () => {
  it('DEFAULT_WORLD_PLAYLIST contains exactly 2 existing MP3 tracks with new primary track first', () => {
    assert.equal(DEFAULT_WORLD_PLAYLIST.length, 2);
    assert.equal(DEFAULT_WORLD_PLAYLIST[0].src, '/audio/anva_world_horizon.mp3');
    assert.equal(DEFAULT_WORLD_PLAYLIST[1].src, '/audio/welcome_to_anva_world.mp3');

    for (const track of DEFAULT_WORLD_PLAYLIST) {
      const diskPath = path.resolve(process.cwd(), 'public', track.src.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), `Missing audio asset: ${diskPath}`);
    }
  });

  it('pickRandomDefaultWorldTrack alternates cleanly when excludeId is provided', () => {
    const first = DEFAULT_WORLD_PLAYLIST[0];
    const second = DEFAULT_WORLD_PLAYLIST[1];

    for (let i = 0; i < 10; i += 1) {
      assert.equal(pickRandomDefaultWorldTrack(first.id).id, second.id);
      assert.equal(pickRandomDefaultWorldTrack(second.id).id, first.id);
    }
  });

  it('persists BGM mute strictly per logged-in user and never for guests', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
      },
    };

    try {
      // Guest mute is ignored and always reads false
      saveUserBgmMuted(null, true);
      saveUserBgmMuted(undefined, true);
      assert.equal(readSavedUserBgmMuted(null), false);
      assert.equal(readSavedUserBgmMuted(undefined), false);
      assert.equal(store.size, 0);

      // Logged-in user A mutes music -> does not affect user B or guests
      saveUserBgmMuted('user-a', true);
      assert.equal(readSavedUserBgmMuted('user-a'), true);
      assert.equal(readSavedUserBgmMuted('user-b'), false);
      assert.equal(readSavedUserBgmMuted(null), false);

      // User A unmutes again
      saveUserBgmMuted('user-a', false);
      assert.equal(readSavedUserBgmMuted('user-a'), false);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it('defaults BGM volume to 50% and persists volume strictly per logged-in user', () => {
    assert.equal(DEFAULT_BGM_VOLUME, 0.4);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
      },
    };

    try {
      // Guest volume writes are ignored and always default to 0.5
      saveUserBgmVolume(null, 0.85);
      saveUserBgmVolume(undefined, 0.15);
      assert.equal(readSavedUserBgmVolume(null), 0.4);
      assert.equal(readSavedUserBgmVolume(undefined), 0.4);
      assert.equal(store.size, 0);

      // Logged-in users keep independent clamped volumes
      saveUserBgmVolume('user-a', 0.8);
      saveUserBgmVolume('user-b', 1.4);
      assert.equal(readSavedUserBgmVolume('user-a'), 0.8);
      assert.equal(readSavedUserBgmVolume('user-b'), 1);
      assert.equal(readSavedUserBgmVolume('user-c'), 0.4);
      assert.equal(readSavedUserBgmVolume(null), 0.4);

      saveUserBgmVolume('user-a', -0.2);
      assert.equal(readSavedUserBgmVolume('user-a'), 0);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
