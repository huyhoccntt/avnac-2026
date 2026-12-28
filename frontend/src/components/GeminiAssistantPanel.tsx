import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Loader2, Pin, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  askGeminiCoworker,
  type BoardAiContext,
  getSavedGeminiApiKey,
  saveGeminiApiKey,
} from '../services/geminiCoworker';

interface AiChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  modelLabel?: string;
}

interface GeminiAssistantPanelProps {
  open: boolean;
  boardContext: BoardAiContext;
  onPinTextToBoard: (text: string) => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  { label: '🧠 Tạo sơ đồ ý tưởng', prompt: 'Tạo giúp mình 1 khung sơ đồ ý tưởng ngắn gọn để vẽ lên bảng.' },
  { label: '📝 Tóm tắt bảng', prompt: 'Tóm tắt ngắn gọn các nội dung chữ đang có trên bảng hiện tại.' },
  { label: '🎨 Gợi ý phối màu', prompt: 'Gợi ý 1 bảng màu hiện đại và bố cục đẹp cho bảng thuyết trình.' },
  { label: '📚 Lịch ôn 7 ngày', prompt: 'Lập giúp mình lịch ôn tập 7 ngày theo đường cong quên lãng.' },
];

export const GeminiAssistantPanel: React.FC<GeminiAssistantPanelProps> = ({
  open,
  boardContext,
  onPinTextToBoard,
  onClose,
}) => {
  const { t } = useLanguage();
  const [messages, setMessages] = useState<AiChatItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Xin chào! Mình là Gemini AI đồng hành cùng bạn trong ANCAV World. Hỏi mình bất kỳ điều gì rồi bấm "Ghim lên bảng" để dán thẳng lên không gian 5000×5000 nhé!',
      modelLabel: 'Gemini AI',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [prevInteractionId, setPrevInteractionId] = useState<string | undefined>(undefined);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getSavedGeminiApiKey());
  const [hasKey, setHasKey] = useState(() => Boolean(getSavedGeminiApiKey()));
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, busy, open]);

  if (!open) return null;

  const sendPrompt = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || busy) return;

    const userMsg: AiChatItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setBusy(true);

    try {
      const res = await askGeminiCoworker(trimmed, boardContext, prevInteractionId);
      if (res.interactionId) {
        setPrevInteractionId(res.interactionId);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.text,
          modelLabel: res.modelLabel,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Lỗi kết nối Gemini API.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: `Không gọi được Gemini API (${errMsg}). Hãy kiểm tra lại API Key hoặc xóa key để dùng chế độ Trợ lý nhanh nhé.`,
          modelLabel: 'Lỗi API',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiApiKey(apiKeyDraft);
    const saved = Boolean(apiKeyDraft.trim());
    setHasKey(saved);
    setPrevInteractionId(undefined);
    setShowKeyConfig(false);
  };

  return (
    <div
      data-testid="gemini-assistant-panel"
      data-board-interactive="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="animate-modal-pop-in pointer-events-auto fixed bottom-20 right-4 z-[70] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between bg-[#0F172A] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold tracking-wide">Gemini AI · ANCAV</h3>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                  hasKey ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/15 text-slate-300'
                }`}
              >
                {hasKey ? 'gemini-helium' : 'Nhanh'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              {t('Trợ lý làm việc cùng bạn trên bảng', 'AI Co-Worker on your board')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowKeyConfig((v) => !v)}
            title={t('Cài đặt Gemini API Key', 'Configure Gemini API Key')}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showKeyConfig ? 'bg-[#2563EB] text-white' : 'text-slate-300 hover:bg-white/15 hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onClose();
            }}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label={t('Đóng Gemini AI', 'Close Gemini AI')}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Optional Gemini API Key bar */}
      {showKeyConfig && (
        <form
          onSubmit={handleSaveKey}
          className="border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              Gemini API Key (lưu cục bộ trên trình duyệt)
            </span>
            {hasKey && (
              <button
                type="button"
                onClick={() => {
                  setApiKeyDraft('');
                  saveGeminiApiKey('');
                  setHasKey(false);
                  setPrevInteractionId(undefined);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:underline cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                Xóa key
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="AIza..."
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#2563EB] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              Lưu
            </button>
          </div>
        </form>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={busy}
            onClick={() => void sendPrompt(q.prompt)}
            className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer disabled:opacity-50"
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div ref={listRef} className="max-h-[300px] min-h-[190px] space-y-2.5 overflow-y-auto p-3.5 text-xs">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#2563EB] text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              {m.text}
            </div>
            {m.role === 'assistant' && m.id !== 'welcome' && (
              <div className="mt-1 flex items-center gap-2 pl-1">
                <button
                  type="button"
                  onClick={() => onPinTextToBoard(m.text)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] cursor-pointer"
                >
                  <Pin className="h-2.5 w-2.5" />
                  Ghim lên bảng
                </button>
                {m.modelLabel && (
                  <span className="text-[9.5px] text-slate-400">{m.modelLabel}</span>
                )}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />
            <span>Gemini đang suy nghĩ...</span>
          </div>
        )}
      </div>

      {/* Input Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="flex items-center gap-1.5 border-t border-slate-200 bg-white p-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
          placeholder={t('Nhờ Gemini viết ý tưởng, giải bài...', 'Ask Gemini anything...')}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
          aria-label="Gửi"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
