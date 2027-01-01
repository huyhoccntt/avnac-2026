import { assetUrl } from './assetUrl';

export type NetworkQualityGrade = 'excellent' | 'good' | 'fair' | 'poor' | 'offline';

export interface PingProbeSample {
  seq: number;
  ok: boolean;
  rttMs: number | null;
}

export interface PingStats {
  samples: PingProbeSample[];
  sent: number;
  received: number;
  avgMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  jitterMs: number | null;
  packetLossPct: number;
}

export interface DownloadSpeedResult {
  ok: boolean;
  mbps: number | null;
  bytes: number;
  durationMs: number;
  sourceLabel: string;
}

export interface BrowserNetworkMeta {
  online: boolean;
  effectiveType?: string;
  downlinkMbps?: number;
  rttMs?: number;
  saveData?: boolean;
}

export interface NetworkTestResult {
  id: string;
  testedAt: number;
  roomId: string;
  transport: 'supabase-realtime' | 'socket-io';
  socketConnected: boolean;
  ping: PingStats;
  supabaseRttMs: number | null;
  download: DownloadSpeedResult;
  browserNet: BrowserNetworkMeta;
  grade: NetworkQualityGrade;
}

export interface NetworkTestProgress {
  phase: 'ping' | 'supabase' | 'download' | 'done';
  percent: number;
  detailVi: string;
  detailEn: string;
  partialSamples: PingProbeSample[];
}

export function computePingStats(samples: PingProbeSample[]): PingStats {
  const sent = samples.length;
  const valid = samples
    .filter((s) => s.ok && typeof s.rttMs === 'number' && Number.isFinite(s.rttMs) && s.rttMs >= 0)
    .map((s) => s.rttMs as number);
  const received = valid.length;
  const packetLossPct = sent === 0 ? 100 : Math.round(((sent - received) / sent) * 100);

  if (received === 0) {
    return {
      samples,
      sent,
      received: 0,
      avgMs: null,
      minMs: null,
      maxMs: null,
      jitterMs: null,
      packetLossPct,
    };
  }

  const sum = valid.reduce((acc, v) => acc + v, 0);
  const avgMs = Math.round(sum / received);
  const minMs = Math.round(Math.min(...valid));
  const maxMs = Math.round(Math.max(...valid));

  let jitterMs = 0;
  if (valid.length >= 2) {
    let diffSum = 0;
    for (let i = 1; i < valid.length; i++) {
      diffSum += Math.abs(valid[i] - valid[i - 1]);
    }
    jitterMs = Math.round(diffSum / (valid.length - 1));
  }

  return {
    samples,
    sent,
    received,
    avgMs,
    minMs,
    maxMs,
    jitterMs,
    packetLossPct,
  };
}

export function computeDownloadMbps(bytes: number, durationMs: number): number | null {
  if (!Number.isFinite(bytes) || !Number.isFinite(durationMs) || bytes <= 0 || durationMs <= 0) {
    return null;
  }
  const bits = bytes * 8;
  const seconds = durationMs / 1000;
  const mbps = bits / seconds / 1_000_000;
  return Math.round(mbps * 10) / 10;
}

export function evaluateNetworkQuality(params: {
  online: boolean;
  avgMs: number | null;
  jitterMs: number | null;
  packetLossPct: number;
}): NetworkQualityGrade {
  if (!params.online || params.avgMs === null || params.packetLossPct >= 50) {
    return 'offline';
  }
  const jitter = params.jitterMs ?? 0;
  if (params.avgMs < 65 && jitter < 20 && params.packetLossPct === 0) {
    return 'excellent';
  }
  if (params.avgMs < 135 && jitter < 40 && params.packetLossPct <= 5) {
    return 'good';
  }
  if (params.avgMs < 260 && params.packetLossPct <= 20) {
    return 'fair';
  }
  return 'poor';
}

