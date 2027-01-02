import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileJson,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Presentation,
  X,
} from 'lucide-react';
import {
  buildPdfFromJpegPages,
  buildPptxArchive,
  buildZipArchive,
  dataUrlToBytes,
  sanitizeExportFileName,
  triggerBrowserDownload,
  type DesignExportFormat,
  type PptxExportMode,
  type PptxSlideInput,
  type ZipFileEntry,
} from '../../utils/anvaDesignExport';
import {
  renderDesignPageToCanvas,
  type DesignDocument,
  type DesignPage,
} from '../../utils/anvaDesignLogic';

interface DesignExportModalProps {
  open: boolean;
  doc: DesignDocument;
  currentPageIdx: number;
  imageCache: Map<string, HTMLImageElement>;
  darkTheme?: boolean;
  onClose: () => void;
  onExportComplete: (message: string) => void;
  onInsertToBoard: () => void;
  onOpenProjectJson: () => void;
}

const FORMAT_OPTIONS: Array<{
  id: DesignExportFormat;
  label: string;
  desc: string;
  badge?: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'png',
    label: 'PNG',
    desc: 'Ảnh sắc nét, hỗ trợ nền trong suốt',
    badge: 'Đề xuất',
    icon: <ImageIcon className="h-4 w-4 text-[#2563EB]" />,
  },
  {
    id: 'jpg',
    label: 'JPG',
    desc: 'Ảnh nén nhẹ, chia sẻ nhanh',
    icon: <ImageIcon className="h-4 w-4 text-slate-500" />,
  },
  {
    id: 'webp',
    label: 'WebP',
    desc: 'Ảnh hiện đại, dung lượng tối ưu',
    icon: <ImageIcon className="h-4 w-4 text-emerald-600" />,
  },
  {
    id: 'pdf-standard',
    label: 'PDF Tiêu chuẩn',
    desc: 'Tài liệu nhiều trang, gửi email / xem web',
    icon: <FileText className="h-4 w-4 text-rose-500" />,
  },
  {
    id: 'pdf-print',
    label: 'PDF In ấn (HD)',
    desc: 'Độ phân giải cao (2×), in ấn sắc nét',
    icon: <FileText className="h-4 w-4 text-rose-700" />,
  },
  {
    id: 'pptx',
    label: 'PowerPoint (.pptx)',
    desc: 'Mở trực tiếp bằng PowerPoint / Google Slides',
    badge: 'Slide',
    icon: <Presentation className="h-4 w-4 text-orange-500" />,
  },
  {
    id: 'json',
    label: 'Dự án Anva Design (.json)',
    desc: 'Lưu toàn bộ layer để tiếp tục chỉnh sửa sau',
    icon: <FileJson className="h-4 w-4 text-slate-500" />,
  },
];

function renderPageElementToPngBytes(
  page: DesignPage,
  elId: string,
  docW: number,
  docH: number,
  imageCache: Map<string, HTMLImageElement>
): Uint8Array | null {
  const el = page.elements.find((item) => item.id === elId);
  if (!el) return null;
  const off = document.createElement('canvas');
  const scale = 2;
  off.width = Math.max(2, Math.round(el.width * scale));
  off.height = Math.max(2, Math.round(el.height * scale));
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  // Render full page isolated to this single element without rotation so PPTX xfrm handles rotation cleanly.
  const tempPage: DesignPage = {
    id: `${page.id}_el_${el.id}`,
    name: el.name,
    background: { kind: 'solid', color: 'transparent' },
    elements: [{ ...el, x: 0, y: 0, rotation: 0 }],
  };
  renderDesignPageToCanvas(off, tempPage, el.width, el.height, {
    pixelRatio: scale,
    imageCache,
    transparentBackground: true,
    showGrid: false,
  });
  void docW;
  void docH;
  return dataUrlToBytes(off.toDataURL('image/png'));
}

