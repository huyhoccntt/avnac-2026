import React, { useEffect, useRef, useState } from 'react';
import { Clock, Eye, EyeOff, MessageSquare, Minus, Music, Send, SkipForward, Sparkles } from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { getEasterEgg } from '../data/easterEggs';
import { useLanguage } from '../i18n/LanguageContext';
import {
  ChatMessage,
  CursorVisibilityMode,
  NotriStyleConfig,
  RoomMusicState,
} from '../types/board';
import {
  buildGradientTextInlineStyle,
  DEFAULT_NOTRI_STYLE,
  hasNotriAccess,
  getNotriNameFontFamily,
  isHexColorDark,
} from '../utils/notriLogic';

interface ChatPanelProps {
  messages: ChatMessage[];
  selfId: string;
  selfIsNotri?: boolean;
  selfNotriStyle?: NotriStyleConfig;
  spamCooldownSeconds?: number;
  onSendMessage: (text: string) => void;
  cursorVisibility?: CursorVisibilityMode;
  onToggleCursorVisibility?: () => void;
  onDiscordClick?: () => void;
  onClickSelfAvatar?: () => void;
  roomMusicState?: RoomMusicState | null;
  onVoteSkipTrack?: (trackId: string, scope?: 'track' | 'playlist') => void;
}

const DiscordMarkIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
  </svg>
);

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  selfId,
  spamCooldownSeconds = 0,
  onSendMessage,
  cursorVisibility = 'off',
  onToggleCursorVisibility,
  onDiscordClick,
  onClickSelfAvatar,
  roomMusicState,
  onVoteSkipTrack,
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [seenCount, setSeenCount] = useState(messages.length);
  const listRef = useRef<HTMLDivElement | null>(null);

  const isCoolingDown = spamCooldownSeconds > 0;

  useEffect(() => {
    if (isOpen) {
      setSeenCount(messages.length);
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }
  }, [isOpen, messages.length]);

  const unreadCount = isOpen ? 0 : Math.max(0, messages.length - seenCount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCoolingDown) return;
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned);
    setDraft('');
  };

  const isCursorVisible = cursorVisibility === 'mutual';

  return (
    <div
      data-testid="chat-panel"
      className="fixed right-3 bottom-3 z-30 flex items-end gap-2 select-none"
    >
      {onDiscordClick && (
        <button
          type="button"
          data-testid="chat-discord-btn"
          onClick={onDiscordClick}
          aria-label={t('Tham gia Discord Anva World', 'Join Anva World Discord')}
          title={t('Tham gia Discord Anva World', 'Join Anva World Discord')}
          className="h-10 w-10 bg-white border border-slate-200 shadow-xl text-[#5865F2] hover:bg-[#5865F2] hover:text-white hover:border-[#4752C4] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
        >
          <DiscordMarkIcon className="h-4.5 w-4.5" />
        </button>
      )}
      {onToggleCursorVisibility && (
        <button
          type="button"
          data-testid="cursor-visibility-toggle"
          data-cursor-visibility={cursorVisibility}
          onClick={onToggleCursorVisibility}
          aria-pressed={isCursorVisible}
          aria-label={
            isCursorVisible
              ? t('Đang bật hiển thị con trỏ chung (Nhấn để tắt)', 'Shared cursors ON (Click to hide)')
              : t('Đang tắt hiển thị con trỏ chung (Nhấn để bật)', 'Shared cursors OFF (Click to show)')
          }
          title={
            isCursorVisible
              ? t('Con trỏ chung: ĐANG BẬT (Nhấn để ẩn)', 'Mutual cursors: ON (Click to hide)')
              : t('Con trỏ chung: ĐANG TẮT (Nhấn để hiện)', 'Mutual cursors: OFF (Click to show)')
          }
          className={`h-10 w-10 border shadow-xl flex items-center justify-center transition-colors shrink-0 ${
            isCursorVisible
              ? 'bg-[#2563EB] text-white border-[#1D4ED8] hover:bg-[#1D4ED8]'
              : 'bg-white text-slate-600 border-slate-200 hover:border-[#111827] hover:text-[#111827]'
          }`}
        >
          {isCursorVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      )}
      <div className="flex flex-col items-end">
        {isOpen ? (
          <div
            data-testid="chat-panel-window"
            className="w-76 sm:w-80 bg-white/98 backdrop-blur-sm border border-[#111827] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="h-9 px-3 bg-[#111827] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-3.5 w-3.5 text-[#FACC15]" />
                <span className="font-display text-xs font-bold tracking-wide">
                  {t('Trò chuyện phòng', 'Room Chat')}
                </span>
                <span className="font-mono-tech text-[10px] text-slate-400">
                  {messages.length}
                </span>
              </div>
              <button
                type="button"
                data-testid="chat-minimize-btn"
                onClick={() => setIsOpen(false)}
                aria-label={t('Thu gọn khung chat', 'Minimize chat')}
                title={t('Thu gọn', 'Minimize')}
                className="h-6 w-6 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* History List */}
            <div
              ref={listRef}
              data-testid="chat-history-list"
              className="h-56 overflow-y-auto px-3 py-2.5 space-y-2.5 bg-[#FAFBFC] select-text"
            >
              {messages.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic text-center py-12">
                  {t(
                    'Chưa có tin nhắn nào. Nhập bên dưới để trò chuyện!',
                    'No messages yet. Type below to start chatting!'
                  )}
                </p>
              ) : (
                messages.map((m) => {
                  const isSelf = m.userId === selfId;
                  const msgIsNotri = Boolean(m.isNotri || hasNotriAccess(m.userName));
                  const msgStyle = msgIsNotri ? m.notriStyle ?? DEFAULT_NOTRI_STYLE : null;
                  const chibi = getChibiById(m.avatarId);
                  const msgAvatarSrc = m.customAvatarUrl ? m.customAvatarUrl : chibi.image;
                  const isCustomAva = Boolean(m.customAvatarUrl);

                  const musicAnn = m.musicAnnouncement;
                  const easterAnn = m.easterEggAnnouncement;
                  const isWideAnnouncement = Boolean(musicAnn || easterAnn);
                  const currentMusicTrack = roomMusicState?.currentTrack ?? null;
                  const isCurrentMusicTrack = Boolean(
                    musicAnn && currentMusicTrack?.id === musicAnn.trackId
                  );
                  const skipVote = isCurrentMusicTrack ? roomMusicState?.skipVote ?? null : null;
                  const playlistSkipVote = isCurrentMusicTrack
                    ? roomMusicState?.playlistSkipVote ?? null
                    : null;
                  const skipVoteCount = skipVote
                    ? (skipVote.voteCount ?? skipVote.voterIds.length)
                    : 0;
                  const playlistSkipVoteCount = playlistSkipVote
                    ? (playlistSkipVote.voteCount ?? playlistSkipVote.voterIds.length)
                    : 0;
                  const trackStatus = musicAnn
                    ? roomMusicState?.trackStatuses?.[musicAnn.trackId] ??
                      (isCurrentMusicTrack ? 'playing' : 'ended')
                    : null;
                  const selfVotedSkip = Boolean(skipVote?.voterIds.includes(selfId));
                  const selfVotedPlaylistSkip = Boolean(
                    playlistSkipVote?.voterIds.includes(selfId)
                  );

                  const avatarNode =
                    isSelf && onClickSelfAvatar ? (
                      <button
                        type="button"
                        onClick={onClickSelfAvatar}
                        title={t('Nhấn để đổi ảnh đại diện', 'Click to change avatar')}
                        className="h-6 w-6 shrink-0 rounded-full border border-slate-300 hover:border-[#2563EB] bg-white overflow-hidden flex items-center justify-center mt-0.5 cursor-pointer"
                      >
                        <img
                          src={msgAvatarSrc}
                          alt={m.userName}
                          className={
                            isCustomAva
                              ? 'h-full w-full object-cover'
                              : 'h-full w-full object-contain'
                          }
                        />
                      </button>
                    ) : (
                      <div className="h-6 w-6 shrink-0 rounded-full border border-slate-300 bg-white overflow-hidden flex items-center justify-center mt-0.5">
                        <img
                          src={msgAvatarSrc}
                          alt={m.userName}
                          className={
                            isCustomAva
                              ? 'h-full w-full object-cover'
                              : 'h-full w-full object-contain'
                          }
                        />
                      </div>
                    );

                  return (
                    <div
                      key={m.id}
                      data-testid={`chat-msg-${m.id}`}
                      data-msg-notri={msgIsNotri ? 'true' : 'false'}
                      className={`flex items-start gap-2 ${
                        isSelf && !isWideAnnouncement ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {avatarNode}
                      <div
                        className={`flex flex-col ${
                          isWideAnnouncement ? 'flex-1 min-w-0 items-start' : 'max-w-[82%]'
                        } ${isSelf && !isWideAnnouncement ? 'items-end' : 'items-start'}`}
                      >
                        {/* Sender name ONLY uses chosen animated gradient; no extra badge icons */}
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-0.5 flex-wrap">
                          <span
                            className={`font-semibold ${
                              m.isAdmin
                                ? 'admin-name-gradient font-bold'
                                : msgIsNotri
                                ? 'anva-gradient-text-flow font-bold'
                                : 'text-[#111827]'
                            }`}
                            style={
                              !m.isAdmin && msgIsNotri && msgStyle
                                ? {
                                    ...buildGradientTextInlineStyle(msgStyle.nameGradientFrom, msgStyle.nameGradientTo),
                                    fontFamily: getNotriNameFontFamily(msgStyle.nameFontFamily),
                                  }
                                : undefined
                            }
                          >
                            {m.userName}
                          </span>
                          <span className="font-mono-tech">{formatTime(m.createdAt)}</span>
                        </div>

                        {musicAnn ? (
                          /* Global Chat Music Added + Vote Skip Card */
                          <div
                            data-testid={`chat-music-card-${musicAnn.trackId}`}
                            className="w-full bg-white border border-[#111827] px-2.5 py-2 space-y-1.5 text-left"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech font-bold uppercase tracking-wider text-[#2563EB]">
                                <Music className="h-3 w-3 shrink-0" />
                                <span>{t('Vừa thêm nhạc', 'Added track')}</span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {isCurrentMusicTrack && (
                                  <span className="inline-flex items-center gap-1 px-1 py-0.5 text-[9px] font-mono-tech font-bold uppercase border border-emerald-300 bg-emerald-50 text-emerald-700">
                                    <span
                                      aria-hidden="true"
                                      className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"
                                    />
                                    <span>PLAYING</span>
                                  </span>
                                )}
                                <span
                                  className={`px-1 py-0.5 text-[9px] font-mono-tech font-bold uppercase border ${
                                    musicAnn.platform === 'youtube'
                                      ? 'border-red-200 bg-red-50 text-red-700'
                                      : musicAnn.platform === 'soundcloud'
                                      ? 'border-orange-200 bg-orange-50 text-orange-700'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {musicAnn.platform === 'youtube'
                                    ? 'YT'
                                    : musicAnn.platform === 'soundcloud'
                                    ? 'SC'
                                    : 'SPOTIFY'}
                                </span>
                              </div>
                            </div>

                            <p className="text-[11.5px] font-bold text-[#111827] leading-snug line-clamp-2">
                              {musicAnn.title}
                            </p>

                            {isCurrentMusicTrack && currentMusicTrack && (
                              <div
                                data-testid={`chat-music-now-playing-${musicAnn.trackId}`}
                                className="px-2 py-1.5 bg-slate-50 border border-slate-200 flex items-start gap-1.5"
                              >
                                <span
                                  aria-hidden="true"
                                  className="mt-1 h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-emerald-700">
                                      {currentMusicTrack.isPlaylist
                                        ? t(
                                            `Đang phát · ${currentMusicTrack.playlistCurrentNumber ?? 1}/${currentMusicTrack.playlistTrackCount ?? 1}`,
                                            `Playing · ${currentMusicTrack.playlistCurrentNumber ?? 1}/${currentMusicTrack.playlistTrackCount ?? 1}`
                                          )
                                        : t('Đang phát', 'Now playing')}
                                    </span>
                                    {currentMusicTrack.isPlaylist && (
                                      <span className="font-mono-tech text-[9px] font-semibold uppercase text-slate-400 shrink-0">
                                        {currentMusicTrack.playlistPlayMode === 'random'
                                          ? t('Ngẫu nhiên', 'Shuffle')
                                          : t('Thứ tự', 'Order')}
                                      </span>
                                    )}
                                  </div>
                                  <p
                                    className="text-[11px] font-semibold text-[#111827] leading-snug truncate"
                                    title={currentMusicTrack.title}
                                  >
                                    {currentMusicTrack.title}
                                  </p>
                                </div>
                              </div>
                            )}

                            {isCurrentMusicTrack && skipVote && onVoteSkipTrack ? (
                              <div className="pt-1 border-t border-slate-100 space-y-1.5">
                                {musicAnn.isPlaylist && playlistSkipVote ? (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      data-testid={`chat-vote-skip-btn-${musicAnn.trackId}`}
                                      onClick={() => onVoteSkipTrack(musicAnn.trackId, 'track')}
                                      className={`h-6 px-2 border text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                        selfVotedSkip
                                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                          : 'bg-white border-[#111827] text-[#111827] hover:bg-[#111827] hover:text-white'
                                      }`}
                                    >
                                      <SkipForward className="h-3 w-3" />
                                      <span>
                                        {t('Skip 1 bài', 'Skip Song')} ({skipVoteCount}/
                                        {skipVote.requiredVotes})
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      data-testid={`chat-vote-skip-playlist-btn-${musicAnn.trackId}`}
                                      onClick={() => onVoteSkipTrack(musicAnn.trackId, 'playlist')}
                                      className={`h-6 px-2 border text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                        selfVotedPlaylistSkip
                                          ? 'bg-red-600 border-red-600 text-white'
                                          : 'bg-white border-red-300 text-red-700 hover:bg-red-600 hover:border-red-600 hover:text-white'
                                      }`}
                                    >
                                      <SkipForward className="h-3 w-3" />
                                      <span>
                                        {t('Skip playlist', 'Skip Playlist')} (
                                        {playlistSkipVoteCount}/
                                        {playlistSkipVote.requiredVotes})
                                      </span>
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono-tech text-[10px] text-slate-500">
                                        {t('Bỏ qua bài này', 'Skip this track')}
                                      </span>
                                      <button
                                        type="button"
                                        data-testid={`chat-vote-skip-btn-${musicAnn.trackId}`}
                                        onClick={() => onVoteSkipTrack(musicAnn.trackId, 'track')}
                                        className={`h-6 px-2 border text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                          selfVotedSkip
                                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                            : 'bg-white border-[#111827] text-[#111827] hover:bg-[#111827] hover:text-white'
                                        }`}
                                      >
                                        <SkipForward className="h-3 w-3" />
                                        <span>
                                          {t('Vote Skip', 'Vote Skip')} ({skipVoteCount}/
                                          {skipVote.requiredVotes})
                                        </span>
                                      </button>
                                    </div>
                                    <div className="h-1 w-full bg-slate-100 overflow-hidden">
                                      <div
                                        className="h-full bg-[#2563EB] transition-all duration-200"
                                        style={{
                                          width: `${Math.min(
                                            100,
                                            Math.round(
                                              (skipVoteCount /
                                                Math.max(1, skipVote.requiredVotes)) *
                                                100
                                            )
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                  </>
                                )}
                              </div>
                            ) : (
                              <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px] font-mono-tech text-slate-500">
                                <span>
                                  {trackStatus === 'queued'
                                    ? t('Đang chờ phát trong playlist', 'Queued in room playlist')
                                    : trackStatus === 'skipped'
                                    ? t('Đã bỏ qua (đủ vote skip)', 'Skipped by room vote')
                                    : t('Đã phát xong', 'Finished playing')}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : easterAnn ? (
                          (() => {
                            const egg = getEasterEgg(easterAnn.eggId);
                            return (
                              <div
                                data-testid={`chat-easter-card-${easterAnn.eggId}`}
                                className="w-full bg-[#FEFCE8]/95 border border-[#FACC15] px-2.5 py-2 space-y-1 text-left"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech font-bold uppercase tracking-wider text-[#B45309]">
                                    <Sparkles className="h-3 w-3 shrink-0" />
                                    <span>{t('Mở khóa bí mật', 'Secret unlocked')}</span>
                                  </span>
                                  <span className="px-1.5 py-0.5 text-[9px] font-mono-tech font-bold border border-amber-300 bg-white text-amber-800 tabular-nums">
                                    {easterAnn.unlockedCount}/{easterAnn.totalCount}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-lg leading-none shrink-0">{egg?.icon ?? '🥚'}</span>
                                  <div className="min-w-0 flex-1 text-[11.5px] leading-snug text-[#111827]">
                                    <span className="font-bold text-[#2563EB]">@{easterAnn.username}</span>{' '}
                                    <span>{t('vừa tìm ra', 'discovered')}</span>{' '}
                                    <strong className="font-extrabold">{egg ? t(egg.nameVi, egg.nameEn) : easterAnn.eggId}</strong>
                                    {easterAnn.xpReward > 0 && (
                                      <span className="ml-1.5 inline-block border border-[#93C5FD] bg-[#EFF6FF] px-1 py-0.5 text-[9.5px] font-mono-tech font-bold text-[#2563EB] tabular-nums">
                                        +{easterAnn.xpReward} XP
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })()
                        ) : (
                          /* Anva World crisp bordered chat bubble (supports optional NOTRI custom bg color) */
                          (() => {
                            const customBg = msgIsNotri ? msgStyle?.chatBubbleBgColor ?? null : null;
                            const customDark = customBg ? isHexColorDark(customBg) : false;
                            return (
                              <div
                                style={
                                  customBg
                                    ? {
                                        backgroundColor: customBg,
                                        borderColor: customDark ? 'rgba(255,255,255,0.22)' : '#CBD5E1',
                                        color: customDark ? '#FFFFFF' : '#111827',
                                      }
                                    : undefined
                                }
                                className={`px-2.5 py-1.5 text-xs leading-snug break-words border ${
                                  customBg
                                    ? ''
                                    : isSelf
                                    ? 'bg-[#EFF6FF] text-[#111827] border-[#93C5FD]'
                                    : 'bg-white text-[#111827] border-slate-300'
                                }`}
                              >
                                <span>{m.text}</span>
                              </div>
                            );
                          })()
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Anti-Spam Cooldown Countdown Banner */}
            {isCoolingDown && (
              <div
                role="status"
                data-testid="chat-spam-cooldown"
                className="px-3 py-1.5 bg-amber-50 border-t border-amber-200 text-[11px] font-semibold text-amber-800 flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>{t('Bạn thao tác quá nhanh. Chờ', 'Slow down. Wait')}</span>
                </span>
                <span className="font-mono-tech font-bold text-amber-900">
                  {spamCooldownSeconds}s
                </span>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-2 bg-white border-t border-slate-200 flex items-center gap-1.5"
            >
              <input
                type="text"
                data-testid="chat-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={isCoolingDown}
                maxLength={240}
                placeholder={
                  isCoolingDown
                    ? t(`Tạm khóa ${spamCooldownSeconds}s...`, `Wait ${spamCooldownSeconds}s...`)
                    : t('Nhập tin nhắn...', 'Type a message...')
                }
                aria-label={t('Nhập tin nhắn trò chuyện', 'Chat message input')}
                className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 text-[#111827] disabled:opacity-60 focus:bg-white focus:border-[#111827] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="chat-send-btn"
                disabled={isCoolingDown || !draft.trim()}
                aria-label={t('Gửi tin nhắn', 'Send message')}
                title={t('Gửi tin nhắn', 'Send message')}
                className="h-8 w-8 flex items-center justify-center bg-[#111827] text-white hover:bg-[#2563EB] disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        ) : (
          <button
            type="button"
            data-testid="chat-toggle-btn"
            onClick={() => setIsOpen(true)}
            aria-label={t('Mở khung trò chuyện', 'Open room chat')}
            title={t('Mở trò chuyện & lịch sử chat', 'Open chat & history')}
            className="relative h-10 px-3.5 bg-white border border-[#111827] shadow-xl hover:bg-slate-50 text-[#111827] flex items-center gap-2 transition-colors cursor-pointer"
          >
            <MessageSquare className="h-4 w-4 text-[#111827]" />
            <span className="font-display text-xs font-bold">Chat</span>
            {isCoolingDown && (
              <span
                data-testid="chat-toggle-cooldown"
                className="px-1.5 py-0.5 bg-amber-100 text-amber-800 font-mono-tech text-[10px] font-bold"
              >
                {spamCooldownSeconds}s
              </span>
            )}
            {unreadCount > 0 && !isCoolingDown && (
              <span className="h-4 min-w-4 px-1 bg-[#2563EB] text-white font-mono-tech text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