export function formatNetworkReport(result: NetworkTestResult, lang: 'vi' | 'en' = 'vi'): string {
  const gradeLabel: Record<NetworkQualityGrade, [string, string]> = {
    excellent: ['Rất mượt', 'Excellent'],
    good: ['Ổn định', 'Good'],
    fair: ['Hơi lag', 'Fair'],
    poor: ['Mạng yếu', 'Poor'],
    offline: ['Mất kết nối', 'Offline'],
  };
  const label = lang === 'vi' ? gradeLabel[result.grade][0] : gradeLabel[result.grade][1];
  const pingText =
    result.ping.avgMs !== null
      ? `${result.ping.avgMs}ms (Min ${result.ping.minMs}ms / Max ${result.ping.maxMs}ms)`
      : 'N/A';
  const jitterText = result.ping.jitterMs !== null ? `${result.ping.jitterMs}ms` : 'N/A';
  const dlText = result.download.mbps !== null ? `${result.download.mbps} Mbps` : 'N/A';
  const transportText =
    result.transport === 'supabase-realtime' ? 'Supabase Realtime' : 'Socket.IO Server';

  return [
    `ANCAV World Network Test [${result.roomId}]`,
    `Status: ${label} · Transport: ${transportText}`,
    `Ping: ${pingText} · Jitter: ${jitterText} · Loss: ${result.ping.packetLossPct}%`,
    `Download: ${dlText}${result.supabaseRttMs !== null ? ` · Cloud RTT: ${result.supabaseRttMs}ms` : ''}`,
  ].join('\n');
}

