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
import { LiquorBottleSvg } from './RefluxBarVisuals';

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
      className="fixed inset-0 z-[11700] flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Hồ Sơ & Cẩm Nang Pandemonium', 'Pandemonium Profile & Codex')}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl border-2 border-amber-500/55 bg-[linear-gradient(165deg,#210d0f,#0f0608)] text-amber-50 shadow-[0_28px_90px_rgba(0,0,0,0.88)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-500/25 px-5 py-3.5 bg-[#120708]/85">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-900/45 border border-amber-400/55 text-amber-300">
              <Trophy className="h-4 w-4" />
            </span>
            <div>
              <h2 className="reflux-font-display text-sm sm:text-base font-black text-amber-200 tracking-wide">
                {t('Sổ Tửu Quán · Drunken Goddess Codex', 'Pandemonium Codex & Records')}
              </h2>
              <p className="text-[11px] text-amber-200/65">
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
            className="h-8 w-8 rounded-lg border border-amber-500/30 bg-white/5 hover:bg-white/15 flex items-center justify-center cursor-pointer"
            aria-label={t('Đóng', 'Close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-amber-500/20 px-4 py-2 bg-[#16090b]/70 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
              tab === 'profile'
                ? 'border-amber-300/60 bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50 shadow'
                : 'border-transparent text-amber-100/65 hover:bg-white/10'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            {t('Hồ Sơ & Thành Tựu', 'Profile & Achievements')}
          </button>
          <button
            type="button"
            onClick={() => setTab('cards')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
              tab === 'cards'
                ? 'border-amber-300/60 bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50 shadow'
                : 'border-transparent text-amber-100/65 hover:bg-white/10'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {t('8 Chai Rượu & 10 Lá Bài', '8 Bottles & 10 Cards')}
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border ${
              tab === 'rules'
                ? 'border-amber-300/60 bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50 shadow'
                : 'border-transparent text-amber-100/65 hover:bg-white/10'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            {t("Femme's Deception & 7 Tội", "Femme's Deception & 7 Sins")}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'profile' && (
            <>
              {/* Level & Permanent Solo Unlocks */}
              <div className="rounded-2xl p-4 space-y-3 reflux-scoreboard">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg border border-amber-200/70 bg-gradient-to-br from-amber-400 to-rose-700 px-3 py-0.5 reflux-font-score text-lg text-stone-950 shadow">
                      LV.{profile.level}
                    </span>
                    <span className="text-xs font-bold text-amber-200">
                      {profile.level >= REFLUX_MAX_PROFILE_LEVEL
                        ? t('Cấp tối đa!', 'Max Level!')
                        : `${profile.xp} / ${neededXp} XP`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                    <span className="rounded-full bg-rose-950/70 border border-rose-500/45 px-2.5 py-0.5 text-rose-200">
                      🍺 {t(`Max Say: ${baseMaxIntox}`, `Max Intox: ${baseMaxIntox}`)}
                    </span>
                    <span className="rounded-full bg-amber-950/70 border border-amber-400/45 px-2.5 py-0.5 text-amber-200">
                      🕯️ {baseCandles}
                    </span>
                    <span className="rounded-full bg-stone-900 border border-amber-500/35 px-2.5 py-0.5 text-amber-100">
                      🃏 {t(`Tay bài: ${handSize}`, `Hand: ${handSize}`)}
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-black/65 border border-amber-500/20 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-600 to-amber-500 transition-all duration-500"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  {[
                    { label: t('Kỷ lục Solo', 'Best Solo Round'), value: profile.bestSoloRound > 0 ? t(`Tầng ${profile.bestSoloRound}`, `Round ${profile.bestSoloRound}`) : '—' },
                    { label: t('Tổng ly đã uống', 'Total Shots'), value: String(profile.totalDrinks) },
                    { label: 'Overkills', value: String(profile.totalOverkills) },
                    { label: t('Thắng 2v2 / 3v3', '2v2 / 3v3 Wins'), value: `${profile.wins2v2} / ${profile.wins3v3}` },
                    { label: t('Black Bunny', 'Black Bunnies'), value: `🐇 ${profile.bunniesFound}` },
                    { label: t('Chip Khán Giả', 'Spectator Chips'), value: `🪙 ${profile.spectatorChips}` },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-amber-500/20 bg-black/40 px-3 py-2"
                    >
                      <div className="text-[10px] font-semibold text-amber-200/65">{stat.label}</div>
                      <div className="reflux-font-score text-lg leading-tight text-amber-50">{stat.value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4 Endings Gallery */}
              <div className="space-y-2.5">
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-amber-300">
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
                            ? 'border-amber-400/55 bg-[#1a0b0d]/90'
                            : 'border-amber-500/15 bg-black/35 opacity-60'
                        }`}
                        style={unlocked ? { boxShadow: `0 0 18px ${def.accentColor}26` } : undefined}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{unlocked ? def.icon : '🔒'}</span>
                          <span
                            className="reflux-font-display text-xs font-black"
                            style={{ color: unlocked ? def.accentColor : '#A8A29E' }}
                          >
                            {t(def.titleVi, def.titleEn)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-amber-100/75 leading-snug">
                          {unlocked
                            ? t(def.descVi, def.descEn)
                            : id === 'true'
                              ? t('Gợi ý: Tầng 4+, đủ Silver & Golden Key và dùng Pukey Kiss.', 'Hint: Round 4+, both Silver & Golden Keys & Pukey Kiss.')
                              : id === 'overkill'
                                ? t('Gợi ý: Hoàn tất Tầng 4+ với ít nhất 2 Overkill.', 'Hint: Clear Round 4+ with 2+ Overkills.')
                                : id === 'normal'
                                  ? t('Gợi ý: Hoàn tất Tầng 4 và rời khỏi quán.', 'Hint: Clear Round 4 and claim the ending.')
                                  : t('Gợi ý: Gục ngã khi hết Lit Candles.', 'Hint: Black out with 0 Lit Candles.')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 10 Achievements */}
              <div className="space-y-2.5">
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-amber-300">
                  {t('10 Thành Tựu Pandemonium', '10 Pandemonium Achievements')}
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
                            ? 'border-amber-400/55 bg-[#29130b]/60'
                            : 'border-amber-500/15 bg-black/35 opacity-55'
                        }`}
                      >
                        <span className="text-2xl shrink-0">{unlocked ? def.icon : '🔒'}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-xs font-black ${
                                unlocked ? 'text-amber-200' : 'text-stone-300'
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
                          <p className="mt-0.5 text-[10.5px] text-amber-100/75 leading-snug">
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
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-amber-300">
                  {t('Thực Đơn 8 Chai Rượu Địa Ngục', '8 Demonic Bottles Menu')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_DRINK_IDS.map((id) => {
                    const d = DRINK_CATALOG[id];
                    const c = DECEPTION_CARD_CATALOG[d.grantsCard];
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/25 bg-[#160a0b]/85 p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <LiquorBottleSvg drinkId={id} abv={d.abv} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-black text-amber-50 truncate">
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
                        <span className="shrink-0 rounded-xl border border-amber-500/25 bg-black/40 px-2 py-1 text-[10px] font-bold text-amber-100">
                          {c.icon} {t(c.nameVi, c.nameEn)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-amber-300">
                  {t('10 Lá Bài Drunken Deception', '10 Drunken Deception Cards')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_DECEPTION_CARD_IDS.map((id) => {
                    const c = DECEPTION_CARD_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-xl p-3 space-y-1 reflux-tarot-card"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-amber-100 inline-flex items-center gap-1.5">
                            <span className="text-lg">{c.icon}</span>
                            {t(c.nameVi, c.nameEn)}
                          </span>
                          <span className="rounded-full bg-rose-950/75 border border-rose-500/45 px-2 py-0.5 text-[10px] font-black text-rose-200 inline-flex items-center gap-0.5">
                            <Flame className="h-2.5 w-2.5" />
                            {c.requiredIntoxication}
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-100/75 leading-snug">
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
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-rose-300">
                  {t("Luật Quỷ · Femme's Deception", "Rule Breakdown · Femme's Deception")}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['straight', ...CHAOS_BAR_RULE_IDS] as const).map((id) => {
                    const r = BAR_RULE_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-2xl border border-amber-500/25 bg-[#160a0b]/85 p-3 space-y-1"
                      >
                        <div className="text-xs font-black" style={{ color: r.accentColor }}>
                          {r.icon} {t(r.nameVi, r.nameEn)}
                        </div>
                        <p className="text-[11px] text-amber-100/75 leading-snug">
                          {t(r.descVi, r.descEn)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-amber-300">
                  {t('7 Linh Hồn Thất Đại Tội (Solo)', 'Seven Deadly Sins Souls (Solo)')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ALL_SIN_SOUL_IDS.map((id) => {
                    const s = SIN_SOUL_CATALOG[id];
                    return (
                      <div
                        key={id}
                        className="rounded-2xl border border-amber-500/25 bg-[#160a0b]/85 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black" style={{ color: s.accentColor }}>
                            {s.icon} {t(s.nameVi, s.nameEn)}
                          </span>
                          <span className="rounded-full border border-amber-500/35 bg-amber-950/60 px-2 py-0.5 text-[10px] font-black text-amber-200">
                            {s.cost} xu
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-100/75 leading-snug">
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
