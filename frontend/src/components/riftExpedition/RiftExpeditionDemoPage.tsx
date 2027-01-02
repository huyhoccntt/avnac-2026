import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  FileCheck2,
  Grid3X3,
  ImageIcon,
  Radar,
  RefreshCw,
  RotateCw,
  Shield,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  BOARD_MAX_X,
  BOARD_MAX_Y,
  BOARD_MIN_X,
  BOARD_MIN_Y,
  canBuildPath,
  computeConnectedCoords,
  coordKey,
  createExpeditionGame,
  discardCard,
  getActivePlayer,
  getDemolishableCoords,
  getFactionPool,
  getInitialHandSize,
  getValidPlacements,
  GOAL_COORDS,
  playDemolitionCard,
  playFieldScanCard,
  playPathCard,
  playRepairCard,
  playSabotageCard,
  useOperatorSkill,
  useSecuritySkill,
  useSupervisorSkill,
} from '../../game/riftExpeditionEngine';
import { runBotTurn } from '../../game/riftExpeditionBot';
import {
  RIFT_ACTION_META,
  RIFT_EQUIPMENT_META,
  RIFT_EXPEDITION_ASSET_CHECKLIST,
  RIFT_FACTION_META,
  RIFT_FIXED_PATH_IMAGES,
  RIFT_PATH_TEMPLATES,
  RIFT_ROLE_META,
  type EquipmentSlot,
  type ExpeditionCard,
  type ExpeditionGameState,
  type GoalMode,
  type GoalVariant,
} from '../../game/riftExpeditionTypes';
import { EmployeeLanyardBadge } from './EmployeeLanyardBadge';
import {
  DeckBackFace,
  EndfieldChamferCard,
  FlexRepairFallbackFace,
  getPathImage,
  RiftCardFace,
  RiftImageCard,
} from './RiftCardVisual';

type DemoTab = 'play' | 'gallery' | 'rules';

const SLOT_LABELS_VI: Record<EquipmentSlot, string> = {
  permit: 'Giấy phép',
  survey: 'TB Quan trắc',
  tactical: 'TB Chiến thuật',
};

const GOAL_LABEL_VI: Record<GoalVariant, { label: string; color: string }> = {
  exit: { label: 'LỐI THOÁT', color: 'border-emerald-500 bg-emerald-50 text-emerald-800' },
  void: { label: 'HƯ VÔ', color: 'border-rose-500 bg-rose-50 text-rose-800' },
  sealed: { label: 'NIÊM PHONG', color: 'border-amber-500 bg-amber-50 text-amber-800' },
};