export function readBrowserNetworkInfo(): BrowserNetworkMeta {
  if (typeof navigator === 'undefined') {
    return { online: true };
  }
  const nav = navigator as Navigator & {
    connection?: {
      effectiveType?: string;
      downlink?: number;
      rtt?: number;
      saveData?: boolean;
    };
  };
  const conn = nav.connection;
  return {
    online: navigator.onLine !== false,
    effectiveType: typeof conn?.effectiveType === 'string' ? conn.effectiveType : undefined,
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : undefined,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : undefined,
    saveData: typeof conn?.saveData === 'boolean' ? conn.saveData : undefined,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeHttpLatency(url: string, timeoutMs = 4000): Promise<number | null> {
  const sep = url.includes('?') ? '&' : '?';
  const probeUrl = `${url}${sep}_netping=${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const start = performance.now();
  try {
    const res = await fetchWithTimeout(
      probeUrl,
      { method: 'HEAD', cache: 'no-store' },
      timeoutMs
    );
    if (!res.ok && res.status >= 500) return null;
    return Math.max(1, Math.round(performance.now() - start));
  } catch {
    return null;
  }
}

export async function probeSocketPing(
  emitPing: ((cb: (ok: boolean) => void) => void) | null,
  fallbackUrl: string,
  timeoutMs = 3500
): Promise<number | null> {
  if (emitPing) {
    const viaSocket = await new Promise<number | null>((resolve) => {
      const start = performance.now();
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, timeoutMs);
      try {
        emitPing((ok) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(ok ? Math.max(1, Math.round(performance.now() - start)) : null);
        });
      } catch {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      }
    });
    if (viaSocket !== null) return viaSocket;
  }
  return probeHttpLatency(fallbackUrl, timeoutMs);
}

export async function measureDownloadSpeed(timeoutMs = 6000): Promise<DownloadSpeedResult> {
  // Use a real static asset from the app (~540KB WebP) with cache-busting for CORS-free same-origin speed check.
  const candidates = [
    { path: assetUrl('/sprites/shizuku_walk_2x.webp'), label: 'App CDN Asset (540 KB)' },
    { path: assetUrl('/sprites/shizuku_walk.webp'), label: 'App CDN Asset (204 KB)' },
    { path: assetUrl('/npcs/npc-huy-hoshino.webp'), label: 'App CDN Asset (46 KB)' },
  ];

  for (const candidate of candidates) {
    const sep = candidate.path.includes('?') ? '&' : '?';
    const url = `${candidate.path}${sep}_dltest=${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const start = performance.now();
    try {
      const res = await fetchWithTimeout(url, { method: 'GET', cache: 'no-store' }, timeoutMs);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const durationMs = Math.max(1, performance.now() - start);
      const bytes = buf.byteLength;
      if (bytes <= 0) continue;
      return {
        ok: true,
        mbps: computeDownloadMbps(bytes, durationMs),
        bytes,
        durationMs: Math.round(durationMs),
        sourceLabel: candidate.label,
      };
    } catch {
      // Try next fallback asset
    }
  }

  return {
    ok: false,
    mbps: null,
    bytes: 0,
    durationMs: 0,
    sourceLabel: 'Unavailable',
  };
}

export async function runFullNetworkTest(options: {
  roomId: string;
  transport: 'supabase-realtime' | 'socket-io';
  socketConnected: boolean;
  emitSocketPing: ((cb: (ok: boolean) => void) => void) | null;
  supabaseUrl?: string;
  probeCount?: number;
  onProgress?: (progress: NetworkTestProgress) => void;
}): Promise<NetworkTestResult> {
  const probeCount = Math.max(3, Math.min(10, options.probeCount ?? 6));
  const fallbackProbeUrl = assetUrl('/anva-logo.svg');
  const samples: PingProbeSample[] = [];

  for (let i = 0; i < probeCount; i++) {
    options.onProgress?.({
      phase: 'ping',
      percent: Math.round(((i + 0.3) / (probeCount + 2)) * 100),
      detailVi: `Đang đo độ trễ (Ping ${i + 1}/${probeCount})...`,
      detailEn: `Measuring latency (Ping ${i + 1}/${probeCount})...`,
      partialSamples: [...samples],
    });
    const rttMs = await probeSocketPing(options.emitSocketPing, fallbackProbeUrl, 3500);
    samples.push({ seq: i + 1, ok: rttMs !== null, rttMs });
    options.onProgress?.({
      phase: 'ping',
      percent: Math.round(((i + 1) / (probeCount + 2)) * 100),
      detailVi: `Đã nhận gói ${i + 1}/${probeCount}${rttMs !== null ? ` (${rttMs}ms)` : ' (timeout)'}`,
      detailEn: `Probe ${i + 1}/${probeCount}${rttMs !== null ? ` (${rttMs}ms)` : ' (timeout)'}`,
      partialSamples: [...samples],
    });
    if (i < probeCount - 1) {
      await new Promise((r) => window.setTimeout(r, 140));
    }
  }

  let supabaseRttMs: number | null = null;
  if (options.supabaseUrl) {
    options.onProgress?.({
      phase: 'supabase',
      percent: Math.round(((probeCount + 0.5) / (probeCount + 2)) * 100),
      detailVi: 'Đang kiểm tra kết nối máy chủ Supabase Cloud...',
      detailEn: 'Checking Supabase Cloud connectivity...',
      partialSamples: [...samples],
    });
    const start = performance.now();
    try {
      await fetchWithTimeout(
        `${options.supabaseUrl.replace(/\/$/, '')}/auth/v1/health?_t=${Date.now()}`,
        { method: 'GET', mode: 'no-cors', cache: 'no-store' },
        3500
      );
      supabaseRttMs = Math.max(1, Math.round(performance.now() - start));
    } catch {
      supabaseRttMs = null;
    }
  }

  options.onProgress?.({
    phase: 'download',
    percent: Math.round(((probeCount + 1.2) / (probeCount + 2)) * 100),
    detailVi: 'Đang đo tốc độ tải dữ liệu (Download)...',
    detailEn: 'Measuring download throughput...',
    partialSamples: [...samples],
  });
  const download = await measureDownloadSpeed(6000);

  const ping = computePingStats(samples);
  const browserNet = readBrowserNetworkInfo();
  const grade = evaluateNetworkQuality({
    online: browserNet.online,
    avgMs: ping.avgMs,
    jitterMs: ping.jitterMs,
    packetLossPct: ping.packetLossPct,
  });

  const result: NetworkTestResult = {
    id: `net_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    testedAt: Date.now(),
    roomId: options.roomId,
    transport: options.transport,
    socketConnected: options.socketConnected,
    ping,
    supabaseRttMs,
    download,
    browserNet,
    grade,
  };

  options.onProgress?.({
    phase: 'done',
    percent: 100,
    detailVi: 'Hoàn tất kiểm tra mạng!',
    detailEn: 'Network test complete!',
    partialSamples: [...samples],
  });

  return result;
}
