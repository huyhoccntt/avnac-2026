import {
  RIFT_ACTION_META,
  RIFT_PATH_TEMPLATES,
  RIFT_ROLE_META,
  type ActionCardKind,
  type BoardTile,
  type Direction,
  type EquipmentSlot,
  type ExpeditionCard,
  type ExpeditionGameState,
  type ExpeditionLogEntry,
  type ExpeditionPlayer,
  type Faction,
  type GoalMode,
  type GoalVariant,
  type PathTemplateId,
  type PublicRole,
} from './riftExpeditionTypes.ts';

export const GOAL_COORDS: ReadonlyArray<[number, number]> = [
  [8, -2],
  [8, 0],
  [8, 2],
];

export const BOARD_MIN_X = -1;
export const BOARD_MAX_X = 9;
export const BOARD_MIN_Y = -3;
export const BOARD_MAX_Y = 3;

const OPPOSITE_DIR: Record<Direction, Direction> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

const DIR_DELTA: Record<Direction, [number, number]> = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};

export const coordKey = (x: number, y: number): string => `${x},${y}`;

export const parseCoordKey = (key: string): [number, number] => {
  const [xs, ys] = key.split(',');
  return [Number(xs), Number(ys)];
};

export function rotatePorts180(ports: Direction[]): Direction[] {
  return ports.map((dir) => OPPOSITE_DIR[dir]);
}

export function effectivePorts(ports: Direction[], rotated180: boolean): Direction[] {
  return rotated180 ? rotatePorts180(ports) : [...ports];
}

