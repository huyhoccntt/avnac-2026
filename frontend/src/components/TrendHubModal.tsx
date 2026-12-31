import React, { useEffect, useState } from 'react';
import { Camera, Check, Copy, Download, IdCard, MapPin, Sparkles, X } from 'lucide-react';
import type { ChibiCharacter } from '../data/chibiRoster';
import {
  buildRoomInviteUrl,
  downloadDataUrl,
  formatCoordinateTag,
  renderChibiIdCardPng,
  renderPolaroidMemoryPng,
} from '../utils/shareCardCanvas';
import { playCuteSound } from '../utils/soundFx';
import {
  getCachedTransparentSpriteUrl,
  getTransparentSpriteUrl,
} from '../utils/spriteCutout';

interface TrendHubModalProps {
  open: boolean;
  displayName: string;
  character: ChibiCharacter;
  roomId: string;
  posX: number;
  posY: number;
  onPinSignatureNote: (text: string) => void;
  onJoinSignaturePlaza: () => void;
  onClose: () => void;
}

export const TrendHubModal: React.FC<TrendHubModalProps> = ({
  open,
  displayName,
  character,
  roomId,
  posX,
  posY,
  onPinSignatureNote,
  onJoinSignaturePlaza,
  onClose,
}) => {
  const [tab, setTab] = useState<'idcard' | 'polaroid'>('idcard');
  const [slogan, setSlogan] = useState('Vào phòng vẽ & chill cùng mình nhé ✨');
  const [caption, setCaption] = useState(
    `Lưu bút 2027 · ${displayName} đã ghé qua ${formatCoordinateTag(posX, posY)}!`
  );
  const [resolvedSpriteUrl, setResolvedSpriteUrl] = useState<string>(
    () => getCachedTransparentSpriteUrl(character.image) || character.image
  );
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pinnedNotice, setPinnedNotice] = useState(false);

  useEffect(() => {
    const cached = getCachedTransparentSpriteUrl(character.image);
    if (cached) {
      setResolvedSpriteUrl(cached);
      return;
    }
    let alive = true;
    setResolvedSpriteUrl(character.image);
    void getTransparentSpriteUrl(character.image).then((url) => {
      if (alive && url) setResolvedSpriteUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [character.image]);

  useEffect(() => {
    if (!open) return;
    setCaption(`Lưu bút 2027 · ${displayName} đã ghé qua ${formatCoordinateTag(posX, posY)}!`);
  }, [open, displayName, posX, posY]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const inviteUrl = buildRoomInviteUrl(roomId);
  const coordTag = formatCoordinateTag(posX, posY);

  const handleDownloadIdCard = async () => {
    setBusy(true);
    try {
      playCuteSound('spark');
      const dataUrl = await renderChibiIdCardPng({
        displayName,
        characterName: character.name,
        characterTitle: character.title,
        slogan,
        roomId,
        x: posX,
        y: posY,
        accentColor: character.accentColor,
        secondaryColor: character.secondaryColor,
        avatarUrl: resolvedSpriteUrl,
        inviteUrl,
      });
      downloadDataUrl(dataUrl, `ancav-id-${character.id}.png`);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPolaroid = async () => {
    setBusy(true);
    try {
      playCuteSound('spark');
      const dataUrl = await renderPolaroidMemoryPng({
        displayName,
        characterName: character.name,
        caption,
        roomId,
        x: posX,
        y: posY,
        accentColor: character.accentColor,
        avatarUrl: resolvedSpriteUrl,
      });
      downloadDataUrl(dataUrl, `ancav-polaroid-${Math.round(posX)}-${Math.round(posY)}.png`);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      playCuteSound('heart');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePinNote = () => {
    const note = `✍️ ${caption.trim() || `Lưu bút 2027 · ${displayName}`}\n📍 ${coordTag}`;
    onPinSignatureNote(note);
    playCuteSound('heart');
    setPinnedNotice(true);
    setTimeout(() => setPinnedNotice(false), 2200);
  };

  return (
    <div
      data-board-interactive="true"
      data-testid="trend-hub-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trend-hub-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px] animate-backdrop-fade"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 shadow-2xl animate-modal-pop-in"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div
          className="h-1.5 w-full flex"
          style={{ backgroundColor: character.accentColor }}
        >
          <div className="w-24 bg-[#FACC15]" />
          <div className="w-16 bg-[#EC4899]" />
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-bold tracking-[0.18em] text-pink-600 uppercase">
              <Sparkles className="h-3 w-3" />
              <span>ANCAV // TREND & SHARE STUDIO</span>
            </span>
            <h2 id="trend-hub-title" className="mt-0.5 font-display text-lg font-bold text-[#111827]">
              Thẻ Cư Dân & Polaroid Lưu Bút 2027
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Trend Hub"
            className="p-1.5 text-slate-400 hover:text-slate-900 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100">
            <button
              type="button"
              onClick={() => setTab('idcard')}
              className={`py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'idcard'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-slate-500 hover:text-[#111827]'
              }`}
            >
              <IdCard className="h-3.5 w-3.5" />
              <span>Thẻ Cư Dân 9:16</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('polaroid')}
              className={`py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'polaroid'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-slate-500 hover:text-[#111827]'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Polaroid & Lưu Bút 2027</span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {tab === 'idcard' ? (
            <>
              {/* Live Mini Preview of 9:16 ID Card */}
              <div
                className="mx-auto max-w-[260px] rounded-2xl p-3 text-white shadow-lg border border-slate-200"
                style={{
                  background: `linear-gradient(155deg, #0F172A 0%, #1E293B 55%, ${character.accentColor} 100%)`,
                }}
              >
                <div className="bg-white rounded-xl overflow-hidden text-[#111827]">
                  <div
                    className="px-3 py-2 text-white"
                    style={{
                      background: `linear-gradient(90deg, ${character.accentColor}, ${character.secondaryColor})`,
                    }}
                  >
                    <p className="font-mono-tech text-[8px] tracking-widest opacity-90">
                      ANCAV WORLD // CITIZEN PASS
                    </p>
                    <p className="font-display text-xs font-extrabold">THẺ CƯ DÂN CHIBI</p>
                  </div>
                  <div className="p-3 text-center">
                    <div
                      className="mx-auto w-28 h-28 rounded-xl bg-slate-50 border-2 flex items-center justify-center overflow-hidden"
                      style={{ borderColor: character.accentColor }}
                    >
                      <img
                        src={resolvedSpriteUrl}
                        alt={character.name}
                        className="w-24 h-24 object-contain"
                      />
                    </div>
                    <p className="mt-2 font-display font-bold text-sm truncate">{displayName}</p>
                    <p
                      className="text-[10px] font-semibold truncate"
                      style={{ color: character.accentColor }}
                    >
                      {character.name} · {character.title}
                    </p>
                    <p className="mt-1.5 px-2 py-1 rounded bg-slate-100 text-[10px] text-slate-600 line-clamp-2">
                      "{slogan}"
                    </p>
                    <div className="mt-2 px-2 py-1 rounded bg-slate-900 text-[#FACC15] font-mono-tech text-[9px] truncate">
                      Phòng {roomId} · {coordTag}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Câu Slogan trên thẻ (để khoe Threads / Story)
                </label>
                <input
                  type="text"
                  maxLength={70}
                  value={slogan}
                  onChange={(e) => setSlogan(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDownloadIdCard}
                  className="h-10 px-3 bg-[#111827] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{busy ? 'Đang xuất ảnh...' : 'Tải ảnh 9:16 (PNG)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="h-10 px-3 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Đã copy link!' : 'Copy Link Mời'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Polaroid Live Preview */}
              <div className="mx-auto max-w-[270px] bg-white p-3 pb-4 shadow-lg border border-slate-200 rounded-md">
                <div className="relative h-48 rounded-xs bg-gradient-to-br from-blue-50 to-pink-50 border border-slate-100 flex items-center justify-center overflow-hidden">
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/90 text-[#FACC15] font-mono-tech text-[9px] font-bold">
                    ANCAV {coordTag}
                  </span>
                  <img
                    src={resolvedSpriteUrl}
                    alt={character.name}
                    className="w-32 h-32 object-contain"
                  />
                </div>
                <p className="mt-2.5 text-xs font-bold text-[#111827] line-clamp-2">{caption}</p>
                <p className="mt-1 font-mono-tech text-[9px] text-slate-400">
                  {displayName} ({character.name}) · Phòng {roomId}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lời chúc / Chữ ký Lưu Bút 2027
                </label>
                <input
                  type="text"
                  maxLength={90}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDownloadPolaroid}
                  className="h-10 px-3 bg-[#111827] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{busy ? 'Đang chụp...' : 'Tải Polaroid PNG'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePinNote}
                  className="h-10 px-3 bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{pinnedNotice ? 'Đã ghim lên bảng!' : 'Thả Lưu Bút lên bảng'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onJoinSignaturePlaza();
                  onClose();
                }}
                className="w-full h-9 px-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>
                  {roomId === 'ky-ten-2027'
                    ? 'Bạn đang ở Quảng Trường Ký Tên 2027 🎉'
                    : 'Ghé Quảng Trường Ký Tên 2027 (Phòng công khai)'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
