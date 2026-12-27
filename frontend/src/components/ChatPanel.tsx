import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Minus, Send } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { ChatMessage } from '../types/board';

interface ChatPanelProps {
  messages: ChatMessage[];
  selfId: string;
  onSendMessage: (text: string) => void;
}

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

export const ChatPanel: React.FC<ChatPanelProps> = ({ messages, selfId, onSendMessage }) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [seenCount, setSeenCount] = useState(messages.length);
  const listRef = useRef<HTMLDivElement | null>(null);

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
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned);
    setDraft('');
  };

  return (
    <div
      data-testid="chat-panel"
      className="fixed right-3 bottom-3 z-30 flex flex-col items-end select-none"
    >
      {isOpen ? (
        <div className="w-76 sm:w-80 bg-white/98 backdrop-blur-sm border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="h-9 px-3 bg-[#111827] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5 text-[#FACC15]" />
              <span className="font-display text-xs font-bold tracking-wide">
                {t('Trò chuyện phòng', 'Room Chat')}
              </span>
              <span className="font-mono-tech text-[10px] text-slate-400">
                ({messages.length})
              </span>
            </div>
            <button
              type="button"
              data-testid="chat-minimize-btn"
              onClick={() => setIsOpen(false)}
              aria-label={t('Thu gọn khung chat', 'Minimize chat')}
              title={t('Thu gọn', 'Minimize')}
              className="h-6 w-6 flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* History List */}
          <div
            ref={listRef}
            data-testid="chat-history-list"
            className="h-52 overflow-y-auto px-3 py-2.5 space-y-2 bg-[#FAFBFC] select-text"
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
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-0.5">
                      <span className="font-semibold text-[#111827]">{m.userName}</span>
                      <span className="font-mono-tech">{formatTime(m.createdAt)}</span>
                    </div>
                    <div
                      className={`max-w-[88%] px-2.5 py-1.5 text-xs leading-snug break-words border ${
                        isSelf
                          ? 'bg-[#111827] text-white border-[#111827]'
                          : 'bg-white text-[#111827] border-slate-200'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                );
              })
            )}
          </div>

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
              maxLength={240}
              placeholder={t('Nhập tin nhắn...', 'Type a message...')}
              aria-label={t('Nhập tin nhắn trò chuyện', 'Chat message input')}
              className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 text-[#111827] focus:bg-white focus:border-[#111827] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="chat-send-btn"
              disabled={!draft.trim()}
              aria-label={t('Gửi tin nhắn', 'Send message')}
              title={t('Gửi tin nhắn', 'Send message')}
              className="h-8 w-8 flex items-center justify-center bg-[#111827] text-white hover:bg-[#2563EB] disabled:opacity-40 transition-colors shrink-0"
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
          className="relative h-10 px-3.5 bg-white border border-slate-200 shadow-xl hover:border-[#111827] text-[#111827] flex items-center gap-2 transition-colors"
        >
          <MessageSquare className="h-4 w-4 text-[#111827]" />
          <span className="font-display text-xs font-bold">Chat</span>
          {unreadCount > 0 && (
            <span className="h-4 min-w-4 px-1 bg-[#2563EB] text-white font-mono-tech text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
};
