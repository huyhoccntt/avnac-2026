import React, { useEffect, useRef, useState } from 'react';
import {
  Coffee,
  Music,
  Pause,
  Play,
  RotateCcw,
  Send,
  TrainFront,
  VolumeX,
  X,
} from 'lucide-react';
import { LofiChillPlayer, playCuteSound, type EmoteSoundKind } from '../utils/soundFx';

interface StudyChillWidgetProps {
  open: boolean;
  suppressAudio?: boolean;
  isFollowTrainActive: boolean;
  onlineCount: number;
  onToggleFollowTrain: () => void;
  onTriggerEmote: (reactionId: string) => void;
  onCheckInGoal: (goalText: string) => void;
  onClose: () => void;
}

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

const QUICK_EMOTES: { id: string; emoji: string; label: string; sound: EmoteSoundKind }[] = [
  { id: 'heart', emoji: '❤️', label: 'Thả tim', sound: 'heart' },
  { id: 'spark', emoji: '✨', label: 'Quá đỉnh', sound: 'spark' },
  { id: 'idea', emoji: '💡', label: 'Hiểu rồi', sound: 'idea' },
  { id: 'question', emoji: '❓', label: 'Hỏi nhẹ', sound: 'question' },
  { id: 'wave', emoji: '👋', label: 'Xin chào', sound: 'wave' },
];

function formatTimer(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StudyChillWidget: React.FC<StudyChillWidgetProps> = ({
  open,
  suppressAudio = false,
  isFollowTrainActive,
  onlineCount,
  onToggleFollowTrain,
  onTriggerEmote,
  onCheckInGoal,
  onClose,
}) => {
  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);
  const [lofiOn, setLofiOn] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [activeGoal, setActiveGoal] = useState<string | null>(null);

  const lofiRef = useRef<LofiChillPlayer | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playCuteSound('bell');
          const nextPhase = phase === 'focus' ? 'break' : 'focus';
          setPhase(nextPhase);
          setRunning(false);
          return nextPhase === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase]);

  useEffect(() => {
    return () => {
      lofiRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (suppressAudio && lofiOn) {
      lofiRef.current?.stop();
      setLofiOn(false);
    }
  }, [suppressAudio, lofiOn]);

  const toggleLofi = () => {
    if (!lofiRef.current) {
      lofiRef.current = new LofiChillPlayer();
    }
    if (lofiOn) {
      lofiRef.current.stop();
      setLofiOn(false);
    } else {
      lofiRef.current.start();
      setLofiOn(true);
    }
  };

  const handleResetTimer = () => {
    setRunning(false);
    setSecondsLeft(phase === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
  };

  const handleSwitchPhase = (next: 'focus' | 'break') => {
    setPhase(next);
    setRunning(false);
    setSecondsLeft(next === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
  };

  const handleSubmitGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = goalInput.trim();
    if (!cleaned) return;
    setActiveGoal(cleaned);
    setGoalInput('');
    playCuteSound('idea');
    onCheckInGoal(cleaned);
  };

  if (!open) return null;

  return (
    <div
      data-board-interactive="true"
      data-testid="study-chill-widget"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed top-28 right-4 z-40 w-[300px] bg-white/95 backdrop-blur-md border border-slate-200 shadow-2xl animate-modal-pop-in"
    >
      <div className="px-3.5 py-2.5 bg-[#0F172A] text-white flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Coffee className="h-3.5 w-3.5 text-[#FACC15]" />
          <span className="font-mono-tech text-[10px] font-bold tracking-[0.14em] uppercase">
            STUDY WITH ME & TRAIN
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng Study With Me"
          className="text-slate-400 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3.5 space-y-3.5">
        {/* Pomodoro + Lofi Chill */}
        <div className="p-3 bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => handleSwitchPhase('focus')}
                className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                  phase === 'focus'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                Học 25p
              </button>
              <button
                type="button"
                onClick={() => handleSwitchPhase('break')}
                className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                  phase === 'break'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                Nghỉ 5p
              </button>
            </div>
            <button
              type="button"
              onClick={toggleLofi}
              className={`px-2 py-0.5 text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                lofiOn
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
              title="Bật/tắt nhạc Lofi Chill không bản quyền"
            >
              {lofiOn ? <Music className="h-3 w-3 animate-pulse" /> : <VolumeX className="h-3 w-3" />}
              <span>{lofiOn ? 'Lofi ON' : 'Lofi'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-2xl font-extrabold text-[#111827] tracking-wider">
              {formatTimer(secondsLeft)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="h-8 px-3 bg-[#111827] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{running ? 'Tạm dừng' : 'Bắt đầu'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetTimer}
                aria-label="Đặt lại đồng hồ"
                className="h-8 w-8 border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Check-in "Hôm nay tui học..." */}
        <form onSubmit={handleSubmitGoal} className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-700">
            Check-in mục tiêu hôm nay
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              maxLength={60}
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="vd: Ôn Toán 45p / Vẽ Chibi..."
              className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="h-8 px-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1"
            >
              <Send className="h-3 w-3" />
              <span>Gửi</span>
            </button>
          </div>
          {activeGoal && (
            <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 truncate">
              🎯 Đang tập trung: <strong>{activeGoal}</strong>
            </p>
          )}
        </form>

        {/* Đoàn Tàu Chibi (Follow Train) */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <button
            type="button"
            onClick={() => {
              playCuteSound('train');
              onToggleFollowTrain();
            }}
            className={`w-full h-9 px-3 text-xs font-bold flex items-center justify-center gap-2 border transition-all ${
              isFollowTrainActive
                ? 'bg-pink-600 border-pink-700 text-white shadow-sm'
                : 'bg-pink-50 hover:bg-pink-100 border-pink-200 text-pink-800'
            }`}
          >
            <TrainFront className="h-4 w-4" />
            <span>
              {isFollowTrainActive
                ? `Đoàn Tàu Chibi ĐANG CHẠY (${onlineCount} online)`
                : 'Bật Đoàn Tàu Chibi (Bám đuôi)'}
            </span>
          </button>

          {/* Quick Emote Bar with Sound FX */}
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-wider text-slate-400 mb-1.5">
              Emote nhanh (có âm thanh)
            </p>
            <div className="grid grid-cols-5 gap-1">
              {QUICK_EMOTES.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  title={em.label}
                  onClick={() => {
                    playCuteSound(em.sound);
                    onTriggerEmote(em.id);
                  }}
                  className="h-9 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-base flex items-center justify-center transition-transform active:scale-90"
                >
                  {em.emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
