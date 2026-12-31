import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MessageCircle, Send } from 'lucide-react';
import { ChatMessage } from '../types/board';

interface ProBubbleChatDockProps {
  messages: ChatMessage[];
  selfId: string;
  spamCooldownSeconds: number;
  onSend: (text: string) => void;
}

export const ProBubbleChatDock: React.FC<ProBubbleChatDockProps> = ({
  messages,
  selfId,
  spamCooldownSeconds,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const [showBubbles, setShowBubbles] = useState(true);

  const recentMessages = useMemo(() => messages.slice(-4), [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || spamCooldownSeconds > 0) return;
    onSend(cleaned);
    setDraft('');
    setShowBubbles(true);
  };

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      data-testid="pro-bubble-chat-dock"
      className="fixed left-4 bottom-4 z-[9520] pointer-events-none flex flex-col items-start gap-2 w-[min(320px,calc(100vw-32px))]"
    >
      {/* Floating Speech Bubbles Stack */}
      {showBubbles && recentMessages.length > 0 && (
        <div
          data-testid="pro-bubble-chat-list"
          className="pointer-events-auto flex flex-col items-start gap-1.5 w-full max-h-56 overflow-y-auto pr-1"
        >
          {recentMessages.map((msg) => {
            const isSelf = msg.userId === selfId;
            return (
              <div
                key={msg.id}
                data-testid="pro-bubble-chat-item"
                className={`max-w-full rounded-2xl rounded-bl-sm border px-3 py-1.5 shadow-md backdrop-blur-sm ${
                  isSelf
                    ? 'bg-[#EFF6FF]/95 border-[#BFDBFE] text-[#111827]'
                    : 'bg-white/95 border-slate-200/95 text-[#111827]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 mb-0.5">
                  <span
                    className={`text-[11px] font-bold truncate ${
                      isSelf ? 'text-[#1D4ED8]' : 'text-slate-800'
                    }`}
                  >
                    {msg.userName}
                  </span>
                  <span className="font-mono-tech text-[9.5px] text-slate-400 tabular-nums shrink-0">
                    {formatTime(msg.createdAt)}
                  </span>
                </div>
                <p className="text-xs leading-snug text-slate-800 break-words whitespace-pre-wrap">
                  {msg.text}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Floating Bubble Composer */}
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto w-full flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-sm border border-slate-300 shadow-[0_10px_28px_rgba(15,23,42,0.16)] pl-2 pr-1.5 py-1"
      >
        <button
          type="button"
          data-testid="pro-bubble-chat-toggle"
          onClick={() => setShowBubbles((v) => !v)}
          title={showBubbles ? 'Ẩn bong bóng chat' : 'Hiện bong bóng chat'}
          aria-label={showBubbles ? 'Ẩn bong bóng chat' : 'Hiện bong bóng chat'}
          className="h-7 px-2 rounded-full flex items-center gap-1 text-slate-600 hover:bg-slate-100 hover:text-[#111827] transition-colors shrink-0"
        >
          <MessageCircle className="h-3.5 w-3.5 text-[#2563EB]" />
          {!showBubbles && recentMessages.length > 0 && (
            <span className="font-mono-tech text-[10px] font-bold text-[#2563EB] tabular-nums">
              {recentMessages.length}
            </span>
          )}
          {showBubbles ? (
            <ChevronDown className="h-3 w-3 text-slate-400" />
          ) : (
            <ChevronUp className="h-3 w-3 text-slate-400" />
          )}
        </button>

        <input
          type="text"
          data-testid="pro-bubble-chat-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          maxLength={240}
          disabled={spamCooldownSeconds > 0}
          placeholder={
            spamCooldownSeconds > 0
              ? `Chờ ${spamCooldownSeconds}s...`
              : 'Nhắn bong bóng với phòng...'
          }
          className="flex-1 min-w-0 bg-transparent text-xs text-[#111827] placeholder:text-slate-400 focus:outline-none px-1"
        />

        <button
          type="submit"
          data-testid="pro-bubble-chat-send"
          disabled={!draft.trim() || spamCooldownSeconds > 0}
          aria-label="Gửi tin nhắn"
          className="h-7 w-7 rounded-full flex items-center justify-center bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-35 transition-colors shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