export function shuffleArray<T>(input: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getFactionPool(playerCount: number): Faction[] {
  // Official Saboteur deck pool (N + 1 cards; 1 set aside face-down blindly)
  const table: Record<number, { saboteurs: number; explorers: number }> = {
    3: { saboteurs: 1, explorers: 3 },
    4: { saboteurs: 1, explorers: 4 },
    5: { saboteurs: 2, explorers: 4 },
    6: { saboteurs: 2, explorers: 5 },
    7: { saboteurs: 3, explorers: 5 },
    8: { saboteurs: 3, explorers: 6 },
    9: { saboteurs: 3, explorers: 7 },
    10: { saboteurs: 4, explorers: 7 },
  };
  const cfg = table[Math.max(3, Math.min(10, playerCount))] ?? table[5];
  return [
    ...Array.from({ length: cfg.saboteurs }, (): Faction => 'saboteur'),
    ...Array.from({ length: cfg.explorers }, (): Faction => 'exploration'),
  ];
}

export function getInitialHandSize(playerCount: number): number {
  if (playerCount <= 5) return 6;
  if (playerCount <= 7) return 5;
  return 4;
}

export function getPublicRolePool(playerCount: number): PublicRole[] {
  const n = Math.max(3, Math.min(10, playerCount));
  if (n === 3) return ['supervisor', 'security', 'surveyor'];
  return [
    'supervisor',
    'security',
    'operator',
    'surveyor',
    ...Array.from({ length: Math.max(0, n - 4) }, (): PublicRole => 'intern'),
  ];
}

export function buildPathDeck(): ExpeditionCard[] {
  const cards: ExpeditionCard[] = [];
  let seq = 1;
  for (const tpl of RIFT_PATH_TEMPLATES) {
    for (let i = 0; i < tpl.count; i++) {
      cards.push({
        uid: `path_${tpl.id}_${seq++}`,
        category: 'path',
        templateId: tpl.id,
        ports: [...tpl.ports],
        connected: tpl.connected,
      });
    }
  }
  return cards;
}

export function buildActionDeck(): ExpeditionCard[] {
  const cards: ExpeditionCard[] = [];
  let seq = 1;
  const order: ActionCardKind[] = [
    'permit_suspended',
    'survey_offline',
    'tactical_offline',
    'reissue_permit',
    'repair_survey',
    'repair_tactical',
    'flex_permit_survey',
    'flex_permit_tactical',
    'flex_survey_tactical',
    'demolition',
    'field_scan',
  ];
  for (const kind of order) {
    const count = RIFT_ACTION_META[kind].count;
    for (let i = 0; i < count; i++) {
      cards.push({
        uid: `act_${kind}_${seq++}`,
        category: 'action',
        kind,
      });
    }
  }
  return cards;
}

export function buildDrawDeck(rng: () => number = Math.random): ExpeditionCard[] {
  return shuffleArray([...buildPathDeck(), ...buildActionDeck()], rng);
}

export function canBuildPath(player: ExpeditionPlayer): boolean {
  return (
    player.equipment.permit === 'ok' &&
    player.equipment.survey === 'ok' &&
    player.equipment.tactical === 'ok'
  );
}

export function getActivePlayer(state: ExpeditionGameState): ExpeditionPlayer {
  return state.players[state.activePlayerIndex];
}

export function getPathTemplate(templateId: PathTemplateId) {
  return RIFT_PATH_TEMPLATES.find((t) => t.id === templateId)!;
}

const DEFAULT_NAMES = [
  'Bạn',
  'Kira',
  'Linh',
  'Minh',
  'Tùng',
  'Vy',
  'Nam',
  'Hòa',
  'An',
  'Sơn',
];

function appendLog(
  state: ExpeditionGameState,
  actorName: string,
  message: string,
  tone: ExpeditionLogEntry['tone'] = 'info',
): ExpeditionLogEntry[] {
  const nextId = state.log.length > 0 ? state.log[state.log.length - 1].id + 1 : 1;
  const entry: ExpeditionLogEntry = {
    id: nextId,
    turn: state.turnNumber,
    actorName,
    tone,
    message,
  };
  return [...state.log.slice(-49), entry];
}

export interface CreateGameOptions {
  playerCount?: number;
  mode?: 'vs_bot' | 'hotseat';
  goalMode?: GoalMode;
  rng?: () => number;
  names?: string[];
  humanSeatRole?: PublicRole;
}

export function createExpeditionGame(options: CreateGameOptions = {}): ExpeditionGameState {
  const rng = options.rng ?? Math.random;
  const playerCount = Math.max(3, Math.min(10, options.playerCount ?? 5));
  const mode = options.mode ?? 'vs_bot';
  const goalMode = options.goalMode ?? 'standard';
  const initialHandSize = getInitialHandSize(playerCount);

  const factions = shuffleArray(getFactionPool(playerCount), rng);
  const dealtFactions = factions.slice(0, playerCount);
  const leftoverFaction = factions[playerCount] ?? 'exploration';

  let roles = shuffleArray(getPublicRolePool(playerCount), rng);
  if (options.humanSeatRole && roles.includes(options.humanSeatRole)) {
    const idx = roles.indexOf(options.humanSeatRole);
    [roles[0], roles[idx]] = [roles[idx], roles[0]];
  }

  const drawDeck = buildDrawDeck(rng);
  const goalVariants: GoalVariant[] =
    goalMode === 'hardcore'
      ? shuffleArray(['exit', 'void', 'void'], rng)
      : shuffleArray(['exit', 'void', 'sealed'], rng);

  const board: Record<string, BoardTile> = {
    [coordKey(0, 0)]: {
      x: 0,
      y: 0,
      kind: 'start',
      templateId: 'S01',
      ports: ['N', 'E', 'S', 'W'],
      connected: true,
      rotated180: false,
      revealed: true,
    },
  };

  GOAL_COORDS.forEach(([gx, gy], idx) => {
    const variant = goalVariants[idx];
    board[coordKey(gx, gy)] = {
      x: gx,
      y: gy,
      kind: 'goal',
      templateId: variant === 'exit' ? 'G01' : variant === 'void' ? 'G02' : 'G03',
      ports: ['W'],
      connected: true,
      rotated180: false,
      goalVariant: variant,
      revealed: false,
    };
  });

  const players: ExpeditionPlayer[] = Array.from({ length: playerCount }, (_, idx) => {
    const role = roles[idx];
    const hand = drawDeck.splice(0, initialHandSize);
    const knownGoals: Record<string, GoalVariant> = {};
    if (role === 'surveyor') {
      const pickedIdx = Math.floor(rng() * GOAL_COORDS.length);
      const [gx, gy] = GOAL_COORDS[pickedIdx];
      const key = coordKey(gx, gy);
      const tile = board[key];
      if (tile?.goalVariant) {
        knownGoals[key] = tile.goalVariant;
      }
    }
    const name =
      options.names?.[idx] ??
      (mode === 'hotseat'
        ? `Người chơi ${idx + 1}`
        : idx === 0
          ? DEFAULT_NAMES[0]
          : DEFAULT_NAMES[idx] ?? `Bot ${idx}`);
    return {
      id: `p${idx + 1}`,
      name,
      isHuman: mode === 'hotseat' ? true : idx === 0,
      publicRole: role,
      faction: dealtFactions[idx],
      equipment: {
        permit: 'ok',
        survey: 'ok',
        tactical: role === 'surveyor' ? 'missing' : 'ok',
      },
      skillUsed: false,
      hand,
      missedDraws: 0,
      knownGoals,
    };
  });

  const surveyorCount = players.filter((p) => p.publicRole === 'surveyor').length;
  const initialLog: ExpeditionLogEntry[] = [
    {
      id: 1,
      turn: 1,
      actorName: 'HỆ THỐNG',
      tone: 'blue',
      message: `Bắt đầu nhiệm vụ (${playerCount} người · ${initialHandSize} lá/người · Bộ rút ${drawDeck.length} lá · ${goalMode === 'hardcore' ? 'Hardcore: 1 Thoát / 2 Hư vô' : 'Chuẩn: 1 Thoát / 1 Hư vô / 1 Niêm phong'}).`,
    },
  ];
  if (surveyorCount > 0) {
    initialLog.push({
      id: 2,
      turn: 1,
      actorName: 'QUAN TRẮC',
      tone: 'yellow',
      message: 'Quan trắc viên đã nắm trước thông tin 1 cổng mục tiêu (nhưng khởi đầu thiếu Thiết bị Chiến thuật).',
    });
  }

  return {
    phase: 'playing',
    playerCount,
    mode,
    goalMode,
    initialHandSize,
    turnNumber: 1,
    activePlayerIndex: 0,
    skillUsedThisTurn: false,
    players,
    board,
    drawDeck,
    discardPile: [],
    leftoverFaction,
    winner: null,
    winReason: null,
    triggerCoord: null,
    log: initialLog,
  };
}

/**
 * Computes all coordinates currently connected via an unbroken open corridor network from (0,0).
 * Blocked path tiles (`connected: false`) terminate traversal and cannot bridge further tiles.
 */
export function computeConnectedCoords(board: Record<string, BoardTile>): Set<string> {
  const startKey = coordKey(0, 0);
  const visited = new Set<string>();
  const startTile = board[startKey];
  if (!startTile) return visited;

  const queue: BoardTile[] = [startTile];
  visited.add(startKey);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (!cur.connected) continue;
    for (const dir of cur.ports) {
      const [dx, dy] = DIR_DELTA[dir];
      const nextKey = coordKey(cur.x + dx, cur.y + dy);
      if (visited.has(nextKey)) continue;
      const nextTile = board[nextKey];
      if (!nextTile) continue;
      if (nextTile.kind === 'goal' && !nextTile.revealed) continue;
      const neededBack = OPPOSITE_DIR[dir];
      if (!nextTile.ports.includes(neededBack)) continue;
      if (!nextTile.connected) continue;
      visited.add(nextKey);
      queue.push(nextTile);
    }
  }
  return visited;
}

