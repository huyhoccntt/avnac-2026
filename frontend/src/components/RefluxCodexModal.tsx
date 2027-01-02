import React, { useState } from 'react';
import { BookOpen, Flame, ScrollText, Trophy, X } from 'lucide-react';
import {
  ALL_DECEPTION_CARD_IDS,
  ALL_DRINK_IDS,
  ALL_SIN_SOUL_IDS,
  BAR_RULE_CATALOG,
  CHAOS_BAR_RULE_IDS,
  DECEPTION_CARD_CATALOG,
  DRINK_CATALOG,
  REFLUX_ENDING_CATALOG,
  SIN_SOUL_CATALOG,
  type RefluxEndingId,
} from '../game/drunkenRefluxTypes';
import {
  computeSoloPlayerBaseCandles,
  computeSoloPlayerBaseMaxIntox,
  getSoloHandSize,
} from '../game/drunkenRefluxEngine';
import {
  ALL_REFLUX_ACHIEVEMENT_IDS,
  REFLUX_ACHIEVEMENT_CATALOG,
  REFLUX_MAX_PROFILE_LEVEL,
  xpForNextLevel,
  type RefluxPlayerProfile,
} from '../game/drunkenRefluxProfile';
import { useLanguage } from '../i18n/LanguageContext';

export interface RefluxCodexModalProps {
  open: boolean;
  onClose: () => void;
  profile: RefluxPlayerProfile;
}

type CodexTab = 'profile' | 'cards' | 'rules';

const ENDING_ORDER: RefluxEndingId[] = ['bad', 'normal', 'overkill', 'true'];

