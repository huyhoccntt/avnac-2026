import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Gauge,
  Radio,
  RefreshCw,
  Server,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatNetworkReport,
  runFullNetworkTest,
  type NetworkQualityGrade,
  type NetworkTestProgress,
  type NetworkTestResult,
  type PingProbeSample,
} from '../utils/networkDiagnostics';

interface NetworkTestModalProps {
  open: boolean;
  roomId: string;
  transport: 'supabase-realtime' | 'socket-io';
  socketConnected: boolean;
  supabaseUrl?: string;
  emitSocketPing: ((cb: (ok: boolean) => void) => void) | null;
  onMeasuredPing?: (avgMs: number | null, grade: NetworkQualityGrade) => void;
  onClose: () => void;
}

const GRADE_STYLE: Record<
  NetworkQualityGrade,
  {
    bg: string;
    border: string;
    text: string;
    dot: string;
    labelVi: string;
    labelEn: string;
    adviceVi: string;
    adviceEn: string;
  }
> = {
  excellent: {
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    text: 'text-emerald-800',
    dot: 'bg-emerald-500',
    labelVi: 'Rất mượt',
    labelEn: 'Excellent',
    adviceVi: 'Độ trễ thấp, vẽ realtime và di chuyển nhân vật rất mượt.',
    adviceEn: 'Low latency — realtime drawing and movement will feel crisp.',
  },
  good: {
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    text: 'text-blue-800',
    dot: 'bg-[#2563EB]',
    labelVi: 'Ổn định',
    labelEn: 'Good',
    adviceVi: 'Kết nối tốt, đủ ổn định để học nhóm và cộng tác bảng trắng.',
    adviceEn: 'Stable connection suitable for smooth collaboration.',
  },
  fair: {
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    text: 'text-amber-800',
    dot: 'bg-amber-500',
    labelVi: 'Hơi lag',
    labelEn: 'Fair',
    adviceVi: 'Ping hoặc jitter hơi cao, đôi lúc đồng bộ nét vẽ có thể trễ nhẹ.',
    adviceEn: 'Elevated latency or jitter — occasional sync delay may occur.',
  },
  poor: {
    bg: 'bg-red-50',
    border: 'border-red-200',
    text: 'text-red-800',
    dot: 'bg-red-500',
    labelVi: 'Mạng yếu',
    labelEn: 'Poor',
    adviceVi: 'Độ trễ cao hoặc mất gói nhiều. Hãy thử đổi Wi-Fi/4G hoặc tải lại trang.',
    adviceEn: 'High latency or packet loss. Try switching Wi-Fi/4G or reconnecting.',
  },
  offline: {
    bg: 'bg-slate-100',
    border: 'border-slate-300',
    text: 'text-slate-800',
    dot: 'bg-slate-500',
    labelVi: 'Mất kết nối',
    labelEn: 'Offline',
    adviceVi: 'Không thể kết nối tới máy chủ. Kiểm tra lại kết nối Internet của bạn.',
    adviceEn: 'Unable to reach the server. Please check your internet connection.',
  },
};

function barColorClass(sample: PingProbeSample): string {
  if (!sample.ok || sample.rttMs === null) return 'bg-red-500/80';
  if (sample.rttMs < 65) return 'bg-emerald-500';
  if (sample.rttMs < 135) return 'bg-[#2563EB]';
  if (sample.rttMs < 260) return 'bg-amber-500';
  return 'bg-red-500';
}