export const DesignExportModal: React.FC<DesignExportModalProps> = ({
  open,
  doc,
  currentPageIdx,
  imageCache,
  darkTheme = false,
  onClose,
  onExportComplete,
  onInsertToBoard,
  onOpenProjectJson,
}) => {
  const [format, setFormat] = useState<DesignExportFormat>('png');
  const [scale, setScale] = useState<number>(2);
  const [quality, setQuality] = useState<number>(92);
  const [transparentBg, setTransparentBg] = useState<boolean>(false);
  const [pptxMode, setPptxMode] = useState<PptxExportMode>('editable');
  const [selectedPageIndices, setSelectedPageIndices] = useState<number[]>([]);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedPageIndices(doc.pages.map((_, idx) => idx));
    setIsExporting(false);
  }, [open, doc.pages.length]);

  const firstSelectedIdx = selectedPageIndices[0] ?? Math.min(currentPageIdx, doc.pages.length - 1);
  const previewPage = doc.pages[firstSelectedIdx] ?? doc.pages[0];

  useEffect(() => {
    if (!open || !previewCanvasRef.current || !previewPage) return;
    const maxW = 300;
    const ratio = Math.min(1, maxW / Math.max(1, doc.width));
    renderDesignPageToCanvas(previewCanvasRef.current, previewPage, doc.width, doc.height, {
      pixelRatio: Math.max(0.2, ratio),
      imageCache,
      showGrid: false,
      transparentBackground: transparentBg && (format === 'png' || format === 'webp'),
    });
  }, [open, previewPage, doc.width, doc.height, imageCache, transparentBg, format]);

  const allSelected = selectedPageIndices.length === doc.pages.length && doc.pages.length > 0;
  const outputScale = format === 'pdf-print' ? 2 : format === 'pdf-standard' ? 1.5 : scale;
  const outW = Math.round(doc.width * outputScale);
  const outH = Math.round(doc.height * outputScale);

  const canTransparent = format === 'png' || format === 'webp';
  const showScaleOption =
    format === 'png' ||
    format === 'jpg' ||
    format === 'webp' ||
    (format === 'pptx' && pptxMode === 'flattened');
  const showQualityOption =
    format === 'jpg' ||
    format === 'webp' ||
    format === 'pdf-standard' ||
    format === 'pdf-print' ||
    (format === 'pptx' && pptxMode === 'flattened');

  const sortedSelectedIndices = useMemo(
    () => [...selectedPageIndices].sort((a, b) => a - b),
    [selectedPageIndices]
  );

  if (!open) return null;

  const toggleAllPages = () => {
    if (allSelected) setSelectedPageIndices([]);
    else setSelectedPageIndices(doc.pages.map((_, idx) => idx));
  };

  const togglePage = (idx: number) => {
    setSelectedPageIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleExport = async () => {
    if (isExporting) return;
    if (format !== 'json' && sortedSelectedIndices.length === 0) return;

    setIsExporting(true);
    try {
      // Allow spinner frame to paint before synchronous canvas rendering
      await new Promise((r) => window.setTimeout(r, 20));
      const off = document.createElement('canvas');

      if (format === 'json') {
        const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
        triggerBrowserDownload(blob, sanitizeExportFileName(doc.title, 'anvadesign.json'));
        onExportComplete('Đã tải file dự án Anva Design (.json).');
        onClose();
        return;
      }

      if (format === 'png' || format === 'jpg' || format === 'webp') {
        const mime =
          format === 'png' ? 'image/png' : format === 'jpg' ? 'image/jpeg' : 'image/webp';
        const q = Math.max(0.5, Math.min(1, quality / 100));
        const ext = format;

        if (sortedSelectedIndices.length === 1) {
          const page = doc.pages[sortedSelectedIndices[0]];
          renderDesignPageToCanvas(off, page, doc.width, doc.height, {
            pixelRatio: scale,
            imageCache,
            showGrid: false,
            transparentBackground: transparentBg && canTransparent,
          });
          const dataUrl = off.toDataURL(mime, format === 'png' ? undefined : q);
          const bytes = dataUrlToBytes(dataUrl);
          triggerBrowserDownload(
            new Blob([bytes.buffer as ArrayBuffer], { type: mime }),
            sanitizeExportFileName(doc.title, ext)
          );
          onExportComplete(`Đã tải xuống ${ext.toUpperCase()} (${outW}×${outH}px).`);
          onClose();
          return;
        }

        const zipEntries: ZipFileEntry[] = [];
        for (const idx of sortedSelectedIndices) {
          const page = doc.pages[idx];
          renderDesignPageToCanvas(off, page, doc.width, doc.height, {
            pixelRatio: scale,
            imageCache,
            showGrid: false,
            transparentBackground: transparentBg && canTransparent,
          });
          const dataUrl = off.toDataURL(mime, format === 'png' ? undefined : q);
          zipEntries.push({
            name: sanitizeExportFileName(`${doc.title}-trang-${idx + 1}`, ext),
            data: dataUrlToBytes(dataUrl),
          });
        }
        const zipBytes = buildZipArchive(zipEntries);
        triggerBrowserDownload(
          new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }),
          sanitizeExportFileName(doc.title, 'zip')
        );
        onExportComplete(`Đã đóng gói ${zipEntries.length} ảnh ${ext.toUpperCase()} vào file .ZIP.`);
        onClose();
        return;
      }

      if (format === 'pdf-standard' || format === 'pdf-print') {
        const pdfScale = format === 'pdf-print' ? 2 : 1.5;
        const pdfQ = format === 'pdf-print' ? 0.95 : Math.max(0.65, Math.min(1, quality / 100));
        const pdfPages = sortedSelectedIndices.map((idx) => {
          const page = doc.pages[idx];
          renderDesignPageToCanvas(off, page, doc.width, doc.height, {
            pixelRatio: pdfScale,
            imageCache,
            showGrid: false,
            transparentBackground: false,
          });
          const dataUrl = off.toDataURL('image/jpeg', pdfQ);
          return {
            widthPx: doc.width,
            heightPx: doc.height,
            imageWidthPx: off.width,
            imageHeightPx: off.height,
            jpegBytes: dataUrlToBytes(dataUrl),
          };
        });
        const pdfBytes = buildPdfFromJpegPages(pdfPages, doc.title);
        triggerBrowserDownload(
          new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
          sanitizeExportFileName(doc.title, 'pdf')
        );
        onExportComplete(`Đã xuất PDF (${pdfPages.length} trang) thành công.`);
        onClose();
        return;
      }

      if (format === 'pptx') {
        const slides: PptxSlideInput[] = [];
        for (const idx of sortedSelectedIndices) {
          const page = doc.pages[idx];
          if (pptxMode === 'flattened') {
            renderDesignPageToCanvas(off, page, doc.width, doc.height, {
              pixelRatio: scale,
              imageCache,
              showGrid: false,
              transparentBackground: false,
            });
            const dataUrl = off.toDataURL('image/jpeg', Math.max(0.7, Math.min(1, quality / 100)));
            slides.push({
              page,
              flattenedImageBytes: dataUrlToBytes(dataUrl),
              flattenedExt: 'jpg',
            });
          } else {
            const elementImages = new Map<string, { bytes: Uint8Array; ext: 'png' | 'jpg' }>();
            for (const el of page.elements) {
              if (!el.visible) continue;
              if (el.type === 'image' || el.type === 'qr') {
                const bytes = renderPageElementToPngBytes(page, el.id, doc.width, doc.height, imageCache);
                if (bytes) {
                  elementImages.set(el.id, { bytes, ext: 'png' });
                }
              }
            }
            slides.push({ page, elementImages });
          }
        }
        const pptxBytes = buildPptxArchive(doc, slides, pptxMode);
        triggerBrowserDownload(
          new Blob([pptxBytes.buffer as ArrayBuffer], {
            type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          }),
          sanitizeExportFileName(doc.title, 'pptx')
        );
        onExportComplete(
          `Đã xuất PowerPoint (.pptx · ${slides.length} slide · ${
            pptxMode === 'editable' ? 'chỉnh sửa được' : 'giữ chuẩn 100%'
          }).`
        );
        onClose();
      }
    } catch {
      onExportComplete('Có lỗi khi xuất file. Vui lòng thử lại.');
    } finally {
      setIsExporting(false);
    }
  };

  const surface = darkTheme
    ? 'bg-[#1e2128] border-slate-700 text-slate-100'
    : 'bg-white/95 border-slate-200 text-[#111827]';

  return (
    <div
      data-testid="anva-design-export-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Xuất và tải xuống Anva Design"
      className="fixed inset-0 z-[9580] bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div className={`w-full max-w-2xl max-h-[90vh] border shadow-2xl flex flex-col overflow-hidden ${surface}`}>
        {/* Accent Top Stripe */}
        <div className="h-1 w-full bg-[#111827] flex shrink-0">
          <div className="w-16 bg-[#FACC15]" />
          <div className="w-24 bg-[#2563EB]" />
        </div>

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-700 flex items-center justify-between shrink-0">
          <div>
            <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">
              EXPORT // ANVA DESIGN
            </div>
            <h2 className="font-display text-base font-bold leading-snug">
              Xuất & Tải xuống thiết kế
            </h2>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Đóng"
            className="h-8 w-8 border border-slate-200 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-5">
          {/* Left Preview Column */}
          <div className="space-y-3">
            <div
              className="border border-slate-200 p-2 flex items-center justify-center min-h-[150px]"
              style={{
                backgroundImage:
                  transparentBg && canTransparent
                    ? 'linear-gradient(45deg,#cbd5e1 25%,transparent 25%,transparent 75%,#cbd5e1 75%),linear-gradient(45deg,#cbd5e1 25%,#f8fafc 25%,#f8fafc 75%,#cbd5e1 75%)'
                    : undefined,
                backgroundSize: '14px 14px',
                backgroundPosition: '0 0, 7px 7px',
                backgroundColor: darkTheme ? '#0f172a' : '#f1f5f9',
              }}
            >
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[160px] shadow-sm border border-slate-300/60"
              />
            </div>

            <div className="space-y-1 text-[11px] bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="font-bold truncate">{doc.title || 'Anva Design'}</div>
              <div className="font-mono-tech text-[10.5px] text-slate-500 tabular-nums">
                {format === 'json'
                  ? `${doc.pages.length} trang · Dự án JSON`
                  : `${outW} × ${outH} px`}
              </div>
              <div className="font-mono-tech text-[10.5px] text-[#2563EB] font-semibold tabular-nums">
                Đã chọn: {format === 'json' ? doc.pages.length : sortedSelectedIndices.length}/{doc.pages.length} trang
              </div>
            </div>

            {/* Page Selector */}
            {format !== 'json' && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAllPages}
                    className="accent-[#2563EB]"
                  />
                  <span>Tất cả các trang ({doc.pages.length})</span>
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 dark:border-slate-700 p-1.5 space-y-1">
                  {doc.pages.map((p, idx) => (
                    <label
                      key={p.id}
                      className="flex items-center gap-2 px-1.5 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPageIndices.includes(idx)}
                        onChange={() => togglePage(idx)}
                        className="accent-[#2563EB]"
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  ))}
                </div>
                {(format === 'png' || format === 'jpg' || format === 'webp') &&
                  sortedSelectedIndices.length > 1 && (
                    <p className="text-[10.5px] text-slate-500">
                      Nhiều trang ảnh sẽ tự động đóng gói thành file <strong>.zip</strong>.
                    </p>
                  )}
              </div>
            )}
          </div>

          {/* Right Options Column */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-bold">Loại tệp</div>
              <div className="grid grid-cols-1 gap-1.5">
                {FORMAT_OPTIONS.map((opt) => {
                  const active = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`export-format-${opt.id}`}
                      onClick={() => setFormat(opt.id)}
                      className={`w-full px-3 py-2 border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF6FF] border-[#2563EB] text-[#111827]'
                          : darkTheme
                          ? 'bg-slate-800/70 border-slate-700 hover:border-slate-500 text-slate-100'
                          : 'bg-white border-slate-200 hover:border-[#93C5FD] text-[#111827]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0">{opt.icon}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold">{opt.label}</span>
                            {opt.badge && (
                              <span className="px-1.5 py-0.5 text-[9.5px] font-bold bg-[#FACC15] text-[#111827]">
                                {opt.badge}
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-500 truncate">{opt.desc}</div>
                        </div>
                      </div>
                      {active && <Check className="h-4 w-4 text-[#2563EB] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PPTX Mode Selector */}
            {format === 'pptx' && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold">Chế độ xuất PowerPoint</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="export-pptx-editable"
                    onClick={() => setPptxMode('editable')}
                    className={`p-2.5 border text-left cursor-pointer ${
                      pptxMode === 'editable'
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#111827]'
                        : 'border-slate-200 hover:border-[#93C5FD]'
                    }`}
                  >
                    <div className="text-[11.5px] font-bold">Chỉnh sửa được</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Văn bản, hình khối & ảnh tách riêng để sửa trên PowerPoint / Slides
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid="export-pptx-flattened"
                    onClick={() => setPptxMode('flattened')}
                    className={`p-2.5 border text-left cursor-pointer ${
                      pptxMode === 'flattened'
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#111827]'
                        : 'border-slate-200 hover:border-[#93C5FD]'
                    }`}
                  >
                    <div className="text-[11.5px] font-bold">Giữ chuẩn 100%</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Giữ nguyên Font Anva, hiệu ứng chữ & bộ lọc ảnh không lo lệch font
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* Resolution Scale */}
            {showScaleOption && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">Độ phân giải</span>
                  <span className="font-mono-tech text-[11px] text-[#2563EB] font-semibold tabular-nums">
                    {scale}× ({outW}×{outH}px)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 1.5, 2, 3].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScale(s)}
                      className={`h-8 border font-mono-tech text-xs font-bold cursor-pointer ${
                        scale === s
                          ? 'bg-[#2563EB] border-[#1D4ED8] text-white'
                          : 'border-slate-200 hover:border-[#93C5FD]'
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quality Slider */}
            {showQualityOption && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">Chất lượng nén</span>
                  <span className="font-mono-tech text-[11px] font-semibold tabular-nums">
                    {quality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-[#2563EB]"
                />
              </div>
            )}

            {/* Transparent Background */}
            {canTransparent && (
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                  className="accent-[#2563EB]"
                />
                <span>Nền trong suốt (Transparent Background)</span>
              </label>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-slate-50/80 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProjectJson();
              }}
              className="h-8 px-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Mở dự án
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onInsertToBoard();
              }}
              className="h-8 px-2.5 border border-[#93C5FD] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-xs font-semibold text-[#1D4ED8] cursor-pointer"
            >
              Đưa lên bảng
            </button>
          </div>

          <button
            type="button"
            data-testid="anva-design-export-download-btn"
            disabled={isExporting || (format !== 'json' && sortedSelectedIndices.length === 0)}
            onClick={() => void handleExport()}
            className="h-9 px-5 bg-[#2563EB] hover:bg-[#1D4ED8] border border-[#1D4ED8] text-white text-xs font-bold flex items-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang xuất...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Tải xuống
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