export function isPlacementValid(
  board: Record<string, BoardTile>,
  x: number,
  y: number,
  ports: Direction[],
  connectedCoords?: Set<string>,
): boolean {
  if (x < BOARD_MIN_X || x > BOARD_MAX_X || y < BOARD_MIN_Y || y > BOARD_MAX_Y) return false;
  if (board[coordKey(x, y)]) return false;

  const reachable = connectedCoords ?? computeConnectedCoords(board);
  let touchesLiveNetwork = false;

  for (const dir of ['N', 'E', 'S', 'W'] as Direction[]) {
    const [dx, dy] = DIR_DELTA[dir];
    const nKey = coordKey(x + dx, y + dy);
    const neighbor = board[nKey];
    if (!neighbor) continue;
    // Face-down goal cards do NOT constrain edge matching and do NOT count as valid anchors.
    if (neighbor.kind === 'goal' && !neighbor.revealed) continue;

    const myOpen = ports.includes(dir);
    const neighborOpen = neighbor.ports.includes(OPPOSITE_DIR[dir]);
    if (myOpen !== neighborOpen) return false;
    if (myOpen && neighborOpen && reachable.has(nKey)) {
      touchesLiveNetwork = true;
    }
  }

  return touchesLiveNetwork;
}

export function getValidPlacements(
  state: ExpeditionGameState,
  ports: Direction[],
  rotated180 = false,
): Array<[number, number]> {
  const player = getActivePlayer(state);
  if (state.phase !== 'playing' || !canBuildPath(player)) return [];
  const oriented = effectivePorts(ports, rotated180);
  const reachable = computeConnectedCoords(state.board);
  const results: Array<[number, number]> = [];
  for (let y = BOARD_MIN_Y; y <= BOARD_MAX_Y; y++) {
    for (let x = BOARD_MIN_X; x <= BOARD_MAX_X; x++) {
      if (isPlacementValid(state.board, x, y, oriented, reachable)) {
        results.push([x, y]);
      }
    }
  }
  return results;
}

