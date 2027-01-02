import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  ChevronRight,
  Coins,
  Crown,
  Eye,
  EyeOff,
  Flame,
  LogOut,
  MessageSquare,
  Music,
  RefreshCw,
  Send,
  Shield,
  ShoppingBag,
  Sparkles,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wine,
  X,
} from 'lucide-react';
import { getChibiById } from '../data/chibiRoster';
import {
  applyClientAction,
  buildLiveSummary,
  computeNextBotAction,
  createRefluxLobby,
  finishShuffle,
  getEffectiveCardRequirement,
  getFreeRerollLimit,
  removeSpectator,
  resolveSoloEnding,
  startMatch,
  transferHostIfNeeded,
} from '../game/drunkenRefluxEngine';
import {
  BAR_RULE_CATALOG,
  DECEPTION_CARD_CATALOG,
  DRINK_CATALOG,
  FEMME_SOULE_REFLUX_SPRITES,
  REFLUX_ENDING_CATALOG,
  REFLUX_REROLL_COST,
  SIN_SOUL_CATALOG,
  type RefluxChatEntry,
  type RefluxCheerBurst,
  type RefluxClientAction,
  type RefluxEntryIntent,
  type RefluxLiveSummary,
  type RefluxMatchState,
  type RefluxMode,
  type RefluxSeat,
  type RefluxTeam,
  type RefluxUserIdentity,
} from '../game/drunkenRefluxTypes';
import {
  evaluateProfileProgress,
  loadRefluxBgmVolume,
  loadRefluxProfile,
  REFLUX_ACHIEVEMENT_CATALOG,
  saveRefluxBgmVolume,
  saveRefluxProfile,
  type RefluxAchievementId,
  type RefluxPlayerProfile,
} from '../game/drunkenRefluxProfile';
import { useLanguage } from '../i18n/LanguageContext';
import {
  isSoundEnabled,
  PandemoniumMusicPlayer,
  playRefluxSound,
  setSoundEnabled,
  type PandemoniumMusicIntensity,
} from '../utils/soundFx';
import { getTransparentSpriteUrl } from '../utils/spriteCutout';
import { RefluxCodexModal } from './RefluxCodexModal';
import {
  LiquorBottleSvg,
  PandemoniumBarBackdrop,
  ShotGlassSvg,
  SoulCandleCluster,
} from './RefluxBarVisuals';

interface SocketEmitterLike {
  on: (event: string, listener: (...args: any[]) => void) => unknown;
  off: (event: string, listener?: (...args: any[]) => void) => unknown;
  emit: (event: string, ...args: any[]) => unknown;
}

export interface DrunkenRefluxArenaProps {
  open: boolean;
  entryIntent: RefluxEntryIntent;
  roomId: string;
  selfUser: RefluxUserIdentity;
  socket: SocketEmitterLike | null;
  initialLiveState: RefluxMatchState | null;
  initialLiveSummary: RefluxLiveSummary | null;
  onSummaryChange: (summary: RefluxLiveSummary | null) => void;
  onClose: () => void;
}

const CHEER_PRESETS: Array<{ emoji: string; labelVi: string; labelEn: string }> = [
  { emoji: '🍻', labelVi: 'Cạn ly!', labelEn: 'Cheers!' },
  { emoji: '🔥', labelVi: 'Căng quá!', labelEn: 'Hype!' },
  { emoji: '💀', labelVi: 'Trào ngược!', labelEn: 'Reflux!' },
  { emoji: '😈', labelVi: 'Ép uống!', labelEn: 'Drink it!' },
  { emoji: '👑', labelVi: 'Quá đỉnh!', labelEn: 'Clutch!' },
];

const BET_AMOUNTS = [10, 25, 50] as const;

function getSeatAvatarSrc(seat: RefluxSeat, femmeSprites: Record<string, string>): string {
  if (seat.isBoss) {
    const ratio = seat.intoxication / Math.max(1, seat.maxIntoxication);
    if (seat.knockedOut || ratio >= 0.85) return femmeSprites.drunk ?? FEMME_SOULE_REFLUX_SPRITES.drunk;
    if (ratio >= 0.55) return femmeSprites.angry ?? FEMME_SOULE_REFLUX_SPRITES.angry;
    if (ratio >= 0.25) return femmeSprites.sip ?? FEMME_SOULE_REFLUX_SPRITES.sip;
    return femmeSprites.toast ?? FEMME_SOULE_REFLUX_SPRITES.toast;
  }
  return getChibiById(seat.avatarId || 'nian').image;
}

