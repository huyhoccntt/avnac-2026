import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eraser,
  Eye,
  EyeOff,
  LayoutTemplate,
  MessageCircle,
  Paintbrush,
  Send,
  Users,
  X,
} from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import {
  ChibiUser,
  ProLiveChatMessage,
  ProLiveCursorPacket,
  ProLiveToolStatus,
  ProLiveViewer,
} from '../types/board';
import { computeLevelProgress } from '../utils/levelSystem';
import {
  buildGradientTextInlineStyle,
  getNotriNameFontFamily,
  isHexColorDark,
} from '../utils/notriLogic';
import { ProtectedImageCanvas } from './ProtectedImageCanvas';

interface ProSpectateOverlayProps {
  artist: ChibiUser | null;
  preview: {
    dataUrl: string;
    updatedAt: number;
    canvasWidth?: number;
    canvasHeight?: number;
  } | null;
  cursor: ProLiveCursorPacket | null;
  toolStatus: ProLiveToolStatus | null;
  viewers: ProLiveViewer[];
  messages: ProLiveChatMessage[];
  selfId: string;
  spamCooldownSeconds: number;
  onSendLiveChat: (text: string) => void;
  onClose: () => void;
}

export const ProSpectateOverlay: React.FC<ProSpectateOverlayProps> = ({
  artist,
  preview,
  cursor,
  toolStatus,
  viewers,
  messages,
  selfId,
  spamCooldownSeconds,
  onSendLiveChat,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const [chatExpanded, setChatExpanded] = useState(true);
  const [chatHidden, setChatHidden] = useState(false);
  const [showViewersPopover, setShowViewersPopover] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!chatExpanded) return;
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, chatExpanded]);

  if (!artist) return null;

  const character = getChibiById(artist.avatarId);
  const artistLevel = artist.username ? computeLevelProgress(artist.xp ?? 0).level : null;
  const updatedLabel = preview?.updatedAt
    ? new Date(preview.updatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  const canvasWidth =
    Math.max(64, Number(toolStatus?.canvasWidth || preview?.canvasWidth) || 1280);
  const canvasHeight =
    Math.max(64, Number(toolStatus?.canvasHeight || preview?.canvasHeight) || 800);

  const activeToolStatus = toolStatus ?? cursor?.toolStatus ?? null;
  const activeOpacityPct = activeToolStatus
    ? Math.round(Math.max(0.01, Math.min(1, activeToolStatus.opacity)) * 100)
    : null;

  const visibleMessages = messages.slice(-24);
  const isCoolingDown = spamCooldownSeconds > 0;

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCoolingDown) return;
    const clean = draft.trim();
    if (!clean) return;
    onSendLiveChat(clean);
    setDraft('');
    setChatExpanded(true);
  };

  return (
    <div
      data-testid="pro-spectate-overlay"
      role="dialog"
      aria-modal="false"
      aria-label={`Đang xem ${artist.name} vẽ chuyên nghiệp`}
      className="fixed inset-0 z-[9420] pointer-events-none flex items-center justify-center p-3 sm:p-4 pt-14 pb-16"
    >
      <div className="pointer-events-auto w-[min(1040px,calc(100vw-88px))] h-[min(760px,calc(100vh-120px))] bg-white border border-slate-300 shadow-[0_24px_64px_rgba(15,23,42,0.24)] flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-12 shrink-0 bg-white border-b border-slate-200 px-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={character.image}
                alt={artist.name}
                draggable={false}
                className="h-7 w-7 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-display font-bold text-[#111827] truncate">
                  {artist.name}
                </span>
                {artistLevel !== null && (
                  <span
                    data-testid="pro-spectate-artist-level"
                    className="inline-flex items-center px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-[#111827] bg-slate-100 border border-slate-300 shrink-0"
                  >
                    LV.{artistLevel}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 shrink-0">
                  {artist.proActivityMode === 'design' ? (
                    <LayoutTemplate className="h-3 w-3" />
                  ) : (
                    <Paintbrush className="h-3 w-3" />
                  )}
                  {artist.proActivityMode === 'design'
                    ? 'Đang thiết kế bằng Anva Design'
                    : 'Đang vẽ bằng Anva Studio'}
                </span>
              </div>
              <p className="text-[10.5px] text-slate-500 flex items-center gap-1.5 truncate">
                <Eye className="h-3 w-3 text-slate-400 shrink-0" />
                <span>Xem trực tiếp</span>
                <span className="font-mono-tech text-[10px] text-slate-400 tabular-nums">
                  · {canvasWidth}×{canvasHeight}
                </span>
                {updatedLabel && (
                  <span className="font-mono-tech text-[10px] text-slate-400 tabular-nums">
                    · {updatedLabel}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Viewer Count & Popover */}
            <div className="relative">
              <button
                type="button"
                data-testid="pro-spectate-viewers"
                onClick={() => setShowViewersPopover((v) => !v)}
                className="h-8 px-2.5 flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-[#111827] transition-colors"
                title="Người đang xem phiên vẽ trực tiếp"
              >
                <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="font-mono-tech text-[11px] font-semibold tabular-nums">
                  {Math.max(1, viewers.length)}
                </span>
                <span className="hidden sm:inline text-[11px] text-slate-600">đang xem</span>
              </button>

              {showViewersPopover && (
                <div className="absolute right-0 top-10 z-30 w-56 bg-white border border-slate-200 shadow-lg p-2">
                  <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100">
                    <span className="text-[11px] font-semibold text-[#111827]">
                      Khán giả trực tiếp ({viewers.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowViewersPopover(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  {viewers.length === 0 ? (
                    <p className="text-[11px] text-slate-400 py-1">Chỉ có bạn đang xem</p>
                  ) : (
                    <ul className="max-h-40 overflow-y-auto space-y-1">
                      {viewers.map((viewer) => {
                        const chibi = getChibiById(viewer.avatarId);
                        return (
                          <li
                            key={viewer.userId}
                            className="flex items-center gap-2 px-1.5 py-1 bg-slate-50 border border-slate-100"
                          >
                            <img
                              src={chibi.image}
                              alt={viewer.name}
                              draggable={false}
                              className="h-5 w-5 object-contain shrink-0"
                            />
                            <span className="text-[11px] font-medium text-[#111827] truncate">
                              {viewer.name}
                              {viewer.username ? (
                                <span className="text-[10px] text-slate-400 font-normal"> @{viewer.username}</span>
                              ) : null}
                              {viewer.userId === selfId ? ' (Bạn)' : ''}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="pro-spectate-close-btn"
              onClick={onClose}
              aria-label="Đóng khung xem vẽ"
              className="h-8 px-2.5 flex items-center gap-1 bg-[#111827] hover:bg-slate-800 text-white text-xs font-semibold transition-colors shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              <span>Đóng</span>
            </button>
          </div>
        </header>

        {/* Live Canvas Stream Surface (with Top-Center Tool Status + Live Cursor + Embedded Live Chat) */}
        <div className="relative flex-1 min-h-[300px] bg-[#F1F5F9] p-4 pt-12 flex items-center justify-center overflow-hidden">
          {/* Top-Center Live Tool Status Strip */}
          <div
            data-testid="pro-spectate-tool-status"
            className={`absolute top-2.5 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] bg-white/95 backdrop-blur-sm border px-3 py-1.5 shadow-sm flex items-center gap-2.5 text-[11px] ${
              cursor?.isDrawing ? 'border-[#2563EB]' : 'border-slate-300'
            }`}
          >
            {activeToolStatus ? (
              <>
                {activeToolStatus.isEraser || activeToolStatus.toolId === 'eraser' ? (
                  <span className="h-4 w-4 bg-slate-100 border border-slate-300 flex items-center justify-center text-[#111827] shrink-0">
                    <Eraser className="h-2.5 w-2.5" />
                  </span>
                ) : (
                  <span
                    className="h-4 w-4 border border-slate-300 shrink-0"
                    style={{ backgroundColor: activeToolStatus.color || '#111827' }}
                    title={activeToolStatus.color}
                  />
                )}
                <span className="font-semibold text-[#111827] truncate max-w-[160px]">
                  {activeToolStatus.toolLabel}
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-mono-tech text-[10.5px] text-slate-600 tabular-nums shrink-0">
                  {Math.round(activeToolStatus.brushSize)}px
                </span>
                {activeOpacityPct !== null && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono-tech text-[10.5px] text-slate-600 tabular-nums shrink-0">
                      Opacity {activeOpacityPct}%
                    </span>
                  </>
                )}
                {cursor?.isDrawing && (
                  <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shrink-0">
                    Đang vẽ
                  </span>
                )}
              </>
            ) : (
              <span className="text-slate-500 flex items-center gap-1.5">
                <Paintbrush className="h-3 w-3 text-[#2563EB]" />
                <span>{artist.name} đang chuẩn bị công cụ vẽ</span>
              </span>
            )}
          </div>

          {/* Live Canvas Frame with Exact Aspect Ratio & Real-Time Brush Cursor */}
          {preview?.dataUrl ? (
            <div
              className="relative bg-white border border-slate-300 shadow-lg max-w-full max-h-full overflow-hidden flex items-center justify-center"
              style={{
                aspectRatio: `${canvasWidth} / ${canvasHeight}`,
                height: canvasWidth >= canvasHeight ? 'auto' : '100%',
                width: canvasWidth >= canvasHeight ? 'min(100%, 840px)' : 'auto',
              }}
            >
              <ProtectedImageCanvas
                testId="pro-spectate-preview-img"
                src={preview.dataUrl}
                alt={`Tranh đang vẽ của ${artist.name}`}
              />

              {/* Real-Time Artist Brush Cursor */}
              {cursor && cursor.visible && (
                <div
                  data-testid="pro-spectate-live-cursor"
                  aria-hidden="true"
                  className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${Math.max(0, Math.min(1, cursor.xNorm)) * 100}%`,
                    top: `${Math.max(0, Math.min(1, cursor.yNorm)) * 100}%`,
                    width: `${Math.max(1.1, Math.min(35, cursor.sizeNorm * 100))}%`,
                    minWidth: '10px',
                    aspectRatio: '1 / 1',
                  }}
                >
                  <div
                    className={`w-full h-full ${
                      cursor.isEraser
                        ? 'rounded-none border-[1.5px] border-dashed border-[#111827] bg-white/40 shadow-[0_0_0_1px_rgba(255,255,255,0.9)]'
                        : 'rounded-full border-[1.5px] shadow-[0_0_0_1px_rgba(255,255,255,0.9)]'
                    }`}
                    style={
                      cursor.isEraser
                        ? undefined
                        : {
                            borderColor: cursor.isDrawing ? '#2563EB' : '#111827',
                            backgroundColor: cursor.isDrawing
                              ? `${cursor.color || '#2563EB'}28`
                              : 'rgba(255,255,255,0.12)',
                          }
                    }
                  />
                  {/* Center Precision Dot */}
                  <span
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-1 w-1 rounded-full"
                    style={{
                      backgroundColor: cursor.isEraser
                        ? '#111827'
                        : cursor.color || '#2563EB',
                    }}
                  />
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="pro-spectate-waiting"
              className="flex flex-col items-center justify-center gap-2 text-center py-12 px-6 bg-white border border-slate-200 shadow-sm max-w-sm"
            >
              <div className="h-10 w-10 bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB]">
                <Paintbrush className="h-5 w-5" />
              </div>
              <p className="text-xs font-semibold text-[#111827]">
                Đang chờ nét vẽ mới từ {artist.name}
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Khung vẽ, con trỏ cọ và trạng thái công cụ sẽ hiển thị theo thời gian thực ngay khi Artist đặt nét.
              </p>
            </div>
          )}

          {/* Embedded Ephemeral Live Chat Bubbles Inside the Live Spectate Viewport */}
          {chatHidden ? (
            <button
              type="button"
              data-testid="pro-spectate-show-chat-btn"
              onClick={() => setChatHidden(false)}
              className="absolute bottom-3 left-3 z-20 h-8 px-2.5 flex items-center gap-1.5 bg-white/95 hover:bg-slate-50 backdrop-blur-sm border border-slate-300 shadow-md text-xs font-semibold text-[#111827] transition-colors cursor-pointer"
              title="Hiện bong bóng chat live"
            >
              <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Hiện chat</span>
              {messages.length > 0 && (
                <span className="font-mono-tech text-[10px] px-1 py-0.2 bg-slate-100 border border-slate-200 text-slate-600 tabular-nums">
                  {messages.length}
                </span>
              )}
            </button>
          ) : (
          <div
            data-testid="pro-spectate-live-chat"
            className="absolute bottom-3 left-3 z-20 w-[min(320px,calc(100%-24px))] flex flex-col gap-1.5"
          >
            {chatExpanded && (
              <div
                ref={chatScrollRef}
                className="max-h-44 overflow-y-auto flex flex-col gap-1.5 pr-0.5"
              >
                {visibleMessages.length === 0 ? (
                  <div className="px-2.5 py-1.5 bg-white/90 backdrop-blur-sm border border-slate-200 text-[11px] text-slate-500 shadow-sm">
                    {artist.proActivityMode === 'design'
                      ? 'Tin nhắn phiên thiết kế trực tiếp sẽ tự động dọn khi Designer thoát Anva Design.'
                      : 'Tin nhắn phiên vẽ trực tiếp sẽ tự động dọn khi Artist thoát Anva Studio.'}
                  </div>
                ) : (
                  visibleMessages.map((msg) => {
                    if (msg.isSystem) {
                      return (
                        <div
                          key={msg.id}
                          data-testid="pro-live-chat-system"
                          className="px-2.5 py-1 bg-white/90 backdrop-blur-sm border border-slate-200 text-[11px] text-slate-600 shadow-xs flex items-center gap-1.5"
                        >
                          <Eye className="h-3 w-3 text-[#2563EB] shrink-0" />
                          <span className="truncate font-medium">{msg.text}</span>
                        </div>
                      );
                    }
                    const isSelf = msg.userId === selfId;
                    const isArtistMsg = msg.userId === artist.id;
                    const customBg = msg.isNotri ? msg.notriStyle?.chatBubbleBgColor ?? null : null;
                    const customDark = customBg ? isHexColorDark(customBg) : false;
                    const timeStr = new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={msg.id}
                        data-testid="pro-live-chat-bubble"
                        style={
                          customBg
                            ? {
                                backgroundColor: customBg,
                                borderColor: customDark ? 'rgba(255,255,255,0.22)' : '#CBD5E1',
                                color: customDark ? '#FFFFFF' : '#111827',
                              }
                            : undefined
                        }
                        className={`px-2.5 py-1.5 border shadow-sm backdrop-blur-sm text-xs ${
                          customBg
                            ? ''
                            : isArtistMsg
                            ? 'bg-[#EFF6FF]/95 border-[#93C5FD] text-[#111827]'
                            : isSelf
                            ? 'bg-[#F8FAFC]/95 border-[#BFDBFE] text-[#111827]'
                            : 'bg-white/95 border-slate-200 text-[#111827]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span
                            className={`text-[10.5px] font-bold truncate ${
                              msg.isNotri && msg.notriStyle
                                ? 'anva-gradient-text-flow'
                                : isArtistMsg
                                ? 'text-[#1D4ED8]'
                                : isSelf
                                ? customDark
                                  ? 'text-blue-200'
                                  : 'text-[#2563EB]'
                                : customDark
                                ? 'text-slate-100'
                                : 'text-[#111827]'
                            }`}
                            style={
                              msg.isNotri && msg.notriStyle
                                ? {
                                    ...buildGradientTextInlineStyle(
                                      msg.notriStyle.nameGradientFrom,
                                      msg.notriStyle.nameGradientTo
                                    ),
                                    fontFamily: getNotriNameFontFamily(msg.notriStyle.nameFontFamily),
                                  }
                                : undefined
                            }
                          >
                            {msg.userName}
                            {isArtistMsg
                              ? artist.proActivityMode === 'design'
                                ? ' · Designer'
                                : ' · Artist'
                              : ''}
                          </span>
                          <span
                            className={`text-[9.5px] font-mono-tech tabular-nums shrink-0 ${
                              customDark ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          >
                            {timeStr}
                          </span>
                        </div>
                        <p className="text-[11.5px] leading-snug break-words">{msg.text}</p>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            <form
              onSubmit={handleSubmitChat}
              className="flex items-center gap-1.5 bg-white/95 backdrop-blur-sm border border-slate-300 shadow-md px-2 py-1.5"
            >
              <button
                type="button"
                onClick={() => setChatExpanded((v) => !v)}
                aria-label={chatExpanded ? 'Thu gọn bong bóng chat live' : 'Mở bong bóng chat live'}
                title="Thu gọn / mở danh sách tin nhắn"
                className="h-7 px-1.5 flex items-center gap-1 text-slate-600 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="font-mono-tech text-[10px] tabular-nums">
                  {messages.length}
                </span>
                {chatExpanded ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronUp className="h-3 w-3" />
                )}
              </button>

              <button
                type="button"
                data-testid="pro-spectate-hide-chat-btn"
                onClick={() => setChatHidden(true)}
                aria-label="Ẩn khung chat live"
                title="Ẩn chat live"
                className="h-7 w-7 flex items-center justify-center text-slate-500 hover:text-[#111827] hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>

              <input
                type="text"
                data-testid="pro-spectate-chat-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={240}
                disabled={isCoolingDown}
                placeholder={
                  isCoolingDown
                    ? `Tạm chờ ${spamCooldownSeconds}s...`
                    : `Nhắn trong phiên vẽ của ${artist.name}...`
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-[#111827] placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
              />

              <button
                type="submit"
                data-testid="pro-spectate-chat-send"
                disabled={isCoolingDown || !draft.trim()}
                aria-label="Gửi tin nhắn phiên live"
                className="h-7 w-7 flex items-center justify-center bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-40 transition-colors shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
          )}
        </div>

        {/* Footer Hint */}
        <footer className="h-8 shrink-0 bg-white border-t border-slate-200 px-3.5 flex items-center justify-between text-[11px] text-slate-500">
          <span className="truncate">
            {artist.proActivityMode === 'design'
              ? 'Chat trực tiếp chỉ tồn tại trong phiên thiết kế này và tự động xóa khi Designer thoát Anva Design'
              : 'Chat trực tiếp chỉ tồn tại trong phiên vẽ này và tự động xóa khi Artist thoát Anva Studio'}
          </span>
          <span className="font-mono-tech text-[10px] text-slate-400 shrink-0 ml-2">
            LIVE SPECTATE
          </span>
        </footer>
      </div>
    </div>
  );
};
