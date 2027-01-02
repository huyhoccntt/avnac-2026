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
        className={`relative flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all min-w-[168px] ${
          seat.knockedOut
            ? 'border-slate-700 bg-slate-950/70 opacity-50 grayscale'
            : isActive
              ? 'border-amber-400 bg-[#2C123F]/95 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
              : isTargeted
                ? 'border-rose-500 bg-[#2E0B1F]/95 shadow-[0_0_18px_rgba(244,63,94,0.35)]'
                : seat.team === 'A'
                  ? 'border-rose-400/35 bg-[#1B0A22]/90'
                  : 'border-sky-400/35 bg-[#0D132B]/90'
        } ${canRetarget ? 'cursor-pointer hover:border-rose-300' : 'cursor-default'}`}
      >
        {/* Active / Target badges */}
        {isActive && !seat.knockedOut && (
          <span className="absolute -top-2 left-2 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950 uppercase">
            {t('Lượt', 'Turn')}
          </span>
        )}
        {isTargeted && !seat.knockedOut && (
          <span className="absolute -top-2 right-2 inline-flex items-center gap-0.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white uppercase">
            <Target className="h-2.5 w-2.5" />
            {t('Mục tiêu', 'Target')}
          </span>
        )}
        {seat.knockedOut && (
          <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45">
            <span className="-rotate-12 rounded border-2 border-rose-500 px-2 py-0.5 text-xs font-black tracking-widest text-rose-400">
              REFLUX KO
            </span>
          </span>
        )}

        <img
          src={getSeatAvatarSrc(seat, femmeSprites)}
          alt={seat.name}
          draggable={false}
          className="h-12 w-12 shrink-0 rounded-xl bg-white/10 object-contain p-0.5"
        />

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-xs font-extrabold text-white">{seat.name || '---'}</span>
            {seat.isBot && <Bot className="h-3 w-3 shrink-0 text-violet-300" />}
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold">
            <span className={pct >= 75 ? 'text-rose-300' : 'text-amber-200'}>
              🍺 {seat.intoxication}/{seat.maxIntoxication}
            </span>
            <span className="text-amber-300 flex items-center gap-0.5">
              <Coins className="h-2.5 w-2.5" />
              {seat.coins}
            </span>
          </div>
          {/* Liquid intoxication bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/60 border border-white/10">
            <div
              className="h-full rounded-full transition-all duration-500 reflux-liquid-bar"
              style={{
                width: `${pct}%`,
                background:
                  pct >= 80
                    ? 'linear-gradient(90deg, #F43F5E, #A855F7)'
                    : pct >= 50
                      ? 'linear-gradient(90deg, #F59E0B, #F43F5E)'
                      : 'linear-gradient(90deg, #38BDF8, #A855F7)',
              }}
            />
          </div>
          {matchState?.mode === 'solo' && !seat.isBoss && (
            <div className="flex items-center gap-1 text-[10px] text-amber-200">
              <span>{Array.from({ length: Math.max(0, seat.candles) }).map(() => '🕯️').join('') || '0 🕯️'}</span>
              <span className="text-violet-300">· LV.{matchState.soloProfileLevel}</span>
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
      className={`fixed inset-0 z-[11500] flex flex-col bg-[radial-gradient(ellipse_at_top,#2D0B3B_0%,#13051E_52%,#07020D_100%)] text-white overflow-hidden select-none ${
        shakeActive ? 'reflux-shake' : ''
      }`}
      onPointerDown={(e) => {
        e.stopPropagation();
        musicRef.current?.ensureUnlocked();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Tipsy screen vignette when player intoxication >= 65% */}
      {selfSeat &&
        selfSeat.intoxication / Math.max(1, selfSeat.maxIntoxication) >= 0.65 && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[11510] reflux-tipsy-vignette"
            style={{
              background:
                'radial-gradient(ellipse at center, transparent 52%, rgba(190,18,60,0.42) 84%, rgba(88,28,135,0.68) 100%)',
            }}
          />
        )}

      {/* Achievement / Level-Up / Bet Settlement Toast */}
      {toastBanner && (
        <div
          key={toastBanner.id}
          data-testid="reflux-achievement-toast"
          className={`fixed left-1/2 top-16 z-[11650] flex items-center gap-3 rounded-2xl border px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md reflux-toast-slide max-w-[92vw] ${
            toastBanner.tone === 'achievement'
              ? 'border-amber-300/80 bg-[linear-gradient(135deg,rgba(69,26,3,0.96),rgba(46,16,101,0.96))] text-amber-100'
              : toastBanner.tone === 'bet'
                ? 'border-emerald-300/75 bg-[linear-gradient(135deg,rgba(6,78,59,0.95),rgba(30,27,75,0.95))] text-emerald-100'
                : 'border-fuchsia-300/80 bg-[linear-gradient(135deg,rgba(88,28,135,0.96),rgba(136,19,55,0.96))] text-fuchsia-100'
          }`}
        >
          <span className="text-2xl shrink-0">{toastBanner.icon}</span>
          <div className="min-w-0">
            <div className="text-xs font-black leading-tight">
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
            className="reflux-cheer-float inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-[#1B0829]/90 px-3.5 py-1 text-xs font-bold text-amber-100 shadow-lg"
          >
            <span className="text-base">{ch.emoji}</span>
            <span className="text-rose-300">{ch.senderName}:</span>
            <span>{ch.text}</span>
          </div>
        ))}
      </div>

      {/* Top HUD Bar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-fuchsia-500/25 bg-[#0B0314]/85 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-purple-700 text-base shadow">
            🍷
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-wide text-amber-200">
                PANDEMONIUM REFLUX
              </span>
              {matchState && (
                <span className="rounded-full bg-rose-600/85 px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase">
                  {matchState.mode.toUpperCase()}
                </span>
              )}
              {isSpectator && (
                <span className="rounded-full bg-violet-600/85 px-2 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  {t('Đang xem', 'Spectating')}
                </span>
              )}
            </div>
            {matchState && matchState.phase !== 'lobby' && (
              <p className="text-[11px] text-violet-200/80">
                {t(`Màn ${matchState.round} · Lượt ${matchState.turnNumber}`, `Round ${matchState.round} · Turn ${matchState.turnNumber}`)}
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
                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-950/60 hover:bg-violet-900/70 text-xs font-bold text-violet-100 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-rose-300" />
                <span>{matchState.spectators.length}</span>
              </button>
              {showSpectatorList && (
                <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-violet-400/40 bg-[#120621] p-2.5 shadow-2xl">
                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
                    {t('Khán giả trực tiếp', 'Live Spectators')} ({matchState.spectators.length})
                  </div>
                  {matchState.spectators.length === 0 ? (
                    <p className="text-[11px] text-slate-400">{t('Chưa có ai xem.', 'No spectators yet.')}</p>
                  ) : (
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {matchState.spectators.map((sp) => (
                        <li key={sp.id} className="flex items-center gap-1.5 text-xs text-slate-100">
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
                  : 'border-white/20 bg-white/5 text-slate-300'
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
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-950/50 hover:bg-amber-900/60 text-xs font-bold text-amber-200 cursor-pointer"
            title={t('Hồ sơ, Thành tựu & Luật', 'Profile, Achievements & Rules')}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {t('Hồ Sơ', 'Codex')} · LV.{profile.level}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 text-xs font-bold cursor-pointer"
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
                  ? 'border-fuchsia-400/50 bg-fuchsia-950/60 text-fuchsia-200 hover:bg-fuchsia-900/70'
                  : 'border-white/20 bg-white/5 text-slate-400 hover:bg-white/15'
              }`}
              title={musicOn ? t('Tắt nhạc quán (M)', 'Mute Bar Music (M)') : t('Bật nhạc quán (M)', 'Unmute Bar Music (M)')}
              aria-label={musicOn ? t('Tắt nhạc quán', 'Mute Bar Music') : t('Bật nhạc quán', 'Unmute Bar Music')}
            >
              <Music className="h-3.5 w-3.5" />
              {musicOn && (
                <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                  <span className="w-[2px] h-2 bg-fuchsia-300 rounded-full reflux-eq-bar" />
                  <span className="w-[2px] h-3 bg-rose-300 rounded-full reflux-eq-bar" style={{ animationDelay: '160ms' }} />
                  <span className="w-[2px] h-2.5 bg-amber-300 rounded-full reflux-eq-bar" style={{ animationDelay: '320ms' }} />
                </span>
              )}
              <span className="hidden sm:inline">{musicOn ? t('Nhạc Quán', 'BGM') : t('Tắt nhạc', 'Muted')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMusicPopover((v) => !v)}
              className="h-8 px-1.5 rounded-r-lg border border-l-0 border-fuchsia-400/35 bg-fuchsia-950/45 hover:bg-fuchsia-900/60 text-[10px] font-bold text-fuchsia-200 cursor-pointer"
              aria-label={t('Chỉnh âm lượng nhạc quán', 'Adjust bar music volume')}
            >
              ▾
            </button>
            {showMusicPopover && (
              <div className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-fuchsia-400/45 bg-[#120621]/95 p-3 shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between text-[10.5px] font-bold">
                  <span className="text-fuchsia-200">{t('Âm lượng nhạc quán', 'Bar BGM Volume')}</span>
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
                  className="w-full accent-fuchsia-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[10px] text-violet-200/80">
                  <span>{t('Tâm trạng nhạc:', 'Mood:')}</span>
                  <span className="rounded-full bg-fuchsia-500/25 border border-fuchsia-400/40 px-2 py-0.5 font-black uppercase text-fuchsia-200">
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
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 cursor-pointer"
            aria-label="Toggle audio"
          >
            {soundOn ? <Volume2 className="h-4 w-4 text-amber-300" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
          </button>

          <button
            type="button"
            data-testid="reflux-leave-btn"
            onClick={handleLeave}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-400/50 bg-rose-950/60 hover:bg-rose-800/70 text-xs font-bold text-rose-100 cursor-pointer"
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
            <div className="m-auto max-w-md rounded-2xl border border-violet-400/40 bg-[#180729]/95 p-6 text-center space-y-4 shadow-2xl">
              {waitingForLive ? (
                <>
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-rose-500 border-t-transparent" />
                  <p className="text-sm font-bold text-violet-100">
                    {t('Đang kết nối bàn rượu trực tiếp...', 'Connecting to live bar match...')}
                  </p>
                </>
              ) : noLiveMatchFound ? (
                <>
                  <div className="text-4xl">🍷</div>
                  <h3 className="text-base font-extrabold text-amber-200">
                    {t('Hiện chưa có trận đấu nào đang diễn ra', 'No active match right now')}
                  </h3>
                  <p className="text-xs text-violet-200/80">
                    {t(
                      'Bạn có thể tự mở một bàn Solo với Femme Soule hoặc lập phòng 2v2 / 3v3 để bạn bè vào chơi và xem trực tiếp!',
                      'Start a Solo showdown vs Femme Soule or open a 2v2 / 3v3 lobby for friends to play and spectate!'
                    )}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 justify-center">
                    <button
                      type="button"
                      onClick={() => handleCreateFresh('solo')}
                      className="h-9 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-purple-600 text-xs font-bold cursor-pointer"
                    >
                      {t('Chơi Solo ngay', 'Play Solo Now')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateFresh('2v2')}
                      className="h-9 px-4 rounded-xl border border-amber-400/60 bg-amber-500/15 text-xs font-bold text-amber-200 cursor-pointer"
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
            <div className="m-auto w-full max-w-4xl rounded-3xl border border-fuchsia-400/35 bg-[#160626]/92 p-4 sm:p-6 shadow-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-amber-200">
                    {t('Sảnh Tửu Quán Pandemonium', 'Pandemonium Tavern Lobby')}
                  </h2>
                  <p className="text-xs text-violet-200/80">
                    {t(
                      `Chủ phòng: ${matchState.hostName} · Chỗ trống sẽ tự điền Bot AI khi bắt đầu`,
                      `Host: ${matchState.hostName} · Empty seats auto-fill with AI bots on start`
                    )}
                  </p>
                </div>

                {/* Mode selector */}
                <div className="inline-flex rounded-xl border border-white/15 bg-black/40 p-1 gap-1">
                  {(['solo', '2v2', '3v3'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={!isHost}
                      data-testid={`reflux-mode-${m}`}
                      onClick={() => dispatchAction({ type: 'set_mode', mode: m })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase transition-colors ${
                        matchState.mode === m
                          ? 'bg-gradient-to-r from-rose-600 to-purple-600 text-white shadow'
                          : 'text-slate-300 hover:bg-white/10'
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
                          ? 'border-rose-500/40 bg-rose-950/25'
                          : 'border-sky-500/40 bg-sky-950/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-black uppercase tracking-wider ${isRed ? 'text-rose-300' : 'text-sky-300'}`}>
                          {matchState.mode === 'solo'
                            ? isRed
                              ? t('Bạn', 'Player')
                              : 'Boss · Femme Soule'
                            : isRed
                              ? t('Team Đỏ', 'Red Team')
                              : t('Team Xanh', 'Blue Team')}
                        </span>
                        <Users className={`h-3.5 w-3.5 ${isRed ? 'text-rose-300' : 'text-sky-300'}`} />
                      </div>

                      <div className="space-y-2">
                        {seats.map((seat) => {
                          const occupiedByHuman = Boolean(seat.playerId && !seat.isBot);
                          const isMine = seat.playerId === selfUser.id && !seat.isBot;
                          return (
                            <div
                              key={seat.seatKey}
                              className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/35 px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {seat.playerId ? (
                                  <>
                                    <img
                                      src={getSeatAvatarSrc(seat, femmeSprites)}
                                      alt={seat.name}
                                      className="h-9 w-9 rounded-lg object-contain bg-white/10"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1">
                                        <span className="truncate text-xs font-bold text-white">
                                          {seat.name}
                                        </span>
                                        {seat.isBot && <Bot className="h-3 w-3 text-violet-300 shrink-0" />}
                                        {seat.playerId === matchState.hostId && (
                                          <Crown className="h-3 w-3 text-amber-300 shrink-0" />
                                        )}
                                      </div>
                                      <span className="text-[10px] text-slate-400">
                                        {seat.isBoss
                                          ? 'Nữ Quỷ Tửu Quán'
                                          : seat.isBot
                                            ? 'Bot AI'
                                            : isMine
                                              ? t('Bạn', 'You')
                                              : t('Người chơi', 'Player')}
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <span className="text-xs italic text-slate-400">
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
                                      className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold cursor-pointer"
                                    >
                                      {t('Ngồi', 'Sit')}
                                    </button>
                                  )}
                                  {isHost && !occupiedByHuman && (
                                    <button
                                      type="button"
                                      onClick={() => dispatchAction({ type: 'toggle_bot', seatKey: seat.seatKey })}
                                      className="h-7 px-2 rounded-lg border border-violet-400/40 bg-violet-950/60 hover:bg-violet-800/70 text-[11px] font-bold text-violet-200 cursor-pointer"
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  {matchState.mode !== 'solo' && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-300 font-semibold">{t('Giới hạn say:', 'Max Intox:')}</span>
                      {[16, 20, 26].map((val) => (
                        <button
                          key={val}
                          type="button"
                          disabled={!isHost}
                          onClick={() => dispatchAction({ type: 'set_settings', maxIntoxSetting: val })}
                          className={`px-2 py-0.5 rounded font-bold ${
                            matchState.maxIntoxSetting === val
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-white/10 text-slate-200'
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
                    <span className="text-violet-100 font-semibold">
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
                        {t('Luật Quỷ (Chaos Rules)', 'Chaos Bar Rules')}
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {selfSeat && matchState.seats.filter((s) => s.playerId && !s.isBot).length > 1 && (
                    <button
                      type="button"
                      onClick={() => dispatchAction({ type: 'leave_seat' })}
                      className="h-9 px-3 rounded-xl border border-violet-400/40 bg-violet-950/60 hover:bg-violet-900 text-xs font-bold text-violet-100 cursor-pointer"
                    >
                      👁 {t('Chuyển sang Xem', 'Spectate')}
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      data-testid="reflux-start-match-btn"
                      onClick={() => dispatchAction({ type: 'start_match' })}
                      className="h-9 px-5 rounded-xl bg-gradient-to-r from-amber-500 via-rose-600 to-purple-600 hover:brightness-110 text-xs font-black tracking-wide text-white shadow-lg cursor-pointer"
                    >
                      {t('Bắt đầu trận đấu!', 'Start Match!')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ACTIVE ARENA VIEW */}
          {matchState && matchState.phase !== 'lobby' && (
            <>
              {/* Upper Team / Solo Femme Soule Heroine Showcase */}
              {matchState.mode === 'solo' && upperSeats[0] ? (
                (() => {
                  const boss = upperSeats[0];
                  const pct = Math.min(100, Math.round((boss.intoxication / Math.max(1, boss.maxIntoxication)) * 100));
                  const portrait =
                    matchState.phase === 'resolve' && matchState.lastResolution?.targetKo
                      ? femmeSprites.drunk ?? FEMME_SOULE_REFLUX_SPRITES.drunk
                      : matchState.phase === 'offer'
                        ? femmeSprites.coin ?? FEMME_SOULE_REFLUX_SPRITES.coin
                        : getSeatAvatarSrc(boss, femmeSprites);
                  const quote = (() => {
                    if (matchState.phase === 'offer') {
                      return t(
                        'Bạn chọn rượu đi cưng~ Xáo xong em Femi sẽ chọn ly còn lại uống cùng!',
                        'Pick the drinks, darling~ After shuffling, I will drink from what you leave!'
                      );
                    }
                    if (matchState.phase === 'shuffle') {
                      return t(
                        'Uống cho tới khi trào linh hồn nhé… ly đang xáo đấy!',
                        'Drink till a soul spills… watch the glasses shuffle!'
                      );
                    }
                    if (matchState.phase === 'pick') {
                      return t(
                        'Bạn chọn ly trước đi~ Ly còn lại cứ để em Femi lo!',
                        'You choose first, darling~ Leave the rest to me!'
                      );
                    }
                    if (matchState.phase === 'resolve') {
                      if (!revealReady) {
                        return t('Hì hì… để em Femi bốc ly còn lại uống thử nào~', 'Hehe… picking my shot from the rest~');
                      }
                      if (matchState.lastResolution?.targetOverkill) {
                        return t('Áaa!! Nặng quá… em Femi trào linh hồn mất rồi!!', 'Aah!! Too strong… I spilled my soul!!');
                      }
                      if (matchState.lastResolution?.targetKo) {
                        return t('Ư… say mèm rồi… cưng thắng màn này đấy…', 'Ugh… blacked out… you win this round…');
                      }
                      if (matchState.lastResolution?.activeKo) {
                        return t('Chưa gì đã gục rồi sao cưng~? Cạn tiếp đi!', 'Blacked out already, darling~?');
                      }
                      return t('Chà… cũng phê đấy! Dọn 3 ly tiếp theo đi cưng~', 'Mmm… that hits nice! Deal the next 3 shots~');
                    }
                    if (matchState.phase === 'shop') {
                      return t('Hừm… ghé tiệm linh hồn rồi đấu tiếp màn sau nha~', 'Visit the soul shop, then come back for more~');
                    }
                    return t('Cạn ly lần nữa nào, cưng~', 'One more round, darling~');
                  })();

                  return (
                    <div
                      data-testid="reflux-femme-hero-card"
                      className="mx-auto w-full max-w-2xl rounded-3xl border border-rose-500/45 bg-[linear-gradient(135deg,rgba(52,10,42,0.92),rgba(21,5,32,0.95))] p-3.5 sm:p-4 shadow-[0_14px_38px_rgba(244,63,94,0.22)] flex flex-col sm:flex-row items-center gap-4"
                    >
                      <div className="relative shrink-0">
                        <img
                          src={portrait}
                          alt="Femme Soule"
                          draggable={false}
                          className={`h-24 w-24 sm:h-28 sm:w-28 rounded-2xl bg-black/35 object-contain p-1 border border-rose-400/40 shadow-[0_0_24px_rgba(244,63,94,0.35)] ${
                            boss.knockedOut || pct >= 80 ? 'animate-pulse' : ''
                          }`}
                        />
                        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-rose-600 to-purple-600 px-2.5 py-0.5 text-[9.5px] font-black uppercase tracking-wider shadow">
                          {t(`Màn ${matchState.round}`, `Round ${matchState.round}`)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0 w-full space-y-2 text-center sm:text-left">
                        <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                          <div>
                            <h3 className="text-sm sm:text-base font-black text-rose-200">
                              Femme Soule <span className="text-xs font-semibold text-amber-300">(Em Femi)</span>
                            </h3>
                            <p className="text-[10.5px] text-violet-200/75">
                              {t('Chỉ uống ly còn lại sau khi bạn chọn', 'Only drinks from the glass(es) you leave')}
                            </p>
                          </div>
                          <span className="rounded-full bg-black/50 border border-rose-400/40 px-2.5 py-0.5 text-xs font-black text-rose-200">
                            🍺 {boss.intoxication} / {boss.maxIntoxication}
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-black/60 border border-white/15">
                          <div
                            className="h-full rounded-full transition-all duration-500 reflux-liquid-bar"
                            style={{
                              width: `${pct}%`,
                              background:
                                pct >= 80
                                  ? 'linear-gradient(90deg, #F43F5E, #A855F7)'
                                  : pct >= 50
                                    ? 'linear-gradient(90deg, #F59E0B, #F43F5E)'
                                    : 'linear-gradient(90deg, #EC4899, #9333EA)',
                            }}
                          />
                        </div>
                        <div className="relative rounded-xl border border-rose-300/30 bg-black/40 px-3 py-1.5 text-xs font-semibold text-rose-100 italic">
                          “{quote}”
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {upperSeats.map((s) => renderSeatCard(s, true))}
                </div>
              )}

              {/* Center Bar Counter */}
              <div className="mx-auto w-full max-w-3xl rounded-3xl border border-amber-400/35 bg-[linear-gradient(180deg,rgba(44,14,56,0.88),rgba(20,5,28,0.94))] p-4 sm:p-5 shadow-[0_18px_50px_rgba(0,0,0,0.6)] space-y-4">
                {/* Active Bar Rule, Keys & Sin Souls HUD Strip */}
                {(() => {
                  const ruleId = matchState.activeBarRule ?? 'straight';
                  const ruleDef = BAR_RULE_CATALOG[ruleId];
                  const keys = matchState.keysCollected ?? [];
                  const souls = matchState.sinSouls ?? [];
                  return (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
                      <span
                        data-testid="reflux-bar-rule-badge"
                        title={t(ruleDef.descVi, ruleDef.descEn)}
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-black shadow-sm"
                        style={{
                          borderColor: `${ruleDef.accentColor}88`,
                          backgroundColor: `${ruleDef.accentColor}22`,
                          color: ruleDef.accentColor,
                        }}
                      >
                        <span>{ruleDef.icon}</span>
                        <span>{t(ruleDef.nameVi, ruleDef.nameEn)}</span>
                      </span>

                      {matchState.mode === 'solo' && keys.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {keys.includes('silver') && <span>🗝️ {t('Bạc', 'Silver')}</span>}
                          {keys.includes('golden') && <span>🔑 {t('Vàng', 'Gold')}</span>}
                        </span>
                      )}

                      {matchState.mode === 'solo' &&
                        souls.map((soulId) => {
                          const sDef = SIN_SOUL_CATALOG[soulId];
                          return (
                            <span
                              key={soulId}
                              title={t(`${sDef.nameVi}: ${sDef.descVi}`, `${sDef.nameEn}: ${sDef.descEn}`)}
                              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                borderColor: `${sDef.accentColor}66`,
                                backgroundColor: `${sDef.accentColor}20`,
                                color: sDef.accentColor,
                              }}
                            >
                              <span>{sDef.icon}</span>
                              <span className="hidden sm:inline">{soulId}</span>
                            </span>
                          );
                        })}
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
                      <span className="rounded-full bg-amber-500/25 border border-amber-400 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                        🍻 Double-Fist (2 ly)
                      </span>
                    )}
                    {matchState.turnModifiers.bellOfConfusion && (
                      <span className="rounded-full bg-pink-500/25 border border-pink-400 px-2.5 py-0.5 text-[10px] font-bold text-pink-200">
                        🔔 Bell of Confusion ({targetSeat?.name} uống 2 ly)
                      </span>
                    )}
                    {matchState.turnModifiers.doping && (
                      <span className="rounded-full bg-emerald-500/25 border border-emerald-400 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        🛡️ Demon&apos;s Liver (-50%)
                      </span>
                    )}
                    {matchState.turnModifiers.pukeyKiss && (
                      <span className="rounded-full bg-rose-500/25 border border-rose-400 px-2.5 py-0.5 text-[10px] font-bold text-rose-200">
                        💋 Pukey Kiss (Chuyển say!)
                      </span>
                    )}
                  </div>
                )}

                {/* OFFER PHASE */}
                {matchState.phase === 'offer' && (
                  <div className="space-y-4 text-center">
                    <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                      {t('3 Ly Rượu Được Dọn Lên', '3 Drinks Offered')}
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {matchState.offeredDrinkIds.map((drinkId, idx) => {
                        const isBlind =
                          matchState.activeBarRule === 'blind_offer' &&
                          matchState.blindOfferIndex === idx;
                        if (isBlind) {
                          return (
                            <div
                              key={`blind-${idx}`}
                              className="rounded-2xl border border-sky-400/50 bg-sky-950/40 p-3 flex flex-col items-center justify-center gap-1.5"
                              style={{ boxShadow: '0 0 18px rgba(56,189,248,0.25)' }}
                            >
                              <span className="text-3xl">🕶️</span>
                              <span className="text-xs font-bold text-sky-200 leading-tight">
                                {t('Ly Bịt Mắt', 'Blind Shot')}
                              </span>
                              <span className="rounded-full bg-sky-500/25 px-2 py-0.5 text-[11px] font-black text-sky-300">
                                ??? ABV
                              </span>
                              <span className="mt-0.5 text-[9.5px] font-semibold text-sky-200/75">
                                {t('Luật Quỷ che giấu', 'Hidden by rule')}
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
                        return (
                          <div
                            key={`${drinkId}-${idx}`}
                            className="rounded-2xl border border-white/15 bg-black/45 p-3 flex flex-col items-center gap-1.5"
                            style={{ boxShadow: `0 0 18px ${d.color}33` }}
                          >
                            <span className="text-3xl">{d.icon}</span>
                            <span className="text-xs font-bold text-white leading-tight">
                              {t(d.nameVi, d.nameEn)}
                            </span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-black"
                              style={{ backgroundColor: `${d.color}30`, color: d.color }}
                            >
                              {displayAbv} ABV{displayAbv > d.abv ? ' ▲' : ''}
                            </span>
                            <span
                              className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-violet-100"
                              title={t(grantedCard.descVi, grantedCard.descEn)}
                            >
                              <span>{grantedCard.icon}</span>
                              <span>{t(grantedCard.nameVi, grantedCard.nameEn)}</span>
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
                          <div className="flex flex-wrap items-center justify-center gap-3">
                            <button
                              type="button"
                              data-testid="reflux-reroll-btn"
                              onClick={() => dispatchAction({ type: 'reroll' })}
                              disabled={freeLeft === 0 && (selfSeat?.coins ?? 0) < REFLUX_REROLL_COST}
                              className="h-10 px-4 inline-flex items-center gap-2 rounded-xl border border-violet-300/40 bg-violet-950/70 hover:bg-violet-800/80 disabled:opacity-45 text-xs font-bold cursor-pointer"
                            >
                              <RefreshCw className="h-4 w-4" />
                              <span>
                                {freeLeft > 0
                                  ? t(`Đổi rượu (Miễn phí ×${freeLeft}) [R]`, `Change (Free ×${freeLeft}) [R]`)
                                  : t(`Đổi rượu (${REFLUX_REROLL_COST} xu) [R]`, `Change (${REFLUX_REROLL_COST} coins) [R]`)}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-testid="reflux-lock-in-btn"
                              onClick={() => dispatchAction({ type: 'lock_in' })}
                              className="h-10 px-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-xs font-black tracking-wide shadow-lg cursor-pointer"
                            >
                              <Wine className="h-4 w-4" />
                              <span>{t('Chốt Bàn & Xáo Ly! (Space)', 'Lock In & Shuffle! (Space)')}</span>
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <p className="text-xs font-semibold text-violet-200">
                        {t(
                          `Đang chờ ${activeSeat?.name ?? '...'} chốt bàn rượu...`,
                          `Waiting for ${activeSeat?.name ?? '...'} to lock in...`
                        )}
                      </p>
                    )}
                  </div>
                )}

                {/* SHUFFLE & PICK PHASES */}
                {(matchState.phase === 'shuffle' || matchState.phase === 'pick') && (
                  <div className="space-y-4 text-center">
                    <div className="text-xs font-extrabold uppercase tracking-widest text-rose-300">
                      {matchState.phase === 'shuffle'
                        ? t('Đang xáo trộn 3 ly rượu...', 'Shuffling the 3 shot glasses...')
                        : selectedCard
                          ? t(
                              `Chọn 1 ly để dùng [${DECEPTION_CARD_CATALOG[selectedCard.cardId].nameVi}]`,
                              `Pick a glass for [${DECEPTION_CARD_CATALOG[selectedCard.cardId].nameEn}]`
                            )
                          : isMyTurn
                            ? matchState.turnModifiers.doubleFist && matchState.turnModifiers.pickedGlassIndices.length === 1
                              ? t('Hai Tay Hai Ly: Chọn thêm 1 ly nữa!', 'Double-Fist: Pick 1 more glass!')
                              : t('Chọn 1 ly để uống (hoặc đánh bài bên dưới)!', 'Pick 1 shot glass (or play a card below)!')
                            : canSuggestGlass
                              ? t('Nhấn 1 ly để gợi ý cho đồng đội!', 'Click a glass to suggest to your teammate!')
                              : t(
                                  `Đang chờ ${activeSeat?.name ?? '...'} chọn ly...`,
                                  `Waiting for ${activeSeat?.name ?? '...'} to pick...`
                                )}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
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
                            className={`relative rounded-2xl border p-4 flex flex-col items-center justify-center gap-1.5 min-h-[126px] transition-all ${
                              matchState.phase === 'shuffle' ? 'reflux-glass-shuffle' : ''
                            } ${
                              g.smashed
                                ? 'border-slate-700 bg-slate-950/80 opacity-45'
                                : alreadyPicked
                                  ? 'border-amber-400 bg-amber-500/20'
                                  : selectedCard && isMyTurn
                                    ? 'border-amber-300 bg-amber-500/15 hover:scale-105 cursor-pointer shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                                    : revealed
                                      ? 'border-sky-400/70 bg-sky-950/50'
                                      : 'border-rose-400/45 bg-black/50 hover:border-amber-300'
                            } ${clickable ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'}`}
                            style={{ animationDelay: `${g.index * 90}ms` }}
                          >
                            <span className="absolute top-1.5 left-2 font-mono-tech text-[10px] font-bold text-slate-400">
                              #{g.index + 1}
                            </span>
                            {g.multiplied && (
                              <span className="absolute top-1.5 right-2 rounded bg-orange-500 px-1 text-[9px] font-black text-white">
                                ×2
                              </span>
                            )}
                            {g.suggestedByNames.length > 0 && (
                              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-black text-slate-950 shadow">
                                👆 {g.suggestedByNames.join(', ')}
                              </span>
                            )}

                            {g.smashed ? (
                              <>
                                <span className="text-3xl">💥</span>
                                <span className="text-[11px] font-bold text-slate-400">
                                  {t('Đã đập vỡ', 'Smashed')}
                                </span>
                              </>
                            ) : revealed ? (
                              <>
                                <span className="text-3xl">{d.icon}</span>
                                <span className="text-xs font-bold text-white leading-tight">
                                  {t(d.nameVi, d.nameEn)}
                                </span>
                                <span
                                  className="rounded-full px-2 py-0.5 text-[11px] font-black"
                                  style={{ backgroundColor: `${d.color}30`, color: d.color }}
                                >
                                  {g.abv} ABV
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-4xl">🥃</span>
                                <span className="text-xs font-bold text-rose-200">
                                  {alreadyPicked ? t('Đã chọn', 'Picked') : t('Ly ẩn', 'Hidden')}
                                </span>
                              </>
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
                              className="rounded-2xl border border-rose-400/45 bg-black/50 p-4 flex flex-col items-center gap-1.5 reflux-glass-shuffle"
                              style={{ animationDelay: `${out.glassIndex * 80}ms` }}
                            >
                              <span className="text-3xl">{out.smashed ? '💥' : '🥃'}</span>
                              <span className="text-xs font-bold text-rose-200">#{out.glassIndex + 1}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <div
                          className={`text-base sm:text-lg font-black ${
                            matchState.lastResolution.targetOverkill
                              ? 'text-amber-300'
                              : matchState.lastResolution.targetKo || matchState.lastResolution.activeKo
                                ? 'text-rose-400'
                                : 'text-white'
                          }`}
                        >
                          {t(matchState.lastResolution.headlineVi, matchState.lastResolution.headlineEn)}
                        </div>

                        {/* Floating ABV Delta Badges */}
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <span className="reflux-delta-pop rounded-full border border-sky-400/50 bg-sky-950/70 px-3 py-0.5 text-[11px] font-black text-sky-200">
                            {matchState.lastResolution.activeName}: +{matchState.lastResolution.activeDelta} ABV
                          </span>
                          <span className="reflux-delta-pop rounded-full border border-rose-400/50 bg-rose-950/70 px-3 py-0.5 text-[11px] font-black text-rose-200">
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
                            <span className="reflux-delta-pop rounded-full border border-amber-300/80 bg-amber-950/80 px-2.5 py-0.5 text-[10.5px] font-black text-amber-300">
                              🔥 OVERKILL!
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          {matchState.lastResolution.glasses.map((out) => {
                            const d = DRINK_CATALOG[out.drinkId];
                            return (
                              <div
                                key={out.glassIndex}
                                className={`rounded-2xl border p-3 flex flex-col items-center gap-1 ${
                                  out.drankBySeatKey
                                    ? 'border-amber-400/70 bg-amber-950/30'
                                    : 'border-white/10 bg-black/35 opacity-60'
                                }`}
                              >
                                <span className="text-2xl">{out.smashed ? '💥' : d.icon}</span>
                                <span className="text-[11px] font-bold text-white">{t(d.nameVi, d.nameEn)}</span>
                                <span className="text-[11px] font-black text-rose-300">
                                  {out.abv} ABV {out.multiplied ? '(×2)' : ''}
                                </span>
                                <span className="text-[10px] font-semibold text-amber-200">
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
                            className="h-9 px-5 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-black cursor-pointer"
                          >
                            <span>
                              {matchState.mode === 'solo'
                                ? t('Ván tiếp theo (Space)', 'Next Round (Space)')
                                : t('Tiếp tục', 'Next Turn')}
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
                        title={t('Thỏ Đen ẩn mình! Nhấn để nhận +4 xu & ghi chú bí mật', 'Hidden Black Bunny! Click for +4 coins & lore')}
                        className={`absolute z-10 h-8 w-8 rounded-full bg-slate-950/75 border border-purple-400/50 hover:border-amber-300 hover:scale-110 transition-all text-base flex items-center justify-center shadow cursor-pointer opacity-75 hover:opacity-100 ${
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

                    <div className="inline-flex items-center gap-2 text-amber-300 font-black text-sm">
                      <ShoppingBag className="h-4 w-4" />
                      <span>
                        {t(
                          `Khám Phá Tửu Quán & Tiệm Linh Hồn · Màn ${matchState.round}`,
                          `Tavern Exploration & Soul Shop · Round ${matchState.round}`
                        )}
                      </span>
                    </div>

                    {matchState.bunnyLoreNote && (
                      <div className="rounded-xl border border-purple-400/55 bg-purple-950/45 px-3 py-2 text-[11px] font-semibold text-purple-100">
                        🐇 <span className="text-amber-300 font-black">+4 xu!</span>{' '}
                        {t(matchState.bunnyLoreNote.noteVi, matchState.bunnyLoreNote.noteEn)}
                      </div>
                    )}

                    {/* Classic 3 Soul Shop Items */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {matchState.shopItems.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-violet-400/35 bg-black/45 p-3 flex flex-col justify-between gap-2 text-left"
                        >
                          <div>
                            <div className="text-xs font-extrabold text-amber-200">
                              {t(item.titleVi, item.titleEn)}
                            </div>
                            <p className="mt-1 text-[11px] text-violet-200/80">
                              {t(item.descVi, item.descEn)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={item.purchased || (selfSeat?.coins ?? 0) < item.cost || !selfSeat}
                            onClick={() => dispatchAction({ type: 'buy_shop', itemId: item.id })}
                            className="h-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-xs font-black text-slate-950 cursor-pointer"
                          >
                            {item.purchased ? t('Đã mua', 'Purchased') : `${item.cost} xu`}
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Seven Deadly Sins Souls Section */}
                    {(matchState.sinSoulOffers ?? []).length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
                          {t('Thất Đại Tội — Nuốt Linh Hồn', 'Seven Deadly Sins — Swallow a Soul')}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(matchState.sinSoulOffers ?? []).map((soulId) => {
                            const sDef = SIN_SOUL_CATALOG[soulId];
                            const owned = (matchState.sinSouls ?? []).includes(soulId);
                            return (
                              <div
                                key={soulId}
                                className="rounded-2xl border p-3 flex flex-col justify-between gap-2 text-left bg-black/50"
                                style={{ borderColor: `${sDef.accentColor}55` }}
                              >
                                <div>
                                  <div
                                    className="text-xs font-black flex items-center gap-1.5"
                                    style={{ color: sDef.accentColor }}
                                  >
                                    <span className="text-base">{sDef.icon}</span>
                                    <span>{t(sDef.nameVi, sDef.nameEn)}</span>
                                  </div>
                                  <p className="mt-1 text-[11px] text-violet-200/80">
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
                                    color: owned ? '#6EE7B7' : '#FFFFFF',
                                  }}
                                >
                                  {owned
                                    ? t('Đã nuốt ✓', 'Swallowed ✓')
                                    : t(`Nuốt linh hồn (${sDef.cost} xu)`, `Swallow Soul (${sDef.cost} coins)`)}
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
                                className="h-10 px-5 rounded-xl bg-gradient-to-r from-amber-500 via-rose-500 to-fuchsia-600 hover:brightness-110 text-xs font-black shadow-lg cursor-pointer"
                              >
                                {eDef.icon}{' '}
                                {previewEnding === 'true'
                                  ? t('Mở True Ending!', 'Claim True Ending!')
                                  : previewEnding === 'overkill'
                                    ? t('Mở Overkill Ending!', 'Claim Overkill Ending!')
                                    : t('Kết thúc & Nhận Ending', 'Finish & Claim Ending')}
                              </button>
                            );
                          })()
                        )}
                        <button
                          type="button"
                          onClick={() => dispatchAction({ type: 'continue_shop' })}
                          className="h-10 px-6 rounded-xl bg-gradient-to-r from-rose-600 to-purple-600 hover:brightness-110 text-xs font-black cursor-pointer"
                        >
                          {matchState.round >= 4
                            ? t(`Vào Màn ${matchState.round + 1} (Vô tận)`, `Round ${matchState.round + 1} (Endless)`)
                            : t(`Bước sang Màn ${matchState.round + 1}`, `Enter Round ${matchState.round + 1}`)}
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
                      <div className="space-y-4 text-center py-2">
                        <div className="text-4xl">{endingDef ? endingDef.icon : '👑'}</div>
                        <h3
                          className="text-lg font-black"
                          style={{ color: endingDef ? endingDef.accentColor : '#FCD34D' }}
                        >
                          {endingDef
                            ? t(endingDef.titleVi, endingDef.titleEn)
                            : matchState.winnerReason ||
                              (matchState.winnerTeam === 'A'
                                ? t('Team Đỏ Chiến Thắng!', 'Red Team Wins!')
                                : t('Team Xanh Chiến Thắng!', 'Blue Team Wins!'))}
                        </h3>
                        {endingDef && (
                          <p className="mx-auto max-w-md text-xs text-violet-100/90 leading-relaxed">
                            {t(endingDef.descVi, endingDef.descEn)}
                          </p>
                        )}
                        {matchState.mode === 'solo' && (
                          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold">
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-amber-200">
                              {t(`Màn ${matchState.round}`, `Round ${matchState.round}`)}
                            </span>
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-violet-200">
                              🗝️ {(matchState.keysCollected ?? []).length}/2
                            </span>
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-rose-200">
                              👁️ {(matchState.sinSouls ?? []).length} {t('linh hồn', 'souls')}
                            </span>
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-emerald-200">
                              +{selfSeat?.xpEarned ?? 0} XP
                            </span>
                          </div>
                        )}
                        {isHost && (
                          <div className="flex flex-wrap justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => dispatchAction({ type: 'rematch' })}
                              className="h-9 px-5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 text-xs font-black cursor-pointer"
                            >
                              {t('Tái đấu!', 'Rematch!')}
                            </button>
                            <button
                              type="button"
                              onClick={() => dispatchAction({ type: 'return_lobby' })}
                              className="h-9 px-4 rounded-xl border border-white/25 bg-white/10 text-xs font-bold cursor-pointer"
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

              {/* Lower Team Cards */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {lowerSeats.map((s) => renderSeatCard(s, false))}
              </div>

              {/* Bottom Dock: Cards for Players OR Prediction Betting + Cheer Bar for Spectators */}
              {selfSeat ? (
                <div className="rounded-2xl border border-fuchsia-400/30 bg-[#0F041B]/92 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-amber-200 inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      {t('Bài Gian Lận (Drunken Deception)', 'Drunken Deception Hand')} ({selfSeat.hand.length})
                    </span>
                    <span className="text-violet-300">
                      {t(`Độ say hiện tại: ${selfSeat.intoxication}`, `Current Intox: ${selfSeat.intoxication}`)}
                    </span>
                  </div>
                  {selfSeat.hand.length === 0 ? (
                    <p className="text-center text-xs text-slate-400 py-2">
                      {t('Uống rượu để rút thêm lá bài mới!', 'Drink shots to draw new deception cards!')}
                    </p>
                  ) : (
                    <div className="flex gap-2 overflow-x-auto pb-1">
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
                            className={`w-[148px] shrink-0 rounded-xl border p-2.5 text-left transition-all ${
                              isSelected
                                ? 'border-amber-300 bg-amber-500/25 -translate-y-1 shadow-lg'
                                : canPlay
                                  ? 'border-white/25 bg-[#1F0B34] hover:border-amber-300 hover:-translate-y-0.5 cursor-pointer'
                                  : 'border-white/10 bg-black/40 opacity-50 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-lg">{def.icon}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                                  discounted
                                    ? 'bg-amber-500/30 text-amber-200 border border-amber-400/50'
                                    : unlocked
                                      ? 'bg-emerald-500/25 text-emerald-300'
                                      : 'bg-rose-500/25 text-rose-300'
                                }`}
                              >
                                <Flame className="inline h-2.5 w-2.5 mr-0.5" />
                                {req}
                                {discounted ? '↓' : ''}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] font-extrabold text-white leading-tight">
                              {t(def.nameVi, def.nameEn)}
                            </div>
                            <p className="mt-0.5 text-[9.5px] leading-snug text-violet-200/80 line-clamp-2">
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
                    <div className="rounded-2xl border border-violet-400/35 bg-[#120624]/92 px-4 py-3 space-y-2.5">
                      {/* Crowd Odds Bar + Prediction Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
                        <div className="flex items-center gap-2 min-w-[180px] flex-1">
                          <span className="font-black text-rose-300 shrink-0">
                            {matchState.mode === 'solo' ? t('Người chơi', 'Player') : t('Team Đỏ', 'Red')}{' '}
                            {pctA}%
                          </span>
                          <div className="h-2 flex-1 rounded-full bg-sky-500/40 overflow-hidden">
                            <div
                              className="h-full bg-rose-500 transition-all duration-300"
                              style={{ width: `${pctA}%` }}
                            />
                          </div>
                          <span className="font-black text-sky-300 shrink-0">
                            {pctB}%{' '}
                            {matchState.mode === 'solo' ? 'Em Femi' : t('Team Xanh', 'Blue')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 font-black text-amber-200">
                            🪙 {profile.spectatorChips}
                          </span>
                          {myBet ? (
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-400/50 px-2.5 py-0.5 font-bold text-emerald-200">
                              ✓ {t('Đã cược', 'Bet')} {myBet.amount} →{' '}
                              {myBet.team === 'A'
                                ? matchState.mode === 'solo'
                                  ? t('Người chơi', 'Player')
                                  : t('Team Đỏ', 'Red')
                                : matchState.mode === 'solo'
                                  ? 'Em Femi'
                                  : t('Team Xanh', 'Blue')}
                            </span>
                          ) : matchState.phase !== 'gameover' ? (
                            profile.spectatorChips < 10 ? (
                              <button
                                type="button"
                                onClick={() => commitProfileUpdate({ spectatorChipsDelta: 50 })}
                                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10.5px] font-black text-white cursor-pointer"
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
                                    className={`h-7 px-2 rounded-lg text-[10px] font-black cursor-pointer ${
                                      betAmount === amt
                                        ? 'bg-amber-400 text-slate-950'
                                        : 'bg-white/10 text-slate-200'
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
                                  className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[10.5px] font-black cursor-pointer"
                                >
                                  {t('Cược Đỏ', 'Bet Red')}
                                </button>
                                <button
                                  type="button"
                                  data-testid="reflux-bet-team-b"
                                  disabled={profile.spectatorChips < betAmount}
                                  onClick={() => handlePlaceBet('B')}
                                  className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[10.5px] font-black cursor-pointer"
                                >
                                  {t('Cược Xanh', 'Bet Blue')}
                                </button>
                              </>
                            )
                          ) : null}
                        </div>
                      </div>

                      {/* Cheers row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                        <div className="flex items-center gap-2 text-xs font-bold text-violet-200">
                          <Shield className="h-4 w-4 text-rose-400" />
                          <span>{t('Cổ vũ trực tiếp:', 'Cheer live:')}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {CHEER_PRESETS.map((p) => (
                            <button
                              key={p.emoji}
                              type="button"
                              onClick={() => sendCheer(p.emoji, t(p.labelVi, p.labelEn))}
                              className="h-8 px-2.5 rounded-full border border-rose-400/40 bg-rose-950/50 hover:bg-rose-700/60 text-xs font-bold cursor-pointer"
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
          <aside className="w-72 shrink-0 border-l border-fuchsia-500/25 bg-[#0A0212]/95 flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 p-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('log')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    sidebarTab === 'log' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {t('Diễn biến', 'Log')}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('chat')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    sidebarTab === 'chat' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Chat ({chatEntries.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                className="h-6 w-6 rounded hover:bg-white/10 flex items-center justify-center cursor-pointer"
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
                        ? 'border-rose-500/50 bg-rose-950/50 text-rose-200 font-bold'
                        : entry.tone === 'card'
                          ? 'border-amber-400/40 bg-amber-950/35 text-amber-100'
                          : 'border-white/10 bg-white/5 text-slate-200'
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
                    <p className="text-[11px] text-slate-400 text-center py-4">
                      {t('Chưa có tin nhắn. Cổ vũ bạn bè đi nào!', 'No messages yet. Cheer your friends on!')}
                    </p>
                  ) : (
                    chatEntries.map((m) => (
                      <div key={m.id} className="rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px]">
                        <span className={m.isSpectator ? 'font-bold text-violet-300' : 'font-bold text-amber-300'}>
                          {m.isSpectator ? '👁 ' : ''}
                          {m.senderName}:{' '}
                        </span>
                        <span className="text-slate-100">{m.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} className="border-t border-white/10 p-2 flex gap-1.5">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={t('Nhắn tin...', 'Chat...')}
                    className="flex-1 min-w-0 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-rose-400"
                  />
                  <button
                    type="submit"
                    className="h-8 w-8 shrink-0 rounded-lg bg-rose-600 hover:bg-rose-500 flex items-center justify-center cursor-pointer"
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