export function getDemolishableCoords(state: ExpeditionGameState): string[] {
  return Object.values(state.board)
    .filter((tile) => tile.kind === 'path')
    .map((tile) => coordKey(tile.x, tile.y));
}

function finalizeTurn(
  state: ExpeditionGameState,
  cardConsumed: ExpeditionCard,
  actorId: string,
  extraLog: { actorName: string; message: string; tone: ExpeditionLogEntry['tone'] },
): ExpeditionGameState {
  const players = state.players.map((p) => {
    if (p.id !== actorId) return p;
    return {
      ...p,
      hand: p.hand.filter((c) => c.uid !== cardConsumed.uid),
    };
  });

  let nextState: ExpeditionGameState = {
    ...state,
    players,
    discardPile: [...state.discardPile, cardConsumed],
    log: appendLog(state, extraLog.actorName, extraLog.message, extraLog.tone),
  };

  if (nextState.phase === 'ended') {
    return nextState;
  }

  const drawDeck = [...nextState.drawDeck];
  const actorIdx = nextState.players.findIndex((p) => p.id === actorId);
  const actor = nextState.players[actorIdx];

  if (drawDeck.length > 0) {
    const drawn = drawDeck.shift()!;
    nextState = {
      ...nextState,
      drawDeck,
      players: nextState.players.map((p, idx) =>
        idx === actorIdx ? { ...p, hand: [...p.hand, drawn] } : p,
      ),
    };
  } else {
    const missedDraws = actor.missedDraws + 1;
    nextState = {
      ...nextState,
      players: nextState.players.map((p, idx) =>
        idx === actorIdx ? { ...p, missedDraws } : p,
      ),
      log: appendLog(
        nextState,
        actor.name,
        `Hết bài để rút (thiếu lá ${missedDraws}/2).`,
        missedDraws >= 2 ? 'red' : 'yellow',
      ),
    };
    if (missedDraws >= 2) {
      return {
        ...nextState,
        phase: 'ended',
        winner: 'saboteur',
        winReason: 'stranded_no_cards',
        log: appendLog(
          nextState,
          'KẾT QUẢ',
          `Đội thám hiểm bị mắc kẹt (${actor.name} thiếu 2 lá trên tay)! Kẻ Phá Hoại CHIẾN THẮNG!`,
          'red',
        ),
      };
    }
  }

  return {
    ...nextState,
    turnNumber: nextState.turnNumber + 1,
    activePlayerIndex: (nextState.activePlayerIndex + 1) % nextState.players.length,
    skillUsedThisTurn: false,
  };
}

