import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Compass,
  Eye,
  FlipHorizontal2,
  Maximize2,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { StudioPaperPreset } from '../../services/proStudioAssets';
import type { HistogramData } from '../../studio/filterEngine';

interface NavigatorPanelProps {
  previewDataUrl: string;
  zoom: number;
  rotationDeg: number;
  flipped: boolean;
  proofGrayscale: boolean;
  papers: StudioPaperPreset[];
  selectedPaperId: string;
  darkTheme?: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRotateCCW: () => void;
  onRotateCW: () => void;
  onFlipH: () => void;
  onFit: () => void;
  onToggleProofGrayscale: () => void;
  onChangePaperId: (id: string) => void;
}

export const NavigatorAndProofPanel: React.FC<NavigatorPanelProps> = ({
  previewDataUrl,
  zoom,
  rotationDeg,
  flipped,
  proofGrayscale,
  papers,
  selectedPaperId,
  darkTheme = false,
  onZoomIn,
  onZoomOut,
  onRotateCCW,
  onRotateCW,
  onFlipH,
  onFit,
  onToggleProofGrayscale,
  onChangePaperId,
}) => {
  const [tab, setTab] = useState<'nav' | 'proof'>('nav');
  const muted = darkTheme ? 'text-slate-400' : 'text-slate-500';
  const border = darkTheme ? 'border-slate-700/80' : 'border-slate-200';

  return (
    <div className="p-2 space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <div className={`flex items-center p-0.5 rounded-lg ${darkTheme ? 'bg-slate-800' : 'bg-slate-100'}`}>
          <button
            type="button"
            onClick={() => setTab('nav')}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              tab === 'nav'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Compass className="h-3 w-3" />
            Điều hướng
          </button>
          <button
            type="button"
            onClick={() => setTab('proof')}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              tab === 'proof'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Eye className="h-3 w-3" />
            Giấy & Proof
          </button>
        </div>
        <span className="font-mono-tech text-[10px] text-slate-400 tabular-nums">
          {Math.round(zoom * 100)}% · {rotationDeg}°
        </span>
      </div>

      {tab === 'nav' ? (
        <>
          <div
            className={`h-28 w-full rounded-lg border flex items-center justify-center overflow-hidden ${
              darkTheme ? 'bg-slate-900 border-slate-700' : 'bg-slate-200/70 border-slate-300/80'
            }`}
          >
            {previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Navigator"
                draggable={false}
                style={{
                  transform: `scaleX(${flipped ? -1 : 1}) rotate(${rotationDeg}deg)`,
                  filter: proofGrayscale ? 'grayscale(1)' : undefined,
                }}
                className="max-h-full max-w-full object-contain shadow-sm"
              />
            ) : (
              <span className="text-[10px] text-slate-400">Xem trước bản vẽ</span>
            )}
          </div>
          <div className="grid grid-cols-6 gap-1">
            {[
              { icon: <ZoomOut className="h-3.5 w-3.5" />, title: 'Thu nhỏ', fn: onZoomOut },
              { icon: <ZoomIn className="h-3.5 w-3.5" />, title: 'Phóng to', fn: onZoomIn },
              { icon: <RotateCcw className="h-3.5 w-3.5" />, title: 'Xoay trái 15°', fn: onRotateCCW },
              { icon: <RotateCw className="h-3.5 w-3.5" />, title: 'Xoay phải 15°', fn: onRotateCW },
              { icon: <FlipHorizontal2 className="h-3.5 w-3.5" />, title: 'Lật ngang (Shift+H)', fn: onFlipH },
              { icon: <Maximize2 className="h-3.5 w-3.5" />, title: 'Vừa màn hình (Ctrl+0)', fn: onFit },
            ].map((b) => (
              <button
                key={b.title}
                type="button"
                onClick={b.fn}
                title={b.title}
                className={`h-6 rounded flex items-center justify-center border transition-colors ${
                  darkTheme
                    ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-200/80 text-slate-700'
                }`}
              >
                {b.icon}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className={`space-y-2 pt-0.5 border-t ${border}`}>
          <label className="flex items-center justify-between cursor-pointer pt-1">
            <span className="font-semibold text-[11px]">Proof Đen trắng (Soi sắc độ)</span>
            <input
              type="checkbox"
              checked={proofGrayscale}
              onChange={onToggleProofGrayscale}
              className="accent-[#2563EB] h-3.5 w-3.5"
            />
          </label>
          <div className="space-y-1">
            <span className={`text-[10.5px] font-semibold ${muted}`}>
              Chất liệu Vân giấy ({papers.length} loại)
            </span>
            <select
              value={selectedPaperId}
              onChange={(e) => onChangePaperId(e.target.value)}
              className={`w-full h-7 px-2 rounded-md border text-[11px] font-medium ${
                darkTheme
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-slate-300 text-slate-800'
              }`}
            >
              {papers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameVi}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------- Live Photo Histogram & RGB Parade Waveform ----------

interface HistogramPanelProps {
  histogram: HistogramData | null;
  darkTheme?: boolean;
}

export const HistogramAndWaveformPanel: React.FC<HistogramPanelProps> = ({
  histogram,
  darkTheme = false,
}) => {
  const [view, setView] = useState<'histogram' | 'waveform'>('histogram');
  const [channel, setChannel] = useState<'rgb' | 'luma' | 'r' | 'g' | 'b'>('rgb');
  const [logScale, setLogScale] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !histogram) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background grid
    ctx.fillStyle = darkTheme ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = darkTheme ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo((w * i) / 4, 0);
      ctx.lineTo((w * i) / 4, h);
      ctx.stroke();
    }

    if (view === 'histogram') {
      const denom = logScale ? Math.log1p(histogram.maxCount) : Math.max(1, histogram.maxCount);
      const drawSeries = (arr: Uint32Array, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < 256; i += 1) {
          const val = logScale ? Math.log1p(arr[i]) : arr[i];
          const norm = Math.min(1, val / Math.max(1e-5, denom));
          ctx.lineTo((i / 255) * w, h - norm * (h - 4));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      };

      if (channel === 'rgb') {
        ctx.globalCompositeOperation = darkTheme ? 'screen' : 'multiply';
        drawSeries(histogram.r, 'rgba(239,68,68,0.52)');
        drawSeries(histogram.g, 'rgba(34,197,94,0.52)');
        drawSeries(histogram.b, 'rgba(59,130,246,0.52)');
        ctx.globalCompositeOperation = 'source-over';
      } else if (channel === 'luma') {
        drawSeries(histogram.luma, darkTheme ? 'rgba(226,232,240,0.75)' : 'rgba(30,41,59,0.7)');
      } else if (channel === 'r') {
        drawSeries(histogram.r, 'rgba(239,68,68,0.75)');
      } else if (channel === 'g') {
        drawSeries(histogram.g, 'rgba(34,197,94,0.75)');
      } else {
        drawSeries(histogram.b, 'rgba(59,130,246,0.75)');
      }
    } else {
      // RGB Waveform render
      const cols = histogram.waveformCols;
      const rows = histogram.waveformRows;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const idx = r * cols + c;
          const rv = histogram.waveformR[idx];
          const gv = histogram.waveformG[idx];
          const bv = histogram.waveformB[idx];
          if (rv < 0.03 && gv < 0.03 && bv < 0.03) continue;
          ctx.fillStyle = `rgba(${Math.round(rv * 255)},${Math.round(gv * 255)},${Math.round(bv * 255)},0.85)`;
          ctx.fillRect(c * cw, r * ch, Math.ceil(cw), Math.ceil(ch));
        }
      }
    }
  }, [channel, darkTheme, histogram, logScale, view]);

  const muted = darkTheme ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="p-2 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-1">
        <div className={`flex items-center p-0.5 rounded-lg ${darkTheme ? 'bg-slate-800' : 'bg-slate-100'}`}>
          <button
            type="button"
            onClick={() => setView('histogram')}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              view === 'histogram'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <BarChart3 className="h-3 w-3" />
            Histogram
          </button>
          <button
            type="button"
            onClick={() => setView('waveform')}
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 ${
              view === 'waveform'
                ? darkTheme
                  ? 'bg-slate-700 text-white'
                  : 'bg-white text-slate-900 shadow-xs'
                : muted
            }`}
          >
            <Activity className="h-3 w-3" />
            Waveform
          </button>
        </div>

        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as 'rgb' | 'luma' | 'r' | 'g' | 'b')}
          className={`h-6 px-1.5 rounded border text-[10.5px] font-semibold ${
            darkTheme
              ? 'bg-slate-900 border-slate-700 text-slate-200'
              : 'bg-white border-slate-300 text-slate-800'
          }`}
        >
          <option value="rgb">RGB</option>
          <option value="luma">Luma</option>
          <option value="r">Đỏ (R)</option>
          <option value="g">Lục (G)</option>
          <option value="b">Lam (B)</option>
        </select>
      </div>

      <canvas
        ref={canvasRef}
        width={240}
        height={96}
        className={`w-full h-24 rounded-lg border ${
          darkTheme ? 'border-slate-700' : 'border-slate-300/80'
        }`}
      />

      <div className="flex items-center justify-between text-[10px]">
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={logScale}
            onChange={(e) => setLogScale(e.target.checked)}
            className="accent-[#2563EB] h-3 w-3"
          />
          <span className={muted}>Thang Log</span>
        </label>
        <div className="flex items-center gap-2 font-mono-tech tabular-nums text-[9.5px]">
          <span className="text-slate-500">
            Tối: {(histogram?.shadowClipPct ?? 0).toFixed(1)}%
          </span>
          <span className="text-amber-600">
            Cháy sáng: {(histogram?.highlightClipPct ?? 0).toFixed(1)}%
          </span>
        </div>
      </div>
    </div>
  );
};