export const NetworkTestModal: React.FC<NetworkTestModalProps> = ({
  open,
  roomId,
  transport,
  socketConnected,
  supabaseUrl,
  emitSocketPing,
  onMeasuredPing,
  onClose,
}) => {
  const { t, lang } = useLanguage();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<NetworkTestProgress | null>(null);
  const [latest, setLatest] = useState<NetworkTestResult | null>(null);
  const [history, setHistory] = useState<NetworkTestResult[]>([]);
  const [copied, setCopied] = useState(false);
  const runIdRef = useRef(0);

  const handleRunTest = useCallback(async () => {
    const runId = ++runIdRef.current;
    setRunning(true);
    setCopied(false);
    setProgress({
      phase: 'ping',
      percent: 6,
      detailVi: 'Bắt đầu kiểm tra kết nối mạng...',
      detailEn: 'Starting network diagnostics...',
      partialSamples: [],
    });

    const result = await runFullNetworkTest({
      roomId,
      transport,
      socketConnected,
      emitSocketPing,
      supabaseUrl,
      probeCount: 6,
      onProgress: (p) => {
        if (runIdRef.current === runId) {
          setProgress(p);
        }
      },
    });

    if (runIdRef.current !== runId) return;
    setLatest(result);
    setHistory((prev) => [result, ...prev].slice(0, 4));
    setRunning(false);
    onMeasuredPing?.(result.ping.avgMs, result.grade);
  }, [emitSocketPing, onMeasuredPing, roomId, socketConnected, supabaseUrl, transport]);

  useEffect(() => {
    if (!open) return;
    // Automatically run when opening if there is no result yet or it's older than 20s
    if (!latest || Date.now() - latest.testedAt > 20_000) {
      void handleRunTest();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) {
      runIdRef.current += 1;
      setRunning(false);
    }
  }, [open]);

  if (!open) return null;

  const activeSamples: PingProbeSample[] =
    running && progress ? progress.partialSamples : latest?.ping.samples ?? [];
  const maxSampleRtt = Math.max(
    120,
    ...activeSamples.map((s) => (s.ok && s.rttMs !== null ? s.rttMs : 0))
  );
  const gradeStyle = latest ? GRADE_STYLE[latest.grade] : null;

  const handleCopyReport = async () => {
    if (!latest) return;
    const text = formatNetworkReport(latest, lang === 'en' ? 'en' : 'vi');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <div
      data-testid="network-test-modal"
      data-board-interactive="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-test-title"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-[9650] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Architectural Accent Bar */}
        <div className="h-1.5 w-full bg-[#111827] flex shrink-0">
          <div className="w-24 bg-[#2563EB]" />
          <div className="w-12 bg-[#FACC15]" />
          <div className="w-8 bg-emerald-500" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-bold tracking-[0.18em] text-[#2563EB] uppercase">
              <Activity className="h-3 w-3" />
              <span>ANCAV // NETWORK TEST</span>
            </span>
            <h2
              id="network-test-title"
              className="mt-0.5 font-display text-lg font-bold text-[#111827]"
            >
              {t('Kiểm tra chất lượng mạng', 'Network Diagnostics')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Đóng kiểm tra mạng', 'Close network test')}
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Progress Bar while testing */}
          {running && progress && (
            <div className="p-3 bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#111827] flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 text-[#2563EB] animate-spin" />
                  {lang === 'en' ? progress.detailEn : progress.detailVi}
                </span>
                <span className="font-mono-tech text-[11px] font-bold text-[#2563EB]">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2563EB] via-[#38BDF8] to-[#FACC15] transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Quality Verdict Banner */}
          {!running && latest && gradeStyle && (
            <div
              data-testid="network-test-verdict"
              className={`p-3.5 border ${gradeStyle.bg} ${gradeStyle.border} flex items-start gap-3`}
            >
              <div className="mt-0.5 shrink-0">
                {latest.grade === 'offline' ? (
                  <WifiOff className={`h-5 w-5 ${gradeStyle.text}`} />
                ) : (
                  <Wifi className={`h-5 w-5 ${gradeStyle.text}`} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`h-2 w-2 rounded-full ${gradeStyle.dot}`} />
                  <span className={`font-display text-sm font-bold ${gradeStyle.text}`}>
                    {lang === 'en' ? gradeStyle.labelEn : gradeStyle.labelVi}
                  </span>
                  <span className="font-mono-tech text-[10px] text-slate-500">
                    {new Date(latest.testedAt).toLocaleTimeString(
                      lang === 'en' ? 'en-US' : 'vi-VN',
                      { hour: '2-digit', minute: '2-digit', second: '2-digit' }
                    )}
                  </span>
                </div>
                <p className={`mt-0.5 text-xs ${gradeStyle.text} opacity-90`}>
                  {lang === 'en' ? gradeStyle.adviceEn : gradeStyle.adviceVi}
                </p>
              </div>
            </div>
          )}

          {/* 4 Key Telemetry Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1 text-[10px] font-mono-tech font-semibold text-slate-500 uppercase">
                <Gauge className="h-3 w-3 text-[#2563EB]" />
                <span>PING</span>
              </div>
              <p
                data-testid="network-metric-ping"
                className="mt-1 font-mono-tech text-lg font-bold text-[#111827]"
              >
                {latest?.ping.avgMs !== null && latest?.ping.avgMs !== undefined
                  ? `${latest.ping.avgMs}ms`
                  : '--'}
              </p>
              <p className="text-[10px] font-mono-tech text-slate-400">
                {latest?.ping.minMs !== null && latest?.ping.maxMs !== null && latest
                  ? `${latest.ping.minMs}–${latest.ping.maxMs}ms`
                  : 'min–max'}
              </p>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1 text-[10px] font-mono-tech font-semibold text-slate-500 uppercase">
                <Activity className="h-3 w-3 text-[#2563EB]" />
                <span>JITTER</span>
              </div>
              <p
                data-testid="network-metric-jitter"
                className="mt-1 font-mono-tech text-lg font-bold text-[#111827]"
              >
                {latest?.ping.jitterMs !== null && latest?.ping.jitterMs !== undefined
                  ? `${latest.ping.jitterMs}ms`
                  : '--'}
              </p>
              <p className="text-[10px] text-slate-400">{t('Độ ổn định', 'Stability')}</p>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1 text-[10px] font-mono-tech font-semibold text-slate-500 uppercase">
                <Radio className="h-3 w-3 text-[#2563EB]" />
                <span>{t('MẤT GÓI', 'LOSS')}</span>
              </div>
              <p
                data-testid="network-metric-loss"
                className="mt-1 font-mono-tech text-lg font-bold text-[#111827]"
              >
                {latest ? `${latest.ping.packetLossPct}%` : '--'}
              </p>
              <p className="text-[10px] font-mono-tech text-slate-400">
                {latest ? `${latest.ping.received}/${latest.ping.sent} ok` : '0/6'}
              </p>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1 text-[10px] font-mono-tech font-semibold text-slate-500 uppercase">
                <Download className="h-3 w-3 text-[#2563EB]" />
                <span>DOWNLOAD</span>
              </div>
              <p
                data-testid="network-metric-download"
                className="mt-1 font-mono-tech text-lg font-bold text-[#111827]"
              >
                {latest?.download.mbps !== null && latest?.download.mbps !== undefined
                  ? `${latest.download.mbps}`
                  : '--'}
                <span className="text-[10px] font-medium text-slate-500 ml-0.5">Mbps</span>
              </p>
              <p className="text-[10px] font-mono-tech text-slate-400 truncate">
                {latest?.download.ok
                  ? `${Math.round(latest.download.bytes / 1024)}KB · ${latest.download.durationMs}ms`
                  : t('Đang chờ', 'Pending')}
              </p>
            </div>
          </div>

          {/* 6-Probe Latency Bar Chart */}
          <div className="p-3.5 bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono-tech text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                {t('BIỂU ĐỒ 6 GÓI PING (MS)', '6-PROBE LATENCY CHART (MS)')}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400">
                {t('Thấp hơn = Mượt hơn', 'Lower = Smoother')}
              </span>
            </div>
            <div className="h-24 grid grid-cols-6 gap-2 items-end pt-4">
              {Array.from({ length: 6 }).map((_, idx) => {
                const sample = activeSamples[idx];
                if (!sample) {
                  return (
                    <div key={idx} className="h-full flex flex-col items-center justify-end gap-1">
                      <div className="w-full h-2 bg-slate-200" />
                      <span className="font-mono-tech text-[9.5px] text-slate-400">#{idx + 1}</span>
                    </div>
                  );
                }
                const pct =
                  sample.ok && sample.rttMs !== null
                    ? Math.max(12, Math.min(100, Math.round((sample.rttMs / maxSampleRtt) * 100)))
                    : 100;
                return (
                  <div key={idx} className="h-full flex flex-col items-center justify-end gap-1">
                    <span className="font-mono-tech text-[9.5px] font-semibold text-slate-600 leading-none">
                      {sample.ok && sample.rttMs !== null ? `${sample.rttMs}` : '×'}
                    </span>
                    <div className="w-full flex-1 flex items-end bg-slate-200/70 overflow-hidden">
                      <div
                        className={`w-full transition-all duration-300 ${barColorClass(sample)}`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono-tech text-[9.5px] text-slate-400">#{idx + 1}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Connection Metadata */}
          <div className="p-3 bg-white border border-slate-200 grid grid-cols-2 gap-y-2 gap-x-3 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1">
                <Server className="h-3 w-3 text-slate-400" />
                {t('Giao thức', 'Transport')}
              </span>
              <span className="font-mono-tech font-semibold text-[#111827]">
                {transport === 'supabase-realtime' ? 'Supabase RT' : 'Socket.IO'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">{t('Phòng', 'Room')}</span>
              <span className="font-mono-tech font-semibold text-[#111827] flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    socketConnected ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                {roomId}
              </span>
            </div>
            {latest?.supabaseRttMs !== null && latest?.supabaseRttMs !== undefined && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Cloud RTT</span>
                <span className="font-mono-tech font-semibold text-[#111827]">
                  {latest.supabaseRttMs}ms
                </span>
              </div>
            )}
            {latest?.browserNet.effectiveType && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">{t('Loại mạng', 'Link Type')}</span>
                <span className="font-mono-tech font-semibold uppercase text-[#111827]">
                  {latest.browserNet.effectiveType}
                  {latest.browserNet.downlinkMbps ? ` · ~${latest.browserNet.downlinkMbps}M` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Session Comparison History */}
          {history.length > 1 && (
            <div className="space-y-1.5">
              <span className="font-mono-tech text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                {t('LỊCH SỬ ĐO TRONG PHIÊN', 'SESSION HISTORY')}
              </span>
              <div className="divide-y divide-slate-100 border border-slate-200 bg-white">
                {history.slice(0, 3).map((item) => {
                  const st = GRADE_STYLE[item.grade];
                  return (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-tech"
                    >
                      <span className="text-slate-400">
                        {new Date(item.testedAt).toLocaleTimeString(
                          lang === 'en' ? 'en-US' : 'vi-VN',
                          { hour: '2-digit', minute: '2-digit', second: '2-digit' }
                        )}
                      </span>
                      <span className="text-[#111827] font-semibold">
                        {item.ping.avgMs !== null ? `${item.ping.avgMs}ms` : '--'}
                      </span>
                      <span className="text-slate-500">
                        {item.download.mbps !== null ? `${item.download.mbps} Mbps` : '--'}
                      </span>
                      <span className={`px-1.5 py-0.5 text-[9.5px] font-bold ${st.bg} ${st.text}`}>
                        {lang === 'en' ? st.labelEn : st.labelVi}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            data-testid="network-test-copy-btn"
            disabled={!latest || running}
            onClick={() => void handleCopyReport()}
            className="h-9 px-3 text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? t('Đã sao chép', 'Copied') : t('Chép kết quả', 'Copy Report')}</span>
          </button>

          <button
            type="button"
            data-testid="network-test-rerun-btn"
            disabled={running}
            onClick={() => void handleRunTest()}
            className="h-9 px-4 text-xs font-semibold bg-[#2563EB] hover:bg-blue-700 text-white disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
            <span>{running ? t('Đang đo...', 'Testing...') : t('Chạy lại test', 'Run Test')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