export function playPathCard(
  state: ExpeditionGameState,
  cardUid: string,
  x: number,
  y: number,
  rotated180 = false,
): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  const actor = getActivePlayer(state);
  if (!canBuildPath(actor)) return state;
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card || card.category !== 'path') return state;

  const oriented = effectivePorts(card.ports, rotated180);
  if (!isPlacementValid(state.board, x, y, oriented)) return state;

  const newBoard: Record<string, BoardTile> = {
    ...state.board,
    [coordKey(x, y)]: {
      x,
      y,
      kind: 'path',
      templateId: card.templateId,
      ports: oriented,
      connected: card.connected,
      rotated180,
      playedByName: actor.name,
    },
  };

  let nextState: ExpeditionGameState = {
    ...state,
    board: newBoard,
  };

  const tpl = getPathTemplate(card.templateId);
  const logMsg = `Đặt ${card.templateId} (${tpl.nameVi})${rotated180 ? ' [xoay 180°]' : ''} tại (${x}, ${y}).`;

  // Check if any face-down Goal is now reached via live BFS open port!
  const reachable = computeConnectedCoords(newBoard);
  let revealedLog: Array<{ msg: string; tone: ExpeditionLogEntry['tone'] }> = [];
  for (const [gx, gy] of GOAL_COORDS) {
    const gKey = coordKey(gx, gy);
    const gTile = newBoard[gKey];
    if (!gTile || gTile.kind !== 'goal' || gTile.revealed) continue;

    let entryDirFromGoal: Direction | null = null;
    for (const dir of ['N', 'E', 'S', 'W'] as Direction[]) {
      const [dx, dy] = DIR_DELTA[dir];
      const nKey = coordKey(gx + dx, gy + dy);
      if (!reachable.has(nKey)) continue;
      const neighbor = newBoard[nKey];
      if (neighbor && neighbor.connected && neighbor.ports.includes(OPPOSITE_DIR[dir])) {
        entryDirFromGoal = dir;
        break;
      }
    }
    if (!entryDirFromGoal) continue;

    // Reveal the goal gate and align its single port to the entry side if needed so it connects visually.
    const alignedPorts: Direction[] = gTile.ports.includes(entryDirFromGoal)
      ? [...gTile.ports]
      : [entryDirFromGoal];
    const shouldRotate180 = entryDirFromGoal === 'E';
    newBoard[gKey] = {
      ...gTile,
      ports: alignedPorts,
      rotated180: shouldRotate180,
      revealed: true,
    };

    if (gTile.goalVariant === 'exit') {
      nextState = {
        ...nextState,
        board: { ...newBoard },
        phase: 'ended',
        winner: 'exploration',
        winReason: 'exit_reached',
        triggerCoord: gKey,
      };
      revealedLog.push({
        msg: `ĐÃ MỞ CỔNG THOÁT (G01 Exit Gate) tại (${gx}, ${gy})! Đội Thám Hiểm CHIẾN THẮNG!`,
        tone: 'emerald',
      });
      break;
    }
    if (gTile.goalVariant === 'void') {
      nextState = {
        ...nextState,
        board: { ...newBoard },
        phase: 'ended',
        winner: 'saboteur',
        winReason: 'void_breached',
        triggerCoord: gKey,
      };
      revealedLog.push({
        msg: `KÍCH HOẠT CỔNG HƯ VÔ (G02 Void Gate) tại (${gx}, ${gy})! Quái vật tràn vào — Kẻ Phá Hoại CHIẾN THẮNG!`,
        tone: 'red',
      });
      break;
    }
    revealedLog.push({
      msg: `Mở trúng Cổng Niêm Phong (G03 Sealed Gate) tại (${gx}, ${gy}). Không có lối thoát — tiếp tục tìm!`,
      tone: 'yellow',
    });
  }

  let out = finalizeTurn(nextState, card, actor.id, {
    actorName: actor.name,
    message: logMsg,
    tone: card.connected ? 'blue' : 'yellow',
  });
  for (const r of revealedLog) {
    out = { ...out, log: appendLog(out, 'CỔNG MỤC TIÊU', r.msg, r.tone) };
  }
  return out;
}