export const RiftExpeditionDemoPage: React.FC = () => {
  const [tab, setTab] = useState<DemoTab>('play');
  const [playerCount, setPlayerCount] = useState(5);
  const [mode, setMode] = useState<'vs_bot' | 'hotseat'>('vs_bot');
  const [goalMode, setGoalMode] = useState<GoalMode>('standard');

  const [game, setGame] = useState<ExpeditionGameState>(() =>
    createExpeditionGame({ playerCount: 5, mode: 'vs_bot', goalMode: 'standard' }),
  );
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [rotated180, setRotated180] = useState(false);
  const [skillMode, setSkillMode] = useState(false);
  const [selectedRepairSlot, setSelectedRepairSlot] = useState<EquipmentSlot | null>(null);
  const [selectedSecuritySlot, setSelectedSecuritySlot] = useState<'survey' | 'tactical'>('tactical');
  const [scanToast, setScanToast] = useState<{ gateLabel: string; variant: GoalVariant } | null>(null);
  const [assetFilter, setAssetFilter] = useState<'all' | 'roles' | 'paths' | 'goals' | 'actions' | 'status' | 'backs' | 'pending'>('all');

  const activePlayer = getActivePlayer(game);
  const humanViewer = game.mode === 'hotseat' ? activePlayer : game.players[0];
  const isHumanTurn = game.phase === 'playing' && activePlayer.isHuman;

  const selectedCard: ExpeditionCard | null = useMemo(
    () => (selectedCardUid ? activePlayer.hand.find((c) => c.uid === selectedCardUid) ?? null : null),
    [activePlayer.hand, selectedCardUid],
  );

  const connectedCoords = useMemo(() => computeConnectedCoords(game.board), [game.board]);

  const validPlacementKeys = useMemo(() => {
    if (!isHumanTurn || skillMode || !selectedCard || selectedCard.category !== 'path') {
      return new Set<string>();
    }
    return new Set(
      getValidPlacements(game, selectedCard.ports, rotated180).map(([x, y]) => coordKey(x, y)),
    );
  }, [game, isHumanTurn, rotated180, selectedCard, skillMode]);

  const demolishableKeys = useMemo(() => {
    if (!isHumanTurn) return new Set<string>();
    const isDemoCard = selectedCard?.category === 'action' && selectedCard.kind === 'demolition';
    const isOpSkill = skillMode && activePlayer.publicRole === 'operator' && !activePlayer.skillUsed;
    if (!isDemoCard && !isOpSkill) return new Set<string>();
    return new Set(getDemolishableCoords(game));
  }, [activePlayer.publicRole, activePlayer.skillUsed, game, isHumanTurn, selectedCard, skillMode]);

  const scanTargetKeys = useMemo(() => {
    if (!isHumanTurn || skillMode || selectedCard?.category !== 'action' || selectedCard.kind !== 'field_scan') {
      return new Set<string>();
    }
    return new Set(
      GOAL_COORDS.filter(([gx, gy]) => !game.board[coordKey(gx, gy)]?.revealed).map(([gx, gy]) => coordKey(gx, gy)),
    );
  }, [game.board, isHumanTurn, selectedCard, skillMode]);

  const clearSelection = useCallback(() => {
    setSelectedCardUid(null);
    setRotated180(false);
    setSelectedRepairSlot(null);
    setSkillMode(false);
  }, []);

  const restartGame = useCallback(
    (nextCount = playerCount, nextMode = mode, nextGoalMode = goalMode) => {
      setGame(createExpeditionGame({ playerCount: nextCount, mode: nextMode, goalMode: nextGoalMode }));
      clearSelection();
      setScanToast(null);
    },
    [clearSelection, goalMode, mode, playerCount],
  );

  // Automatic bot turn execution in vs_bot mode
  useEffect(() => {
    if (game.phase !== 'playing' || game.mode !== 'vs_bot' || activePlayer.isHuman) return;
    const timer = window.setTimeout(() => {
      setGame((curr) => runBotTurn(curr));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [activePlayer.isHuman, game.mode, game.phase, game.turnNumber]);

  // Keyboard shortcut: R to rotate path card 180°, Escape to clear selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tab !== 'play') return;
      if (e.key === 'r' || e.key === 'R') {
        if (selectedCard?.category === 'path') {
          setRotated180((v) => !v);
        }
      } else if (e.key === 'Escape') {
        clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearSelection, selectedCard, tab]);

  const handleSelectCard = (card: ExpeditionCard) => {
    if (!isHumanTurn) return;
    setSkillMode(false);
    if (selectedCardUid === card.uid) {
      clearSelection();
      return;
    }
    setSelectedCardUid(card.uid);
    setRotated180(false);
    if (card.category === 'action' && RIFT_ACTION_META[card.kind].kind === 'repair') {
      setSelectedRepairSlot(RIFT_ACTION_META[card.kind].slots?.[0] ?? null);
    } else {
      setSelectedRepairSlot(null);
    }
  };

  const handleBoardCellClick = (x: number, y: number) => {
    if (!isHumanTurn) return;
    const key = coordKey(x, y);

    if (skillMode && activePlayer.publicRole === 'operator' && demolishableKeys.has(key)) {
      setGame((curr) => useOperatorSkill(curr, x, y));
      setSkillMode(false);
      return;
    }

    if (!selectedCard) return;

    if (selectedCard.category === 'path' && validPlacementKeys.has(key)) {
      setGame((curr) => playPathCard(curr, selectedCard.uid, x, y, rotated180));
      clearSelection();
      return;
    }

    if (selectedCard.category === 'action' && selectedCard.kind === 'demolition' && demolishableKeys.has(key)) {
      setGame((curr) => playDemolitionCard(curr, selectedCard.uid, x, y));
      clearSelection();
      return;
    }

    if (selectedCard.category === 'action' && selectedCard.kind === 'field_scan' && scanTargetKeys.has(key)) {
      const gateIdx = GOAL_COORDS.findIndex(([gx, gy]) => gx === x && gy === y) + 1;
      const result = playFieldScanCard(game, selectedCard.uid, x, y);
      setGame(result.state);
      if (result.revealedVariant) {
        setScanToast({ gateLabel: `Cổng #${gateIdx} (${x}, ${y})`, variant: result.revealedVariant });
        window.setTimeout(() => setScanToast(null), 5000);
      }
      clearSelection();
    }
  };

  const handlePlayerTargetClick = (targetId: string) => {
    if (!isHumanTurn) return;
    const target = game.players.find((p) => p.id === targetId);
    if (!target) return;

    if (skillMode) {
      if (activePlayer.publicRole === 'supervisor' && target.equipment.permit !== 'ok') {
        setGame((curr) => useSupervisorSkill(curr, targetId));
        setSkillMode(false);
        return;
      }
      if (activePlayer.publicRole === 'security' && target.equipment[selectedSecuritySlot] !== 'ok') {
        setGame((curr) => useSecuritySkill(curr, targetId, selectedSecuritySlot));
        setSkillMode(false);
        return;
      }
      return;
    }

    if (!selectedCard || selectedCard.category !== 'action') return;
    const meta = RIFT_ACTION_META[selectedCard.kind];
    if (meta.kind === 'break') {
      const slot = meta.slots?.[0];
      if (slot && target.equipment[slot] === 'ok') {
        setGame((curr) => playSabotageCard(curr, selectedCard.uid, targetId));
        clearSelection();
      }
    } else if (meta.kind === 'repair') {
      const candidateSlots = meta.slots ?? [];
      const chosenSlot =
        selectedRepairSlot && candidateSlots.includes(selectedRepairSlot) && target.equipment[selectedRepairSlot] !== 'ok'
          ? selectedRepairSlot
          : candidateSlots.find((s) => target.equipment[s] !== 'ok');
      if (chosenSlot) {
        setGame((curr) => playRepairCard(curr, selectedCard.uid, targetId, chosenSlot));
        clearSelection();
      }
    }
  };

  const handleDiscardSelected = () => {
    if (!isHumanTurn || !selectedCard) return;
    setGame((curr) => discardCard(curr, selectedCard.uid));
    clearSelection();
  };

  const gridCols: number[] = [];
  for (let x = BOARD_MIN_X; x <= BOARD_MAX_X; x++) gridCols.push(x);
  const gridRows: number[] = [];
  for (let y = BOARD_MIN_Y; y <= BOARD_MAX_Y; y++) gridRows.push(y);

  const selectedActionMeta =
    selectedCard?.category === 'action' ? RIFT_ACTION_META[selectedCard.kind] : null;
  const isTargetingPlayerBreak = Boolean(isHumanTurn && !skillMode && selectedActionMeta?.kind === 'break');
  const isTargetingPlayerRepair = Boolean(isHumanTurn && !skillMode && selectedActionMeta?.kind === 'repair');
  const isTargetingPlayerSkill = Boolean(
    isHumanTurn && skillMode && (activePlayer.publicRole === 'supervisor' || activePlayer.publicRole === 'security'),
  );

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return RIFT_EXPEDITION_ASSET_CHECKLIST;
    if (assetFilter === 'pending') return RIFT_EXPEDITION_ASSET_CHECKLIST.filter((a) => a.status === 'pending');
    return RIFT_EXPEDITION_ASSET_CHECKLIST.filter((a) => a.group === assetFilter);
  }, [assetFilter]);

  const readyCount = RIFT_EXPEDITION_ASSET_CHECKLIST.filter((a) => a.status === 'ready').length;
  const totalChecklistCount = RIFT_EXPEDITION_ASSET_CHECKLIST.length;

  const statusPrompt = (() => {
    if (game.phase === 'ended') {
      return game.winner === 'exploration'
        ? 'NHIỆM VỤ HOÀN TẤT — ĐỘI THÁM HIỂM ĐÃ THOÁT KHỎI KHE NỨT!'
        : game.winReason === 'void_breached'
          ? 'CẢNH BÁO ĐỎ — KÍCH HOẠT CỔNG HƯ VÔ! KẺ PHÁ HOẠI CHIẾN THẮNG!'
          : 'MẮC KẸT TRONG KHE NỨT — HẾT BÀI RÚT (THIẾU 2 LÁ)! KẺ PHÁ HOẠI CHIẾN THẮNG!';
    }
    if (!isHumanTurn) return `Đang chờ lượt của ${activePlayer.name} (${RIFT_ROLE_META[activePlayer.publicRole].shortVi})…`;
    if (skillMode) {
      if (activePlayer.publicRole === 'supervisor') return 'KỸ NĂNG GIÁM SÁT: Chọn 1 người chơi đang mất Giấy phép để cấp lại.';
      if (activePlayer.publicRole === 'security') return `KỸ NĂNG AN NINH: Chọn thiết bị (${SLOT_LABELS_VI[selectedSecuritySlot]}) và click người cần sửa.`;
      if (activePlayer.publicRole === 'operator') return 'KỸ NĂNG VẬN HÀNH: Click 1 lá đường đi trên bàn để phá dỡ khẩn cấp.';
    }
    if (!selectedCard) {
      return canBuildPath(activePlayer)
        ? 'Chọn 1 lá bài trên tay để xây đường, dùng hiệu ứng, hoặc úp bỏ.'
        : 'Bạn đang bị hỏng/thiếu thiết bị! Chỉ có thể đánh lá hiệu ứng, dùng kỹ năng vai trò, hoặc úp bỏ 1 lá.';
    }
    if (selectedCard.category === 'path') {
      if (!canBuildPath(activePlayer)) return 'Thiết bị chưa đủ OK — không thể đặt đường đi! Chọn lá hiệu ứng hoặc bấm "Úp bỏ 1 lá".';
      return validPlacementKeys.size > 0
        ? `Đặt ${selectedCard.templateId} (${rotated180 ? 'xoay 180°' : '0°'}) vào ô sáng màu xanh dương trên bàn. Bấm R để xoay 180°.`
        : 'Chưa có ô hợp lệ theo góc này — thử bấm "Xoay 180° (R)" hoặc chọn lá khác.';
    }
    if (selectedActionMeta?.kind === 'break') return `Click vào 1 người chơi ở danh sách bên phải để dùng "${selectedActionMeta.nameVi}".`;
    if (selectedActionMeta?.kind === 'repair') return `Chọn thiết bị (nếu là sửa đôi) rồi click người chơi bị hỏng/thiếu bên phải.`;
    if (selectedActionMeta?.kind === 'demolition') return 'Click vào 1 lá đường đi bất kỳ trên bản đồ để phá hủy.';
    return 'Click vào 1 trong 3 cổng mục tiêu đang úp ở cột X=8 để quét bí mật.';
  })();

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#F8FAFC] text-[#111827]">
      {/* Endfield Top Accent Rail */}
      <div aria-hidden="true" className="flex h-1.5 w-full shrink-0 bg-[#111827]">
        <span className="w-40 bg-[#2563EB]" />
        <span className="w-20 bg-slate-500" />
        <span className="w-10 bg-[#FACC15]" />
      </div>

      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#111827] bg-[#111827] text-[#FACC15]">
            <Grid3X3 className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[10px] font-bold tracking-[0.2em] text-[#2563EB] uppercase">
                ANVA // RIFT EXPEDITION PROTOCOL
              </span>
              <span className="border border-[#FACC15] bg-[#FEF9C3] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[#111827]">
                DEMO ĐỘC LẬP
              </span>
            </div>
            <h1 className="truncate font-display text-sm sm:text-base font-extrabold tracking-tight text-[#111827]">
              Bản Phác Thảo Cơ Chế &amp; Thử Nghiệm Thẻ Bài (Saboteur × Bang! × Endfield)
            </h1>
          </div>
        </div>

        <nav className="flex items-center gap-1 border border-slate-200 bg-slate-50 p-0.5">
          {[
            { id: 'play' as const, label: 'Bàn Chơi Demo', icon: <Grid3X3 className="h-3.5 w-3.5" /> },
            { id: 'gallery' as const, label: `Thư Viện & Ảnh (${readyCount}/${totalChecklistCount})`, icon: <ImageIcon className="h-3.5 w-3.5" /> },
            { id: 'rules' as const, label: 'Luật & Vai Trò', icon: <BookOpen className="h-3.5 w-3.5" /> },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-xs font-bold transition-colors ${
                tab === item.id
                  ? 'border border-[#1D4ED8] bg-[#2563EB] text-white'
                  : 'border border-transparent text-slate-600 hover:bg-white hover:text-[#111827]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </header>

      {/* Main Scrollable Content */}
      <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {tab === 'play' && (
          <div className="mx-auto flex max-w-[1600px] flex-col gap-3 p-3">
            {/* Match Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 bg-white px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-2 py-1 font-semibold">
                  <Users className="h-3.5 w-3.5 text-slate-500" />
                  <span>Số người:</span>
                  <select
                    value={playerCount}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setPlayerCount(n);
                      restartGame(n, mode, goalMode);
                    }}
                    className="bg-transparent font-mono-tech font-bold outline-none"
                  >
                    {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>{n} người</option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-2 py-1 font-semibold">
                  <span>Chế độ:</span>
                  <select
                    value={mode}
                    onChange={(e) => {
                      const nextMode = e.target.value === 'hotseat' ? 'hotseat' : 'vs_bot';
                      setMode(nextMode);
                      restartGame(playerCount, nextMode, goalMode);
                    }}
                    className="bg-transparent font-bold outline-none"
                  >
                    <option value="vs_bot">Chơi với Bot AI</option>
                    <option value="hotseat">Hotseat (Tự điều khiển cả bàn)</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-2 py-1 font-semibold">
                  <span>Cổng mục tiêu:</span>
                  <select
                    value={goalMode}
                    onChange={(e) => {
                      const nextGoal = e.target.value === 'hardcore' ? 'hardcore' : 'standard';
                      setGoalMode(nextGoal);
                      restartGame(playerCount, mode, nextGoal);
                    }}
                    className="bg-transparent font-bold outline-none"
                  >
                    <option value="standard">Chuẩn (1 Thoát · 1 Hư vô · 1 Niêm phong)</option>
                    <option value="hardcore">Hardcore (1 Thoát · 2 Hư vô)</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono-tech text-[11px] font-bold tabular-nums text-slate-700">
                  LƯỢT #{game.turnNumber} · BÀI RÚT: {game.drawDeck.length} · BỎ: {game.discardPile.length}
                </span>
                <button
                  type="button"
                  onClick={() => restartGame()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 border border-[#111827] bg-white px-3 text-xs font-bold text-[#111827] hover:bg-[#111827] hover:text-white transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Chia ván mới</span>
                </button>
              </div>
            </div>

            {/* Status Banner */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2 text-xs font-semibold ${
                game.phase === 'ended'
                  ? game.winner === 'exploration'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-rose-500 bg-rose-50 text-rose-900'
                  : skillMode
                    ? 'border-[#EAB308] bg-[#FEF9C3] text-[#111827]'
                    : game.drawDeck.length === 0
                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                      : 'border-[#93C5FD] bg-[#EFF6FF] text-[#1E3A8A]'
              }`}
            >
              <div className="flex items-center gap-2">
                {game.phase === 'ended' ? (
                  game.winner === 'exploration' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-rose-600" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#2563EB]" />
                )}
                <span>{statusPrompt}</span>
              </div>
              {scanToast && (
                <span className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono-tech text-[11px] font-bold ${GOAL_LABEL_VI[scanToast.variant].color}`}>
                  <Eye className="h-3 w-3" />
                  KẾT QUẢ QUÉT {scanToast.gateLabel}: {GOAL_LABEL_VI[scanToast.variant].label}
                </span>
              )}
            </div>

            {/* 3-Column Game Layout */}
            <div className="grid gap-3 lg:grid-cols-[248px_minmax(0,1fr)_272px]">
              {/* LEFT: Employee Lanyard Badge + Deck Stack */}
              <aside className="flex flex-col gap-3">
                <EmployeeLanyardBadge
                  player={humanViewer}
                  isMyTurn={activePlayer.id === humanViewer.id && game.phase === 'playing'}
                  canUseSkill={
                    activePlayer.id === humanViewer.id &&
                    isHumanTurn &&
                    !game.skillUsedThisTurn &&
                    !humanViewer.skillUsed
                  }
                  forceRevealBack={game.phase === 'ended'}
                  skillActive={skillMode && activePlayer.id === humanViewer.id}
                  onTriggerSkill={() => {
                    if (skillMode) {
                      setSkillMode(false);
                      return;
                    }
                    clearSelection();
                    setSkillMode(true);
                  }}
                />

                {/* Security Skill Slot Chooser */}
                {skillMode && activePlayer.publicRole === 'security' && (
                  <div className="border border-[#111827] bg-[#FEF9C3] p-2.5 text-xs">
                    <div className="mb-1.5 font-bold text-[#111827]">Chọn thiết bị khôi phục:</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['survey', 'tactical'] as const).map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedSecuritySlot(slot)}
                          className={`cursor-pointer border px-2 py-1.5 font-bold ${
                            selectedSecuritySlot === slot
                              ? 'border-[#111827] bg-[#111827] text-white'
                              : 'border-slate-400 bg-white text-[#111827]'
                          }`}
                        >
                          {SLOT_LABELS_VI[slot]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Deck Stack Widget */}
                <div className="flex items-center gap-3 border border-slate-200 bg-white p-3">
                  <div className="w-[62px] shrink-0">
                    <EndfieldChamferCard chamferPx={8} accent="default">
                      <DeckBackFace remaining={game.drawDeck.length} />
                    </EndfieldChamferCard>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1 text-xs">
                    <div className="font-mono-tech text-[9.5px] font-bold tracking-wider text-slate-500 uppercase">
                      BỘ BÀI RÚT CHUNG
                    </div>
                    <div className="font-numeric text-xl font-extrabold text-[#111827] tabular-nums">
                      {game.drawDeck.length} / 67
                    </div>
                    <p className="text-[10.5px] leading-snug text-slate-500">
                      {game.drawDeck.length === 0
                        ? 'Đã hết bài! Ai thiếu 2 lá trên tay → Phe Phá hoại thắng.'
                        : 'Gồm 40 đường đi + 27 hiệu ứng.'}
                    </p>
                  </div>
                </div>
              </aside>

              {/* CENTER: Expedition Board Grid + Player Hand Dock */}
              <section className="flex min-w-0 flex-col gap-3">
                {/* Board Container */}
                <div className="border border-slate-300 bg-white p-2.5 sm:p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tech font-bold tracking-[0.16em] text-slate-600 uppercase">
                        BẢN ĐỒ HẠ TẦNG KHE NỨT ({gridCols.length}×{gridRows.length})
                      </span>
                      <span className="hidden sm:inline text-slate-400">·</span>
                      <span className="hidden sm:inline text-slate-500">
                        Viền xanh dương = đường thông từ Trạm xuất phát (S01)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-tech text-[10px]">
                      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 border border-[#2563EB] bg-[#EFF6FF]" /> Hợp lệ</span>
                      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 border border-[#EAB308] bg-[#FEF9C3]" /> Phá dỡ</span>
                      <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 border border-emerald-500 bg-emerald-50" /> Quét cổng</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto pb-1">
                    <div
                      className="grid gap-1 mx-auto min-w-[660px]"
                      style={{
                        gridTemplateColumns: `repeat(${gridCols.length}, minmax(54px, 1fr))`,
                      }}
                    >
                      {gridRows.map((y) =>
                        gridCols.map((x) => {
                          const key = coordKey(x, y);
                          const tile = game.board[key];
                          const isLiveConnected = connectedCoords.has(key);
                          const isValidSlot = validPlacementKeys.has(key);
                          const isDemoSlot = demolishableKeys.has(key);
                          const isScanSlot = scanTargetKeys.has(key);
                          const knownGoal = humanViewer.knownGoals[key];

                          if (tile) {
                            const showFace = tile.kind !== 'goal' || tile.revealed || game.phase === 'ended';
                            const imgSrc = showFace ? getPathImage(tile.templateId) : RIFT_FIXED_PATH_IMAGES.goalBack;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => handleBoardCellClick(x, y)}
                                title={
                                  tile.kind === 'start'
                                    ? 'Trạm xuất phát S01 (0, 0)'
                                    : tile.kind === 'goal'
                                      ? showFace
                                        ? `${tile.templateId} (${x}, ${y})`
                                        : `Cổng mục tiêu đang úp (${x}, ${y})`
                                      : `${tile.templateId} (${x}, ${y}) — bởi ${tile.playedByName ?? '?'}`
                                }
                                className={`group relative aspect-[3/4] w-full overflow-hidden border transition-all ${
                                  isDemoSlot
                                    ? 'cursor-pointer border-2 border-[#EAB308] ring-2 ring-[#FACC15]/70 hover:brightness-95'
                                    : isScanSlot
                                      ? 'cursor-pointer border-2 border-emerald-500 ring-2 ring-emerald-400/60 hover:brightness-105'
                                      : game.triggerCoord === key
                                        ? 'border-2 border-[#FACC15] ring-2 ring-[#2563EB]'
                                        : isLiveConnected
                                          ? 'border-[#2563EB] shadow-[0_0_0_1px_rgba(37,99,235,0.35)]'
                                          : tile.connected
                                            ? 'border-slate-300'
                                            : 'border-amber-400'
                                }`}
                              >
                                <img
                                  src={imgSrc}
                                  alt={tile.templateId}
                                  draggable={false}
                                  className="h-full w-full object-cover"
                                  style={{ transform: tile.rotated180 ? 'rotate(180deg)' : undefined }}
                                />
                                {/* Small corner tag */}
                                <span
                                  className={`pointer-events-none absolute top-0.5 left-0.5 px-1 font-mono-tech text-[7px] font-bold leading-tight ${
                                    tile.kind === 'start'
                                      ? 'bg-[#2563EB] text-white'
                                      : tile.kind === 'goal' && showFace
                                        ? tile.goalVariant === 'exit'
                                          ? 'bg-emerald-600 text-white'
                                          : tile.goalVariant === 'void'
                                            ? 'bg-rose-600 text-white'
                                            : 'bg-amber-500 text-[#111827]'
                                        : 'bg-[#111827]/75 text-white'
                                  }`}
                                >
                                  {tile.kind === 'goal' && !showFace ? 'GATE' : tile.templateId}
                                </span>
                                {/* Private Scan Peek Badge for Viewer / Surveyor */}
                                {tile.kind === 'goal' && !tile.revealed && knownGoal && (
                                  <span
                                    className={`pointer-events-none absolute inset-x-0.5 bottom-0.5 flex items-center justify-center gap-0.5 border px-0.5 py-0.5 font-mono-tech text-[7px] font-extrabold leading-none ${GOAL_LABEL_VI[knownGoal].color}`}
                                  >
                                    <Eye className="h-2 w-2" />
                                    {GOAL_LABEL_VI[knownGoal].label}
                                  </span>
                                )}
                                {isDemoSlot && (
                                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#FACC15]/25">
                                    <Trash2 className="h-4 w-4 text-[#111827] drop-shadow" />
                                  </span>
                                )}
                                {isScanSlot && (
                                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-emerald-500/20">
                                    <Eye className="h-4 w-4 text-emerald-900 drop-shadow" />
                                  </span>
                                )}
                              </button>
                            );
                          }

                          return (
                            <button
                              key={key}
                              type="button"
                              disabled={!isValidSlot}
                              onClick={() => handleBoardCellClick(x, y)}
                              aria-label={`Ô trống (${x}, ${y})`}
                              className={`relative aspect-[3/4] w-full border transition-colors ${
                                isValidSlot
                                  ? 'cursor-pointer border-2 border-dashed border-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE]'
                                  : 'border-slate-200/70 bg-slate-50/70'
                              }`}
                            >
                              {isValidSlot && selectedCard?.category === 'path' && (
                                <img
                                  src={getPathImage(selectedCard.templateId)}
                                  alt=""
                                  draggable={false}
                                  className="h-full w-full object-cover opacity-35"
                                  style={{ transform: rotated180 ? 'rotate(180deg)' : undefined }}
                                />
                              )}
                              <span className="pointer-events-none absolute bottom-0.5 right-0.5 font-mono-tech text-[6.5px] text-slate-300">
                                {x},{y}
                              </span>
                            </button>
                          );
                        }),
                      )}
                    </div>
                  </div>
                </div>

                {/* Active Player Hand Dock */}
                <div className="border border-slate-300 bg-white p-3">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tech text-[10px] font-bold tracking-[0.16em] text-[#111827] uppercase">
                        BÀI TRÊN TAY — {humanViewer.name} ({humanViewer.hand.length}/{game.initialHandSize})
                      </span>
                      {humanViewer.missedDraws > 0 && (
                        <span className="border border-rose-400 bg-rose-50 px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-rose-700">
                          THIẾU LÁ {humanViewer.missedDraws}/2
                        </span>
                      )}
                    </div>

                    {/* Selected Card Controls */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedCard?.category === 'path' && (
                        <button
                          type="button"
                          onClick={() => setRotated180((v) => !v)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1 border border-[#111827] bg-white px-2.5 text-[11px] font-bold text-[#111827] hover:bg-[#EFF6FF] hover:border-[#2563EB]"
                        >
                          <RotateCw className="h-3 w-3" />
                          <span>Xoay 180° (R) · {rotated180 ? '180°' : '0°'}</span>
                        </button>
                      )}
                      {selectedActionMeta?.kind === 'repair' && (selectedActionMeta.slots?.length ?? 0) > 1 && (
                        <div className="flex items-center gap-1">
                          {selectedActionMeta.slots!.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => setSelectedRepairSlot(slot)}
                              className={`h-7 cursor-pointer border px-2 text-[10.5px] font-bold ${
                                selectedRepairSlot === slot
                                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                                  : 'border-slate-300 bg-white text-slate-700'
                              }`}
                            >
                              {SLOT_LABELS_VI[slot]}
                            </button>
                          ))}
                        </div>
                      )}
                      {selectedCard && isHumanTurn && (
                        <>
                          <button
                            type="button"
                            onClick={handleDiscardSelected}
                            className="inline-flex h-7 cursor-pointer items-center gap-1 border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Úp bỏ 1 lá (Qua lượt)</span>
                          </button>
                          <button
                            type="button"
                            onClick={clearSelection}
                            className="h-7 cursor-pointer border border-slate-300 bg-white px-2 text-[11px] font-bold text-slate-600 hover:border-[#111827]"
                          >
                            Bỏ chọn
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Hand Cards */}
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {humanViewer.hand.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 w-full">
                        Không còn lá bài trên tay.
                      </div>
                    ) : (
                      humanViewer.hand.map((card) => {
                        const isSelected = selectedCardUid === card.uid;
                        const label =
                          card.category === 'path'
                            ? RIFT_PATH_TEMPLATES.find((t) => t.id === card.templateId)?.nameVi ?? card.templateId
                            : RIFT_ACTION_META[card.kind].nameVi;
                        const sub =
                          card.category === 'path'
                            ? card.connected ? 'Đường thông' : 'Đường cụt'
                            : RIFT_ACTION_META[card.kind].shortDescVi;
                        return (
                          <button
                            key={card.uid}
                            type="button"
                            disabled={!isHumanTurn}
                            onClick={() => handleSelectCard(card)}
                            className={`group flex w-[104px] shrink-0 flex-col items-stretch text-left transition-transform cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                              isSelected ? '-translate-y-1.5' : 'hover:-translate-y-1'
                            }`}
                          >
                            <RiftCardFace
                              card={card}
                              rotated180={isSelected && rotated180}
                              selected={isSelected}
                              chamferPx={10}
                            />
                            <div className="mt-1 truncate text-[10px] font-bold text-[#111827]">
                              {label}
                            </div>
                            <div className="line-clamp-1 text-[9px] text-slate-500">
                              {sub}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </section>

              {/* RIGHT: Crew Roster + Mission Log */}
              <aside className="flex flex-col gap-3">
                {/* Crew Roster */}
                <div className="border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
                    <span className="font-mono-tech text-[10px] font-bold tracking-[0.16em] text-[#111827] uppercase">
                      ĐỘI THĂM DÒ ({game.playerCount})
                    </span>
                    <span className="font-mono-tech text-[9.5px] text-slate-500">
                      Vai trò công khai
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {game.players.map((p) => {
                      const roleMeta = RIFT_ROLE_META[p.publicRole];
                      const isTurn = activePlayer.id === p.id && game.phase === 'playing';
                      const canTargetBreak =
                        isTargetingPlayerBreak &&
                        selectedActionMeta?.slots?.[0] &&
                        p.equipment[selectedActionMeta.slots[0]] === 'ok';
                      const canTargetRepair =
                        isTargetingPlayerRepair &&
                        (selectedActionMeta?.slots ?? []).some((s) => p.equipment[s] !== 'ok');
                      const canTargetSkill =
                        isTargetingPlayerSkill &&
                        (activePlayer.publicRole === 'supervisor'
                          ? p.equipment.permit !== 'ok'
                          : p.equipment[selectedSecuritySlot] !== 'ok');
                      const isTargetable = canTargetBreak || canTargetRepair || canTargetSkill;

                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={!isTargetable}
                          onClick={() => handlePlayerTargetClick(p.id)}
                          className={`flex w-full items-center gap-2 border px-2 py-1.5 text-left transition-colors ${
                            isTargetable
                              ? 'cursor-pointer border-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE]'
                              : isTurn
                                ? 'border-[#111827] bg-slate-50'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <img
                            src={roleMeta.image}
                            alt={roleMeta.nameVi}
                            className="h-10 w-8 shrink-0 border border-slate-300 object-cover object-top"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-display text-xs font-extrabold text-[#111827]">
                                {p.name}
                              </span>
                              {game.phase === 'ended' && (
                                <span
                                  className={`shrink-0 px-1 py-0.5 font-mono-tech text-[8px] font-bold uppercase ${
                                    p.faction === 'saboteur'
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-[#2563EB] text-white'
                                  }`}
                                >
                                  {p.faction === 'saboteur' ? 'PHÁ HOẠI' : 'THÁM HIỂM'}
                                </span>
                              )}
                              {isTurn && game.phase === 'playing' && (
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#2563EB]" />
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
                              <span className="truncate">{roleMeta.nameVi}</span>
                              {p.missedDraws > 0 && (
                                <span className="font-mono-tech text-[9px] font-bold text-rose-600">
                                  −{p.missedDraws} lá
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-1">
                              {(['permit', 'survey', 'tactical'] as EquipmentSlot[]).map((slot) => {
                                const st = p.equipment[slot];
                                const icon =
                                  slot === 'permit' ? <FileCheck2 className="h-2.5 w-2.5" />
                                    : slot === 'survey' ? <Radar className="h-2.5 w-2.5" />
                                      : <Shield className="h-2.5 w-2.5" />;
                                return (
                                  <span
                                    key={slot}
                                    title={`${SLOT_LABELS_VI[slot]}: ${st}`}
                                    className={`inline-flex items-center gap-0.5 border px-1 py-0.5 font-mono-tech text-[8px] font-bold ${
                                      st === 'ok'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                        : st === 'missing'
                                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                                          : 'border-rose-300 bg-rose-50 text-rose-700'
                                    }`}
                                  >
                                    {icon}
                                  </span>
                                );
                              })}
                              {roleMeta.hasActiveSkill && (
                                <span
                                  className={`ml-auto font-mono-tech text-[8px] font-bold ${
                                    p.skillUsed ? 'text-slate-400 line-through' : 'text-[#2563EB]'
                                  }`}
                                >
                                  KN {p.skillUsed ? '0/1' : '1/1'}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mission Log */}
                <div className="flex max-h-[300px] flex-1 flex-col border border-slate-200 bg-white p-3">
                  <div className="mb-2 border-b border-slate-200 pb-1.5 font-mono-tech text-[10px] font-bold tracking-[0.16em] text-[#111827] uppercase">
                    NHẬT KÝ NHIỆM VỤ
                  </div>
                  <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
                    {[...game.log].reverse().map((entry) => (
                      <div key={entry.id} className="border-l-2 pl-2 py-0.5 leading-snug"
                        style={{
                          borderColor:
                            entry.tone === 'red' ? '#DC2626'
                              : entry.tone === 'emerald' ? '#059669'
                                : entry.tone === 'yellow' ? '#EAB308'
                                  : entry.tone === 'blue' ? '#2563EB'
                                    : '#CBD5E1',
                        }}
                      >
                        <span className="font-mono-tech text-[9px] font-bold text-slate-400">
                          L{entry.turn}
                        </span>{' '}
                        <strong className="font-display text-[#111827]">{entry.actorName}:</strong>{' '}
                        <span className="text-slate-700">{entry.message}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Victory / Defeat Summary Card */}
                {game.phase === 'ended' && (
                  <div className="border-2 border-[#111827] bg-white p-3 text-xs space-y-2">
                    <div className="font-mono-tech text-[10px] font-bold uppercase text-slate-500">
                      Lá phe úp dư (không chia):
                    </div>
                    <div className={`inline-block border px-2 py-0.5 font-bold ${
                      game.leftoverFaction === 'saboteur'
                        ? 'border-rose-400 bg-rose-50 text-rose-700'
                        : 'border-[#93C5FD] bg-[#EFF6FF] text-[#2563EB]'
                    }`}>
                      {RIFT_FACTION_META[game.leftoverFaction].nameVi}
                    </div>
                    <button
                      type="button"
                      onClick={() => restartGame()}
                      className="mt-1 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 border border-[#1D4ED8] bg-[#2563EB] font-bold text-white hover:bg-[#1D4ED8]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Chơi ván mới</span>
                    </button>
                  </div>
                )}
              </aside>
            </div>
          </div>
        )}

        {/* TAB 2: Card Gallery & Asset Checklist */}
        {tab === 'gallery' && (
          <div className="mx-auto max-w-[1440px] space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white p-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#111827]">
                  Thư Viện Thẻ (Vát 2 góc Endfield 3:4) &amp; Danh Sách Ảnh Cần Bổ Sung
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Đã tích hợp <strong>{readyCount}/{totalChecklistCount}</strong> mẫu tài nguyên WebP tối ưu từ 2 file ZIP &amp; ảnh concept bạn gửi.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all' as const, label: 'Tất cả' },
                  { id: 'roles' as const, label: 'Vai trò & Phe (7)' },
                  { id: 'paths' as const, label: 'Đường đi (16 mẫu / 40 lá)' },
                  { id: 'goals' as const, label: 'Xuất phát & Cổng (4)' },
                  { id: 'actions' as const, label: 'Hiệu ứng (11)' },
                  { id: 'status' as const, label: 'Trạng thái TB (3)' },
                  { id: 'backs' as const, label: 'Mặt lưng (3)' },
                  { id: 'pending' as const, label: `Chưa có ảnh (${totalChecklistCount - readyCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAssetFilter(f.id)}
                    className={`cursor-pointer border px-2.5 py-1 text-xs font-bold transition-colors ${
                      assetFilter === f.id
                        ? 'border-[#1D4ED8] bg-[#2563EB] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-[#111827]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filteredAssets.map((item) => (
                <div key={item.id} className="flex flex-col border border-slate-200 bg-white p-2">
                  {item.src ? (
                    <RiftImageCard
                      src={item.src}
                      alt={item.label}
                      badge={item.countNote}
                      chamferPx={12}
                      accent={item.group === 'paths' ? 'blue' : item.group === 'goals' ? 'yellow' : 'default'}
                    />
                  ) : item.id === 'deck_back' ? (
                    <EndfieldChamferCard chamferPx={12} accent="default">
                      <DeckBackFace />
                    </EndfieldChamferCard>
                  ) : (
                    <EndfieldChamferCard chamferPx={12} accent="yellow">
                      <FlexRepairFallbackFace
                        kind={item.id === 'act_flex_ps' ? 'flex_permit_survey' : 'flex_permit_tactical'}
                      />
                    </EndfieldChamferCard>
                  )}
                  <div className="mt-2 flex-1">
                    <div className="text-[11px] font-bold leading-snug text-[#111827]">
                      {item.label}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="font-mono-tech text-[9.5px] text-slate-500">{item.countNote}</span>
                      <span
                        className={`border px-1.5 py-0.5 font-mono-tech text-[8.5px] font-bold ${
                          item.status === 'ready'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-amber-400 bg-amber-50 text-amber-900'
                        }`}
                      >
                        {item.status === 'ready' ? 'ĐÃ CÓ' : 'CHƯA VẼ'}
                      </span>
                    </div>
                    {item.note && (
                      <p className="mt-1 text-[9.5px] leading-tight text-slate-500">{item.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: Rules & Role Matrix */}
        {tab === 'rules' && (
          <div className="mx-auto max-w-[1160px] space-y-4 p-4">
            <div className="grid gap-4 md:grid-cols-2">
              <section className="border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
                <h2 className="font-display text-sm font-extrabold text-[#111827]">
                  1. Điều kiện thắng (Victory Conditions)
                </h2>
                <div className="space-y-2">
                  <div className="border-l-4 border-emerald-500 bg-emerald-50 p-2.5">
                    <strong className="text-emerald-900">Đội Thám Hiểm thắng:</strong> Nối đường thông từ <code>S01</code> tới đúng <strong>Cổng Thoát (<code>G01 Exit Gate</code>)</strong>.
                  </div>
                  <div className="border-l-4 border-rose-500 bg-rose-50 p-2.5">
                    <strong className="text-rose-900">Kẻ Phá Hoại thắng (1 trong 2 cách):</strong>
                    <ul className="mt-1 list-disc pl-4 space-y-1">
                      <li>Dẫn đội nối trúng <strong>Cổng Hư Vô (<code>G02 Void Gate</code>)</strong>.</li>
                      <li>Bộ bài rút cạn và bất kỳ người chơi nào không rút được bài <strong>lần thứ 2</strong> (số lá trên tay thiếu 2 so với ban đầu).</li>
                    </ul>
                  </div>
                  <div className="border-l-4 border-amber-500 bg-amber-50 p-2.5">
                    <strong className="text-amber-900">Cổng Niêm Phong (<code>G03 Sealed Gate</code>):</strong> Chỉ là ngõ cụt — lật mở và ván chơi tiếp tục.
                  </div>
                </div>
              </section>

              <section className="border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
                <h2 className="font-display text-sm font-extrabold text-[#111827]">
                  2. Cấu trúc bộ bài chuẩn Saboteur (111 lá)
                </h2>
                <table className="w-full border-collapse text-left font-mono-tech text-[11px]">
                  <tbody>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Đường thông (P01–P07)</td><td className="py-1.5 text-right font-bold">31 lá</td></tr>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Đường cụt / rào vàng-đen (D01–D09)</td><td className="py-1.5 text-right font-bold">9 lá</td></tr>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Khóa / Hỏng thiết bị (Break)</td><td className="py-1.5 text-right font-bold">9 lá (3/3/3)</td></tr>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Phục hồi / Sửa chữa (Repair)</td><td className="py-1.5 text-right font-bold">9 lá (2/2/2 + 3 đôi)</td></tr>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Phá dỡ (Demolition)</td><td className="py-1.5 text-right font-bold">3 lá</td></tr>
                    <tr className="border-b border-slate-200"><td className="py-1.5">Quét địa hình (Field Scan)</td><td className="py-1.5 text-right font-bold">6 lá</td></tr>
                    <tr className="border-b border-slate-200 bg-slate-50"><td className="py-1.5 font-bold">Tổng bộ rút chung</td><td className="py-1.5 text-right font-bold text-[#2563EB]">67 lá</td></tr>
                    <tr><td className="py-1.5">Cố định (S01 + G01–G03)</td><td className="py-1.5 text-right font-bold">4 lá</td></tr>
                  </tbody>
                </table>
              </section>
            </div>

            <section className="border border-slate-200 bg-white p-4">
              <h2 className="mb-3 font-display text-sm font-extrabold text-[#111827]">
                3. Bảng Vai Trò Công Khai (Thẻ Đeo Nhân Viên — Lật Mặt Sau Xem Phe Ẩn)
              </h2>
              <div className="grid gap-3 md:grid-cols-5">
                {(['supervisor', 'security', 'operator', 'surveyor', 'intern'] as const).map((r) => {
                  const meta = RIFT_ROLE_META[r];
                  return (
                    <div key={r} className="flex flex-col border border-slate-200 bg-slate-50 p-2.5 text-xs">
                      <RiftImageCard src={meta.image} alt={meta.nameVi} chamferPx={10} />
                      <div className="mt-2 font-display text-xs font-extrabold text-[#111827]">
                        {meta.nameVi}
                      </div>
                      <div className="font-mono-tech text-[9.5px] font-bold text-[#2563EB]">
                        {meta.nameEn}
                      </div>
                      <p className="mt-1.5 flex-1 text-[11px] leading-snug text-slate-600">
                        {meta.skillDescVi}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="border border-slate-200 bg-white p-4">
              <h2 className="mb-3 font-display text-sm font-extrabold text-[#111827]">
                4. Phân bổ Phe ẩn &amp; Số lá trên tay (3–10 người, dư 1 lá úp mù)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-center font-mono-tech text-xs">
                  <thead>
                    <tr className="border-b-2 border-[#111827] bg-slate-50">
                      <th className="py-2 px-3">Số người</th>
                      <th className="py-2 px-3">Thám hiểm (pool)</th>
                      <th className="py-2 px-3">Phá hoại (pool)</th>
                      <th className="py-2 px-3">Số lá trên tay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const pool = getFactionPool(n);
                      const sab = pool.filter((f) => f === 'saboteur').length;
                      const exp = pool.filter((f) => f === 'exploration').length;
                      return (
                        <tr key={n} className="border-b border-slate-200">
                          <td className="py-1.5 font-bold">{n}</td>
                          <td className="py-1.5 text-[#2563EB] font-bold">{exp}</td>
                          <td className="py-1.5 text-rose-600 font-bold">{sab}</td>
                          <td className="py-1.5 font-bold">{getInitialHandSize(n)} lá</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