export const DrunkenRefluxArena: React.FC<DrunkenRefluxArenaProps> = ({
  open,
  entryIntent,
  roomId,
  selfUser,
  socket,
  initialLiveState,
  initialLiveSummary,
  onSummaryChange,
  onClose,
}) => {
  const { t } = useLanguage();
  const [matchState, setMatchState] = useState<RefluxMatchState | null>(null);
  const matchStateRef = useRef<RefluxMatchState | null>(null);
  matchStateRef.current = matchState;

  const [profile, setProfile] = useState<RefluxPlayerProfile>(() => loadRefluxProfile());
  const profileRef = useRef<RefluxPlayerProfile>(profile);
  profileRef.current = profile;

  const [codexOpen, setCodexOpen] = useState(false);
  const [toastBanner, setToastBanner] = useState<{
    id: string;
    icon: string;
    titleVi: string;
    titleEn: string;
    descVi: string;
    descEn: string;
    tone: 'achievement' | 'bet' | 'level';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [waitingForLive, setWaitingForLive] = useState(false);
  const [noLiveMatchFound, setNoLiveMatchFound] = useState(false);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [spectatorXRayOn, setSpectatorXRayOn] = useState(true);
  const [showSpectatorList, setShowSpectatorList] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'log' | 'chat'>('log');
  const [chatEntries, setChatEntries] = useState<RefluxChatEntry[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [cheers, setCheers] = useState<RefluxCheerBurst[]>([]);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [musicOn, setMusicOn] = useState<boolean>(true);
  const [musicVolume, setMusicVolume] = useState<number>(() => loadRefluxBgmVolume());
  const [musicIntensityLabel, setMusicIntensityLabel] = useState<PandemoniumMusicIntensity>('lobby');
  const [showMusicPopover, setShowMusicPopover] = useState(false);
  const [betAmount, setBetAmount] = useState<number>(25);
  const [revealReady, setRevealReady] = useState<boolean>(false);
  const musicRef = useRef<PandemoniumMusicPlayer | null>(null);
  const [shakeActive, setShakeActive] = useState(false);
  const [femmeSprites, setFemmeSprites] = useState<Record<string, string>>({
    toast: FEMME_SOULE_REFLUX_SPRITES.toast,
    sip: FEMME_SOULE_REFLUX_SPRITES.sip,
    coin: FEMME_SOULE_REFLUX_SPRITES.coin,
    drunk: FEMME_SOULE_REFLUX_SPRITES.drunk,
    angry: FEMME_SOULE_REFLUX_SPRITES.angry,
  });

  const lastPhaseRef = useRef<string | null>(null);
  // Incremental tracking refs to persist profile progress cleanly without double-counting
  const trackedMatchIdRef = useRef<string | null>(null);
  const prevProfilePhaseRef = useRef<string | null>(null);
  const prevXpRef = useRef<number>(0);
  const prevDrinksRef = useRef<number>(0);
  const prevOverkillsRef = useRef<number>(0);
  const prevCardsPlayedRef = useRef<number>(0);
  const prevRevivesRef = useRef<number>(0);
  const prevBunniesRef = useRef<number>(0);
  const prevPukeyCountRef = useRef<number>(0);
  const prevRoundClearedRef = useRef<number>(0);
  const settledMatchIdsRef = useRef<Set<string>>(new Set());
  const settledBetMatchIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback(
    (payload: {
      icon: string;
      titleVi: string;
      titleEn: string;
      descVi: string;
      descEn: string;
      tone: 'achievement' | 'bet' | 'level';
    }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToastBanner({ id: `${Date.now()}`, ...payload });
      toastTimerRef.current = window.setTimeout(() => {
        setToastBanner(null);
        toastTimerRef.current = null;
      }, 4000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const commitProfileUpdate = useCallback(
    (update: Parameters<typeof evaluateProfileProgress>[1]) => {
      const result = evaluateProfileProgress(profileRef.current, update);
      profileRef.current = result.profile;
      setProfile(result.profile);
      saveRefluxProfile(result.profile);

      if (result.newlyUnlocked.length > 0) {
        const firstId: RefluxAchievementId = result.newlyUnlocked[0];
        const def = REFLUX_ACHIEVEMENT_CATALOG[firstId];
        playRefluxSound('achievement');
        showToast({
          icon: def.icon,
          titleVi: `Thành tựu mới: ${def.titleVi}`,
          titleEn: `Unlocked: ${def.titleEn}`,
          descVi: def.descVi,
          descEn: def.descEn,
          tone: 'achievement',
        });
      } else if (result.leveledUp) {
        playRefluxSound('achievement');
        showToast({
          icon: '⬆️',
          titleVi: `Lên Cấp Tửu Quán LV.${result.profile.level}!`,
          titleEn: `Tavern Level Up! LV.${result.profile.level}`,
          descVi: 'Tăng giới hạn say & phần thưởng khởi đầu Solo!',
          descEn: 'Boosted starting Max Intoxication & Solo perks!',
          tone: 'level',
        });
      }
      return result;
    },
    [showToast]
  );

  // Preload transparent Femme Soule expressions
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (Object.keys(FEMME_SOULE_REFLUX_SPRITES) as Array<keyof typeof FEMME_SOULE_REFLUX_SPRITES>).forEach(
      (key) => {
        const src = FEMME_SOULE_REFLUX_SPRITES[key];
        void getTransparentSpriteUrl(src).then((url) => {
          if (!cancelled) {
            setFemmeSprites((prev) => (prev[key] === url ? prev : { ...prev, [key]: url }));
          }
        });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [open]);

  const broadcastState = useCallback(
    (next: RefluxMatchState, ended = false) => {
      matchStateRef.current = next;
      setMatchState(next);
      const summary = buildLiveSummary(next, ended);
      onSummaryChange(ended ? null : summary);
      socket?.emit('reflux:state', next);
      socket?.emit('reflux:presence', summary);
    },
    [onSummaryChange, socket]
  );

  // Initialize match state on open based on entryIntent
  useEffect(() => {
    if (!open) return;
    setSelectedCardId(null);
    setNoLiveMatchFound(false);
    setChatEntries([]);
    setCheers([]);

    const freshCached =
      initialLiveState && Date.now() - initialLiveState.updatedAt < 30_000
        ? initialLiveState
        : null;

    if (entryIntent === 'solo') {
      const lobby = createRefluxLobby({
        matchId: `reflux_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        roomId,
        host: selfUser,
        mode: 'solo',
        soloLevel: profileRef.current.level,
      });
      const started = startMatch(lobby);
      broadcastState(started);
      playRefluxSound('clink');
      return;
    }

    if (entryIntent === 'spectate') {
      if (freshCached) {
        setMatchState(freshCached);
        matchStateRef.current = freshCached;
        socket?.emit('reflux:action', {
          matchId: freshCached.matchId,
          action: { type: 'spectate_join' } satisfies RefluxClientAction,
        });
        setWaitingForLive(false);
        return;
      }
      setWaitingForLive(true);
      socket?.emit('reflux:sync-request', { intent: 'spectate' });
      const timer = window.setTimeout(() => {
        if (!matchStateRef.current) {
          setWaitingForLive(false);
          setNoLiveMatchFound(true);
        }
      }, 650);
      return () => window.clearTimeout(timer);
    }

    // entryIntent === 'lobby'
    if (freshCached && freshCached.hostId !== selfUser.id) {
      setMatchState(freshCached);
      matchStateRef.current = freshCached;
      socket?.emit('reflux:action', {
        matchId: freshCached.matchId,
        action: { type: 'spectate_join' } satisfies RefluxClientAction,
      });
      setWaitingForLive(false);
      return;
    }

    if (initialLiveSummary && !initialLiveSummary.ended && initialLiveSummary.hostId !== selfUser.id) {
      setWaitingForLive(true);
      socket?.emit('reflux:sync-request', { intent: 'lobby' });
      const timer = window.setTimeout(() => {
        if (!matchStateRef.current) {
          setWaitingForLive(false);
          const created = createRefluxLobby({
            matchId: `reflux_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            roomId,
            host: selfUser,
            mode: '2v2',
            soloLevel: profileRef.current.level,
          });
          broadcastState(created);
        }
      }, 500);
      return () => window.clearTimeout(timer);
    }

    const created = createRefluxLobby({
      matchId: `reflux_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      roomId,
      host: selfUser,
      mode: '2v2',
      soloLevel: profileRef.current.level,
    });
    broadcastState(created);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entryIntent, roomId]);

  // Listen to realtime reflux:* events
  useEffect(() => {
    if (!open || !socket) return;

    const onRemoteState = (incoming: RefluxMatchState) => {
      if (!incoming || !incoming.matchId) return;
      const cur = matchStateRef.current;
      // Ignore stale packets
      if (cur && cur.matchId === incoming.matchId && incoming.updatedAt < cur.updatedAt) return;
      // Avoid overwriting own active Solo run unless user entered as spectate/lobby
      if (cur && cur.hostId === selfUser.id && cur.mode === 'solo' && incoming.matchId !== cur.matchId) {
        return;
      }
      setWaitingForLive(false);
      setNoLiveMatchFound(false);
      matchStateRef.current = incoming;
      setMatchState(incoming);
      onSummaryChange(buildLiveSummary(incoming));
    };

    const onRemoteAction = (payload: {
      matchId?: string;
      action?: RefluxClientAction;
      sender?: RefluxUserIdentity;
    }) => {
      const cur = matchStateRef.current;
      if (!cur || cur.hostId !== selfUser.id) return;
      if (!payload?.action || !payload.sender?.id) return;
      if (payload.matchId && payload.matchId !== cur.matchId) return;
      const next = applyClientAction(cur, payload.action, payload.sender);
      if (next !== cur) {
        broadcastState(next);
      }
    };

    const onSyncRequest = () => {
      const cur = matchStateRef.current;
      if (!cur || cur.hostId !== selfUser.id) return;
      socket.emit('reflux:state', cur);
      socket.emit('reflux:presence', buildLiveSummary(cur));
    };

    const onCheer = (cheer: RefluxCheerBurst) => {
      if (!cheer?.id) return;
      setCheers((prev) => [...prev.slice(-11), cheer]);
      window.setTimeout(() => {
        setCheers((prev) => prev.filter((c) => c.id !== cheer.id));
      }, 3200);
    };

    const onChat = (entry: RefluxChatEntry) => {
      if (!entry?.id) return;
      setChatEntries((prev) => (prev.some((m) => m.id === entry.id) ? prev : [...prev.slice(-49), entry]));
    };

    socket.on('reflux:state', onRemoteState);
    socket.on('reflux:action', onRemoteAction);
    socket.on('reflux:sync-request', onSyncRequest);
    socket.on('reflux:cheer', onCheer);
    socket.on('reflux:chat', onChat);

    return () => {
      socket.off('reflux:state', onRemoteState);
      socket.off('reflux:action', onRemoteAction);
      socket.off('reflux:sync-request', onSyncRequest);
      socket.off('reflux:cheer', onCheer);
      socket.off('reflux:chat', onChat);
    };
  }, [open, socket, selfUser.id, broadcastState, onSummaryChange]);

  // Host presence heartbeat (every 12s) so portal badge stays fresh for newcomers
  useEffect(() => {
    if (!open || !matchState || matchState.hostId !== selfUser.id) return;
    const id = window.setInterval(() => {
      const cur = matchStateRef.current;
      if (cur && cur.hostId === selfUser.id) {
        socket?.emit('reflux:presence', buildLiveSummary(cur));
      }
    }, 12_000);
    return () => window.clearInterval(id);
  }, [open, matchState?.hostId, matchState?.matchId, selfUser.id, socket]);

  // Dedicated Pandemonium Bar soundtrack lifecycle (auto-plays on open, stops cleanly on exit)
  useEffect(() => {
    if (!open) {
      musicRef.current?.stop();
      musicRef.current = null;
      return;
    }
    const player = new PandemoniumMusicPlayer();
    player.setVolume(musicVolume / 100);
    player.setMuted(!musicOn);
    player.start();
    musicRef.current = player;
    return () => {
      player.stop();
      if (musicRef.current === player) musicRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    musicRef.current?.setMuted(!musicOn);
  }, [musicOn]);

  useEffect(() => {
    saveRefluxBgmVolume(musicVolume);
    musicRef.current?.setVolume(musicVolume / 100);
  }, [musicVolume]);

  useEffect(() => {
    if (!open || !matchState) return;
    const anyHighIntox = matchState.seats.some(
      (s) => !s.knockedOut && s.intoxication / Math.max(1, s.maxIntoxication) >= 0.7
    );
    const nextIntensity: PandemoniumMusicIntensity =
      matchState.phase === 'lobby' || matchState.phase === 'shop'
        ? 'lobby'
        : anyHighIntox
          ? 'tension'
          : 'normal';
    musicRef.current?.setIntensity(nextIntensity);
    setMusicIntensityLabel(nextIntensity);
  }, [open, matchState]);

  // Persistent tavern profile, XP, achievements & spectator bet settlement
  useEffect(() => {
    if (!open || !matchState) return;

    const mySeat = matchState.seats.find((s) => s.playerId === selfUser.id && !s.isBot) ?? null;

    if (
      trackedMatchIdRef.current !== matchState.matchId ||
      matchState.phase === 'lobby' ||
      (prevProfilePhaseRef.current === 'gameover' && matchState.phase !== 'gameover')
    ) {
      trackedMatchIdRef.current = matchState.matchId;
      settledMatchIdsRef.current.delete(matchState.matchId);
      settledBetMatchIdsRef.current.delete(matchState.matchId);
      prevXpRef.current = mySeat?.xpEarned ?? 0;
      prevDrinksRef.current = mySeat?.drinksTaken ?? 0;
      prevOverkillsRef.current = mySeat?.overkills ?? 0;
      prevCardsPlayedRef.current = matchState.cardsPlayedCount ?? 0;
      prevRevivesRef.current = matchState.revivesUsedThisMatch ?? 0;
      prevBunniesRef.current = matchState.bunniesFoundCount ?? 0;
      prevPukeyCountRef.current = matchState.pukeyKissUsedCount ?? 0;
      prevRoundClearedRef.current = 0;
    }

    if (mySeat) {
      const xpDelta = Math.max(0, (mySeat.xpEarned ?? 0) - prevXpRef.current);
      const drinksDelta = Math.max(0, (mySeat.drinksTaken ?? 0) - prevDrinksRef.current);
      const overkillsDelta = Math.max(0, (mySeat.overkills ?? 0) - prevOverkillsRef.current);
      const cardsDelta =
        matchState.mode === 'solo'
          ? Math.max(0, (matchState.cardsPlayedCount ?? 0) - prevCardsPlayedRef.current)
          : 0;
      const revived = (matchState.revivesUsedThisMatch ?? 0) > prevRevivesRef.current;
      const foundBunny =
        matchState.mode === 'solo' &&
        (matchState.bunniesFoundCount ?? 0) > prevBunniesRef.current;
      const usedPukey =
        matchState.mode === 'solo' &&
        (matchState.pukeyKissUsedCount ?? 0) > prevPukeyCountRef.current;
      const hitAbv99 =
        (matchState.maxGlassAbvHit ?? 0) >= 99 &&
        !profileRef.current.unlockedAchievements.includes('abv_99');
      const soloRoundCleared =
        matchState.mode === 'solo' &&
        matchState.phase === 'shop' &&
        matchState.round > prevRoundClearedRef.current
          ? matchState.round
          : 0;
      const sinSoulsCount =
        matchState.mode === 'solo' ? (matchState.sinSouls ?? []).length : 0;
      const shouldCheckSinCollector =
        sinSoulsCount >= 3 && !profileRef.current.unlockedAchievements.includes('sin_collector');

      const isEndingNow =
        matchState.phase === 'gameover' && !settledMatchIdsRef.current.has(matchState.matchId);
      const wonTeamMode =
        isEndingNow && matchState.mode !== 'solo' && matchState.winnerTeam === mySeat.team
          ? matchState.mode
          : undefined;
      const unlockedEnding =
        isEndingNow && matchState.mode === 'solo' ? matchState.endingId ?? null : null;

      if (
        xpDelta > 0 ||
        drinksDelta > 0 ||
        overkillsDelta > 0 ||
        cardsDelta > 0 ||
        revived ||
        foundBunny ||
        usedPukey ||
        hitAbv99 ||
        soloRoundCleared > 0 ||
        shouldCheckSinCollector ||
        wonTeamMode ||
        unlockedEnding
      ) {
        if (isEndingNow) settledMatchIdsRef.current.add(matchState.matchId);
        prevXpRef.current = mySeat.xpEarned ?? 0;
        prevDrinksRef.current = mySeat.drinksTaken ?? 0;
        prevOverkillsRef.current = mySeat.overkills ?? 0;
        if (matchState.mode === 'solo') {
          prevCardsPlayedRef.current = matchState.cardsPlayedCount ?? 0;
          prevBunniesRef.current = matchState.bunniesFoundCount ?? 0;
          prevPukeyCountRef.current = matchState.pukeyKissUsedCount ?? 0;
        }
        prevRevivesRef.current = matchState.revivesUsedThisMatch ?? 0;
        if (soloRoundCleared > 0) prevRoundClearedRef.current = soloRoundCleared;

        commitProfileUpdate({
          xpDelta,
          drinksDelta,
          cardsPlayedDelta: cardsDelta,
          overkillsDelta,
          soloRoundCleared: soloRoundCleared > 0 ? soloRoundCleared : undefined,
          wonMode: wonTeamMode,
          wonPukeyKiss: usedPukey,
          hitAbv99,
          revivedWithCandle: revived,
          foundBunny,
          sinSoulsCount,
          unlockedEnding,
        });
      }
    }

    // Spectator live prediction bet settlement on gameover (deduplicated per matchId)
    if (
      matchState.phase === 'gameover' &&
      !mySeat &&
      matchState.winnerTeam &&
      !settledBetMatchIdsRef.current.has(matchState.matchId)
    ) {
      const myBet = matchState.spectatorBets?.[selfUser.id];
      if (myBet) {
        settledBetMatchIdsRef.current.add(matchState.matchId);
        if (myBet.team === matchState.winnerTeam) {
          const payout = myBet.amount * 2;
          commitProfileUpdate({ spectatorChipsDelta: payout, spectatorBetWon: true });
          playRefluxSound('coin');
          showToast({
            icon: '🎉',
            titleVi: `Dự đoán chuẩn xác! +${payout} chip!`,
            titleEn: `Prediction Won! +${payout} chips!`,
            descVi: `${myBet.team === 'A' ? 'Team Đỏ' : 'Team Xanh'} đã chiến thắng!`,
            descEn: `${myBet.team === 'A' ? 'Red Team' : 'Blue Team'} took the match!`,
            tone: 'bet',
          });
        } else {
          showToast({
            icon: '💔',
            titleVi: `Tiếc quá! Mất ${myBet.amount} chip cược.`,
            titleEn: `Missed prediction (-${myBet.amount} chips).`,
            descVi: 'Thử lại ở bàn rượu kế tiếp nhé!',
            descEn: 'Try again on the next round!',
            tone: 'bet',
          });
        }
      }
    }

    prevProfilePhaseRef.current = matchState.phase;
  }, [open, matchState, selfUser.id, commitProfileUpdate, showToast]);

  // 2-stage dramatic reveal timer in resolve phase
  useEffect(() => {
    if (!open || matchState?.phase !== 'resolve') {
      setRevealReady(false);
      return;
    }
    setRevealReady(false);
    const timer = window.setTimeout(() => setRevealReady(true), 620);
    return () => window.clearTimeout(timer);
  }, [open, matchState?.phase, matchState?.turnNumber, matchState?.round]);

  // Sound effects & dramatic screen shake on phase transitions
  useEffect(() => {
    if (!matchState) return;
    const prev = lastPhaseRef.current;
    lastPhaseRef.current = matchState.phase;
    if (prev === matchState.phase) return;
    if (matchState.phase === 'shuffle') {
      playRefluxSound('shuffle');
    } else if (matchState.phase === 'resolve' && matchState.lastResolution) {
      if (matchState.lastResolution.targetOverkill || matchState.lastResolution.activeOverkill) {
        playRefluxSound('overkill');
        setShakeActive(true);
        window.setTimeout(() => setShakeActive(false), 620);
      } else if (matchState.lastResolution.targetKo || matchState.lastResolution.activeKo) {
        playRefluxSound('reflux');
        setShakeActive(true);
        window.setTimeout(() => setShakeActive(false), 520);
      } else {
        playRefluxSound('clink');
      }
    } else if (matchState.phase === 'shop') {
      playRefluxSound('coin');
    }
  }, [matchState]);

  // Host automated timers: shuffle animation -> pick, Bot AI decisions, resolve auto-advance
  useEffect(() => {
    if (!open || !matchState || matchState.hostId !== selfUser.id) return;

    if (matchState.phase === 'shuffle') {
      const timer = window.setTimeout(() => {
        const cur = matchStateRef.current;
        if (cur && cur.phase === 'shuffle' && cur.hostId === selfUser.id) {
          broadcastState(finishShuffle(cur));
        }
      }, 950);
      return () => window.clearTimeout(timer);
    }

    if (matchState.phase === 'offer' || matchState.phase === 'pick') {
      const activeSeat = matchState.seats.find((s) => s.seatKey === matchState.activeSeatKey);
      if (activeSeat?.isBot) {
        const timer = window.setTimeout(() => {
          const cur = matchStateRef.current;
          if (!cur || cur.hostId !== selfUser.id) return;
          const botAction = computeNextBotAction(cur);
          if (botAction) {
            const next = applyClientAction(cur, botAction, selfUser);
            if (botAction.type === 'play_card') playRefluxSound('card');
            broadcastState(next);
          }
        }, 850);
        return () => window.clearTimeout(timer);
      }
    }

    if (matchState.phase === 'resolve' && matchState.mode !== 'solo') {
      const timer = window.setTimeout(() => {
        const cur = matchStateRef.current;
        if (cur && cur.phase === 'resolve' && cur.hostId === selfUser.id) {
          broadcastState(applyClientAction(cur, { type: 'advance' }, selfUser));
        }
      }, 3000);
      return () => window.clearTimeout(timer);
    }
  }, [open, matchState, selfUser, broadcastState]);

  const dispatchAction = useCallback(
    (action: RefluxClientAction) => {
      const cur = matchStateRef.current;
      if (!cur) return;
      if (action.type === 'play_card') playRefluxSound('card');
      if (action.type === 'buy_shop' || action.type === 'place_bet') playRefluxSound('coin');
      if (action.type === 'buy_sin_soul') playRefluxSound('sin');
      if (action.type === 'find_bunny') playRefluxSound('achievement');
      if (cur.hostId === selfUser.id) {
        const next = applyClientAction(cur, action, selfUser);
        if (next !== cur) {
          broadcastState(next);
        }
      } else {
        socket?.emit('reflux:action', { matchId: cur.matchId, action });
      }
    },
    [selfUser, socket, broadcastState]
  );

  // Consolidated keyboard shortcuts: Escape, M (music), R (reroll), Space/Enter (lock-in/advance), 1/2/3 (glass)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (codexOpen) {
          e.preventDefault();
          e.stopPropagation();
          setCodexOpen(false);
          return;
        }
        if (showMusicPopover) {
          setShowMusicPopover(false);
          return;
        }
        if (selectedCardId) {
          setSelectedCardId(null);
          return;
        }
      }

      if (codexOpen) return;

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        musicRef.current?.ensureUnlocked();
        setMusicOn((v) => !v);
        return;
      }

      const cur = matchStateRef.current;
      if (!cur) return;
      const mySeat = cur.seats.find((s) => s.playerId === selfUser.id && !s.isBot);
      const isTurn = Boolean(mySeat && cur.activeSeatKey === mySeat.seatKey);

      if ((e.key === 'r' || e.key === 'R') && cur.phase === 'offer' && isTurn) {
        e.preventDefault();
        dispatchAction({ type: 'reroll' });
        return;
      }

      if (e.key === ' ' || e.key === 'Enter') {
        if (cur.phase === 'offer' && isTurn) {
          e.preventDefault();
          e.stopPropagation();
          dispatchAction({ type: 'lock_in' });
          return;
        }
        if (cur.mode === 'solo' && cur.phase === 'resolve' && revealReady && cur.hostId === selfUser.id) {
          e.preventDefault();
          e.stopPropagation();
          dispatchAction({ type: 'advance' });
          return;
        }
      }

      if (cur.phase === 'pick' && isTurn && (e.key === '1' || e.key === '2' || e.key === '3')) {
        const idx = (Number(e.key) - 1) as 0 | 1 | 2;
        const g = cur.glasses[idx];
        if (!g || g.smashed || cur.turnModifiers.pickedGlassIndices.includes(idx)) return;
        e.preventDefault();
        if (selectedCardId && mySeat) {
          const inst = mySeat.hand.find((c) => c.instanceId === selectedCardId);
          if (inst && DECEPTION_CARD_CATALOG[inst.cardId].needsGlassTarget) {
            dispatchAction({
              type: 'play_card',
              cardInstanceId: inst.instanceId,
              targetGlassIndex: idx,
            });
            setSelectedCardId(null);
            return;
          }
        }
        dispatchAction({ type: 'pick_glass', glassIndex: idx });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, codexOpen, showMusicPopover, selectedCardId, revealReady, selfUser.id, dispatchAction]);

  const handleLeave = useCallback(() => {
    const cur = matchStateRef.current;
    if (cur) {
      const otherHumans = cur.seats.filter(
        (s) => s.playerId && !s.isBot && s.playerId !== selfUser.id
      );
      if (cur.hostId === selfUser.id) {
        if (otherHumans.length > 0 || cur.spectators.some((sp) => sp.id !== selfUser.id)) {
          const withoutMe = transferHostIfNeeded(removeSpectator(cur, selfUser.id), selfUser.id);
          broadcastState(withoutMe, false);
        } else {
          socket?.emit('reflux:presence', buildLiveSummary(cur, true));
          onSummaryChange(null);
        }
      } else {
        socket?.emit('reflux:action', {
          matchId: cur.matchId,
          action: { type: 'spectate_leave' } satisfies RefluxClientAction,
        });
      }
    }
    onClose();
  }, [selfUser.id, broadcastState, socket, onSummaryChange, onClose]);

  const handleCreateFresh = (mode: RefluxMode) => {
    const created = createRefluxLobby({
      matchId: `reflux_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      roomId,
      host: selfUser,
      mode,
      soloLevel: profileRef.current.level,
    });
    const next = mode === 'solo' ? startMatch(created) : created;
    setNoLiveMatchFound(false);
    setWaitingForLive(false);
    broadcastState(next);
  };

  const sendCheer = (emoji: string, text: string) => {
    socket?.emit('reflux:cheer', {
      senderName: selfUser.name,
      emoji,
      text,
    });
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned) return;
    socket?.emit('reflux:chat', {
      text: cleaned,
      isSpectator: !selfSeat,
    });
    setChatInput('');
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
  };

  const selfSeat = useMemo(
    () => matchState?.seats.find((s) => s.playerId === selfUser.id && !s.isBot) ?? null,
    [matchState, selfUser.id]
  );
  const isHost = Boolean(matchState && matchState.hostId === selfUser.id);
  const isSpectator = Boolean(matchState && !selfSeat);
  const activeSeat = matchState?.seats.find((s) => s.seatKey === matchState.activeSeatKey) ?? null;
  const targetSeat = matchState?.seats.find((s) => s.seatKey === matchState.targetSeatKey) ?? null;
  const isMyTurn = Boolean(selfSeat && activeSeat && activeSeat.seatKey === selfSeat.seatKey);
  const canSuggestGlass = Boolean(
    matchState?.phase === 'pick' &&
      selfSeat &&
      !selfSeat.knockedOut &&
      activeSeat &&
      selfSeat.team === activeSeat.team &&
      selfSeat.seatKey !== activeSeat.seatKey
  );
  const canSeeGlassContent = (glassIndex: 0 | 1 | 2): boolean => {
    if (!matchState) return false;
    const g = matchState.glasses[glassIndex];
    if (!g) return false;
    if (matchState.phase === 'resolve') return true;
    if (selfSeat && g.revealedToTeams.includes(selfSeat.team)) return true;
    if (isSpectator && matchState.allowSpectatorXRay && spectatorXRayOn) return true;
    return false;
  };

  const selectedCard = useMemo(() => {
    if (!selfSeat || !selectedCardId) return null;
    return selfSeat.hand.find((c) => c.instanceId === selectedCardId) ?? null;
  }, [selfSeat, selectedCardId]);

  // Clear selected card if turn or phase changes
  useEffect(() => {
    if (!isMyTurn || matchState?.phase !== 'pick') {
      setSelectedCardId(null);
    }
  }, [isMyTurn, matchState?.phase]);

  if (!open || typeof document === 'undefined') return null;

  const teamASeats = matchState?.seats.filter((s) => s.team === 'A') ?? [];
  const teamBSeats = matchState?.seats.filter((s) => s.team === 'B') ?? [];
  const upperSeats = selfSeat?.team === 'B' ? teamASeats : teamBSeats;
  const lowerSeats = selfSeat?.team === 'B' ? teamBSeats : teamASeats;

  const handleGlassClick = (idx: 0 | 1 | 2) => {
    if (!matchState || matchState.phase !== 'pick') return;
    const g = matchState.glasses[idx];
    if (!g || g.smashed) return;

    if (canSuggestGlass) {
      dispatchAction({ type: 'suggest_glass', glassIndex: idx });
      return;
    }
    if (!isMyTurn) return;

    if (selectedCard) {
      const def = DECEPTION_CARD_CATALOG[selectedCard.cardId];
      if (def.needsGlassTarget) {
        dispatchAction({
          type: 'play_card',
          cardInstanceId: selectedCard.instanceId,
          targetGlassIndex: idx,
        });
        setSelectedCardId(null);
        return;
      }
    }

    dispatchAction({ type: 'pick_glass', glassIndex: idx });
  };

  const handleCardClick = (instanceId: string) => {
    if (!matchState || !selfSeat || !isMyTurn || matchState.phase !== 'pick') return;
    const inst = selfSeat.hand.find((c) => c.instanceId === instanceId);
    if (!inst) return;
    const def = DECEPTION_CARD_CATALOG[inst.cardId];
    const req = getEffectiveCardRequirement(matchState, selfSeat, inst.cardId);
    if (selfSeat.intoxication < req) return;

    if (def.needsGlassTarget) {
      setSelectedCardId((prev) => (prev === instanceId ? null : instanceId));
      return;
    }
    setSelectedCardId(null);
    dispatchAction({ type: 'play_card', cardInstanceId: instanceId });
  };

  const renderSeatCard = (seat: RefluxSeat, isEnemySide: boolean) => {
    const isActive = matchState?.activeSeatKey === seat.seatKey;
    const isTargeted = matchState?.targetSeatKey === seat.seatKey;
    const pct = Math.min(100, Math.round((seat.intoxication / Math.max(1, seat.maxIntoxication)) * 100));
    const safeMargin = Math.max(0, seat.maxIntoxication - seat.intoxication - 1);
    const canRetarget =
      isEnemySide &&
      isMyTurn &&
      matchState &&
      (matchState.phase === 'offer' || matchState.phase === 'pick') &&
      !seat.knockedOut;

    return (
      <button
        key={seat.seatKey}
        type="button"
        disabled={!canRetarget}
        onClick={() => canRetarget && dispatchAction({ type: 'select_target', targetSeatKey: seat.seatKey })}
        data-testid={`reflux-seat-card-${seat.seatKey}`}
        className={`relative flex items-center gap-2.5 rounded-2xl p-2.5 text-left transition-all min-w-[178px] reflux-scoreboard ${
          seat.knockedOut
            ? 'opacity-50 grayscale'
            : isActive
              ? 'ring-2 ring-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.38)]'
              : isTargeted
                ? 'ring-2 ring-rose-500 shadow-[0_0_20px_rgba(225,29,72,0.42)]'
                : seat.team === 'A'
                  ? 'border-amber-500/55'
                  : 'border-rose-500/45'
        } ${canRetarget ? 'cursor-pointer hover:ring-2 hover:ring-rose-300' : 'cursor-default'}`}
      >
        {/* Active / Target badges */}
        {isActive && !seat.knockedOut && (
          <span className="absolute -top-2 left-2 rounded-sm border border-amber-200/70 bg-amber-500 px-1.5 py-0.5 text-[9px] font-black text-stone-950 uppercase tracking-wider">
            {t('Lượt', 'Turn')}
          </span>
        )}
        {isTargeted && !seat.knockedOut && (
          <span className="absolute -top-2 right-2 inline-flex items-center gap-0.5 rounded-sm border border-rose-200/70 bg-rose-700 px-1.5 py-0.5 text-[9px] font-black text-amber-50 uppercase tracking-wider">
            <Target className="h-2.5 w-2.5" />
            {t('Mục tiêu', 'Target')}
          </span>
        )}
        {seat.knockedOut && (
          <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/55">
            <span className="-rotate-12 rounded border-2 border-rose-500 bg-black/75 px-2.5 py-0.5 reflux-font-score text-base tracking-[0.16em] text-rose-400">
              PUKEY KO
            </span>
          </span>
        )}

        <img
          src={getSeatAvatarSrc(seat, femmeSprites)}
          alt={seat.name}
          draggable={false}
          className="h-12 w-12 shrink-0 rounded-xl bg-black/50 border border-amber-500/35 object-contain p-0.5"
        />

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-xs font-extrabold text-amber-50">{seat.name || '---'}</span>
            {seat.isBot && <Bot className="h-3 w-3 shrink-0 text-amber-300/80" />}
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold">
            <span className={pct >= 75 ? 'text-rose-300' : 'text-amber-200'}>
              <span className="reflux-font-score text-sm leading-none align-middle">
                {seat.intoxication}/{seat.maxIntoxication}
              </span>
              {!seat.knockedOut && (
                <span className="ml-1 text-[9px] font-mono-tech text-amber-300/70">
                  ({safeMargin})
                </span>
              )}
            </span>
            <span className="text-amber-300 flex items-center gap-0.5">
              <Coins className="h-2.5 w-2.5" />
              {seat.coins}
            </span>
          </div>
          {/* Warm amber-crimson liquor gauge */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/70 border border-amber-500/25">
            <div
              className="h-full rounded-full transition-all duration-500 reflux-liquid-bar"
              style={{
                width: `${pct}%`,
                background:
                  pct >= 80
                    ? 'linear-gradient(90deg, #E11D48, #881337)'
                    : pct >= 50
                      ? 'linear-gradient(90deg, #F59E0B, #E11D48)'
                      : 'linear-gradient(90deg, #FDE047, #D97706)',
              }}
            />
          </div>
          {matchState?.mode === 'solo' && !seat.isBoss && (
            <div className="flex items-center gap-1.5 pt-0.5">
              <SoulCandleCluster count={seat.candles} />
              <span className="text-[10px] font-bold text-amber-300/80">· LV.{matchState.soloProfileLevel}</span>
            </div>
          )}
        </div>
      </button>
    );
  };

  return createPortal(
    <div
      data-testid="drunken-reflux-arena"
      data-board-interactive="true"
      role="dialog"
      aria-modal="true"
      aria-label="Pandemonium Bar · Drunken Goddess Reflux"
      className={`fixed inset-0 z-[11500] flex flex-col bg-[#090406] text-amber-50 overflow-hidden select-none ${
        shakeActive ? 'reflux-shake' : ''
      }`}
      onPointerDown={(e) => {
        e.stopPropagation();
        musicRef.current?.ensureUnlocked();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Full-bleed Gothic Hell-Bar interior backdrop */}
      <PandemoniumBarBackdrop />

      {/* Tipsy screen vignette when player intoxication >= 65% */}
      {selfSeat &&
        selfSeat.intoxication / Math.max(1, selfSeat.maxIntoxication) >= 0.65 && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[11510] reflux-tipsy-vignette"
            style={{
              background:
                'radial-gradient(ellipse at center, transparent 50%, rgba(159,18,57,0.44) 84%, rgba(69,10,10,0.72) 100%)',
            }}
          />
        )}

      {/* Achievement / Level-Up / Bet Settlement Toast */}
      {toastBanner && (
        <div
          key={toastBanner.id}
          data-testid="reflux-achievement-toast"
          className={`fixed left-1/2 top-16 z-[11650] flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.75)] backdrop-blur-md reflux-toast-slide max-w-[92vw] ${
            toastBanner.tone === 'achievement'
              ? 'border-amber-400/90 bg-[linear-gradient(135deg,rgba(48,20,10,0.97),rgba(24,8,12,0.97))] text-amber-100'
              : toastBanner.tone === 'bet'
                ? 'border-emerald-400/80 bg-[linear-gradient(135deg,rgba(6,58,44,0.96),rgba(18,14,12,0.96))] text-emerald-100'
                : 'border-rose-400/85 bg-[linear-gradient(135deg,rgba(76,12,24,0.97),rgba(28,8,12,0.97))] text-rose-100'
          }`}
        >
          <span className="text-2xl shrink-0">{toastBanner.icon}</span>
          <div className="min-w-0">
            <div className="reflux-font-display text-xs font-black leading-tight text-amber-200">
              {t(toastBanner.titleVi, toastBanner.titleEn)}
            </div>
            <div className="text-[10.5px] opacity-90 leading-snug">
              {t(toastBanner.descVi, toastBanner.descEn)}
            </div>
          </div>
        </div>
      )}

      {/* Floating Spectator Cheers */}
      <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[11560] flex flex-col items-center gap-1.5">
        {cheers.map((ch) => (
          <div
            key={ch.id}
            className="reflux-cheer-float inline-flex items-center gap-1.5 rounded-full border border-amber-400/65 bg-[#1b0b0c]/92 px-3.5 py-1 text-xs font-bold text-amber-100 shadow-lg"
          >
            <span className="text-base">{ch.emoji}</span>
            <span className="text-rose-300">{ch.senderName}:</span>
            <span>{ch.text}</span>
          </div>
        ))}
      </div>

      {/* Top HUD Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-[#120708]/92 px-4 py-2.5 backdrop-blur-md shadow-[0_6px_22px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-400/55 bg-gradient-to-br from-rose-900 to-stone-950 text-base shadow">
            🍷
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="reflux-font-display text-sm sm:text-base font-black tracking-[0.06em] text-amber-200">
                DRUNKEN GODDESS REFLUX
              </span>
              {matchState && (
                <span className="rounded-sm border border-amber-400/50 bg-rose-900/80 px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase text-amber-100">
                  {matchState.mode.toUpperCase()}
                </span>
              )}
              {isSpectator && (
                <span className="rounded-sm border border-amber-400/45 bg-stone-900/90 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1 text-amber-200">
                  <Eye className="h-3 w-3" />
                  {t('Đang xem', 'Spectating')}
                </span>
              )}
            </div>
            {matchState && matchState.phase !== 'lobby' && (
              <p className="text-[11px] text-amber-200/70">
                {t(`Tầng ${matchState.round} · Lượt ${matchState.turnNumber}`, `Round ${matchState.round} · Turn ${matchState.turnNumber}`)}
                {activeSeat ? ` · ${t('Tới lượt', 'Active')}: ${activeSeat.name}` : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Spectator List Button */}
          {matchState && (
            <div className="relative">
              <button
                type="button"
                data-testid="reflux-spectator-count-btn"
                onClick={() => setShowSpectatorList((v) => !v)}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[#1e0d0f]/85 hover:bg-[#2c1416] text-xs font-bold text-amber-100 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-rose-400" />
                <span>{matchState.spectators.length}</span>
              </button>
              {showSpectatorList && (
                <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-amber-500/50 bg-[#16090b] p-2.5 shadow-2xl">
                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {t('Khán giả trực tiếp', 'Live Spectators')} ({matchState.spectators.length})
                  </div>
                  {matchState.spectators.length === 0 ? (
                    <p className="text-[11px] text-amber-100/55">{t('Chưa có ai xem.', 'No spectators yet.')}</p>
                  ) : (
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {matchState.spectators.map((sp) => (
                        <li key={sp.id} className="flex items-center gap-1.5 text-xs text-amber-50">
                          <img
                            src={getChibiById(sp.avatarId || 'nian').image}
                            alt={sp.name}
                            className="h-5 w-5 rounded-full object-contain bg-white/10"
                          />
                          <span className="truncate">{sp.name}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Spectator X-Ray Toggle */}
          {isSpectator && matchState?.allowSpectatorXRay && (
            <button
              type="button"
              data-testid="reflux-spectator-xray-btn"
              onClick={() => setSpectatorXRayOn((v) => !v)}
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                spectatorXRayOn
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-amber-500/25 bg-black/35 text-amber-100/65'
              }`}
            >
              {spectatorXRayOn ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {spectatorXRayOn ? t('Soi ly: BẬT', 'X-Ray: ON') : t('Soi ly: TẮT', 'X-Ray: OFF')}
              </span>
            </button>
          )}

          {/* Codex / Profile & Achievements Button */}
          <button
            type="button"
            data-testid="reflux-codex-btn"
            onClick={() => setCodexOpen(true)}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/55 bg-[#2a140d]/85 hover:bg-[#3a1c11] text-xs font-bold text-amber-200 cursor-pointer"
            title={t('Hồ sơ, Thành tựu & Cẩm nang', 'Profile, Achievements & Codex')}
          >
            <Trophy className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden md:inline">
              {t('Hồ Sơ', 'Codex')} · LV.{profile.level}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-[#1c0c0e]/80 hover:bg-[#2c1517] text-xs font-bold text-amber-100 cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('Log & Chat', 'Log & Chat')}</span>
          </button>

          {/* Bar Music Toggle + Volume Slider Popover */}
          <div className="relative flex items-center">
            <button
              type="button"
              data-testid="reflux-music-toggle-btn"
              onClick={() => {
                musicRef.current?.ensureUnlocked();
                setMusicOn((v) => !v);
              }}
              className={`h-8 pl-2.5 pr-2 inline-flex items-center gap-1.5 rounded-l-lg border text-xs font-bold cursor-pointer ${
                musicOn
                  ? 'border-amber-400/55 bg-[#2b1014]/90 text-amber-200 hover:bg-[#3d161b]'
                  : 'border-amber-500/20 bg-black/35 text-amber-100/45 hover:bg-white/10'
              }`}
              title={musicOn ? t('Tắt nhạc quán (M)', 'Mute Bar Music (M)') : t('Bật nhạc quán (M)', 'Unmute Bar Music (M)')}
              aria-label={musicOn ? t('Tắt nhạc quán', 'Mute Bar Music') : t('Bật nhạc quán', 'Unmute Bar Music')}
            >
              <Music className="h-3.5 w-3.5" />
              {musicOn && (
                <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                  <span className="w-[2px] h-2 bg-amber-300 rounded-full reflux-eq-bar" />
                  <span className="w-[2px] h-3 bg-rose-400 rounded-full reflux-eq-bar" style={{ animationDelay: '160ms' }} />
                  <span className="w-[2px] h-2.5 bg-amber-200 rounded-full reflux-eq-bar" style={{ animationDelay: '320ms' }} />
                </span>
              )}
              <span className="hidden sm:inline">{musicOn ? t('Nhạc Quán', 'BGM') : t('Tắt nhạc', 'Muted')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMusicPopover((v) => !v)}
              className="h-8 px-1.5 rounded-r-lg border border-l-0 border-amber-400/40 bg-[#210c10]/85 hover:bg-[#341418] text-[10px] font-bold text-amber-200 cursor-pointer"
              aria-label={t('Chỉnh âm lượng nhạc quán', 'Adjust bar music volume')}
            >
              ▾
            </button>
            {showMusicPopover && (
              <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-amber-400/50 bg-[#16090b]/98 p-3 shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between text-[10.5px] font-bold">
                  <span className="text-amber-200">{t('Âm lượng nhạc quán', 'Bar BGM Volume')}</span>
                  <span className="font-mono-tech text-amber-300">{musicVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={musicVolume}
                  onChange={(e) => {
                    musicRef.current?.ensureUnlocked();
                    const v = Number(e.target.value);
                    setMusicVolume(v);
                    if (v > 0 && !musicOn) setMusicOn(true);
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] text-amber-100/75">
                  <span>{t('Tâm trạng nhạc:', 'Mood:')}</span>
                  <span className="rounded-sm bg-rose-900/60 border border-amber-400/45 px-2 py-0.5 font-black uppercase text-amber-200">
                    {musicIntensityLabel === 'lobby'
                      ? 'Lounge'
                      : musicIntensityLabel === 'tension'
                        ? 'Tension'
                        : 'Cabaret'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleSound}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-amber-500/30 bg-[#1c0c0e]/80 hover:bg-[#2c1517] cursor-pointer"
            aria-label="Toggle audio"
          >
            {soundOn ? <Volume2 className="h-4 w-4 text-amber-300" /> : <VolumeX className="h-4 w-4 text-amber-100/40" />}
          </button>

          <button
            type="button"
            data-testid="reflux-leave-btn"
            onClick={handleLeave}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-500/55 bg-rose-950/75 hover:bg-rose-800/80 text-xs font-bold text-rose-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t('Rời quán', 'Leave')}</span>
          </button>
        </div>
      </header>

      {/* Main Content + Optional Sidebar */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col justify-between overflow-y-auto p-3 sm:p-5 gap-3">
          {/* Loading / No Live Match States */}
          {!matchState && (
            <div className="m-auto max-w-md rounded-3xl p-6 text-center space-y-4 reflux-scoreboard">
              {waitingForLive ? (
                <>
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
                  <p className="text-sm font-bold text-amber-100">
                    {t('Đang kết nối bàn rượu Pandemonium...', 'Connecting to live Pandemonium table...')}
                  </p>
                </>
              ) : noLiveMatchFound ? (
                <>
                  <div className="text-4xl">🍷</div>
                  <h3 className="reflux-font-display text-lg font-black text-amber-200">
                    {t('Quán đang vắng khách', 'No active match right now')}
                  </h3>
                  <p className="text-xs text-amber-100/75 leading-relaxed">
                    {t(
                      'Mở bàn Solo đối đầu Femme Soule hoặc lập phòng 2v2 / 3v3 để bạn bè vào chơi và soi ly trực tiếp!',
                      'Open a Solo showdown vs Femme Soule or host a 2v2 / 3v3 lobby for friends to play and spectate!'
                    )}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center">
                    <button
                      type="button"
                      onClick={() => handleCreateFresh('solo')}
                      className="h-9 px-4 rounded-xl border border-amber-300/50 bg-gradient-to-r from-[#9F1239] to-[#B45309] text-xs font-black text-amber-50 cursor-pointer"
                    >
                      {t('Chơi Solo ngay', 'Play Solo Now')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateFresh('2v2')}
                      className="h-9 px-4 rounded-xl border border-amber-500/50 bg-[#26120f] text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      {t('Mở phòng 2v2 / 3v3', 'Open 2v2 / 3v3 Lobby')}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* LOBBY VIEW */}
          {matchState && matchState.phase === 'lobby' && (
            <div className="m-auto w-full max-w-4xl rounded-3xl border-2 border-amber-500/55 bg-[linear-gradient(165deg,rgba(40,14,16,0.96),rgba(18,7,9,0.97))] p-4 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.8)] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-3.5">
                <div>
                  <p className="font-mono-tech text-[9.5px] font-bold tracking-[0.22em] text-amber-400/80 uppercase">
                    PANDEMONIUM BAR · VIP CHAMBER
                  </p>
                  <h2 className="reflux-font-display text-xl sm:text-2xl font-black text-amber-200 tracking-wide">
                    DRUNKEN GODDESS REFLUX
                  </h2>
                  <p className="mt-0.5 text-xs italic text-rose-200/85">
                    “Surrender your life to me, darling. Let&apos;s spend eternity together.”
                  </p>
                  <p className="mt-1 text-[11px] text-amber-100/65">
                    {t(
                      `Chủ phòng: ${matchState.hostName} · Ghế trống sẽ tự điền Bot AI khi bắt đầu`,
                      `Host: ${matchState.hostName} · Empty seats auto-fill with AI bots on start`
                    )}
                  </p>
                </div>

                {/* Mode selector */}
                <div className="inline-flex rounded-xl border border-amber-500/35 bg-black/45 p-1 gap-1">
                  {(['solo', '2v2', '3v3'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={!isHost}
                      data-testid={`reflux-mode-${m}`}
                      onClick={() => dispatchAction({ type: 'set_mode', mode: m })}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold uppercase transition-colors ${
                        matchState.mode === m
                          ? 'bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50 shadow border border-amber-300/45'
                          : 'text-amber-100/65 hover:bg-white/10'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-75'}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Team Seat Grids */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['A', 'B'] as const).map((team) => {
                  const seats = matchState.seats.filter((s) => s.team === team);
                  const isRed = team === 'A';
                  return (
                    <div
                      key={team}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        isRed
                          ? 'border-amber-500/45 bg-[#24100e]/65'
                          : 'border-rose-500/45 bg-[#260910]/65'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`reflux-font-display text-xs font-black uppercase tracking-wider ${isRed ? 'text-amber-300' : 'text-rose-300'}`}>
                          {matchState.mode === 'solo'
                            ? isRed
                              ? t('Bạn · Challenger', 'You · Challenger')
                              : 'Boss · Femme Soule'
                            : isRed
                              ? t('Team Vàng Đỏ (Team A)', 'Crimson Gold (Team A)')
                              : t('Team Huyết Hồng (Team B)', 'Blood Rose (Team B)')}
                        </span>
                        <Users className={`h-3.5 w-3.5 ${isRed ? 'text-amber-300' : 'text-rose-300'}`} />
                      </div>

                      <div className="space-y-2">
                        {seats.map((seat) => {
                          const occupiedByHuman = Boolean(seat.playerId && !seat.isBot);
                          const isMine = seat.playerId === selfUser.id && !seat.isBot;
                          return (
                            <div
                              key={seat.seatKey}
                              className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-black/45 px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {seat.playerId ? (
                                  <>
                                    <img
                                      src={getSeatAvatarSrc(seat, femmeSprites)}
                                      alt={seat.name}
                                      className="h-9 w-9 rounded-lg object-contain bg-black/40 border border-amber-500/25"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1">
                                        <span className="truncate text-xs font-bold text-amber-50">
                                          {seat.name}
                                        </span>
                                        {seat.isBot && <Bot className="h-3 w-3 text-amber-300 shrink-0" />}
                                        {seat.playerId === matchState.hostId && (
                                          <Crown className="h-3 w-3 text-amber-300 shrink-0" />
                                        )}
                                      </div>
                                      <span className="text-[10px] text-amber-200/60">
                                        {seat.isBoss
                                          ? t('Nữ Thần Tửu Quán · Bartender', 'Goddess of Pandemonium')
                                          : seat.isBot
                                            ? 'Bot AI'
                                            : isMine
                                              ? t('Bạn', 'You')
                                              : t('Người chơi', 'Player')}
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <span className="text-xs italic text-amber-100/45">
                                    {t('Ghế trống', 'Open seat')} ({seat.seatKey})
                                  </span>
                                )}
                              </div>

                              {!seat.isBoss && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!occupiedByHuman && !isMine && (
                                    <button
                                      type="button"
                                      onClick={() => dispatchAction({ type: 'join_seat', seatKey: seat.seatKey })}
                                      className="h-7 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-[11px] font-bold cursor-pointer"
                                    >
                                      {t('Ngồi', 'Sit')}
                                    </button>
                                  )}
                                  {isHost && !occupiedByHuman && (
                                    <button
                                      type="button"
                                      onClick={() => dispatchAction({ type: 'toggle_bot', seatKey: seat.seatKey })}
                                      className="h-7 px-2 rounded-lg border border-amber-500/40 bg-[#2a1510] hover:bg-[#3a1d15] text-[11px] font-bold text-amber-200 cursor-pointer"
                                    >
                                      {seat.isBot ? t('Gỡ Bot', 'Remove AI') : t('+ Bot AI', '+ AI')}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Lobby Settings */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-black/40 px-4 py-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {matchState.mode !== 'solo' && (
                    <div className="flex items-center gap-2">
                      <span className="text-amber-100/80 font-semibold">{t('Giới hạn say:', 'Max Intox:')}</span>
                      {[16, 20, 26].map((val) => (
                        <button
                          key={val}
                          type="button"
                          disabled={!isHost}
                          onClick={() => dispatchAction({ type: 'set_settings', maxIntoxSetting: val })}
                          className={`px-2 py-0.5 rounded font-bold ${
                            matchState.maxIntoxSetting === val
                              ? 'bg-amber-400 text-stone-950'
                              : 'bg-white/10 text-amber-100/75'
                          } ${isHost ? 'cursor-pointer' : 'opacity-70 cursor-default'}`}
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                  )}

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isHost}
                      checked={matchState.allowSpectatorXRay}
                      onChange={(e) =>
                        dispatchAction({
                          type: 'set_settings',
                          allowSpectatorXRay: e.target.checked,
                        })
                      }
                      className="accent-rose-500"
                    />
                    <span className="text-amber-100 font-semibold">
                      {t('Cho khán giả soi ly (X-Ray)', 'Allow Spectator X-Ray')}
                    </span>
                  </label>

                  {matchState.mode !== 'solo' && (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="reflux-chaos-rules-toggle"
                        disabled={!isHost}
                        checked={Boolean(matchState.chaosRulesEnabled)}
                        onChange={(e) =>
                          dispatchAction({
                            type: 'set_settings',
                            chaosRulesEnabled: e.target.checked,
                          })
                        }
                        className="accent-amber-500"
                      />
                      <span className="text-amber-200 font-semibold">
                        {t("Femme's Deception (Chaos)", "Femme's Deception (Chaos)")}
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {selfSeat && matchState.seats.filter((s) => s.playerId && !s.isBot).length > 1 && (
                    <button
                      type="button"
                      onClick={() => dispatchAction({ type: 'leave_seat' })}
                      className="h-9 px-3 rounded-xl border border-amber-500/40 bg-[#26120f] hover:bg-[#381b15] text-xs font-bold text-amber-100 cursor-pointer"
                    >
                      👁 {t('Chuyển sang Xem', 'Spectate')}
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      data-testid="reflux-start-match-btn"
                      onClick={() => dispatchAction({ type: 'start_match' })}
                      className="h-9 px-6 rounded-xl border border-amber-300/60 bg-gradient-to-r from-[#9F1239] via-[#B45309] to-[#7F1D1D] hover:brightness-110 text-xs font-black tracking-wide text-amber-50 shadow-lg cursor-pointer"
                    >
                      {t('Mở Tiệc Rượu!', 'Enter Pandemonium!')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ACTIVE ARENA VIEW */}
          {matchState && matchState.phase !== 'lobby' && (
            <>
              {/* Upper Stage: Solo 3-Column Hell-Bar OR 2v2/3v3 Team Cards */}
              {matchState.mode === 'solo' && upperSeats[0] ? (
                (() => {
                  const boss = upperSeats[0];
                  const player = selfSeat ?? lowerSeats[0] ?? null;
                  const bossPct = Math.min(100, Math.round((boss.intoxication / Math.max(1, boss.maxIntoxication)) * 100));
                  const bossMargin = Math.max(0, boss.maxIntoxication - boss.intoxication - 1);
                  const playerPct = player
                    ? Math.min(100, Math.round((player.intoxication / Math.max(1, player.maxIntoxication)) * 100))
                    : 0;
                  const playerMargin = player
                    ? Math.max(0, player.maxIntoxication - player.intoxication - 1)
                    : 0;
                  const ruleId = matchState.activeBarRule ?? 'straight';
                  const ruleDef = BAR_RULE_CATALOG[ruleId];
                  const keys = matchState.keysCollected ?? [];
                  const souls = matchState.sinSouls ?? [];

                  const portrait =
                    matchState.phase === 'resolve' && matchState.lastResolution?.targetKo
                      ? femmeSprites.drunk ?? FEMME_SOULE_REFLUX_SPRITES.drunk
                      : matchState.phase === 'offer'
                        ? femmeSprites.coin ?? FEMME_SOULE_REFLUX_SPRITES.coin
                        : getSeatAvatarSrc(boss, femmeSprites);

                  const quote = (() => {
                    if (matchState.phase === 'offer') {
                      if (matchState.turnNumber <= 1 && matchState.round === 1) {
                        return t(
                          'Hãy giao linh hồn cho em đi cưng~ Chọn rượu rồi khóa bàn để bắt đầu ván này!',
                          "Surrender your life to me, darling. Pick the bottles and lock in!"
                        );
                      }
                      return t(
                        'Chọn rượu đi cưng~ Xáo xong em Femi sẽ bốc ly còn lại uống cùng!',
                        'Pick your drinks, darling~ After shuffling, I drink from what you leave!'
                      );
                    }
                    if (matchState.phase === 'shuffle') {
                      return t(
                        'Nhìn kỹ những chiếc ly pha lê nhé… say tràn bờ là trào linh hồn đấy!',
                        'Keep your eyes on the crystal shots… spill past the limit and lose your soul!'
                      );
                    }
                    if (matchState.phase === 'pick') {
                      return t(
                        'Bạn chọn 1 ly trước đi~ Ly còn lại cứ để em Femi lo!',
                        'Pick a shot first, darling~ Leave the rest to Femme!'
                      );
                    }
                    if (matchState.phase === 'resolve') {
                      if (!revealReady) {
                        return t('Hì hì… để em Femi uống thử ly còn lại nào~', 'Hehe… tasting what you left for me~');
                      }
                      if (matchState.lastResolution?.targetOverkill) {
                        return t('Áaa!! OVERKILL… linh hồn em trào mất rồi!!', 'Aah!! OVERKILL… my soul is spilling!!');
                      }
                      if (matchState.lastResolution?.targetKo) {
                        return t('Ư… say mèm rồi… cưng thắng tầng này đấy…', 'Ugh… blacked out… you cleared this round…');
                      }
                      if (matchState.lastResolution?.activeKo) {
                        return t('Chưa gì đã gục rồi sao cưng~? Cạn tiếp đi!', 'Fell already, darling~? Pour another!');
                      }
                      return t('Chà… cũng phê đấy! Dọn 3 chai tiếp theo đi cưng~', 'Mmm… burns so sweet! Deal the next 3~');
                    }
                    if (matchState.phase === 'shop') {
                      return t('Ghé quầy linh hồn, tìm Black Bunny rồi lên tầng tiếp nhé~', 'Browse the bar, spot the Black Bunny, then challenge me again~');
                    }
                    return t('Cạn ly lần nữa nào, cưng~', 'One more round, darling~');
                  })();

                  return (
                    <div
                      data-testid="reflux-femme-hero-card"
                      className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[215px_1fr_248px] gap-3 items-stretch"
                    >
                      {/* LEFT: FEMME'S DECEPTION Rule Plaque */}
                      <div className="rounded-2xl p-3 reflux-scoreboard flex flex-col justify-between gap-2 text-left">
                        <div className="space-y-1.5">
                          <div className="border-b border-amber-500/25 pb-1 flex items-center justify-between">
                            <span className="font-mono-tech text-[9.5px] font-bold tracking-[0.16em] text-amber-400 uppercase">
                              FEMME&apos;S DECEPTION
                            </span>
                            <span className="font-mono-tech text-[9px] text-amber-200/60">
                              R{matchState.round}
                            </span>
                          </div>
                          <div
                            data-testid="reflux-bar-rule-badge"
                            title={t(ruleDef.descVi, ruleDef.descEn)}
                            className="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-black w-full"
                            style={{
                              borderColor: `${ruleDef.accentColor}77`,
                              backgroundColor: `${ruleDef.accentColor}1a`,
                              color: ruleDef.accentColor,
                            }}
                          >
                            <span className="text-sm">{ruleDef.icon}</span>
                            <span className="truncate">{t(ruleDef.nameVi, ruleDef.nameEn)}</span>
                          </div>
                          <p className="text-[10.5px] text-amber-100/75 leading-snug">
                            {t(ruleDef.descVi, ruleDef.descEn)}
                          </p>
                        </div>

                        <div className="border-t border-amber-500/15 pt-2 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <span className="font-mono-tech text-amber-300/80">
                            {t(`Màn ${matchState.round} · Lượt ${matchState.turnNumber}`, `Round ${matchState.round} · Turn ${matchState.turnNumber}`)}
                          </span>
                          <span className="rounded bg-rose-950/75 border border-rose-500/40 px-1.5 py-0.5 font-bold text-rose-200">
                            {matchState.phase.toUpperCase()}
                          </span>
                        </div>
                      </div>

                      {/* CENTER: Tall Femme Soule Showcase + Visual-Novel Dialogue Bar */}
                      <div className="relative rounded-2xl border border-amber-500/40 bg-[radial-gradient(ellipse_at_50%_28%,rgba(190,18,60,0.28),rgba(20,8,11,0.92)_75%)] p-3 flex flex-col items-center justify-between shadow-[0_14px_38px_rgba(0,0,0,0.65)] overflow-hidden">
                        <div className="relative flex flex-col items-center justify-end pt-1">
                          <img
                            src={portrait}
                            alt="Femme Soule"
                            draggable={false}
                            className={`h-28 w-28 sm:h-36 sm:w-36 object-contain drop-shadow-[0_10px_24px_rgba(225,29,72,0.45)] ${
                              boss.knockedOut || bossPct >= 80 ? 'animate-pulse' : ''
                            }`}
                          />
                        </div>

                        {/* Visual Novel Dialogue Bar */}
                        <div className="w-full rounded-xl border border-amber-400/50 bg-[#100608]/92 px-3.5 py-2 shadow-inner mt-1">
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="reflux-font-display text-[11px] font-black tracking-[0.1em] text-amber-300 uppercase">
                              FEMME SOULE
                            </span>
                            <span className="text-[9.5px] font-semibold text-rose-300/80">
                              {t('Chỉ uống ly còn lại', 'Drinks remaining glass')}
                            </span>
                          </div>
                          <p className="text-xs sm:text-[12.5px] font-medium italic text-amber-50/95 leading-snug">
                            “{quote}”
                          </p>
                        </div>
                      </div>

                      {/* RIGHT: Antique Brass Wall SCOREBOARD */}
                      <div className="rounded-2xl p-3 reflux-scoreboard flex flex-col justify-between gap-2.5 text-left">
                        <div className="border-b border-amber-500/30 pb-1 flex items-center justify-between">
                          <span className="reflux-font-score text-sm tracking-[0.14em] text-amber-300">
                            SCOREBOARD
                          </span>
                          <span className="text-[10px] font-mono-tech text-amber-200/70">
                            LV.{matchState.soloProfileLevel}
                          </span>
                        </div>

                        {/* Femme Soule Row */}
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[10.5px] font-extrabold text-rose-300 uppercase tracking-wide">
                              FEMME
                            </span>
                            <div className="flex items-baseline gap-1.5">
                              <span className="reflux-font-score text-xl leading-none text-rose-200">
                                {boss.intoxication}/{boss.maxIntoxication}
                              </span>
                              <span className="text-[9.5px] font-mono-tech text-amber-300/70">
                                SAFE {bossMargin}
                              </span>
                            </div>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-black/75 border border-rose-500/30">
                            <div
                              className="h-full rounded-full transition-all duration-500 reflux-liquid-bar"
                              style={{
                                width: `${bossPct}%`,
                                background:
                                  bossPct >= 80
                                    ? 'linear-gradient(90deg, #E11D48, #881337)'
                                    : bossPct >= 50
                                      ? 'linear-gradient(90deg, #F59E0B, #E11D48)'
                                      : 'linear-gradient(90deg, #FB7185, #BE123C)',
                              }}
                            />
                          </div>
                        </div>

                        {/* Player Row */}
                        {player && (
                          <div className="space-y-1 border-t border-amber-500/20 pt-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[10.5px] font-extrabold text-amber-200 uppercase tracking-wide truncate">
                                YOU · {player.name}
                              </span>
                              <div className="flex items-baseline gap-1.5 shrink-0">
                                <span className="reflux-font-score text-xl leading-none text-amber-100">
                                  {player.intoxication}/{player.maxIntoxication}
                                </span>
                                <span className="text-[9.5px] font-mono-tech text-emerald-300/80">
                                  SAFE {playerMargin}
                                </span>
                              </div>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/75 border border-amber-500/30">
                              <div
                                className="h-full rounded-full transition-all duration-500 reflux-liquid-bar"
                                style={{
                                  width: `${playerPct}%`,
                                  background:
                                    playerPct >= 80
                                      ? 'linear-gradient(90deg, #E11D48, #881337)'
                                      : playerPct >= 50
                                        ? 'linear-gradient(90deg, #F59E0B, #E11D48)'
                                        : 'linear-gradient(90deg, #FDE047, #D97706)',
                                }}
                              />
                            </div>

                            <div className="flex items-center justify-between pt-1.5 gap-2">
                              <SoulCandleCluster count={player.candles} />
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-950/60 px-2 py-0.5 text-[10.5px] font-black text-amber-200">
                                <Coins className="h-3 w-3 text-amber-300" />
                                {player.coins}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Keys & Sin Souls Badges */}
                        {(keys.length > 0 || souls.length > 0) && (
                          <div className="border-t border-amber-500/20 pt-1.5 flex flex-wrap gap-1">
                            {keys.includes('silver') && (
                              <span className="rounded border border-slate-300/40 bg-slate-900/80 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-200">
                                🗝️ Silver
                              </span>
                            )}
                            {keys.includes('golden') && (
                              <span className="rounded border border-amber-300/60 bg-amber-950/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200">
                                🔑 Golden
                              </span>
                            )}
                            {souls.map((soulId) => {
                              const sDef = SIN_SOUL_CATALOG[soulId];
                              return (
                                <span
                                  key={soulId}
                                  title={t(`${sDef.nameVi}: ${sDef.descVi}`, `${sDef.nameEn}: ${sDef.descEn}`)}
                                  className="rounded border px-1.5 py-0.5 text-[9.5px] font-bold"
                                  style={{
                                    borderColor: `${sDef.accentColor}66`,
                                    backgroundColor: `${sDef.accentColor}22`,
                                    color: sDef.accentColor,
                                  }}
                                >
                                  {sDef.icon}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {upperSeats.map((s) => renderSeatCard(s, true))}
                </div>
              )}

              {/* Center Mahogany Bar Counter */}
              <div className="mx-auto w-full max-w-4xl rounded-3xl reflux-bar-counter p-4 sm:p-5 space-y-4">
                {/* Active Bar Rule Strip (2v2 / 3v3 only; Solo displays it in the left wall plaque) */}
                {matchState.mode !== 'solo' && (() => {
                  const ruleId = matchState.activeBarRule ?? 'straight';
                  const ruleDef = BAR_RULE_CATALOG[ruleId];
                  return (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
                      <span
                        data-testid="reflux-bar-rule-badge"
                        title={t(ruleDef.descVi, ruleDef.descEn)}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[10.5px] font-black shadow-sm"
                        style={{
                          borderColor: `${ruleDef.accentColor}88`,
                          backgroundColor: `${ruleDef.accentColor}20`,
                          color: ruleDef.accentColor,
                        }}
                      >
                        <span>{ruleDef.icon}</span>
                        <span>{t(ruleDef.nameVi, ruleDef.nameEn)}</span>
                      </span>
                    </div>
                  );
                })()}

                {/* Turn modifier pills */}
                {(matchState.turnModifiers.doubleFist ||
                  matchState.turnModifiers.bellOfConfusion ||
                  matchState.turnModifiers.doping ||
                  matchState.turnModifiers.pukeyKiss) && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {matchState.turnModifiers.doubleFist && (
                      <span className="rounded-full bg-amber-950/75 border border-amber-400/70 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        🍻 Double-Fist (2 ly)
                      </span>
                    )}
                    {matchState.turnModifiers.bellOfConfusion && (
                      <span className="rounded-full bg-rose-950/75 border border-pink-400/70 px-2.5 py-0.5 text-[10px] font-bold text-pink-200">
                        🔔 Bell of Confusion ({targetSeat?.name} uống 2 ly)
                      </span>
                    )}
                    {matchState.turnModifiers.doping && (
                      <span className="rounded-full bg-emerald-950/75 border border-emerald-400/70 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        🛡️ Doping (-50%)
                      </span>
                    )}
                    {matchState.turnModifiers.pukeyKiss && (
                      <span className="rounded-full bg-rose-950/80 border border-rose-400/80 px-2.5 py-0.5 text-[10px] font-bold text-rose-200">
                        💋 Pukey Kiss (Chuyển say!)
                      </span>
                    )}
                  </div>
                )}

                {/* OFFER PHASE */}
                {matchState.phase === 'offer' && (
                  <div className="space-y-3.5 text-center">
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                      <span className="reflux-font-display text-xs sm:text-sm font-black uppercase tracking-[0.14em] text-amber-300">
                        {t('3 Chai Rượu Trên Quầy Bar', '3 Bottles on the Counter')}
                      </span>
                      {activeSeat && targetSeat && (
                        <span className="rounded-full border border-amber-500/35 bg-black/50 px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-amber-200/90">
                          {t('An toàn', 'Safe')}:{' '}
                          <span className="text-emerald-300">
                            {matchState.mode === 'solo' ? 'YOU' : activeSeat.name} ≤
                            {Math.max(0, activeSeat.maxIntoxication - activeSeat.intoxication - 1)}
                          </span>
                          {' · '}
                          <span className="text-rose-300">
                            {matchState.mode === 'solo' ? 'FEMME' : targetSeat.name} ≤
                            {Math.max(0, targetSeat.maxIntoxication - targetSeat.intoxication - 1)}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                      {matchState.offeredDrinkIds.map((drinkId, idx) => {
                        const isBlind =
                          matchState.activeBarRule === 'blind_offer' &&
                          matchState.blindOfferIndex === idx;
                        if (isBlind) {
                          return (
                            <div
                              key={`blind-${idx}`}
                              className="rounded-2xl border border-sky-400/50 bg-[#0c141d]/75 px-2.5 py-3 flex flex-col items-center justify-between gap-1.5"
                              style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.55), 0 0 16px rgba(56,189,248,0.18)' }}
                            >
                              <LiquorBottleSvg drinkId={drinkId} blind size="md" />
                              <span className="text-xs font-black text-sky-200 leading-tight">
                                {t('Blind Pour · Ẩn', 'Blind Pour')}
                              </span>
                              <span className="rounded-full border border-sky-400/40 bg-sky-950/60 px-2 py-0.5 text-[10px] font-black text-sky-300">
                                ??? ABV
                              </span>
                              <span className="text-[9.5px] font-semibold text-sky-200/70">
                                {t("Femme's Deception", "Hidden by rule")}
                              </span>
                            </div>
                          );
                        }
                        const d = DRINK_CATALOG[drinkId];
                        const grantedCard = DECEPTION_CARD_CATALOG[d.grantsCard];
                        const displayAbv =
                          d.abv +
                          (matchState.activeBarRule === 'double_proof' && d.abv >= 7 ? 3 : 0) +
                          (matchState.activeBarRule === 'blood_moon' ? 2 : 0);
                        const boosted = displayAbv > d.abv;
                        return (
                          <div
                            key={`${drinkId}-${idx}`}
                            className="rounded-2xl border border-amber-500/30 bg-[#14080a]/80 px-2.5 py-3 flex flex-col items-center justify-between gap-1.5"
                            style={{ boxShadow: `0 8px 24px rgba(0,0,0,0.55), 0 0 18px ${d.color}26` }}
                          >
                            <LiquorBottleSvg drinkId={drinkId} abv={displayAbv} boosted={boosted} size="md" />
                            <span className="text-xs font-black text-amber-50 leading-tight truncate max-w-full">
                              {t(d.nameVi, d.nameEn)}
                            </span>
                            <span
                              className="rounded-full border px-2 py-0.5 text-[10.5px] font-black"
                              style={{
                                backgroundColor: `${d.color}24`,
                                borderColor: `${d.color}66`,
                                color: boosted ? '#FDE047' : d.color,
                              }}
                            >
                              {displayAbv} ABV{boosted ? ' ▲' : ''}
                            </span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-black/45 px-2 py-0.5 text-[9.5px] font-bold text-amber-100/90 max-w-full truncate"
                              title={t(grantedCard.descVi, grantedCard.descEn)}
                            >
                              <span>{grantedCard.icon}</span>
                              <span className="truncate">{t(grantedCard.nameVi, grantedCard.nameEn)}</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {isMyTurn ? (
                      (() => {
                        const freeLimit = selfSeat
                          ? getFreeRerollLimit(matchState, selfSeat)
                          : 1;
                        const freeLeft = Math.max(0, freeLimit - matchState.rerollsUsedThisTurn);
                        return (
                          <div className="flex flex-wrap items-center justify-center gap-3 pt-0.5">
                            <button
                              type="button"
                              data-testid="reflux-reroll-btn"
                              onClick={() => dispatchAction({ type: 'reroll' })}
                              disabled={freeLeft === 0 && (selfSeat?.coins ?? 0) < REFLUX_REROLL_COST}
                              className="h-10 px-4 inline-flex items-center gap-2 rounded-xl border border-amber-400/50 bg-[#24110e] hover:bg-[#341813] disabled:opacity-45 text-xs font-extrabold text-amber-100 cursor-pointer transition-colors"
                            >
                              <RefreshCw className="h-4 w-4 text-amber-300" />
                              <span>
                                {freeLeft > 0
                                  ? t(`CHANGE · Đổi (Free ×${freeLeft}) [R]`, `CHANGE (Free ×${freeLeft}) [R]`)
                                  : t(`CHANGE · Đổi (${REFLUX_REROLL_COST} xu) [R]`, `CHANGE (${REFLUX_REROLL_COST} coins) [R]`)}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-testid="reflux-lock-in-btn"
                              onClick={() => dispatchAction({ type: 'lock_in' })}
                              className="h-10 px-6 inline-flex items-center gap-2 rounded-xl border border-amber-300/70 bg-gradient-to-r from-[#9F1239] via-[#B45309] to-[#7F1D1D] hover:brightness-110 text-xs font-black tracking-wide text-amber-50 shadow-[0_8px_22px_rgba(180,83,9,0.35)] cursor-pointer"
                            >
                              <Wine className="h-4 w-4" />
                              <span>{t('LOCK IN · Chốt & Xáo (Space)', 'LOCK IN & SHUFFLE (Space)')}</span>
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <p className="text-xs font-semibold text-amber-200/80">
                        {t(
                          `Đang chờ ${activeSeat?.name ?? '...'} khóa bàn rượu...`,
                          `Waiting for ${activeSeat?.name ?? '...'} to lock in...`
                        )}
                      </p>
                    )}
                  </div>
                )}

                {/* SHUFFLE & PICK PHASES */}
                {(matchState.phase === 'shuffle' || matchState.phase === 'pick') && (
                  <div className="space-y-4 text-center">
                    <div className="reflux-font-display text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-amber-300">
                      {matchState.phase === 'shuffle'
                        ? t('Đang xáo trộn 3 ly pha lê...', 'Shuffling the 3 crystal shots...')
                        : selectedCard
                          ? t(
                              `Chọn 1 ly để dùng [${DECEPTION_CARD_CATALOG[selectedCard.cardId].nameVi}]`,
                              `Pick a shot for [${DECEPTION_CARD_CATALOG[selectedCard.cardId].nameEn}]`
                            )
                          : isMyTurn
                            ? matchState.turnModifiers.doubleFist && matchState.turnModifiers.pickedGlassIndices.length === 1
                              ? t('Double-Fist: Chọn thêm 1 ly nữa!', 'Double-Fist: Pick 1 more shot!')
                              : t('PICK A SHOT · Chọn 1 ly (hoặc đánh bài dưới)!', 'PICK A SHOT (or play a card below)!')
                            : canSuggestGlass
                              ? t('Nhấn 1 ly để gợi ý cho đồng đội!', 'Click a shot to suggest to your teammate!')
                              : t(
                                  `Đang chờ ${activeSeat?.name ?? '...'} chọn ly...`,
                                  `Waiting for ${activeSeat?.name ?? '...'} to pick...`
                                )}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                      {matchState.glasses.map((g) => {
                        const revealed = canSeeGlassContent(g.index);
                        const d = DRINK_CATALOG[g.drinkId];
                        const alreadyPicked = matchState.turnModifiers.pickedGlassIndices.includes(g.index);
                        const clickable =
                          matchState.phase === 'pick' &&
                          !g.smashed &&
                          !alreadyPicked &&
                          (isMyTurn || canSuggestGlass);

                        return (
                          <button
                            key={g.index}
                            type="button"
                            data-testid={`reflux-glass-${g.index}`}
                            disabled={!clickable}
                            onClick={() => handleGlassClick(g.index)}
                            className={`relative rounded-2xl border p-3 sm:p-4 flex flex-col items-center justify-center gap-1.5 min-h-[138px] transition-all ${
                              matchState.phase === 'shuffle' ? 'reflux-glass-shuffle' : ''
                            } ${
                              g.smashed
                                ? 'border-stone-700 bg-black/75 opacity-55'
                                : alreadyPicked
                                  ? 'border-amber-400 bg-amber-950/35 shadow-[0_0_20px_rgba(245,158,11,0.3)]'
                                  : selectedCard && isMyTurn
                                    ? 'border-amber-300 bg-amber-900/30 hover:scale-105 cursor-pointer shadow-[0_0_24px_rgba(251,191,36,0.4)]'
                                    : revealed
                                      ? 'border-sky-400/65 bg-[#0c1622]/75'
                                      : 'border-amber-500/35 bg-[#120709]/80 hover:border-amber-300'
                            } ${clickable ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'}`}
                            style={{ animationDelay: `${g.index * 90}ms` }}
                          >
                            <span className="absolute top-1.5 left-2.5 font-mono-tech text-[10px] font-bold text-amber-300/75">
                              #{g.index + 1}
                            </span>
                            {g.multiplied && (
                              <span className="absolute top-1.5 right-2 rounded bg-orange-600 border border-amber-300/70 px-1.5 text-[9px] font-black text-amber-50">
                                ×2
                              </span>
                            )}
                            {g.suggestedByNames.length > 0 && (
                              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-black text-stone-950 shadow">
                                👆 {g.suggestedByNames.join(', ')}
                              </span>
                            )}

                            <ShotGlassSvg
                              color={d.color}
                              abv={g.abv}
                              revealed={revealed}
                              smashed={g.smashed}
                              multiplied={g.multiplied}
                              picked={alreadyPicked}
                              label={`p${g.index}`}
                            />

                            {g.smashed ? (
                              <span className="text-[10.5px] font-bold text-stone-400">
                                {t('Đã đập vỡ', 'Smashed')}
                              </span>
                            ) : revealed ? (
                              <div className="space-y-0.5">
                                <div className="text-[11px] font-black text-amber-50 leading-tight">
                                  {t(d.nameVi, d.nameEn)}
                                </div>
                                <span
                                  className="inline-block rounded-full px-2 py-0.5 text-[10px] font-black"
                                  style={{ backgroundColor: `${d.color}2a`, color: d.color }}
                                >
                                  {g.abv} ABV
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] font-bold text-amber-200/85">
                                {alreadyPicked ? t('Đã chọn ✓', 'Selected ✓') : t('Ly ẩn', 'Mystery Shot')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* RESOLVE PHASE (2-stage dramatic reveal) */}
                {matchState.phase === 'resolve' && matchState.lastResolution && (
                  <div className="space-y-4 text-center">
                    {!revealReady ? (
                      <>
                        <div className="text-sm sm:text-base font-black text-amber-200 animate-pulse">
                          {matchState.mode === 'solo'
                            ? t(
                                `🥂 Bạn chọn Ly ${matchState.turnModifiers.pickedGlassIndices.map((i) => `#${i + 1}`).join(', ') || '—'} · Em Femi đang chọn ly còn lại uống...`,
                                `🥂 You picked ${matchState.turnModifiers.pickedGlassIndices.map((i) => `#${i + 1}`).join(', ') || '—'} · Femme is picking her shot...`
                              )
                            : t(
                                `🥂 ${matchState.lastResolution.activeName} & ${matchState.lastResolution.targetName} đang cạn ly...`,
                                `🥂 ${matchState.lastResolution.activeName} & ${matchState.lastResolution.targetName} are taking shots...`
                              )}
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          {matchState.lastResolution.glasses.map((out) => (
                            <div
                              key={out.glassIndex}
                              className="rounded-2xl border border-amber-500/40 bg-[#14080a]/85 p-3 flex flex-col items-center gap-1.5 reflux-glass-clink"
                              style={{ animationDelay: `${out.glassIndex * 90}ms` }}
                            >
                              <ShotGlassSvg
                                color="#7C2D12"
                                abv={out.abv}
                                revealed={false}
                                smashed={out.smashed}
                                label={`c${out.glassIndex}`}
                              />
                              <span className="font-mono-tech text-xs font-bold text-amber-300">
                                #{out.glassIndex + 1}
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          className={`reflux-font-score text-2xl sm:text-3xl tracking-wider leading-tight ${
                            matchState.lastResolution.targetOverkill
                              ? 'text-amber-300'
                              : matchState.lastResolution.targetKo || matchState.lastResolution.activeKo
                                ? 'text-rose-400'
                                : 'text-amber-50'
                          }`}
                        >
                          {t(matchState.lastResolution.headlineVi, matchState.lastResolution.headlineEn)}
                        </div>

                        {/* Floating ABV Delta Badges */}
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <span className="reflux-delta-pop rounded-full border border-amber-400/55 bg-amber-950/75 px-3 py-0.5 text-[11px] font-black text-amber-200">
                            {matchState.lastResolution.activeName}: +{matchState.lastResolution.activeDelta} ABV
                          </span>
                          <span className="reflux-delta-pop rounded-full border border-rose-500/60 bg-rose-950/75 px-3 py-0.5 text-[11px] font-black text-rose-200">
                            {matchState.lastResolution.targetName}: +{matchState.lastResolution.targetDelta} ABV
                          </span>
                          {matchState.lastResolution.dopingTriggered && (
                            <span className="reflux-delta-pop rounded-full border border-emerald-400/60 bg-emerald-950/70 px-2.5 py-0.5 text-[10.5px] font-black text-emerald-300">
                              🛡️ -50%
                            </span>
                          )}
                          {matchState.lastResolution.pukeyKissTriggered && (
                            <span className="reflux-delta-pop rounded-full border border-pink-400/60 bg-pink-950/70 px-2.5 py-0.5 text-[10.5px] font-black text-pink-200">
                              💋 REFLECTED!
                            </span>
                          )}
                          {matchState.lastResolution.targetOverkill && (
                            <span className="reflux-delta-pop rounded-full border border-amber-300/80 bg-amber-950/85 px-2.5 py-0.5 text-[10.5px] font-black text-amber-300">
                              🔥 OVERKILL!
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                          {matchState.lastResolution.glasses.map((out) => {
                            const d = DRINK_CATALOG[out.drinkId];
                            return (
                              <div
                                key={out.glassIndex}
                                className={`rounded-2xl border p-2.5 flex flex-col items-center gap-1 ${
                                  out.drankBySeatKey
                                    ? 'border-amber-400/75 bg-[#24110b]/85 shadow-[0_0_18px_rgba(245,158,11,0.18)]'
                                    : 'border-amber-500/15 bg-black/45 opacity-60'
                                }`}
                              >
                                <ShotGlassSvg
                                  color={d.color}
                                  abv={out.abv}
                                  revealed
                                  smashed={out.smashed}
                                  multiplied={out.multiplied}
                                  picked={Boolean(out.drankBySeatKey)}
                                  label={`r${out.glassIndex}`}
                                />
                                <span className="text-[11px] font-black text-amber-50 leading-tight">
                                  {t(d.nameVi, d.nameEn)}
                                </span>
                                <span className="text-[10.5px] font-black text-rose-300">
                                  {out.abv} ABV {out.multiplied ? '(×2)' : ''}
                                </span>
                                <span className="text-[10px] font-bold text-amber-200">
                                  {out.smashed
                                    ? t('Đập vỡ', 'Smashed')
                                    : out.drankByName
                                      ? `← ${out.drankByName}`
                                      : t('Bỏ lại', 'Leftover')}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {isHost && (
                          <button
                            type="button"
                            data-testid="reflux-next-turn-btn"
                            onClick={() => dispatchAction({ type: 'advance' })}
                            className="h-9 px-6 inline-flex items-center gap-1.5 rounded-xl border border-amber-300/65 bg-gradient-to-r from-[#9F1239] to-[#B45309] hover:brightness-110 text-xs font-black text-amber-50 cursor-pointer shadow-lg"
                          >
                            <span>
                              {matchState.mode === 'solo'
                                ? t('CONTINUE · Ván tiếp (Space)', 'CONTINUE (Space)')
                                : t('CONTINUE · Tiếp tục', 'CONTINUE')}
                            </span>
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* SOLO PANDEMONIUM BAR EXPLORATION & SOUL SHOP */}
                {matchState.phase === 'shop' && (
                  <div className="relative space-y-4 text-center">
                    {/* Hidden Black Bunny Easter Egg (1 per round) */}
                    {!matchState.bunnyFoundThisRound && selfSeat && (
                      <button
                        type="button"
                        data-testid="reflux-hidden-bunny-btn"
                        onClick={() => dispatchAction({ type: 'find_bunny' })}
                        title={t('Black Bunny ẩn mình! Nhấn để nhận +4 xu & ghi chú bí mật', 'Hidden Black Bunny! Click for +4 coins & lore')}
                        className={`absolute z-10 h-8 w-8 rounded-full bg-[#120709]/90 border border-amber-400/50 hover:border-amber-200 hover:scale-110 transition-all text-base flex items-center justify-center shadow cursor-pointer opacity-75 hover:opacity-100 ${
                          matchState.bunnySpot === 0
                            ? '-top-2 -left-2'
                            : matchState.bunnySpot === 1
                              ? '-top-2 -right-2'
                              : '-bottom-1 -right-2'
                        }`}
                      >
                        🐇
                      </button>
                    )}

                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-2 text-amber-300 reflux-font-display font-black text-sm sm:text-base tracking-wide">
                        <ShoppingBag className="h-4 w-4" />
                        <span>
                          {t(
                            `BAR EXPLORATION · Quầy Linh Hồn · Tầng ${matchState.round}`,
                            `BAR EXPLORATION & SOUL SHOP · Round ${matchState.round}`
                          )}
                        </span>
                      </div>
                      {/* Wall Mirror Key Progress */}
                      <div className="flex flex-wrap items-center justify-center gap-2 text-[10.5px] font-bold">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 ${
                            (matchState.keysCollected ?? []).includes('silver')
                              ? 'border-slate-200/70 bg-slate-700/60 text-slate-100'
                              : 'border-white/15 bg-black/40 text-stone-500'
                          }`}
                        >
                          🗝️ Silver Key {(matchState.keysCollected ?? []).includes('silver') ? '✓' : '—'}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 ${
                            (matchState.keysCollected ?? []).includes('golden')
                              ? 'border-amber-300/80 bg-amber-900/65 text-amber-100'
                              : 'border-white/15 bg-black/40 text-stone-500'
                          }`}
                        >
                          🔑 Golden Key {(matchState.keysCollected ?? []).includes('golden') ? '✓' : '—'}
                        </span>
                      </div>
                    </div>

                    {matchState.bunnyLoreNote && (
                      <div className="rounded-xl border border-amber-400/50 bg-[#261113]/85 px-3 py-2 text-[11px] font-semibold text-amber-100">
                        🐇 <span className="text-amber-300 font-black">Black Bunny +4 xu!</span>{' '}
                        {t(matchState.bunnyLoreNote.noteVi, matchState.bunnyLoreNote.noteEn)}
                      </div>
                    )}

                    {/* Classic 3 Soul Shop Items */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {matchState.shopItems.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-amber-500/30 bg-[#14080a]/85 p-3 flex flex-col justify-between gap-2 text-left"
                        >
                          <div>
                            <div className="text-xs font-extrabold text-amber-200">
                              {t(item.titleVi, item.titleEn)}
                            </div>
                            <p className="mt-1 text-[11px] text-amber-100/75">
                              {t(item.descVi, item.descEn)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={item.purchased || (selfSeat?.coins ?? 0) < item.cost || !selfSeat}
                            onClick={() => dispatchAction({ type: 'buy_shop', itemId: item.id })}
                            className="h-8 rounded-lg border border-amber-300/55 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-xs font-black text-stone-950 cursor-pointer"
                          >
                            {item.purchased ? t('Đã mua ✓', 'Purchased ✓') : `${item.cost} xu`}
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Seven Deadly Sins Souls Section */}
                    {(matchState.sinSoulOffers ?? []).length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="reflux-font-display text-xs font-black uppercase tracking-[0.12em] text-rose-300">
                          {t('SWALLOW · Thất Đại Tội', 'SWALLOW · Seven Deadly Sins')}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(matchState.sinSoulOffers ?? []).map((soulId) => {
                            const sDef = SIN_SOUL_CATALOG[soulId];
                            const owned = (matchState.sinSouls ?? []).includes(soulId);
                            return (
                              <div
                                key={soulId}
                                className="rounded-2xl border p-3 flex flex-col justify-between gap-2 text-left bg-[#120608]/90"
                                style={{ borderColor: `${sDef.accentColor}66` }}
                              >
                                <div>
                                  <div
                                    className="text-xs font-black flex items-center gap-1.5"
                                    style={{ color: sDef.accentColor }}
                                  >
                                    <span className="text-base">{sDef.icon}</span>
                                    <span>{t(sDef.nameVi, sDef.nameEn)}</span>
                                  </div>
                                  <p className="mt-1 text-[11px] text-amber-100/75">
                                    {t(sDef.descVi, sDef.descEn)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  data-testid={`reflux-sin-soul-${soulId}`}
                                  disabled={owned || (selfSeat?.coins ?? 0) < sDef.cost || !selfSeat}
                                  onClick={() => dispatchAction({ type: 'buy_sin_soul', soulId })}
                                  className="h-8 rounded-lg border text-xs font-black cursor-pointer disabled:opacity-40"
                                  style={{
                                    borderColor: `${sDef.accentColor}88`,
                                    backgroundColor: owned ? 'rgba(16,185,129,0.22)' : `${sDef.accentColor}26`,
                                    color: owned ? '#6EE7B7' : '#FEF3C7',
                                  }}
                                >
                                  {owned
                                    ? t('Swallowed ✓', 'Swallowed ✓')
                                    : t(`Swallow · Nuốt (${sDef.cost} xu)`, `Swallow Soul (${sDef.cost} coins)`)}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Action Buttons: Claim Ending (Round 4+) & Enter Next Round */}
                    {isHost && (
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                        {matchState.round >= 4 && (
                          (() => {
                            const previewEnding = resolveSoloEnding(matchState);
                            const eDef = REFLUX_ENDING_CATALOG[previewEnding];
                            return (
                              <button
                                type="button"
                                data-testid="reflux-claim-ending-btn"
                                onClick={() => dispatchAction({ type: 'claim_ending' })}
                                className="h-10 px-5 rounded-xl border border-amber-300/75 bg-gradient-to-r from-amber-600 via-rose-700 to-amber-500 hover:brightness-110 text-xs font-black text-amber-50 shadow-lg cursor-pointer"
                              >
                                {eDef.icon}{' '}
                                {previewEnding === 'true'
                                  ? t('GODDESS REGAINED (True Ending)!', 'Claim GODDESS REGAINED!')
                                  : previewEnding === 'overkill'
                                    ? t('LUSSURIA (Overkill Ending)!', 'Claim LUSSURIA!')
                                    : t('RIVEDER LE STELLE (Ending)', 'Claim RIVEDER LE STELLE')}
                              </button>
                            );
                          })()
                        )}
                        <button
                          type="button"
                          onClick={() => dispatchAction({ type: 'continue_shop' })}
                          className="h-10 px-6 rounded-xl border border-amber-300/60 bg-gradient-to-r from-[#9F1239] to-[#B45309] hover:brightness-110 text-xs font-black text-amber-50 cursor-pointer"
                        >
                          {matchState.round >= 4
                            ? t(`CHALLENGE FEMME · Tầng ${matchState.round + 1} (Vô tận)`, `Round ${matchState.round + 1} (Endless)`)
                            : t(`CHALLENGE FEMME · Tầng ${matchState.round + 1}`, `Challenge Femme · Round ${matchState.round + 1}`)}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* GAME OVER */}
                {matchState.phase === 'gameover' && (
                  (() => {
                    const endingDef =
                      matchState.mode === 'solo' && matchState.endingId
                        ? REFLUX_ENDING_CATALOG[matchState.endingId]
                        : null;
                    return (
                      <div className="space-y-4 text-center py-3 px-2 rounded-2xl border border-amber-500/30 bg-[#100608]/80">
                        <div className="text-4xl">{endingDef ? endingDef.icon : '👑'}</div>
                        <p className="font-mono-tech text-[10px] tracking-[0.22em] text-amber-400/80 uppercase">
                          {endingDef ? `ENDING · ${matchState.endingId?.toUpperCase()}` : 'MATCH COMPLETE'}
                        </p>
                        <h3
                          className="reflux-font-display text-xl sm:text-2xl font-black"
                          style={{ color: endingDef ? endingDef.accentColor : '#FCD34D' }}
                        >
                          {endingDef
                            ? t(endingDef.titleVi, endingDef.titleEn)
                            : matchState.winnerReason ||
                              (matchState.winnerTeam === 'A'
                                ? t('Team Vàng Đỏ Chiến Thắng!', 'Crimson Gold Wins!')
                                : t('Team Huyết Hồng Chiến Thắng!', 'Blood Rose Wins!'))}
                        </h3>
                        {endingDef && (
                          <p className="mx-auto max-w-md text-xs text-amber-100/85 leading-relaxed italic">
                            {t(endingDef.descVi, endingDef.descEn)}
                          </p>
                        )}
                        {matchState.mode === 'solo' && (
                          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold">
                            <span className="rounded-full border border-amber-500/35 bg-black/45 px-2.5 py-0.5 text-amber-200">
                              {t(`Tầng ${matchState.round}`, `Round ${matchState.round}`)}
                            </span>
                            <span className="rounded-full border border-amber-500/35 bg-black/45 px-2.5 py-0.5 text-amber-100">
                              🗝️ {(matchState.keysCollected ?? []).length}/2
                            </span>
                            <span className="rounded-full border border-rose-500/35 bg-black/45 px-2.5 py-0.5 text-rose-200">
                              👁️ {(matchState.sinSouls ?? []).length} {t('linh hồn', 'souls')}
                            </span>
                            <span className="rounded-full border border-emerald-500/35 bg-black/45 px-2.5 py-0.5 text-emerald-200">
                              +{selfSeat?.xpEarned ?? 0} XP
                            </span>
                          </div>
                        )}
                        {isHost && (
                          <div className="flex flex-wrap justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => dispatchAction({ type: 'rematch' })}
                              className="h-9 px-5 rounded-xl border border-amber-300/60 bg-gradient-to-r from-[#9F1239] to-[#B45309] text-xs font-black text-amber-50 cursor-pointer"
                            >
                              {t('Tái đấu!', 'Rematch!')}
                            </button>
                            <button
                              type="button"
                              onClick={() => dispatchAction({ type: 'return_lobby' })}
                              className="h-9 px-4 rounded-xl border border-amber-500/35 bg-black/45 text-xs font-bold text-amber-100 cursor-pointer"
                            >
                              {t('Về sảnh', 'Back to Lobby')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()
                )}
              </div>

              {/* Lower Team Cards (2v2 / 3v3 only; Solo displays player stats in the right wall SCOREBOARD) */}
              {matchState.mode !== 'solo' && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {lowerSeats.map((s) => renderSeatCard(s, false))}
                </div>
              )}

              {/* Bottom Dock: Ornate Tarot Drunken Deception Cards OR Brass Spectator Betting + Cheer Bar */}
              {selfSeat ? (
                <div className="mx-auto w-full max-w-5xl rounded-2xl border border-amber-500/35 bg-[#120709]/92 p-3 shadow-[0_12px_34px_rgba(0,0,0,0.65)]">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="reflux-font-display font-black text-amber-200 inline-flex items-center gap-1.5 tracking-wide">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      {t('DRUNKEN DECEPTION · Bài Gian Lận', 'DRUNKEN DECEPTION')} ({selfSeat.hand.length})
                      {matchState.phase === 'offer' && (
                        <span className="ml-1 rounded-sm border border-amber-400/40 bg-amber-950/65 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-amber-200 uppercase">
                          {t('XEM BÀI · VIEW HAND', 'VIEW HAND')}
                        </span>
                      )}
                    </span>
                    <span className="font-mono-tech text-[10.5px] text-amber-200/80">
                      {t(`Độ say hiện tại: ${selfSeat.intoxication}/${selfSeat.maxIntoxication}`, `Intox: ${selfSeat.intoxication}/${selfSeat.maxIntoxication}`)}
                    </span>
                  </div>
                  {selfSeat.hand.length === 0 ? (
                    <p className="text-center text-xs text-amber-100/50 py-2 italic">
                      {t('Uống rượu để rút thêm lá bài Drunken Deception!', 'Drink shots to draw new Drunken Deception cards!')}
                    </p>
                  ) : (
                    <div className="flex gap-2.5 overflow-x-auto pb-1">
                      {selfSeat.hand.map((inst) => {
                        const def = DECEPTION_CARD_CATALOG[inst.cardId];
                        const req = getEffectiveCardRequirement(matchState, selfSeat, inst.cardId);
                        const discounted = req < def.requiredIntoxication;
                        const unlocked = selfSeat.intoxication >= req;
                        const canPlay = unlocked && isMyTurn && matchState.phase === 'pick';
                        const isSelected = selectedCardId === inst.instanceId;

                        return (
                          <button
                            key={inst.instanceId}
                            type="button"
                            disabled={!canPlay}
                            onClick={() => handleCardClick(inst.instanceId)}
                            data-testid={`reflux-card-${def.id}`}
                            className={`w-[154px] shrink-0 rounded-xl p-2.5 text-left transition-all reflux-tarot-card ${
                              isSelected
                                ? 'ring-2 ring-amber-300 -translate-y-1.5 shadow-[0_12px_28px_rgba(245,158,11,0.38)]'
                                : canPlay
                                  ? 'hover:-translate-y-1 cursor-pointer'
                                  : 'opacity-50 cursor-not-allowed grayscale-[35%]'
                            }`}
                          >
                            <div className="flex items-center justify-between border-b border-amber-500/20 pb-1">
                              <span className="text-lg">{def.icon}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                                  discounted
                                    ? 'bg-amber-500/30 text-amber-200 border border-amber-400/55'
                                    : unlocked
                                      ? 'bg-emerald-950/75 border border-emerald-400/45 text-emerald-300'
                                      : 'bg-rose-950/75 border border-rose-500/40 text-rose-300'
                                }`}
                              >
                                <Flame className="inline h-2.5 w-2.5 mr-0.5" />
                                {req}
                                {discounted ? '↓' : ''}
                              </span>
                            </div>
                            <div className="mt-1.5 reflux-font-display text-[11px] font-black text-amber-100 leading-tight">
                              {t(def.nameVi, def.nameEn)}
                            </div>
                            <p className="mt-0.5 text-[9.5px] leading-snug text-amber-100/70 line-clamp-2">
                              {t(def.descVi, def.descEn)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                (() => {
                  const bets = Object.values(matchState.spectatorBets ?? {});
                  const poolA = bets.filter((b) => b.team === 'A').reduce((s, b) => s + b.amount, 0);
                  const poolB = bets.filter((b) => b.team === 'B').reduce((s, b) => s + b.amount, 0);
                  const totalPool = poolA + poolB;
                  const pctA = totalPool > 0 ? Math.round((poolA / totalPool) * 100) : 50;
                  const pctB = 100 - pctA;
                  const myBet = matchState.spectatorBets?.[selfUser.id] ?? null;

                  const handlePlaceBet = (team: RefluxTeam) => {
                    if (myBet || matchState.phase === 'gameover') return;
                    if (profileRef.current.spectatorChips < betAmount) return;
                    commitProfileUpdate({ spectatorChipsDelta: -betAmount });
                    dispatchAction({ type: 'place_bet', team, amount: betAmount });
                  };

                  return (
                    <div className="mx-auto w-full max-w-5xl rounded-2xl border border-amber-500/40 bg-[#14080a]/94 px-4 py-3 space-y-2.5 shadow-[0_12px_34px_rgba(0,0,0,0.65)]">
                      {/* Crowd Odds Bar + Prediction Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
                        <div className="flex items-center gap-2 min-w-[180px] flex-1">
                          <span className="font-black text-amber-300 shrink-0">
                            {matchState.mode === 'solo' ? t('Người chơi', 'Player') : t('Vàng Đỏ', 'Gold')}{' '}
                            {pctA}%
                          </span>
                          <div className="h-2.5 flex-1 rounded-full bg-rose-900/60 border border-amber-500/25 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300"
                              style={{ width: `${pctA}%` }}
                            />
                          </div>
                          <span className="font-black text-rose-300 shrink-0">
                            {pctB}%{' '}
                            {matchState.mode === 'solo' ? 'Femme' : t('Huyết Hồng', 'Rose')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-amber-950/75 border border-amber-400/50 px-2.5 py-0.5 font-black text-amber-200">
                            🪙 {profile.spectatorChips}
                          </span>
                          {myBet ? (
                            <span className="rounded-full bg-emerald-950/75 border border-emerald-400/50 px-2.5 py-0.5 font-bold text-emerald-200">
                              ✓ {t('Đã cược', 'Bet')} {myBet.amount} →{' '}
                              {myBet.team === 'A'
                                ? matchState.mode === 'solo'
                                  ? t('Người chơi', 'Player')
                                  : t('Vàng Đỏ', 'Gold')
                                : matchState.mode === 'solo'
                                  ? 'Femme'
                                  : t('Huyết Hồng', 'Rose')}
                            </span>
                          ) : matchState.phase !== 'gameover' ? (
                            profile.spectatorChips < 10 ? (
                              <button
                                type="button"
                                onClick={() => commitProfileUpdate({ spectatorChipsDelta: 50 })}
                                className="h-7 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-[10.5px] font-black text-white cursor-pointer"
                              >
                                +50 {t('chip cứu trợ', 'relief chips')}
                              </button>
                            ) : (
                              <>
                                {BET_AMOUNTS.map((amt) => (
                                  <button
                                    key={amt}
                                    type="button"
                                    onClick={() => setBetAmount(amt)}
                                    className={`h-7 px-2 rounded-lg text-[10px] font-black cursor-pointer border ${
                                      betAmount === amt
                                        ? 'border-amber-200 bg-amber-400 text-stone-950'
                                        : 'border-amber-500/20 bg-white/5 text-amber-100/80'
                                    }`}
                                  >
                                    {amt}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  data-testid="reflux-bet-team-a"
                                  disabled={profile.spectatorChips < betAmount}
                                  onClick={() => handlePlaceBet('A')}
                                  className="h-7 px-2.5 rounded-lg border border-amber-300/60 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-[10.5px] font-black text-stone-950 cursor-pointer"
                                >
                                  {matchState.mode === 'solo' ? t('Cược Bạn', 'Bet You') : t('Cược Vàng', 'Bet Gold')}
                                </button>
                                <button
                                  type="button"
                                  data-testid="reflux-bet-team-b"
                                  disabled={profile.spectatorChips < betAmount}
                                  onClick={() => handlePlaceBet('B')}
                                  className="h-7 px-2.5 rounded-lg border border-rose-400/60 bg-rose-700 hover:bg-rose-600 disabled:opacity-40 text-[10.5px] font-black text-amber-50 cursor-pointer"
                                >
                                  {matchState.mode === 'solo' ? t('Cược Femme', 'Bet Femme') : t('Cược Hồng', 'Bet Rose')}
                                </button>
                              </>
                            )
                          ) : null}
                        </div>
                      </div>

                      {/* Cheers row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-500/15">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-200/85">
                          <Shield className="h-4 w-4 text-rose-400" />
                          <span>{t('Cổ vũ trực tiếp:', 'Cheer live:')}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {CHEER_PRESETS.map((p) => (
                            <button
                              key={p.emoji}
                              type="button"
                              onClick={() => sendCheer(p.emoji, t(p.labelVi, p.labelEn))}
                              className="h-8 px-2.5 rounded-full border border-amber-500/40 bg-[#241010]/80 hover:bg-[#381616] text-xs font-bold text-amber-100 cursor-pointer"
                            >
                              {p.emoji} {t(p.labelVi, p.labelEn)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </>
          )}
        </div>

        {/* Optional Collapsible Log & Spectator Chat Sidebar */}
        {showSidebar && matchState && (
          <aside className="w-72 shrink-0 border-l border-amber-500/30 bg-[#100608]/96 flex flex-col">
            <div className="flex items-center justify-between border-b border-amber-500/20 p-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('log')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    sidebarTab === 'log'
                      ? 'bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50'
                      : 'text-amber-100/65 hover:bg-white/10'
                  }`}
                >
                  {t('Diễn biến', 'Log')}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('chat')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    sidebarTab === 'chat'
                      ? 'bg-gradient-to-r from-[#9F1239] to-[#B45309] text-amber-50'
                      : 'text-amber-100/65 hover:bg-white/10'
                  }`}
                >
                  Chat ({chatEntries.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                className="h-6 w-6 rounded hover:bg-white/10 flex items-center justify-center cursor-pointer text-amber-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {sidebarTab === 'log' ? (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {[...matchState.logs].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
                      entry.tone === 'ko'
                        ? 'border-rose-500/55 bg-rose-950/55 text-rose-200 font-bold'
                        : entry.tone === 'card'
                          ? 'border-amber-400/45 bg-amber-950/40 text-amber-100'
                          : 'border-amber-500/15 bg-white/5 text-amber-50/85'
                    }`}
                  >
                    {t(entry.textVi, entry.textEn)}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {chatEntries.length === 0 ? (
                    <p className="text-[11px] text-amber-100/45 text-center py-4">
                      {t('Chưa có tin nhắn. Cổ vũ bạn bè đi nào!', 'No messages yet. Cheer your friends on!')}
                    </p>
                  ) : (
                    chatEntries.map((m) => (
                      <div key={m.id} className="rounded-lg border border-amber-500/10 bg-white/5 px-2.5 py-1.5 text-[11px]">
                        <span className={m.isSpectator ? 'font-bold text-rose-300' : 'font-bold text-amber-300'}>
                          {m.isSpectator ? '👁 ' : ''}
                          {m.senderName}:{' '}
                        </span>
                        <span className="text-amber-50">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} className="border-t border-amber-500/20 p-2 flex gap-1.5">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={t('Nhắn tin...', 'Chat...')}
                    className="flex-1 min-w-0 rounded-lg border border-amber-500/25 bg-black/50 px-2.5 py-1.5 text-xs text-amber-50 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="h-8 w-8 shrink-0 rounded-lg bg-rose-800 hover:bg-rose-700 border border-amber-400/40 flex items-center justify-center cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Codex, Profile, Endings Gallery & Achievements Modal */}
      <RefluxCodexModal
        open={codexOpen}
        onClose={() => setCodexOpen(false)}
        profile={profile}
      />
    </div>,
    document.body
  );
};