export function playSabotageCard(
  state: ExpeditionGameState,
  cardUid: string,
  targetPlayerId: string,
): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  const actor = getActivePlayer(state);
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card || card.category !== 'action') return state;
  const meta = RIFT_ACTION_META[card.kind];
  if (meta.kind !== 'break' || !meta.slots?.[0]) return state;

  const slot = meta.slots[0];
  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target || target.equipment[slot] !== 'ok') return state;

  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? { ...p, equipment: { ...p.equipment, [slot]: 'broken' as const } }
      : p,
  );
  return finalizeTurn({ ...state, players: updatedPlayers }, card, actor.id, {
    actorName: actor.name,
    message: `Dùng "${meta.nameVi}" lên ${target.name}.`,
    tone: 'red',
  });
}

export function playRepairCard(
  state: ExpeditionGameState,
  cardUid: string,
  targetPlayerId: string,
  slot: EquipmentSlot,
): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  const actor = getActivePlayer(state);
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card || card.category !== 'action') return state;
  const meta = RIFT_ACTION_META[card.kind];
  if (meta.kind !== 'repair' || !meta.slots?.includes(slot)) return state;

  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target || target.equipment[slot] === 'ok') return state;

  const updatedPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? { ...p, equipment: { ...p.equipment, [slot]: 'ok' as const } }
      : p,
  );
  return finalizeTurn({ ...state, players: updatedPlayers }, card, actor.id, {
    actorName: actor.name,
    message: `Dùng "${meta.nameVi}" phục hồi ${slot === 'permit' ? 'Giấy phép' : slot === 'survey' ? 'TB Quan trắc' : 'TB Chiến thuật'} cho ${target.name}.`,
    tone: 'emerald',
  });
}

export function playDemolitionCard(
  state: ExpeditionGameState,
  cardUid: string,
  x: number,
  y: number,
): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  const actor = getActivePlayer(state);
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card || card.category !== 'action' || card.kind !== 'demolition') return state;

  const key = coordKey(x, y);
  const targetTile = state.board[key];
  if (!targetTile || targetTile.kind !== 'path') return state;

  const nextBoard = { ...state.board };
  delete nextBoard[key];
  return finalizeTurn({ ...state, board: nextBoard }, card, actor.id, {
    actorName: actor.name,
    message: `Phá dỡ lá đường ${targetTile.templateId} tại (${x}, ${y}).`,
    tone: 'yellow',
  });
}

export function playFieldScanCard(
  state: ExpeditionGameState,
  cardUid: string,
  gx: number,
  gy: number,
): { state: ExpeditionGameState; revealedVariant: GoalVariant | null } {
  if (state.phase !== 'playing') return { state, revealedVariant: null };
  const actor = getActivePlayer(state);
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card || card.category !== 'action' || card.kind !== 'field_scan') {
    return { state, revealedVariant: null };
  }

  const key = coordKey(gx, gy);
  const goalTile = state.board[key];
  if (!goalTile || goalTile.kind !== 'goal' || goalTile.revealed || !goalTile.goalVariant) {
    return { state, revealedVariant: null };
  }

  const updatedPlayers = state.players.map((p) =>
    p.id === actor.id
      ? { ...p, knownGoals: { ...p.knownGoals, [key]: goalTile.goalVariant! } }
      : p,
  );
  const gateIdx = GOAL_COORDS.findIndex(([x, y]) => x === gx && y === gy) + 1;
  const next = finalizeTurn({ ...state, players: updatedPlayers }, card, actor.id, {
    actorName: actor.name,
    message: `Bí mật quét địa hình Cổng #${gateIdx} (${gx}, ${gy}).`,
    tone: 'blue',
  });
  return { state: next, revealedVariant: goalTile.goalVariant };
}