export const RefluxCodexModal: React.FC<RefluxCodexModalProps> = ({
  open,
  onClose,
  profile,
}) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<CodexTab>('profile');

  if (!open) return null;

  const neededXp = xpForNextLevel(profile.level);
  const xpPct =
    profile.level >= REFLUX_MAX_PROFILE_LEVEL
      ? 100
      : Math.min(100, Math.round((profile.xp / Math.max(1, neededXp)) * 100));
  const baseMaxIntox = computeSoloPlayerBaseMaxIntox(profile.level);
  const baseCandles = computeSoloPlayerBaseCandles(profile.level);
  const handSize = getSoloHandSize(profile.level);

  return (
    <div
      data-testid="reflux-codex-modal"
      data-board-interactive="true"
      className="fixed inset-0 z-[11700] flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Hồ Sơ & Luật Pandemonium', 'Pandemonium Profile & Codex')}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl border border-amber-400/40 bg-[linear-gradient(160deg,#1F0931,#0B0315)] text-white shadow-[0_24px_80px_rgba(0,0,0,0.8)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 bg-black/35">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-300">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-black text-amber-200">
                {t('Hồ Sơ Tửu Quán & Cẩm Nang', 'Tavern Profile & Codex')}
              </h2>
              <p className="text-[11px] text-violet-200/75">
                {t(
                  `Cấp ${profile.level} · ${profile.unlockedAchievements.length}/${ALL_REFLUX_ACHIEVEMENT_IDS.length} Thành Tựu · ${profile.unlockedEndings.length}/4 Ending`,
                  `LV.${profile.level} · ${profile.unlockedAchievements.length}/${ALL_REFLUX_ACHIEVEMENT_IDS.length} Achievements · ${profile.unlockedEndings.length}/4 Endings`
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="reflux-codex-close-btn"
            onClick={onClose}
            className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label={t('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-white/10 px-4 py-2 bg-black/20 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'profile'
                ? 'bg-gradient-to-r from-amber-500 to-rose-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            {t('Hồ Sơ & Thành Tựu', 'Profile & Achievements')}
          </button>
          <button
            type="button"
            onClick={() => setTab('cards')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'cards'
                ? 'bg-gradient-to-r from-amber-500 to-rose-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {t('8 Rượu & 10 Lá Bài', '8 Drinks & 10 Cards')}
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'rules'
                ? 'bg-gradient-to-r from-amber-500 to-rose-600 text-white shadow'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            {t('Luật Quỷ & 7 Tội Lỗi', 'Bar Rules & 7 Sins')}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'profile' && (
            <>
              {/* Level & Permanent Solo Unlocks */}
              <div className="rounded-2xl border border-amber-400/35 bg-black/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 px-3 py-1 text-sm font-black text-slate-950 shadow">
                      LV.{profile.level}
                    </span>
                    <span className="text-xs font-bold text-amber-200">
                      {profile.level >= REFLUX_MAX_PROFILE_LEVEL
                        ? t('Cấp tối đa!', 'Max Level!')
                        : `${profile.xp} / ${neededXp} XP`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                    <span className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2.5 py-0.5 text-rose-200">
                      🍺 {t(`Max Say: ${baseMaxIntox}`, `Max Intox: ${baseMaxIntox}`)}
                    </span>
                    <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-amber-200">
                      🕯️ {baseCandles}
                    </span>
                    <span className="rounded-full bg-violet-500/20 border border-violet-400/40 px-2.5 py-0.5 text-violet-200">
                      🃏 {t(`Tay bài: ${handSize}`, `Hand: ${handSize}`)}
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-500 to-purple-500 transition-all duration-500"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  {[
                    { label: t('Kỷ lục Solo', 'Best Solo Round'), value: profile.bestSoloRound > 0 ? t(`Màn ${profile.bestSoloRound}`, `Round ${profile.bestSoloRound}`) : '—' },
                    { label: t('Tổng ly đã uống', 'Total Drinks'), value: String(profile.totalDrinks) },
                    { label: 'Overkills', value: String(profile.totalOverkills) },
                    { label: t('Thắng 2v2 / 3v3', '2v2 / 3v3 Wins'), value: `${profile.wins2v2} / ${profile.wins3v3}` },
                    { label: t('Thỏ Đen tìm thấy', 'Bunnies Found'), value: `🐇 ${profile.bunniesFound}` },
                    { label: t('Chip Khán Giả', 'Spectator Chips'), value: `🪙 ${profile.spectatorChips}` },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-2"
                    >
                      <div className="text-[10px] font-semibold text-violet-200/70">{stat.label}</div>
                      <div className="text-sm font-black text-white">{stat.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4 Endings Gallery */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-rose-300">
                  {t('Bộ Sưu Tập 4 Ending (Solo)', 'Solo Endings Gallery (4)')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ENDING_ORDER.map((id) => {
                    const def = REFLUX_ENDING_CATALOG[id];
                    const unlocked = profile.unlockedEndings.includes(id);
                    return (
                      <div
                        key={id}
                        className={`rounded-2xl border p-3 transition-all ${
                          unlocked
                            ? 'border-amber-400/50 bg-black/45'
                            : 'border-white/10 bg-black/25 opacity-60'
                        }`}
                        style={unlocked ? { boxShadow: `0 0 18px ${def.accentColor}28` } : undefined}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{unlocked ? def.icon : '🔒'}</span>
                          <span
                            className="text-xs font-black"
                            style={{ color: unlocked ? def.accentColor : '#94A3B8' }}
                          >
                            {t(def.titleVi, def.titleEn)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-violet-200/80 leading-snug">
                          {unlocked
                            ? t(def.descVi, def.descEn)
                            : id === 'true'
                              ? t('Gợi ý: Màn 4+, đủ 2 Chìa Khóa & dùng Pukey Kiss.', 'Hint: Round 4+, both Keys & use Pukey Kiss.')
                              : id === 'overkill'
                                ? t('Gợi ý: Hoàn tất Màn 4+ với ít nhất 2 Overkill.', 'Hint: Clear Round 4+ with 2+ Overkills.')
                                : id === 'normal'
                                  ? t('Gợi ý: Hoàn tất Màn 4 và chọn kết thúc.', 'Hint: Clear Round 4 and claim the ending.')
                                  : t('Gợi ý: Say gục khi hết Nến Linh Hồn.', 'Hint: Black out with 0 Soul Candles.')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 10 Achievements */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  {t('10 Thành Tựu Tửu Quán', '10 Tavern Achievements')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_REFLUX_ACHIEVEMENT_IDS.map((id) => {
                    const def = REFLUX_ACHIEVEMENT_CATALOG[id];
                    const unlocked = profile.unlockedAchievements.includes(id);
                    return (
                      <div
                        key={id}
                        className={`flex items-start gap-2.5 rounded-2xl border p-3 ${
                          unlocked
                            ? 'border-amber-400/55 bg-amber-950/25'
                            : 'border-white/10 bg-black/25 opacity-55'
                        }`}
                      >
                        <span className="text-2xl shrink-0">{unlocked ? def.icon : '🔒'}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-xs font-black ${
                                unlocked ? 'text-amber-200' : 'text-slate-300'
                              }`}
                            >
                              {t(def.titleVi, def.titleEn)}
                            </span>
                            {unlocked && (
                              <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-black text-emerald-300">
                                ✓
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[10.5px] text-violet-200/80 leading-snug">
                            {t(def.descVi, def.descEn)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'cards' && (
            <>
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
                  {t('Thực Đơn 8 Loại Rượu', '8 Shot Drinks')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_DRINK_IDS.map((id) => {
                    const d = DRINK_CATALOG[id];
                    const c = DECEPTION_CARD_CATALOG[d.grantsCard];
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/12 bg-black/40 p-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-2xl">{d.icon}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {t(d.nameVi, d.nameEn)}
                            </div>
                            <span
                              className="inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-black"
                              style={{ backgroundColor: `${d.color}28`, color: d.color }}
                            >
                              {d.abv} ABV
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-bold text-violet-100">
                          {c.icon} {t(c.nameVi, c.nameEn)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
                  {t('10 Lá Bài Gian Lận (Drunken Deception)', '10 Drunken Deception Cards')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_DECEPTION_CARD_IDS.map((id) => {
                    const c = DECEPTION_CARD_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-2xl border border-white/12 bg-black/40 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-white inline-flex items-center gap-1.5">
                            <span className="text-lg">{c.icon}</span>
                            {t(c.nameVi, c.nameEn)}
                          </span>
                          <span className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[10px] font-black text-rose-200 inline-flex items-center gap-0.5">
                            <Flame className="h-2.5 w-2.5" />
                            {c.requiredIntoxication}
                          </span>
                        </div>
                        <p className="text-[11px] text-violet-200/80 leading-snug">
                          {t(c.descVi, c.descEn)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'rules' && (
            <>
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-rose-300">
                  {t('Luật Quỷ (Rule Breakdown)', 'Bar Rules (Chaos Breakdown)')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['straight', ...CHAOS_BAR_RULE_IDS] as const).map((id) => {
                    const r = BAR_RULE_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-2xl border border-white/15 bg-black/40 p-3 space-y-1"
                      >
                        <div className="text-xs font-black" style={{ color: r.accentColor }}>
                          {r.icon} {t(r.nameVi, r.nameEn)}
                        </div>
                        <p className="text-[11px] text-violet-200/80 leading-snug">
                          {t(r.descVi, r.descEn)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-purple-300">
                  {t('7 Linh Hồn Thất Đại Tội (Solo)', 'Seven Deadly Sins Souls (Solo)')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_SIN_SOUL_IDS.map((id) => {
                    const s = SIN_SOUL_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-2xl border border-white/15 bg-black/40 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black" style={{ color: s.accentColor }}>
                            {s.icon} {t(s.nameVi, s.nameEn)}
                          </span>
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-200">
                            {s.cost} xu
                          </span>
                        </div>
                        <p className="text-[11px] text-violet-200/80 leading-snug">
                          {t(s.descVi, s.descEn)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
