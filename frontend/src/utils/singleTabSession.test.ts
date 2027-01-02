import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACTIVE_TAB_LEASE_KEY,
  BROWSER_DEVICE_ID_KEY,
  claimActiveWorldTab,
  createTabInstanceId,
  getOrCreateBrowserDeviceId,
} from './singleTabSession';

describe('singleTabSession', () => {
  it('reuses a single browser deviceId across calls via localStorage', () => {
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
      const id1 = getOrCreateBrowserDeviceId();
      const id2 = getOrCreateBrowserDeviceId();
      assert.match(id1, /^dev_[a-z0-9_-]{10,48}$/);
      assert.equal(id1, id2);
      assert.equal(store.get(BROWSER_DEVICE_ID_KEY), id1);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });

  it('claimActiveWorldTab supersedes only matching deviceId from a different tabId', () => {
    const store = new Map<string, string>();
    const listeners = new Map<string, Set<(event: StorageEvent) => void>>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevBroadcast = (globalThis as Record<string, unknown>).BroadcastChannel;

    (globalThis as Record<string, unknown>).BroadcastChannel = undefined;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, String(v));
        },
      },
      addEventListener: (name: string, fn: (event: StorageEvent) => void) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(fn);
      },
      removeEventListener: (name: string, fn: (event: StorageEvent) => void) => {
        listeners.get(name)?.delete(fn);
      },
    };

    const emitStorage = (key: string, newValue: string) => {
      const evt = { key, newValue } as StorageEvent;
      for (const fn of listeners.get('storage') ?? []) {
        fn(evt);
      }
    };

    try {
      const deviceA = 'dev_browseraaa_123456';
      const tab1 = createTabInstanceId();
      const tab2 = createTabInstanceId();
      assert.notEqual(tab1, tab2);

      let supersededCount = 0;
      const claim = claimActiveWorldTab(tab1, deviceA, () => {
        supersededCount += 1;
      });

      // Ignore own tabId
      emitStorage(
        ACTIVE_TAB_LEASE_KEY,
        JSON.stringify({ type: 'takeover', tabId: tab1, deviceId: deviceA, ts: Date.now() })
      );
      assert.equal(supersededCount, 0);

      // Ignore different deviceId
      emitStorage(
        ACTIVE_TAB_LEASE_KEY,
        JSON.stringify({ type: 'takeover', tabId: tab2, deviceId: 'dev_browserbbb_999999', ts: Date.now() })
      );
      assert.equal(supersededCount, 0);

      // Trigger once on different tabId + same deviceId
      emitStorage(
        ACTIVE_TAB_LEASE_KEY,
        JSON.stringify({ type: 'takeover', tabId: tab2, deviceId: deviceA, ts: Date.now() })
      );
      emitStorage(
        ACTIVE_TAB_LEASE_KEY,
        JSON.stringify({ type: 'takeover', tabId: `${tab2}_extra`, deviceId: deviceA, ts: Date.now() })
      );
      assert.equal(supersededCount, 1);

      claim.dispose();
      assert.equal(listeners.get('storage')?.size ?? 0, 0);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevBroadcast === undefined) {
        delete (globalThis as Record<string, unknown>).BroadcastChannel;
      } else {
        (globalThis as Record<string, unknown>).BroadcastChannel = prevBroadcast;
      }
    }
  });
});