export function discardCard(state: ExpeditionGameState, cardUid: string): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  const actor = getActivePlayer(state);
  const card = actor.hand.find((c) => c.uid === cardUid);
  if (!card) return state;

  return finalizeTurn(state, card, actor.id, {
    actorName: actor.name,
    message: 'Úp bỏ 1 lá bài (qua lượt).',
    tone: 'info',
  });
}

// Once-per-match FREE Tactical Role Skills (usable before playing/discarding a card on your turn)

export function useSupervisorSkill(
  state: ExpeditionGameState,
  targetPlayerId: string,
): ExpeditionGameState {
  if (state.phase !== 'playing' || state.skillUsedThisTurn) return state;
  const actor = getActivePlayer(state);
  if (actor.publicRole !== 'supervisor' || actor.skillUsed) return state;

  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target || target.equipment.permit === 'ok') return state;

  const updatedPlayers = state.players.map((p) => {
    if (p.id === actor.id) {
      return {
        ...p,
        skillUsed: true,
        equipment: p.id === targetPlayerId ? { ...p.equipment, permit: 'ok' as const } : p.equipment,
      };
    }
    if (p.id === targetPlayerId) {
      return { ...p, equipment: { ...p.equipment, permit: 'ok' as const } };
    }
    return p;
  });

  return {
    ...state,
    players: updatedPlayers,
    skillUsedThisTurn: true,
    log: appendLog(
      state,
      actor.name,
      `[Kỹ năng ${RIFT_ROLE_META.supervisor.nameVi}] Cấp lại Giấy phép cho ${target.name}.`,
      'blue',
    ),
  };
}

export function useSecuritySkill(
  state: ExpeditionGameState,
  targetPlayerId: string,
  slot: 'survey' | 'tactical',
): ExpeditionGameState {
  if (state.phase !== 'playing' || state.skillUsedThisTurn) return state;
  const actor = getActivePlayer(state);
  if (actor.publicRole !== 'security' || actor.skillUsed) return state;

  const target = state.players.find((p) => p.id === targetPlayerId);
  if (!target || target.equipment[slot] === 'ok') return state;

  const updatedPlayers = state.players.map((p) => {
    if (p.id === actor.id) {
      return {
        ...p,
        skillUsed: true,
        equipment: p.id === targetPlayerId ? { ...p.equipment, [slot]: 'ok' as const } : p.equipment,
      };
    }
    if (p.id === targetPlayerId) {
      return { ...p, equipment: { ...p.equipment, [slot]: 'ok' as const } };
    }
    return p;
  });

  return {
    ...state,
    players: updatedPlayers,
    skillUsedThisTurn: true,
    log: appendLog(
      state,
      actor.name,
      `[Kỹ năng ${RIFT_ROLE_META.security.nameVi}] Khôi phục ${slot === 'survey' ? 'TB Quan trắc' : 'TB Chiến thuật'} cho ${target.name}.`,
      'blue',
    ),
  };
}

export function useOperatorSkill(
  state: ExpeditionGameState,
  x: number,
  y: number,
): ExpeditionGameState {
  if (state.phase !== 'playing' || state.skillUsedThisTurn) return state;
  const actor = getActivePlayer(state);
  if (actor.publicRole !== 'operator' || actor.skillUsed) return state;

  const key = coordKey(x, y);
  const tile = state.board[key];
  if (!tile || tile.kind !== 'path') return state;

  const nextBoard = { ...state.board };
  delete nextBoard[key];
  const updatedPlayers = state.players.map((p) =>
    p.id === actor.id ? { ...p, skillUsed: true } : p,
  );

  return {
    ...state,
    board: nextBoard,
    players: updatedPlayers,
    skillUsedThisTurn: true,
    log: appendLog(
      state,
      actor.name,
      `[Kỹ năng ${RIFT_ROLE_META.operator.nameVi}] Phá dỡ khẩn cấp ${tile.templateId} tại (${x}, ${y}).`,
      'yellow',
    ),
  };
}
