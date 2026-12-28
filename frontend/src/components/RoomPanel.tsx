import React, { useState } from 'react';
import { Check, Copy, Crosshair, GraduationCap, Mic, MicOff, Users, X } from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import { useLanguage } from '../i18n/LanguageContext';
import { ChibiUser } from '../types/board';

interface RoomPanelProps {
  open: boolean;
  roomId: string;
  selfId: string;
  users: ChibiUser[];
  isConnected: boolean;
  isTeacherSelf: boolean;
  targetedUserId: string | null;
  onFocusUser: (user: ChibiUser) => void;
  onToggleTargetUser: (userId: string) => void;
  onSwitchRoom: (nextRoomId: string) => void;
  onClose: () => void;
}

export const RoomPanel: React.FC<RoomPanelProps> = ({
  open,
  roomId,
  selfId,
  users,
  isConnected,
  isTeacherSelf,
  targetedUserId,
  onFocusUser,
  onToggleTargetUser,
  onSwitchRoom,
  onClose,
}) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [joinInput, setJoinInput] = useState(roomId);
  const [privateRoomInput, setPrivateRoomInput] = useState('');

  if (!open) return null;

  const handleCopyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleaned && cleaned !== roomId) {
      onSwitchRoom(cleaned);
    }
  };

  return (
    <div
      className="fixed top-16 right-3 z-40 w-80 max-w-[calc(100vw-24px)] bg-white border border-slate-200 shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="Thành viên trong phòng học"
    >
      <div className="h-1 w-full bg-[#111827] flex">
        <div className="w-16 bg-[#FACC15]" />
        <div className="w-10 bg-[#2563EB]" />
      </div>

      <div className="p-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#2563EB]" />
          <h2 className="font-display text-sm font-bold text-[#111827]">
            {t('Phòng học', 'Room')} ({users.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Đóng danh sách phòng', 'Close room panel')}
          className="p-1 text-slate-400 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-4 border-b border-slate-100 bg-slate-50 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-slate-500 block">
              {t('Mã phòng hiện tại', 'Current Room ID')}
            </span>
            <span className="font-mono-tech text-sm font-bold text-[#111827]">{roomId}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="h-8 px-3 flex items-center gap-1.5 text-xs font-semibold bg-[#111827] text-white hover:bg-slate-800 whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#FACC15]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? t('Đã chép link', 'Link Copied') : t('Mời bạn học', 'Copy Invite')}</span>
          </button>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex items-center gap-1.5">
          <label htmlFor="room-code-input" className="sr-only">
            {t('Đổi mã phòng học', 'Change room ID')}
          </label>
          <input
            id="room-code-input"
            type="text"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            maxLength={24}
            placeholder={t('Nhập mã phòng...', 'Enter room code...')}
            className="flex-1 h-8 px-2.5 text-xs font-mono-tech uppercase bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
          />
          <button
            type="submit"
            className="h-8 px-3 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 whitespace-nowrap"
          >
            {t('Vào phòng', 'Join')}
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const customClean = privateRoomInput
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9_-]/g, '');
            const code =
              customClean && customClean !== 'ANCAV-01'
                ? customClean
                : `ANVA-P${Math.floor(100 + Math.random() * 900)}`;
            setJoinInput(code);
            setPrivateRoomInput('');
            onSwitchRoom(code);
          }}
          className="space-y-1.5 pt-1 border-t border-slate-200/80"
        >
          <div className="flex items-center justify-between">
            <label htmlFor="private-room-id-input" className="text-[11px] font-medium text-slate-600">
              {t('Tạo phòng riêng (Mở Micro)', 'Create Private Room (Voice)')}
            </label>
            <span className="text-[10.5px] font-medium text-slate-500 whitespace-nowrap">
              {roomId.trim().toUpperCase() === 'ANCAV-01'
                ? t('Phòng chung', 'Public Lobby')
                : t('Phòng riêng', 'Private Room')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              id="private-room-id-input"
              data-testid="private-room-id-input"
              type="text"
              value={privateRoomInput}
              onChange={(e) => setPrivateRoomInput(e.target.value)}
              maxLength={24}
              placeholder={t('Nhập ID phòng riêng...', 'Private room ID...')}
              className="flex-1 h-8 px-2.5 text-xs font-mono-tech uppercase bg-white border border-slate-200 focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="create-private-room-btn"
              className="h-8 px-3 text-xs font-semibold bg-white border border-[#2563EB]/50 text-[#2563EB] hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              {t('Tạo phòng', 'Create')}
            </button>
          </div>
        </form>

        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>{t('Trạng thái đồng bộ', 'Sync Status')}</span>
          <span className="font-medium text-slate-700">
            {isConnected ? t('Đã kết nối trực tiếp', 'Connected Live') : t('Đang kết nối lại...', 'Reconnecting...')}
          </span>
        </div>
      </div>

      <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
        {users.map((u) => {
          const chibi = getChibiById(u.avatarId);
          const isMe = u.id === selfId;
          return (
            <li key={u.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 shrink-0 border border-slate-200 bg-white overflow-hidden flex items-center justify-center">
                  <img
                    src={chibi.image}
                    alt={chibi.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[#111827] truncate">
                      {u.name}
                      {isMe ? t(' (Bạn)', ' (You)') : ''}
                    </span>
                    {u.role === 'teacher' && (
                      <GraduationCap
                        className="h-3.5 w-3.5 text-amber-600 shrink-0"
                        aria-label={t('Chủ phòng', 'Host')}
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span>{u.role === 'teacher' ? t('Chủ phòng', 'Host') : t('Thành viên', 'Member')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{chibi.name}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isTeacherSelf && (
                  <button
                    type="button"
                    onClick={() => onToggleTargetUser(u.id)}
                    className={`px-2 py-1 text-[10px] font-bold border transition-colors whitespace-nowrap ${
                      targetedUserId === u.id
                        ? 'bg-[#FACC15] text-[#111827] border-[#111827]'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-[#111827] hover:text-white'
                    }`}
                  >
                    {targetedUserId === u.id ? 'Đã Target' : 'Target'}
                  </button>
                )}
                <span
                  className={`p-1 ${u.isMicOn ? 'text-[#2563EB]' : 'text-slate-300'}`}
                  title={u.isMicOn ? 'Micro đang bật' : 'Micro đang tắt'}
                >
                  {u.isMicOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                </span>
                <button
                  type="button"
                  onClick={() => onFocusUser(u)}
                  aria-label={`Đi tới vị trí của ${u.name}`}
                  title="Đưa camera tới nhân vật này"
                  className="p-1.5 text-slate-500 hover:text-[#2563EB] hover:bg-slate-100"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
