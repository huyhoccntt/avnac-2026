export const BROWSER_DEVICE_ID_KEY = 'anva_browser_device_id_v1';
export const ACTIVE_TAB_CHANNEL = 'anva_world_active_tab_v1';
export const ACTIVE_TAB_LEASE_KEY = 'anva_world_active_tab_lease_v1';

const VALID_DEVICE_ID_RE = /^dev_[a-z0-9_-]{10,48}$/;

let fallbackMemoryDeviceId: string | null = null;

function generateDeviceId(): string {
  const timePart = Date.now().toString(36);
  let randPart = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(9);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      randPart += b.toString(36).padStart(2, '0');
    }
  } else {
    randPart =
      Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  }
  return `dev_${timePart}_${randPart}`.slice(0, 48);
}

export function getOrCreateBrowserDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(BROWSER_DEVICE_ID_KEY);
      if (existing && VALID_DEVICE_ID_RE.test(existing)) {
        return existing;
      }
      const created = generateDeviceId();
      window.localStorage.setItem(BROWSER_DEVICE_ID_KEY, created);
      return created;
    }
  } catch {
    // Ignore storage quota / private browsing errors and use in-memory fallback
  }
  if (!fallbackMemoryDeviceId) {
    fallbackMemoryDeviceId = generateDeviceId();
  }
  return fallbackMemoryDeviceId;
}

export function createTabInstanceId(): string {
  return `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

interface TabTakeoverPayload {
  type?: string;
  tabId?: string;
  deviceId?: string;
  ts?: number;
}

export function claimActiveWorldTab(
  tabId: string,
  deviceId: string,
  onSuperseded: () => void
): { dispose: () => void } {
  let disposed = false;
  let superseded = false;

  const handleMessage = (raw: unknown) => {
    if (disposed || superseded) return;
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as TabTakeoverPayload;
    if (msg.deviceId !== deviceId) return;
    if (!msg.tabId || msg.tabId === tabId) return;
    superseded = true;
    onSuperseded();
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(ACTIVE_TAB_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        handleMessage(event.data);
      };
      channel.postMessage({ type: 'takeover', tabId, deviceId, ts: Date.now() });
    } catch {
      channel = null;
    }
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== ACTIVE_TAB_LEASE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as TabTakeoverPayload;
      handleMessage(parsed);
    } catch {
      // Ignore malformed storage payload
    }
  };

  const hasWindow = typeof window !== 'undefined';
  if (hasWindow && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', handleStorage);
  }
  try {
    if (hasWindow && window.localStorage) {
      window.localStorage.setItem(
        ACTIVE_TAB_LEASE_KEY,
        JSON.stringify({ type: 'takeover', tabId, deviceId, ts: Date.now() })
      );
    }
  } catch {
    // Ignore storage errors
  }

  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore
        }
        channel = null;
      }
      if (hasWindow && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', handleStorage);
      }
    },
  };
}
