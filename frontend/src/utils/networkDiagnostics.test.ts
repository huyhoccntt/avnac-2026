import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDownloadMbps,
  computePingStats,
  evaluateNetworkQuality,
  formatNetworkReport,
  type NetworkTestResult,
} from './networkDiagnostics';

describe('computePingStats', () => {
  it('computes avg, min, max, jitter, and 0% loss for healthy samples', () => {
    const stats = computePingStats([
      { seq: 1, ok: true, rttMs: 30 },
      { seq: 2, ok: true, rttMs: 40 },
      { seq: 3, ok: true, rttMs: 36 },
      { seq: 4, ok: true, rttMs: 46 },
    ]);

    assert.equal(stats.sent, 4);
    assert.equal(stats.received, 4);
    assert.equal(stats.avgMs, 38);
    assert.equal(stats.minMs, 30);
    assert.equal(stats.maxMs, 46);
    // diffs: |40-30|=10, |36-40|=4, |46-36|=10 -> mean = 24/3 = 8
    assert.equal(stats.jitterMs, 8);
    assert.equal(stats.packetLossPct, 0);
  });

  it('returns 0ms jitter when only one valid sample is received', () => {
    const stats = computePingStats([{ seq: 1, ok: true, rttMs: 52 }]);
    assert.equal(stats.received, 1);
    assert.equal(stats.avgMs, 52);
    assert.equal(stats.minMs, 52);
    assert.equal(stats.maxMs, 52);
    assert.equal(stats.jitterMs, 0);
    assert.equal(stats.packetLossPct, 0);
  });

  it('calculates packet loss and skips invalid/failed probes', () => {
    const stats = computePingStats([
      { seq: 1, ok: true, rttMs: 50 },
      { seq: 2, ok: false, rttMs: null },
      { seq: 3, ok: true, rttMs: 70 },
      { seq: 4, ok: true, rttMs: Number.NaN },
      { seq: 5, ok: true, rttMs: 90 },
      { seq: 6, ok: false, rttMs: null },
    ]);

    assert.equal(stats.sent, 6);
    assert.equal(stats.received, 3);
    assert.equal(stats.avgMs, 70);
    assert.equal(stats.minMs, 50);
    assert.equal(stats.maxMs, 90);
    assert.equal(stats.jitterMs, 20);
    assert.equal(stats.packetLossPct, 50);
  });

  it('returns null latency metrics and 100% loss when all probes fail or array is empty', () => {
    const allFailed = computePingStats([
      { seq: 1, ok: false, rttMs: null },
      { seq: 2, ok: false, rttMs: null },
    ]);
    assert.equal(allFailed.received, 0);
    assert.equal(allFailed.avgMs, null);
    assert.equal(allFailed.minMs, null);
    assert.equal(allFailed.maxMs, null);
    assert.equal(allFailed.jitterMs, null);
    assert.equal(allFailed.packetLossPct, 100);

    const empty = computePingStats([]);
    assert.equal(empty.sent, 0);
    assert.equal(empty.packetLossPct, 100);
    assert.equal(empty.avgMs, null);
  });
});

describe('computeDownloadMbps', () => {
  it('computes Mbps rounded to 1 decimal place', () => {
    assert.equal(computeDownloadMbps(500_000, 1000), 4);
    assert.equal(computeDownloadMbps(1_250_000, 250), 40);
    assert.equal(computeDownloadMbps(540_000, 175), 24.7);
  });

  it('returns null for zero, negative, or non-finite inputs', () => {
    assert.equal(computeDownloadMbps(0, 1000), null);
    assert.equal(computeDownloadMbps(500_000, 0), null);
    assert.equal(computeDownloadMbps(-100, 500), null);
    assert.equal(computeDownloadMbps(Number.NaN, 500), null);
    assert.equal(computeDownloadMbps(500_000, Number.POSITIVE_INFINITY), null);
  });
});

describe('evaluateNetworkQuality', () => {
  it('classifies all 5 network quality grades accurately', () => {
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 28, jitterMs: 5, packetLossPct: 0 }),
      'excellent'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 95, jitterMs: 18, packetLossPct: 0 }),
      'good'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 50, jitterMs: 25, packetLossPct: 0 }),
      'good'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 185, jitterMs: 42, packetLossPct: 10 }),
      'fair'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 320, jitterMs: 65, packetLossPct: 25 }),
      'poor'
    );
    assert.equal(
      evaluateNetworkQuality({ online: false, avgMs: 20, jitterMs: 2, packetLossPct: 0 }),
      'offline'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: null, jitterMs: null, packetLossPct: 100 }),
      'offline'
    );
    assert.equal(
      evaluateNetworkQuality({ online: true, avgMs: 80, jitterMs: 10, packetLossPct: 50 }),
      'offline'
    );
  });
});

describe('formatNetworkReport', () => {
  it('formats Vietnamese report with all metrics and Cloud RTT', () => {
    const sampleResult: NetworkTestResult = {
      id: 'net_1',
      testedAt: 1735700000000,
      roomId: 'main-lobby',
      transport: 'supabase-realtime',
      socketConnected: true,
      ping: {
        samples: [],
        sent: 6,
        received: 6,
        avgMs: 34,
        minMs: 28,
        maxMs: 44,
        jitterMs: 5,
        packetLossPct: 0,
      },
      supabaseRttMs: 62,
      download: {
        ok: true,
        mbps: 48.5,
        bytes: 540_000,
        durationMs: 89,
        sourceLabel: 'App CDN Asset (540 KB)',
      },
      browserNet: { online: true, effectiveType: '4g' },
      grade: 'excellent',
    };

    const viText = formatNetworkReport(sampleResult, 'vi');
    assert.match(viText, /ANCAV World Network Test \[main-lobby\]/);
    assert.match(viText, /Status: Rất mượt · Transport: Supabase Realtime/);
    assert.match(viText, /Ping: 34ms \(Min 28ms \/ Max 44ms\) · Jitter: 5ms · Loss: 0%/);
    assert.match(viText, /Download: 48\.5 Mbps · Cloud RTT: 62ms/);
  });

  it('formats English offline report with N/A fallbacks and omits Cloud RTT when absent', () => {
    const offlineResult: NetworkTestResult = {
      id: 'net_2',
      testedAt: 1735700000000,
      roomId: 'private-101',
      transport: 'socket-io',
      socketConnected: false,
      ping: {
        samples: [],
        sent: 6,
        received: 0,
        avgMs: null,
        minMs: null,
        maxMs: null,
        jitterMs: null,
        packetLossPct: 100,
      },
      supabaseRttMs: null,
      download: {
        ok: false,
        mbps: null,
        bytes: 0,
        durationMs: 0,
        sourceLabel: 'Unavailable',
      },
      browserNet: { online: false },
      grade: 'offline',
    };

    const enText = formatNetworkReport(offlineResult, 'en');
    assert.match(enText, /ANCAV World Network Test \[private-101\]/);
    assert.match(enText, /Status: Offline · Transport: Socket\.IO Server/);
    assert.match(enText, /Ping: N\/A · Jitter: N\/A · Loss: 100%/);
    assert.match(enText, /Download: N\/A$/);
    assert.doesNotMatch(enText, /Cloud RTT/);
  });
});
