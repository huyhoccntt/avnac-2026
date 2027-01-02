import {
  ALL_DECEPTION_CARD_IDS,
  ALL_SIN_SOUL_IDS,
  BAR_RULE_CATALOG,
  BLACK_BUNNY_LORE_NOTES,
  CHAOS_BAR_RULE_IDS,
  DECEPTION_CARD_CATALOG,
  DRINK_CATALOG,
  REFLUX_BOT_ROSTER,
  REFLUX_ENDING_CATALOG,
  REFLUX_MAX_GLASS_ABV,
  REFLUX_MAX_HAND_SIZE,
  REFLUX_OVERKILL_MARGIN,
  REFLUX_REROLL_COST,
  REFLUX_SOLO_HIGH_HAND_SIZE,
  SIN_SOUL_CATALOG,
  type DeceptionCardId,
  type DeceptionCardInstance,
  type DrinkId,
  type RefluxBarRuleId,
  type RefluxClientAction,
  type RefluxEndingId,
  type RefluxGlassOutcome,
  type RefluxKeyId,
  type RefluxLiveSummary,
  type RefluxLogEntry,
  type RefluxMatchState,
  type RefluxMode,
  type RefluxSeat,
  type RefluxShopItem,
  type RefluxTeam,
  type RefluxTurnModifiers,
  type RefluxUserIdentity,
  type ShotGlassState,
  type SinSoulId,
} from './drunkenRefluxTypes.ts';

let uidCounter = 1;
function makeId(prefix: string, rng: () => number): string {
  uidCounter += 1;
  const r = Math.floor(rng() * 1_000_000)
    .toString(36)
    .padStart(4, '0');
  return `${prefix}_${uidCounter.toString(36)}_${r}`;
}

export function createEmptyTurnModifiers(): RefluxTurnModifiers {
  return {
    doubleFist: false,
    bellOfConfusion: false,
    doping: false,
    pukeyKiss: false,
    breakthroughUsed: false,
    pickedGlassIndices: [],
  };
}

function teamSlotCount(mode: RefluxMode): number {
  if (mode === 'solo') return 1;
  if (mode === '2v2') return 2;
  return 3;
}

export function getMaxPlayersForMode(mode: RefluxMode): number {
  return teamSlotCount(mode) * 2;
}

export function getSoloHandSize(soloProfileLevel: number): number {
  return soloProfileLevel >= 5 ? REFLUX_SOLO_HIGH_HAND_SIZE : REFLUX_MAX_HAND_SIZE;
}

export function getHandSizeLimit(state: Pick<RefluxMatchState, 'mode' | 'soloProfileLevel'>): number {
  return state.mode === 'solo' ? getSoloHandSize(state.soloProfileLevel) : REFLUX_MAX_HAND_SIZE;
}

export function computeSoloPlayerBaseMaxIntox(soloLevel: number): number {
  const safeLvl = Math.max(1, Math.floor(soloLevel));
  return 16 + Math.min(10, Math.floor((safeLvl - 1) * 1.5));
}

export function computeSoloPlayerBaseCandles(soloLevel: number): number {
  if (soloLevel >= 10) return 3;
  if (soloLevel >= 6) return 2;
  return 1;
}

export function getEffectiveCardRequirement(
  state: Pick<RefluxMatchState, 'mode' | 'activeBarRule' | 'sinSouls'>,
  seat: Pick<RefluxSeat, 'team' | 'isBoss'>,
  cardId: DeceptionCardId
): number {
  let req = DECEPTION_CARD_CATALOG[cardId].requiredIntoxication;
  if (state.activeBarRule === 'blood_moon') {
    req -= 1;
  }
  if (
    state.mode === 'solo' &&
    seat.team === 'A' &&
    !seat.isBoss &&
    cardId === 'pukey_kiss' &&
    state.sinSouls.includes('lust')
  ) {
    req -= 2;
  }
  return Math.max(0, req);
}

export function getFreeRerollLimit(
  state: Pick<RefluxMatchState, 'mode' | 'sinSouls'>,
  seat: Pick<RefluxSeat, 'team' | 'isBoss'>
): number {
  if (
    state.mode === 'solo' &&
    seat.team === 'A' &&
    !seat.isBoss &&
    state.sinSouls.includes('envy')
  ) {
    return 2;
  }
  return 1;
}

export function pickBarRuleForRound(
  mode: RefluxMode,
  round: number,
  chaosEnabled: boolean,
  currentRule: RefluxBarRuleId,
  rng: () => number
): RefluxBarRuleId {
  if (!chaosEnabled) return 'straight';
  if (mode === 'solo') {
    if (round <= 1) return 'straight';
    if (round === 4) return 'blood_moon';
    const basePool: RefluxBarRuleId[] =
      round <= 3
        ? ['hangover', 'double_proof', 'blind_offer', 'soul_tax']
        : CHAOS_BAR_RULE_IDS;
    const filtered = basePool.filter((r) => r !== currentRule);
    const pool = filtered.length > 0 ? filtered : basePool;
    return pool[Math.floor(rng() * pool.length) % pool.length] ?? 'hangover';
  }
  const filtered = CHAOS_BAR_RULE_IDS.filter((r) => r !== currentRule);
  const pool = filtered.length > 0 ? filtered : CHAOS_BAR_RULE_IDS;
  return pool[Math.floor(rng() * pool.length) % pool.length] ?? 'hangover';
}

function computeBlindOfferIndex(
  rule: RefluxBarRuleId,
  rng: () => number
): 0 | 1 | 2 | null {
  if (rule !== 'blind_offer') return null;
  return (Math.floor(rng() * 3) % 3) as 0 | 1 | 2;
}

function rollSinSoulOffers(owned: SinSoulId[], rng: () => number): SinSoulId[] {
  const unowned = ALL_SIN_SOUL_IDS.filter((id) => !owned.includes(id));
  return shuffleInPlace(unowned, rng).slice(0, 2);
}

function pickNextBotIdentity(existingSeats: RefluxSeat[], rng: () => number): { avatarId: string; name: string } {
  const usedNames = new Set(existingSeats.map((s) => s.name));
  const usedAvatars = new Set(existingSeats.map((s) => s.avatarId));
  const unused = REFLUX_BOT_ROSTER.filter((b) => !usedAvatars.has(b.avatarId) && !usedNames.has(b.name));
  const pool = unused.length > 0 ? unused : REFLUX_BOT_ROSTER;
  const pick = pool[Math.floor(rng() * pool.length) % pool.length] ?? REFLUX_BOT_ROSTER[0];
  if (!usedNames.has(pick.name)) return pick;
  const suffix = existingSeats.length + 1;
  return { avatarId: pick.avatarId, name: `${pick.name} #${suffix}` };
}

function makeEmptySeat(
  team: RefluxTeam,
  slotIndex: number,
  maxIntoxication: number
): RefluxSeat {
  return {
    seatKey: `${team}-${slotIndex}`,
    team,
    slotIndex,
    playerId: null,
    name: '',
    avatarId: 'nian',
    isBot: false,
    isBoss: false,
    ready: false,
    intoxication: 0,
    maxIntoxication,
    candles: 0,
    coins: 4,
    hand: [],
    knockedOut: false,
    xpEarned: 0,
    overkills: 0,
    drinksTaken: 0,
  };
}

function buildSeatsForMode(
  mode: RefluxMode,
  host: RefluxUserIdentity,
  maxIntoxSetting: number,
  soloLevel: number,
  prevSeats: RefluxSeat[] = []
): RefluxSeat[] {
  const perTeam = teamSlotCount(mode);
  const seats: RefluxSeat[] = [];

  if (mode === 'solo') {
    const pSeat = makeEmptySeat('A', 0, computeSoloPlayerBaseMaxIntox(soloLevel));
    pSeat.playerId = host.id;
    pSeat.name = host.name;
    pSeat.avatarId = host.avatarId || 'nian';
    pSeat.ready = true;
    pSeat.candles = computeSoloPlayerBaseCandles(soloLevel);

    const bossSeat = makeEmptySeat('B', 0, 16);
    bossSeat.playerId = 'bot_femme_soule_boss';
    bossSeat.name = 'Femme Soule';
    bossSeat.avatarId = 'femme_soul';
    bossSeat.isBot = true;
    bossSeat.isBoss = true;
    bossSeat.ready = true;
    bossSeat.candles = 0;

    return [pSeat, bossSeat];
  }

  // Team A then Team B slots, keeping existing humans in place when resizing lobby
  for (const team of ['A', 'B'] as const) {
    for (let slot = 0; slot < perTeam; slot += 1) {
      const key = `${team}-${slot}`;
      const existing = prevSeats.find((s) => s.seatKey === key && !s.isBoss);
      const seat = makeEmptySeat(team, slot, maxIntoxSetting);
      if (existing && existing.playerId) {
        seat.playerId = existing.playerId;
        seat.name = existing.name;
        seat.avatarId = existing.avatarId;
        seat.isBot = existing.isBot;
        seat.ready = existing.ready;
      }
      seats.push(seat);
    }
  }

  // Guarantee host is seated if not already present
  if (!seats.some((s) => s.playerId === host.id && !s.isBot)) {
    const open = seats.find((s) => !s.playerId) ?? seats[0];
    open.playerId = host.id;
    open.name = host.name;
    open.avatarId = host.avatarId || 'nian';
    open.isBot = false;
    open.ready = true;
  }

  return seats;
}

function appendLog(
  logs: RefluxLogEntry[],
  textVi: string,
  textEn: string,
  tone: RefluxLogEntry['tone'],
  rng: () => number,
  now = Date.now()
): RefluxLogEntry[] {
  const entry: RefluxLogEntry = {
    id: makeId('log', rng),
    textVi,
    textEn,
    tone,
    at: now,
  };
  return [...logs.slice(-39), entry];
}

export function createRefluxLobby(params: {
  matchId: string;
  roomId: string;
  host: RefluxUserIdentity;
  mode: RefluxMode;
  maxIntoxSetting?: number;
  soloLevel?: number;
  now?: number;
}): RefluxMatchState {
  const now = params.now ?? Date.now();
  const soloLevel = Math.max(1, Math.floor(params.soloLevel ?? 1));
  const maxIntoxSetting = Math.max(12, Math.min(40, Math.round(params.maxIntoxSetting ?? 16)));
  const seats = buildSeatsForMode(params.mode, params.host, maxIntoxSetting, soloLevel);

  return {
    matchId: params.matchId,
    roomId: params.roomId,
    hostId: params.host.id,
    hostName: params.host.name,
    mode: params.mode,
    phase: 'lobby',
    round: 1,
    turnNumber: 1,
    maxIntoxSetting,
    allowSpectatorXRay: true,
    activeBarRule: 'straight',
    chaosRulesEnabled: params.mode === 'solo',
    blindOfferIndex: null,
    sinSouls: [],
    sinSoulOffers: [],
    keysCollected: [],
    bunnyFoundThisRound: false,
    bunnySpot: 0,
    bunnyLoreNote: null,
    bunniesFoundCount: 0,
    pukeyKissUsedCount: 0,
    endingId: null,
    spectatorBets: {},
    revivesUsedThisMatch: 0,
    maxGlassAbvHit: 0,
    cardsPlayedCount: 0,
    seats,
    activeSeatKey: 'A-0',
    targetSeatKey: 'B-0',
    glasses: [],
    offeredDrinkIds: [],
    rerollsUsedThisTurn: 0,
    turnModifiers: createEmptyTurnModifiers(),
    lastResolution: null,
    shopItems: [],
    winnerTeam: null,
    winnerReason: null,
    spectators: [],
    logs: [
      {
        id: 'log_init',
        textVi: `Chào mừng đến Tửu Quán Pandemonium (${params.mode.toUpperCase()})!`,
        textEn: `Welcome to Pandemonium Bar (${params.mode.toUpperCase()})!`,
        tone: 'system',
        at: now,
      },
    ],
    updatedAt: now,
    soloProfileLevel: soloLevel,
  };
}

export function setLobbyMode(
  state: RefluxMatchState,
  mode: RefluxMode,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'lobby') return state;
  const hostSeat = state.seats.find((s) => s.playerId === state.hostId && !s.isBot);
  const host: RefluxUserIdentity = {
    id: state.hostId,
    name: hostSeat?.name || state.hostName,
    avatarId: hostSeat?.avatarId || 'nian',
  };
  const nextSeats = buildSeatsForMode(mode, host, state.maxIntoxSetting, state.soloProfileLevel, state.seats);
  return {
    ...state,
    mode,
    chaosRulesEnabled: mode === 'solo' ? true : state.chaosRulesEnabled,
    seats: nextSeats,
    activeSeatKey: 'A-0',
    targetSeatKey: 'B-0',
    updatedAt: now,
  };
}

export function setLobbySettings(
  state: RefluxMatchState,
  patch: {
    maxIntoxSetting?: number;
    allowSpectatorXRay?: boolean;
    chaosRulesEnabled?: boolean;
  },
  now = Date.now()
): RefluxMatchState {
  const nextMax =
    typeof patch.maxIntoxSetting === 'number'
      ? Math.max(12, Math.min(40, Math.round(patch.maxIntoxSetting)))
      : state.maxIntoxSetting;
  const nextXRay =
    typeof patch.allowSpectatorXRay === 'boolean'
      ? patch.allowSpectatorXRay
      : state.allowSpectatorXRay;
  const nextChaos =
    typeof patch.chaosRulesEnabled === 'boolean'
      ? patch.chaosRulesEnabled
      : state.chaosRulesEnabled;
  const nextSeats =
    state.phase === 'lobby' && state.mode !== 'solo'
      ? state.seats.map((s) => ({ ...s, maxIntoxication: nextMax }))
      : state.seats;

  return {
    ...state,
    maxIntoxSetting: nextMax,
    allowSpectatorXRay: nextXRay,
    chaosRulesEnabled: nextChaos,
    seats: nextSeats,
    updatedAt: now,
  };
}

export function joinSeat(
  state: RefluxMatchState,
  user: RefluxUserIdentity,
  seatKey: string,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'lobby') return state;
  const target = state.seats.find((s) => s.seatKey === seatKey);
  if (!target || target.isBoss) return state;
  // Cannot kick another human out of their seat
  if (target.playerId && !target.isBot && target.playerId !== user.id) return state;

  const nextSeats = state.seats.map((s) => {
    if (s.seatKey === seatKey) {
      return {
        ...s,
        playerId: user.id,
        name: user.name,
        avatarId: user.avatarId || 'nian',
        isBot: false,
        ready: true,
      };
    }
    if (s.playerId === user.id && !s.isBot) {
      return makeEmptySeat(s.team, s.slotIndex, s.maxIntoxication);
    }
    return s;
  });

  const nextSpectators = state.spectators.filter((sp) => sp.id !== user.id);

  return {
    ...state,
    seats: nextSeats,
    spectators: nextSpectators,
    updatedAt: now,
  };
}

export function leaveSeatToSpectate(
  state: RefluxMatchState,
  userId: string,
  now = Date.now()
): RefluxMatchState {
  const seat = state.seats.find((s) => s.playerId === userId && !s.isBot);
  if (!seat) return state;

  // Keep at least one human seated if still in lobby
  const humanSeats = state.seats.filter((s) => s.playerId && !s.isBot);
  if (state.phase === 'lobby' && humanSeats.length <= 1) {
    return state;
  }

  const identity: RefluxUserIdentity = {
    id: userId,
    name: seat.name,
    avatarId: seat.avatarId,
  };

  let nextSeats: RefluxSeat[];
  if (state.phase === 'lobby') {
    nextSeats = state.seats.map((s) =>
      s.seatKey === seat.seatKey ? makeEmptySeat(s.team, s.slotIndex, s.maxIntoxication) : s
    );
  } else {
    // Mid-match: convert seat into AI Bot seamlessly so the match keeps running!
    nextSeats = state.seats.map((s) =>
      s.seatKey === seat.seatKey
        ? {
            ...s,
            playerId: `bot_${s.seatKey}_${now.toString(36)}`,
            name: `${s.name} (AI)`,
            isBot: true,
          }
        : s
    );
  }

  const withSpec = addSpectator({ ...state, seats: nextSeats }, identity, now);
  return transferHostIfNeeded(withSpec, userId, now);
}

export function toggleBotInSeat(
  state: RefluxMatchState,
  seatKey: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'lobby') return state;
  const seat = state.seats.find((s) => s.seatKey === seatKey);
  if (!seat || seat.isBoss) return state;
  if (seat.playerId && !seat.isBot) return state;

  const nextSeats = state.seats.map((s) => {
    if (s.seatKey !== seatKey) return s;
    if (s.isBot) {
      return makeEmptySeat(s.team, s.slotIndex, s.maxIntoxication);
    }
    const bot = pickNextBotIdentity(state.seats, rng);
    return {
      ...s,
      playerId: `bot_${s.seatKey}_${makeId('ai', rng)}`,
      name: bot.name,
      avatarId: bot.avatarId,
      isBot: true,
      ready: true,
    };
  });

  return {
    ...state,
    seats: nextSeats,
    updatedAt: now,
  };
}

export function addSpectator(
  state: RefluxMatchState,
  user: RefluxUserIdentity,
  now = Date.now()
): RefluxMatchState {
  if (state.seats.some((s) => s.playerId === user.id && !s.isBot)) {
    return state;
  }
  const existing = state.spectators.find((sp) => sp.id === user.id);
  if (existing) {
    return {
      ...state,
      spectators: state.spectators.map((sp) =>
        sp.id === user.id ? { ...sp, name: user.name, avatarId: user.avatarId || sp.avatarId } : sp
      ),
      updatedAt: now,
    };
  }
  return {
    ...state,
    spectators: [
      ...state.spectators,
      { id: user.id, name: user.name, avatarId: user.avatarId || 'nian', joinedAt: now },
    ],
    updatedAt: now,
  };
}

export function removeSpectator(
  state: RefluxMatchState,
  userId: string,
  now = Date.now()
): RefluxMatchState {
  if (!state.spectators.some((sp) => sp.id === userId)) return state;
  return {
    ...state,
    spectators: state.spectators.filter((sp) => sp.id !== userId),
    updatedAt: now,
  };
}

export function transferHostIfNeeded(
  state: RefluxMatchState,
  leavingUserId: string,
  now = Date.now()
): RefluxMatchState {
  if (state.hostId !== leavingUserId) return state;
  const nextHumanSeat = state.seats.find(
    (s) => s.playerId && !s.isBot && s.playerId !== leavingUserId
  );
  if (nextHumanSeat && nextHumanSeat.playerId) {
    return {
      ...state,
      hostId: nextHumanSeat.playerId,
      hostName: nextHumanSeat.name,
      updatedAt: now,
    };
  }
  const nextSpec = state.spectators.find((sp) => sp.id !== leavingUserId);
  if (nextSpec) {
    return {
      ...state,
      hostId: nextSpec.id,
      hostName: nextSpec.name,
      updatedAt: now,
    };
  }
  return state;
}

const LOW_REQ_STARTER_POOL: DeceptionCardId[] = [
  'resetting_shot',
  'double_fist',
  'doping',
  'demons_blessing',
  'breakthrough',
  'cool_off',
];

function createCardInstance(cardId: DeceptionCardId, rng: () => number): DeceptionCardInstance {
  return { instanceId: makeId('crd', rng), cardId };
}

function dealStarterHand(rng: () => number): DeceptionCardInstance[] {
  const second =
    LOW_REQ_STARTER_POOL[Math.floor(rng() * LOW_REQ_STARTER_POOL.length) % LOW_REQ_STARTER_POOL.length];
  return [createCardInstance('check', rng), createCardInstance(second, rng)];
}

/**
 * Rolls 3 drinks for the offer phase. Never returns 3x 0-ABV hell_water.
 * Higher Solo rounds skew toward stronger drinks.
 */
export function rollThreeDrinks(round = 1, rng: () => number = Math.random): DrinkId[] {
  const weights: Array<{ id: DrinkId; w: number }> = [
    { id: 'hell_water', w: Math.max(8, 18 - round * 2) },
    { id: 'peach_fizz', w: Math.max(10, 20 - round * 2) },
    { id: 'demon_beer', w: 20 },
    { id: 'crimson_wine', w: 18 },
    { id: 'blood_tequila', w: 14 + round * 2 },
    { id: 'lucifabsinthe', w: 10 + round * 3 },
    { id: 'hellspirytus', w: 7 + round * 3 },
    { id: 'soul_inferno', w: 4 + round * 3 },
  ];

  const pickOne = (): DrinkId => {
    const total = weights.reduce((acc, item) => acc + item.w, 0);
    let roll = rng() * total;
    for (const item of weights) {
      roll -= item.w;
      if (roll <= 0) return item.id;
    }
    return 'crimson_wine';
  };

  const out: DrinkId[] = [pickOne(), pickOne(), pickOne()];
  if (out.every((id) => DRINK_CATALOG[id].abv === 0)) {
    out[Math.floor(rng() * 3) % 3] = 'crimson_wine';
  }
  return out;
}

function pickDefaultTargetSeat(seats: RefluxSeat[], activeSeat: RefluxSeat): RefluxSeat | null {
  const enemies = seats.filter((s) => s.team !== activeSeat.team && !s.knockedOut);
  if (enemies.length === 0) return null;
  // Prefer same slotIndex if alive, else first alive enemy
  return enemies.find((e) => e.slotIndex === activeSeat.slotIndex) ?? enemies[0];
}

function canActorControlSeat(state: RefluxMatchState, seat: RefluxSeat | undefined, actorId: string): boolean {
  if (!seat) return false;
  if (seat.isBot) return actorId === state.hostId;
  return seat.playerId === actorId;
}

export function startMatch(
  state: RefluxMatchState,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  const filledSeats: RefluxSeat[] = [];
  for (const s of state.seats) {
    if (s.playerId) {
      filledSeats.push({
        ...s,
        intoxication: 0,
        maxIntoxication:
          state.mode === 'solo'
            ? s.isBoss
              ? 16
              : computeSoloPlayerBaseMaxIntox(state.soloProfileLevel)
            : state.maxIntoxSetting,
        candles:
          state.mode === 'solo' && !s.isBoss ? computeSoloPlayerBaseCandles(state.soloProfileLevel) : 0,
        coins: 4,
        hand: dealStarterHand(rng),
        knockedOut: false,
        xpEarned: 0,
        overkills: 0,
        drinksTaken: 0,
        ready: true,
      });
    } else {
      const bot = pickNextBotIdentity([...state.seats, ...filledSeats], rng);
      filledSeats.push({
        ...s,
        playerId: `bot_${s.seatKey}_${makeId('ai', rng)}`,
        name: bot.name,
        avatarId: bot.avatarId,
        isBot: true,
        ready: true,
        intoxication: 0,
        maxIntoxication: state.maxIntoxSetting,
        candles: 0,
        coins: 4,
        hand: dealStarterHand(rng),
        knockedOut: false,
        xpEarned: 0,
        overkills: 0,
        drinksTaken: 0,
      });
    }
  }

  const activeSeat = filledSeats.find((s) => s.seatKey === 'A-0') ?? filledSeats[0];
  const targetSeat = pickDefaultTargetSeat(filledSeats, activeSeat);
  const offeredDrinkIds = rollThreeDrinks(1, rng);
  const initialRule = pickBarRuleForRound(
    state.mode,
    1,
    state.chaosRulesEnabled,
    'straight',
    rng
  );
  const blindOfferIndex = computeBlindOfferIndex(initialRule, rng);
  const ruleLogVi =
    initialRule !== 'straight'
      ? ` Luật Quỷ: ${BAR_RULE_CATALOG[initialRule].icon} ${BAR_RULE_CATALOG[initialRule].nameVi}!`
      : '';
  const ruleLogEn =
    initialRule !== 'straight'
      ? ` Bar Rule: ${BAR_RULE_CATALOG[initialRule].icon} ${BAR_RULE_CATALOG[initialRule].nameEn}!`
      : '';

  return {
    ...state,
    phase: 'offer',
    round: 1,
    turnNumber: 1,
    activeBarRule: initialRule,
    blindOfferIndex,
    sinSouls: [],
    sinSoulOffers: [],
    keysCollected: [],
    bunnyFoundThisRound: false,
    bunnySpot: 0,
    bunnyLoreNote: null,
    bunniesFoundCount: 0,
    pukeyKissUsedCount: 0,
    endingId: null,
    spectatorBets: {},
    revivesUsedThisMatch: 0,
    maxGlassAbvHit: 0,
    cardsPlayedCount: 0,
    seats: filledSeats,
    activeSeatKey: activeSeat.seatKey,
    targetSeatKey: targetSeat?.seatKey ?? 'B-0',
    glasses: [],
    offeredDrinkIds,
    rerollsUsedThisTurn: 0,
    turnModifiers: createEmptyTurnModifiers(),
    lastResolution: null,
    shopItems: [],
    winnerTeam: null,
    winnerReason: null,
    logs: appendLog(
      [],
      `Trận đấu ${state.mode.toUpperCase()} bắt đầu! Lượt đầu của ${activeSeat.name}.${ruleLogVi}`,
      `${state.mode.toUpperCase()} match started! ${activeSeat.name} goes first.${ruleLogEn}`,
      'system',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function rerollOfferedDrinks(
  state: RefluxMatchState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'offer') return state;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  if (!canActorControlSeat(state, activeSeat, actorId) || !activeSeat) return state;

  const isFree = state.rerollsUsedThisTurn < getFreeRerollLimit(state, activeSeat);
  if (!isFree && activeSeat.coins < REFLUX_REROLL_COST) return state;

  const nextDrinks = rollThreeDrinks(state.round, rng);
  const nextSeats = isFree
    ? state.seats
    : state.seats.map((s) =>
        s.seatKey === activeSeat.seatKey ? { ...s, coins: s.coins - REFLUX_REROLL_COST } : s
      );

  return {
    ...state,
    seats: nextSeats,
    offeredDrinkIds: nextDrinks,
    blindOfferIndex: computeBlindOfferIndex(state.activeBarRule, rng),
    rerollsUsedThisTurn: state.rerollsUsedThisTurn + 1,
    logs: appendLog(
      state.logs,
      isFree
        ? `${activeSeat.name} đổi 3 ly rượu (miễn phí).`
        : `${activeSeat.name} đổi 3 ly rượu (-${REFLUX_REROLL_COST} xu).`,
      isFree
        ? `${activeSeat.name} rerolled the 3 drinks (free).`
        : `${activeSeat.name} rerolled the 3 drinks (-${REFLUX_REROLL_COST} coins).`,
      'info',
      rng,
      now
    ),
    updatedAt: now,
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function lockInOfferedDrinks(
  state: RefluxMatchState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'offer') return state;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  if (!canActorControlSeat(state, activeSeat, actorId) || !activeSeat) return state;

  const shuffledDrinks = shuffleInPlace(state.offeredDrinkIds, rng);
  const glasses: ShotGlassState[] = ([0, 1, 2] as const).map((idx) => {
    const drinkId = shuffledDrinks[idx] ?? 'crimson_wine';
    let abv = DRINK_CATALOG[drinkId].abv;
    if (state.activeBarRule === 'double_proof' && abv >= 7) {
      abv = Math.min(REFLUX_MAX_GLASS_ABV, abv + 3);
    }
    if (state.activeBarRule === 'blood_moon') {
      abv = Math.min(REFLUX_MAX_GLASS_ABV, abv + 2);
    }
    return {
      index: idx,
      drinkId,
      abv,
      smashed: false,
      multiplied: false,
      revealedToTeams: [],
      pickedByPlayerId: null,
      suggestedByNames: [],
    };
  });

  let hangoverNoteVi = '';
  let hangoverNoteEn = '';
  if (state.activeBarRule === 'hangover' && state.rerollsUsedThisTurn > 0) {
    const bonusIdx = Math.floor(rng() * 3) % 3;
    const bonus = state.rerollsUsedThisTurn * 2;
    glasses[bonusIdx].abv = Math.min(REFLUX_MAX_GLASS_ABV, glasses[bonusIdx].abv + bonus);
    hangoverNoteVi = ` [Ám Ảnh Đổi Rượu: +${bonus} ABV vào 1 ly!]`;
    hangoverNoteEn = ` [Hangover: +${bonus} ABV added to a hidden glass!]`;
  }

  return {
    ...state,
    phase: 'shuffle',
    glasses,
    blindOfferIndex: null,
    turnModifiers: createEmptyTurnModifiers(),
    logs: appendLog(
      state.logs,
      `${activeSeat.name} chốt bàn! 3 ly rượu đang bị xáo trộn...${hangoverNoteVi}`,
      `${activeSeat.name} locked in! The 3 shot glasses are shuffling...${hangoverNoteEn}`,
      'info',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function finishShuffle(state: RefluxMatchState, now = Date.now()): RefluxMatchState {
  if (state.phase !== 'shuffle') return state;
  return {
    ...state,
    phase: 'pick',
    updatedAt: now,
  };
}

export function selectTargetSeat(
  state: RefluxMatchState,
  actorId: string,
  targetSeatKey: string,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'offer' && state.phase !== 'pick') return state;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  if (!canActorControlSeat(state, activeSeat, actorId) || !activeSeat) return state;
  const targetSeat = state.seats.find((s) => s.seatKey === targetSeatKey);
  if (!targetSeat || targetSeat.team === activeSeat.team || targetSeat.knockedOut) return state;
  return {
    ...state,
    targetSeatKey,
    updatedAt: now,
  };
}

export function suggestGlassForTeammate(
  state: RefluxMatchState,
  userId: string,
  glassIndex: 0 | 1 | 2,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'pick') return state;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  const callerSeat = state.seats.find((s) => s.playerId === userId && !s.isBot);
  if (!activeSeat || !callerSeat || callerSeat.knockedOut) return state;
  if (callerSeat.team !== activeSeat.team || callerSeat.seatKey === activeSeat.seatKey) return state;

  const glasses = state.glasses.map((g) => {
    if (g.index !== glassIndex || g.smashed) return g;
    const exists = g.suggestedByNames.includes(callerSeat.name);
    return {
      ...g,
      suggestedByNames: exists
        ? g.suggestedByNames.filter((n) => n !== callerSeat.name)
        : [...g.suggestedByNames, callerSeat.name],
    };
  });

  return {
    ...state,
    glasses,
    updatedAt: now,
  };
}

function addCardToSeatHand(
  seat: RefluxSeat,
  cardId: DeceptionCardId,
  handLimit: number,
  rng: () => number
): boolean {
  if (seat.hand.length >= handLimit) return false;
  seat.hand = [...seat.hand, createCardInstance(cardId, rng)];
  return true;
}

function resolveTurnGlasses(
  state: RefluxMatchState,
  activePickedIndices: number[],
  rng: () => number,
  now: number
): RefluxMatchState {
  const activeIdx = state.seats.findIndex((s) => s.seatKey === state.activeSeatKey);
  const targetIdx = state.seats.findIndex((s) => s.seatKey === state.targetSeatKey);
  if (activeIdx < 0 || targetIdx < 0) return state;

  const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));
  const nextGlasses = state.glasses.map((g) => ({ ...g, revealedToTeams: [...g.revealedToTeams] }));
  const active = nextSeats[activeIdx];
  const target = nextSeats[targetIdx];
  const mods = state.turnModifiers;
  const handLimit = getHandSizeLimit(state);

  // Remaining unsmashed glasses not picked by active player
  const remaining = nextGlasses.filter(
    (g) => !g.smashed && !activePickedIndices.includes(g.index)
  );
  const targetCount = mods.bellOfConfusion ? Math.min(2, remaining.length) : Math.min(1, remaining.length);
  const shuffledRemaining = shuffleInPlace(remaining, rng);
  const targetPicked = shuffledRemaining.slice(0, targetCount);
  const targetPickedIndices = targetPicked.map((g) => g.index);

  const cardsGranted: Array<{ seatKey: string; cardId: DeceptionCardId }> = [];
  const outcomes: RefluxGlassOutcome[] = [];

  let activeRawAbv = 0;
  let targetRawAbv = 0;
  let maxGlassAbvHit = state.maxGlassAbvHit;

  for (const g of nextGlasses) {
    maxGlassAbvHit = Math.max(maxGlassAbvHit, g.abv);
    const pickedByActive = activePickedIndices.includes(g.index);
    const pickedByTarget = targetPickedIndices.includes(g.index);
    const baseAbv = DRINK_CATALOG[g.drinkId].abv;

    if (pickedByActive) {
      g.pickedByPlayerId = active.playerId;
      activeRawAbv += g.abv;
      active.drinksTaken += 1;
      active.xpEarned += g.abv;
      active.coins += g.abv >= 9 ? 2 : 1;
      if (state.activeBarRule === 'double_proof' && baseAbv >= 7) {
        active.coins += 1;
      }
      if (state.activeBarRule === 'soul_tax' && g.abv === 0) {
        active.coins += 1;
        if (addCardToSeatHand(active, 'check', handLimit, rng)) {
          cardsGranted.push({ seatKey: active.seatKey, cardId: 'check' });
        }
      }
      const cardId = DRINK_CATALOG[g.drinkId].grantsCard;
      if (addCardToSeatHand(active, cardId, handLimit, rng)) {
        cardsGranted.push({ seatKey: active.seatKey, cardId });
      }
      outcomes.push({
        glassIndex: g.index,
        drinkId: g.drinkId,
        abv: g.abv,
        drankBySeatKey: active.seatKey,
        drankByName: active.name,
        smashed: g.smashed,
        multiplied: g.multiplied,
      });
    } else if (pickedByTarget) {
      g.pickedByPlayerId = target.playerId;
      targetRawAbv += g.abv;
      target.drinksTaken += 1;
      target.xpEarned += g.abv;
      const cardId = DRINK_CATALOG[g.drinkId].grantsCard;
      if (!target.isBoss && addCardToSeatHand(target, cardId, handLimit, rng)) {
        cardsGranted.push({ seatKey: target.seatKey, cardId });
      }
      outcomes.push({
        glassIndex: g.index,
        drinkId: g.drinkId,
        abv: g.abv,
        drankBySeatKey: target.seatKey,
        drankByName: target.name,
        smashed: g.smashed,
        multiplied: g.multiplied,
      });
    } else {
      outcomes.push({
        glassIndex: g.index,
        drinkId: g.drinkId,
        abv: g.abv,
        drankBySeatKey: null,
        drankByName: null,
        smashed: g.smashed,
        multiplied: g.multiplied,
      });
    }
  }

  const isSoloPlayerActive = state.mode === 'solo' && active.team === 'A' && !active.isBoss;

  // Apply Doping (Demon's Liver), Sloth Soul, Pukey Kiss, and Wrath Soul
  let activeDelta = mods.doping ? Math.floor(activeRawAbv / 2) : activeRawAbv;
  if (isSoloPlayerActive && state.sinSouls.includes('sloth') && activeDelta >= 5) {
    activeDelta = Math.max(0, activeDelta - 1);
  }
  let targetDelta = targetRawAbv;
  if (mods.pukeyKiss && activeDelta > 0) {
    targetDelta += activeDelta;
    activeDelta = 0;
  }
  if (isSoloPlayerActive && state.sinSouls.includes('wrath') && targetDelta > 0) {
    targetDelta += 2;
  }

  active.intoxication += activeDelta;
  target.intoxication += targetDelta;

  const activeKo = active.intoxication >= active.maxIntoxication;
  const targetKo = target.intoxication >= target.maxIntoxication;
  const activeOverkill = active.intoxication >= active.maxIntoxication + REFLUX_OVERKILL_MARGIN;
  const targetOverkill = target.intoxication >= target.maxIntoxication + REFLUX_OVERKILL_MARGIN;
  const isDraw = activeKo && targetKo;

  if (isSoloPlayerActive && state.sinSouls.includes('greed') && !activeKo) {
    active.coins += 2;
  }

  if (targetOverkill && !isDraw) {
    active.overkills += 1;
    active.coins += 3 + (isSoloPlayerActive && state.sinSouls.includes('pride') ? 2 : 0);
  }

  const pIdx = activePickedIndices.map((idx) => `#${idx + 1}`).join(', ');
  const tIdx = targetPickedIndices.map((idx) => `#${idx + 1}`).join(', ');
  let headlineVi =
    state.mode === 'solo' && pIdx && tIdx
      ? `Cạn ly! Bạn uống ly ${pIdx} (+${activeDelta}) · Em Femi chọn ly ${tIdx} uống (+${targetDelta})`
      : `Cạn ly! ${active.name} +${activeDelta} · ${target.name} +${targetDelta}`;
  let headlineEn =
    state.mode === 'solo' && pIdx && tIdx
      ? `Cheers! You drank ${pIdx} (+${activeDelta}) · Femme picked ${tIdx} (+${targetDelta})`
      : `Cheers! ${active.name} +${activeDelta} · ${target.name} +${targetDelta}`;

  if (isDraw) {
    headlineVi = 'DRAW! Cả hai cùng say gục — Không mất Nến, đấu lại ván này!';
    headlineEn = 'DRAW! Both hit their limit — No Candle lost, replay!';
  } else if (targetOverkill) {
    headlineVi = `OVERKILL!! ${target.name} trào linh hồn (+${targetDelta} ABV)!`;
    headlineEn = `OVERKILL!! ${target.name} spilled their soul (+${targetDelta} ABV)!`;
  } else if (targetKo) {
    headlineVi = `PUKEY!! ${target.name} vượt ngưỡng say và gục ngã!`;
    headlineEn = `PUKEY!! ${target.name} reached the limit and blacked out!`;
  } else if (activeKo) {
    headlineVi = `PUKEY!! ${active.name} tự chuốc say chính mình!`;
    headlineEn = `PUKEY!! ${active.name} drank themselves under the bar!`;
  } else if (mods.pukeyKiss) {
    headlineVi = `PUKEY KISS!! Chuyển toàn bộ độ say sang ${target.name}!`;
    headlineEn = `PUKEY KISS!! Shifted all intoxication onto ${target.name}!`;
  } else if (mods.breakthroughUsed) {
    headlineVi = `BREAKTHROUGH!! ${active.name} đập ly thoát nạn, ${target.name} +${targetDelta}!`;
    headlineEn = `BREAKTHROUGH!! ${active.name} skipped, ${target.name} +${targetDelta}!`;
  }

  const logs = appendLog(
    state.logs,
    headlineVi,
    headlineEn,
    targetKo || activeKo || isDraw ? 'ko' : 'drink',
    rng,
    now
  );

  return {
    ...state,
    phase: 'resolve',
    maxGlassAbvHit,
    seats: nextSeats,
    glasses: nextGlasses,
    lastResolution: {
      headlineVi,
      headlineEn,
      activeSeatKey: active.seatKey,
      activeName: active.name,
      activeDelta,
      activeRawAbv,
      activeKo,
      activeOverkill,
      targetSeatKey: target.seatKey,
      targetName: target.name,
      targetDelta,
      targetRawAbv,
      targetKo,
      targetOverkill,
      isDraw,
      pukeyKissTriggered: mods.pukeyKiss,
      dopingTriggered: mods.doping,
      breakthroughTriggered: mods.breakthroughUsed,
      glasses: outcomes,
      cardsGranted,
    },
    logs,
    updatedAt: now,
  };
}

export function playDeceptionCard(
  state: RefluxMatchState,
  actorId: string,
  cardInstanceId: string,
  targetGlassIndex?: 0 | 1 | 2,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'pick') return state;
  const activeIdx = state.seats.findIndex((s) => s.seatKey === state.activeSeatKey);
  if (activeIdx < 0) return state;
  const activeSeat = state.seats[activeIdx];
  if (!canActorControlSeat(state, activeSeat, actorId)) return state;

  const cardIdx = activeSeat.hand.findIndex((c) => c.instanceId === cardInstanceId);
  if (cardIdx < 0) return state;
  const cardInst = activeSeat.hand[cardIdx];
  const cardDef = DECEPTION_CARD_CATALOG[cardInst.cardId];
  const effectiveReq = getEffectiveCardRequirement(state, activeSeat, cardInst.cardId);
  if (activeSeat.intoxication < effectiveReq) return state;

  if (cardDef.needsGlassTarget) {
    if (targetGlassIndex === undefined) return state;
    const g = state.glasses.find((item) => item.index === targetGlassIndex);
    if (!g || g.smashed) return state;
  }

  const nextSeats = state.seats.map((s, i) =>
    i === activeIdx
      ? { ...s, hand: s.hand.filter((_, idx) => idx !== cardIdx) }
      : { ...s, hand: [...s.hand] }
  );
  const nextActive = nextSeats[activeIdx];
  const nextGlasses = state.glasses.map((g) => ({ ...g, revealedToTeams: [...g.revealedToTeams] }));
  const nextMods: RefluxTurnModifiers = {
    ...state.turnModifiers,
    pickedGlassIndices: [...state.turnModifiers.pickedGlassIndices],
  };

  let logVi = `${nextActive.name} dùng lá ${cardDef.nameVi}!`;
  let logEn = `${nextActive.name} played ${cardDef.nameEn}!`;
  let resolveImmediately = false;
  let maxGlassAbvHit = state.maxGlassAbvHit;
  let pukeyKissUsedCount = state.pukeyKissUsedCount;

  switch (cardDef.id) {
    case 'check': {
      const g = nextGlasses.find((item) => item.index === targetGlassIndex)!;
      if (!g.revealedToTeams.includes(nextActive.team)) {
        g.revealedToTeams.push(nextActive.team);
      }
      logVi = `${nextActive.name} soi ly #${g.index + 1}: ${DRINK_CATALOG[g.drinkId].nameVi} (${g.abv} ABV).`;
      logEn = `${nextActive.name} peeked glass #${g.index + 1}: ${DRINK_CATALOG[g.drinkId].nameEn} (${g.abv} ABV).`;
      break;
    }
    case 'resetting_shot': {
      const count = nextActive.hand.length;
      const pool = ALL_DECEPTION_CARD_IDS.filter((id) => id !== 'resetting_shot');
      nextActive.hand = Array.from({ length: count }, () =>
        createCardInstance(pool[Math.floor(rng() * pool.length) % pool.length], rng)
      );
      logVi = `${nextActive.name} dùng Ly Đổi Bài, làm mới ${count} lá trên tay!`;
      logEn = `${nextActive.name} played Resetting Shot and redrew ${count} cards!`;
      break;
    }
    case 'double_fist': {
      nextMods.doubleFist = true;
      logVi = `${nextActive.name} bật Hai Tay Hai Ly — sẽ uống 2 ly lượt này!`;
      logEn = `${nextActive.name} activated Double-Fist — drinking 2 glasses!`;
      break;
    }
    case 'demons_blessing': {
      const g = nextGlasses.find((item) => item.index === targetGlassIndex)!;
      g.abv = Math.min(REFLUX_MAX_GLASS_ABV, Math.max(2, g.abv * 2));
      g.multiplied = true;
      maxGlassAbvHit = Math.max(maxGlassAbvHit, g.abv);
      logVi = `${nextActive.name} ban Phước Lành Quỷ lên ly #${g.index + 1} (${g.abv} ABV)!`;
      logEn = `${nextActive.name} cast Demon's Blessing on glass #${g.index + 1} (${g.abv} ABV)!`;
      break;
    }
    case 'doping': {
      nextMods.doping = true;
      logVi = `${nextActive.name} kích hoạt Gan Ác Quỷ (giảm 50% độ say lượt này)!`;
      logEn = `${nextActive.name} activated Doping (50% less intoxication this turn)!`;
      break;
    }
    case 'cool_off': {
      nextActive.intoxication = Math.max(0, nextActive.intoxication - 6);
      nextActive.maxIntoxication = Math.max(8, nextActive.maxIntoxication - 2);
      logVi = `${nextActive.name} Giải Rượu Cấp Tốc (-6 say, giới hạn còn ${nextActive.maxIntoxication}).`;
      logEn = `${nextActive.name} used Cool Off (-6 intox, max now ${nextActive.maxIntoxication}).`;
      break;
    }
    case 'breakthrough': {
      const g = nextGlasses.find((item) => item.index === targetGlassIndex)!;
      g.smashed = true;
      nextMods.breakthroughUsed = true;
      resolveImmediately = true;
      logVi = `${nextActive.name} đập vỡ ly #${g.index + 1} — thoát uống lượt này!`;
      logEn = `${nextActive.name} smashed glass #${g.index + 1} — skipping this turn!`;
      break;
    }
    case 'heaven_or_hell': {
      const g = nextGlasses.find((item) => item.index === targetGlassIndex)!;
      const isHeaven = rng() < 0.5;
      const newDrink: DrinkId = isHeaven ? 'hell_water' : 'soul_inferno';
      g.drinkId = newDrink;
      g.abv = DRINK_CATALOG[newDrink].abv;
      g.multiplied = false;
      if (!g.revealedToTeams.includes(nextActive.team)) {
        g.revealedToTeams.push(nextActive.team);
      }
      logVi = isHeaven
        ? `Thiên Đường! Ly #${g.index + 1} hóa thành Nước Suối (0 ABV)!`
        : `Địa Ngục! Ly #${g.index + 1} hóa thành Hỏa Ngục (15 ABV)!`;
      logEn = isHeaven
        ? `Heaven! Glass #${g.index + 1} became Hell Water (0 ABV)!`
        : `Hell! Glass #${g.index + 1} became Soul Inferno (15 ABV)!`;
      break;
    }
    case 'bell_of_confusion': {
      nextMods.bellOfConfusion = true;
      logVi = `${nextActive.name} rung Chuông Hỗn Loạn — ép đối thủ uống 2 ly!`;
      logEn = `${nextActive.name} rang Bell of Confusion — opponent drinks 2 glasses!`;
      break;
    }
    case 'pukey_kiss': {
      nextMods.pukeyKiss = true;
      pukeyKissUsedCount += 1;
      logVi = `${nextActive.name} tung Nụ Hôn Trào Ngược — chuyển độ say sang đối thủ!`;
      logEn = `${nextActive.name} cast Pukey Kiss — shifting all intoxication to opponent!`;
      break;
    }
  }

  const nextState: RefluxMatchState = {
    ...state,
    maxGlassAbvHit,
    pukeyKissUsedCount,
    cardsPlayedCount: state.cardsPlayedCount + 1,
    seats: nextSeats,
    glasses: nextGlasses,
    turnModifiers: nextMods,
    logs: appendLog(state.logs, logVi, logEn, 'card', rng, now),
    updatedAt: now,
  };

  if (resolveImmediately) {
    return resolveTurnGlasses(nextState, [], rng, now);
  }
  return nextState;
}

export function pickShotGlass(
  state: RefluxMatchState,
  actorId: string,
  glassIndex: 0 | 1 | 2,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'pick') return state;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  if (!canActorControlSeat(state, activeSeat, actorId) || !activeSeat) return state;

  const glass = state.glasses.find((g) => g.index === glassIndex);
  if (!glass || glass.smashed) return state;
  if (state.turnModifiers.pickedGlassIndices.includes(glassIndex)) return state;

  const picked = [...state.turnModifiers.pickedGlassIndices, glassIndex];
  const unsmashedCount = state.glasses.filter((g) => !g.smashed).length;
  const needsSecondPick =
    state.turnModifiers.doubleFist && picked.length < 2 && unsmashedCount - picked.length >= 1;

  if (needsSecondPick) {
    return {
      ...state,
      turnModifiers: {
        ...state.turnModifiers,
        pickedGlassIndices: picked,
      },
      logs: appendLog(
        state.logs,
        `${activeSeat.name} đã chọn ly #${glassIndex + 1}, hãy chọn thêm 1 ly nữa!`,
        `${activeSeat.name} picked glass #${glassIndex + 1} — pick 1 more glass!`,
        'info',
        rng,
        now
      ),
      updatedAt: now,
    };
  }

  const updatedState: RefluxMatchState = {
    ...state,
    turnModifiers: {
      ...state.turnModifiers,
      pickedGlassIndices: picked,
    },
  };
  return resolveTurnGlasses(updatedState, picked, rng, now);
}

function generateSoloShopItems(round: number, rng: () => number): RefluxShopItem[] {
  return [
    {
      id: makeId('shop', rng),
      titleVi: 'Cursed Soul · Gan Sắt (+5 Max)',
      titleEn: 'Cursed Soul (+5 Max Limit)',
      descVi: 'Tăng vĩnh viễn +5 giới hạn say cho cả hành trình Solo.',
      descEn: 'Permanently gain +5 Max Intoxication for this Solo run.',
      cost: 5,
      kind: 'max_intox',
      purchased: false,
    },
    {
      id: makeId('shop', rng),
      titleVi: 'Lit Candle · Ngọn Nến Linh Hồn (+1 Mạng)',
      titleEn: 'Lit Candle (+1 Life)',
      descVi: 'Thắp thêm 1 nến hồi sinh — tắt nến sẽ tỉnh lại từ nhà vệ sinh.',
      descEn: 'Light 1 extra revival candle when you black out.',
      cost: 6,
      kind: 'candle',
      purchased: false,
    },
    {
      id: makeId('shop', rng),
      titleVi: 'House Special · Cặp Bài Hiếm',
      titleEn: 'House Special Card Pack',
      descVi: `Nhận ngay Pukey Kiss & Bell of Confusion (Màn ${round + 1}).`,
      descEn: `Receive Pukey Kiss & Bell of Confusion for Round ${round + 1}.`,
      cost: 5,
      kind: 'rare_cards',
      purchased: false,
    },
  ];
}

function nextTurnOrderSeat(seats: RefluxSeat[], currentSeatKey: string): RefluxSeat | null {
  const perTeam = seats.length / 2;
  const order: string[] = [];
  for (let slot = 0; slot < perTeam; slot += 1) {
    order.push(`A-${slot}`);
    order.push(`B-${slot}`);
  }
  const startIdx = Math.max(0, order.indexOf(currentSeatKey));
  for (let step = 1; step <= order.length; step += 1) {
    const key = order[(startIdx + step) % order.length];
    const seat = seats.find((s) => s.seatKey === key && !s.knockedOut);
    if (seat) return seat;
  }
  return null;
}

export function advanceAfterResolve(
  state: RefluxMatchState,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'resolve' || !state.lastResolution) return state;

  const res = state.lastResolution;
  const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));

  if (state.mode === 'solo') {
    const player = nextSeats.find((s) => s.team === 'A');
    const boss = nextSeats.find((s) => s.team === 'B');
    if (!player || !boss) return state;

    if (res.isDraw) {
      player.intoxication = 0;
      boss.intoxication = 0;
      return {
        ...state,
        phase: 'offer',
        seats: nextSeats,
        activeSeatKey: player.seatKey,
        targetSeatKey: boss.seatKey,
        offeredDrinkIds: rollThreeDrinks(state.round, rng),
        glasses: [],
        rerollsUsedThisTurn: 0,
        turnModifiers: createEmptyTurnModifiers(),
        lastResolution: null,
        turnNumber: state.turnNumber + 1,
        updatedAt: now,
      };
    }

    const bossKo = boss.intoxication >= boss.maxIntoxication;
    const playerKo = player.intoxication >= player.maxIntoxication;

    if (bossKo) {
      const overkillBonus =
        boss.intoxication >= boss.maxIntoxication + REFLUX_OVERKILL_MARGIN
          ? state.activeBarRule === 'soul_tax'
            ? 8
            : 4
          : 0;
      player.coins += 6 + overkillBonus;
      const newSoloLvl = state.soloProfileLevel + 1;
      const nextKeys: RefluxKeyId[] = [...state.keysCollected];
      if (state.round >= 2 && !nextKeys.includes('silver')) nextKeys.push('silver');
      if (state.round >= 3 && !nextKeys.includes('golden')) nextKeys.push('golden');
      const keyMsgVi =
        nextKeys.length > state.keysCollected.length
          ? ` Nhận ${nextKeys.includes('golden') && !state.keysCollected.includes('golden') ? '🔑 Chìa Vàng' : '🗝️ Chìa Bạc'}!`
          : '';
      const keyMsgEn =
        nextKeys.length > state.keysCollected.length
          ? ` Obtained ${nextKeys.includes('golden') && !state.keysCollected.includes('golden') ? '🔑 Golden Key' : '🗝️ Silver Key'}!`
          : '';

      return {
        ...state,
        phase: 'shop',
        seats: nextSeats,
        shopItems: generateSoloShopItems(state.round, rng),
        sinSoulOffers: rollSinSoulOffers(state.sinSouls, rng),
        keysCollected: nextKeys,
        bunnyFoundThisRound: false,
        bunnySpot: (Math.floor(rng() * 3) % 3) as 0 | 1 | 2,
        bunnyLoreNote: null,
        blindOfferIndex: null,
        glasses: [],
        turnModifiers: createEmptyTurnModifiers(),
        soloProfileLevel: newSoloLvl,
        logs: appendLog(
          state.logs,
          `Hạ gục Femme Soule màn ${state.round}! +${6 + overkillBonus} xu.${keyMsgVi} Chọn Linh Hồn nâng cấp!`,
          `Defeated Femme Soule Round ${state.round}! +${6 + overkillBonus} coins.${keyMsgEn} Visit the Soul Shop!`,
          'ko',
          rng,
          now
        ),
        updatedAt: now,
      };
    }

    if (playerKo) {
      if (player.candles > 0) {
        player.candles -= 1;
        player.intoxication = 0;
        boss.intoxication = 0;
        return {
          ...state,
          phase: 'offer',
          seats: nextSeats,
          activeSeatKey: player.seatKey,
          targetSeatKey: boss.seatKey,
          offeredDrinkIds: rollThreeDrinks(state.round, rng),
          blindOfferIndex: computeBlindOfferIndex(state.activeBarRule, rng),
          glasses: [],
          rerollsUsedThisTurn: 0,
          turnModifiers: createEmptyTurnModifiers(),
          lastResolution: null,
          revivesUsedThisMatch: state.revivesUsedThisMatch + 1,
          logs: appendLog(
            state.logs,
            `Ngọn nến linh hồn cháy sáng! Bạn hồi sinh (còn ${player.candles} nến).`,
            `A Soul Candle burned bright! You revived (${player.candles} candles left).`,
            'system',
            rng,
            now
          ),
          updatedAt: now,
        };
      }
      return {
        ...state,
        phase: 'gameover',
        seats: nextSeats,
        endingId: 'bad',
        winnerTeam: 'B',
        winnerReason: `Femme Soule thắng ở màn ${state.round}!`,
        updatedAt: now,
      };
    }

    // In Solo mode, ONLY the player controls offer / lock-in / card play / first shot pick.
    // Femme Soule never gets a separate active turn — she only picks from remaining glass(es) to drink.
    let gluttonyLogs = state.logs;
    if (state.sinSouls.includes('gluttony') && player.intoxication > 0) {
      player.intoxication = Math.max(0, player.intoxication - 2);
      gluttonyLogs = appendLog(
        gluttonyLogs,
        `🍖 Phàm Ăn (Gluttony): tự giải -2 độ say (còn ${player.intoxication}).`,
        `🍖 Gluttony Soul: sobered up -2 intoxication (now ${player.intoxication}).`,
        'info',
        rng,
        now
      );
    }

    const nextActive = player;
    const nextTarget = boss;
    return {
      ...state,
      phase: 'offer',
      seats: nextSeats,
      activeSeatKey: nextActive.seatKey,
      targetSeatKey: nextTarget.seatKey,
      offeredDrinkIds: rollThreeDrinks(state.round, rng),
      blindOfferIndex: computeBlindOfferIndex(state.activeBarRule, rng),
      glasses: [],
      rerollsUsedThisTurn: 0,
      turnModifiers: createEmptyTurnModifiers(),
      lastResolution: null,
      turnNumber: state.turnNumber + 1,
      logs: gluttonyLogs,
      updatedAt: now,
    };
  }

  // 2v2 / 3v3 Team mode
  for (const s of nextSeats) {
    if (!s.knockedOut && s.intoxication >= s.maxIntoxication) {
      s.knockedOut = true;
    }
  }

  const aliveA = nextSeats.filter((s) => s.team === 'A' && !s.knockedOut);
  const aliveB = nextSeats.filter((s) => s.team === 'B' && !s.knockedOut);

  if (aliveA.length === 0 && aliveB.length === 0) {
    // Sudden Death revive last 2 combatants
    const lastA = nextSeats.find((s) => s.seatKey === res.activeSeatKey || s.team === 'A');
    const lastB = nextSeats.find((s) => s.seatKey === res.targetSeatKey || s.team === 'B');
    if (lastA) {
      lastA.knockedOut = false;
      lastA.intoxication = Math.max(0, lastA.maxIntoxication - 4);
    }
    if (lastB) {
      lastB.knockedOut = false;
      lastB.intoxication = Math.max(0, lastB.maxIntoxication - 4);
    }
    const nextActive = lastA ?? nextSeats[0];
    const nextTarget = lastB ?? nextSeats[1];
    return {
      ...state,
      phase: 'offer',
      seats: nextSeats,
      activeSeatKey: nextActive.seatKey,
      targetSeatKey: nextTarget.seatKey,
      offeredDrinkIds: rollThreeDrinks(state.round, rng),
      blindOfferIndex: computeBlindOfferIndex(state.activeBarRule, rng),
      glasses: [],
      rerollsUsedThisTurn: 0,
      turnModifiers: createEmptyTurnModifiers(),
      lastResolution: null,
      turnNumber: state.turnNumber + 1,
      logs: appendLog(
        state.logs,
        'Hiệp phụ sinh tử! Hai bên cùng hồi sức đấu tiếp!',
        'Sudden Death! Both last combatants revived for one more shot!',
        'system',
        rng,
        now
      ),
      updatedAt: now,
    };
  }

  if (aliveB.length === 0) {
    return {
      ...state,
      phase: 'gameover',
      seats: nextSeats,
      winnerTeam: 'A',
      winnerReason: 'Team Đỏ chiến thắng áp đảo!',
      updatedAt: now,
    };
  }

  if (aliveA.length === 0) {
    return {
      ...state,
      phase: 'gameover',
      seats: nextSeats,
      winnerTeam: 'B',
      winnerReason: 'Team Xanh chiến thắng áp đảo!',
      updatedAt: now,
    };
  }

  const nextActive = nextTurnOrderSeat(nextSeats, state.activeSeatKey) ?? aliveA[0];
  const nextTarget = pickDefaultTargetSeat(nextSeats, nextActive) ?? aliveB[0];
  let nextBarRule = state.activeBarRule;
  let nextLogs = state.logs;
  if (state.chaosRulesEnabled && state.turnNumber % 3 === 0) {
    nextBarRule = pickBarRuleForRound(state.mode, state.round, true, state.activeBarRule, rng);
    const ruleDef = BAR_RULE_CATALOG[nextBarRule];
    nextLogs = appendLog(
      nextLogs,
      `Đổi Luật Quỷ: ${ruleDef.icon} ${ruleDef.nameVi}!`,
      `Bar Rule Rotated: ${ruleDef.icon} ${ruleDef.nameEn}!`,
      'system',
      rng,
      now
    );
  }

  return {
    ...state,
    phase: 'offer',
    activeBarRule: nextBarRule,
    blindOfferIndex: computeBlindOfferIndex(nextBarRule, rng),
    seats: nextSeats,
    activeSeatKey: nextActive.seatKey,
    targetSeatKey: nextTarget.seatKey,
    offeredDrinkIds: rollThreeDrinks(state.round, rng),
    glasses: [],
    rerollsUsedThisTurn: 0,
    turnModifiers: createEmptyTurnModifiers(),
    lastResolution: null,
    turnNumber: state.turnNumber + 1,
    logs: nextLogs,
    updatedAt: now,
  };
}

export function buyShopItem(
  state: RefluxMatchState,
  actorId: string,
  itemId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'shop' || state.mode !== 'solo') return state;
  const playerIdx = state.seats.findIndex((s) => s.team === 'A');
  const itemIdx = state.shopItems.findIndex((it) => it.id === itemId);
  if (playerIdx < 0 || itemIdx < 0) return state;

  const player = state.seats[playerIdx];
  if (!canActorControlSeat(state, player, actorId)) return state;
  const item = state.shopItems[itemIdx];
  if (item.purchased || player.coins < item.cost) return state;

  const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));
  const nextPlayer = nextSeats[playerIdx];
  nextPlayer.coins -= item.cost;

  const handLimit = getHandSizeLimit(state);
  if (item.kind === 'max_intox') {
    nextPlayer.maxIntoxication += 5;
  } else if (item.kind === 'candle') {
    nextPlayer.candles += 1;
  } else if (item.kind === 'rare_cards') {
    addCardToSeatHand(nextPlayer, 'pukey_kiss', handLimit, rng);
    addCardToSeatHand(nextPlayer, 'bell_of_confusion', handLimit, rng);
  } else if (item.kind === 'sober_start') {
    nextPlayer.intoxication = 0;
  }

  const nextShop = state.shopItems.map((it, idx) =>
    idx === itemIdx ? { ...it, purchased: true } : it
  );

  return {
    ...state,
    seats: nextSeats,
    shopItems: nextShop,
    logs: appendLog(
      state.logs,
      `Đã mua ${item.titleVi}!`,
      `Purchased ${item.titleEn}!`,
      'info',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function buySinSoul(
  state: RefluxMatchState,
  actorId: string,
  soulId: SinSoulId,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'shop' || state.mode !== 'solo') return state;
  if (!state.sinSoulOffers.includes(soulId) || state.sinSouls.includes(soulId)) return state;
  const playerIdx = state.seats.findIndex((s) => s.team === 'A');
  if (playerIdx < 0) return state;

  const player = state.seats[playerIdx];
  if (!canActorControlSeat(state, player, actorId)) return state;
  const def = SIN_SOUL_CATALOG[soulId];
  if (!def || player.coins < def.cost) return state;

  const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));
  const nextPlayer = nextSeats[playerIdx];
  nextPlayer.coins -= def.cost;

  const handLimit = getHandSizeLimit(state);
  if (soulId === 'pride') {
    nextPlayer.maxIntoxication += 4;
  } else if (soulId === 'lust') {
    addCardToSeatHand(nextPlayer, 'pukey_kiss', handLimit, rng);
  }

  return {
    ...state,
    seats: nextSeats,
    sinSouls: [...state.sinSouls, soulId],
    logs: appendLog(
      state.logs,
      `${def.icon} Đã nuốt linh hồn ${def.nameVi}!`,
      `${def.icon} Swallowed ${def.nameEn}!`,
      'card',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function findBlackBunny(
  state: RefluxMatchState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'shop' || state.mode !== 'solo' || state.bunnyFoundThisRound) return state;
  const playerIdx = state.seats.findIndex((s) => s.team === 'A');
  if (playerIdx < 0) return state;

  const player = state.seats[playerIdx];
  if (!canActorControlSeat(state, player, actorId)) return state;

  const nextSeats = state.seats.map((s) => ({ ...s, hand: [...s.hand] }));
  nextSeats[playerIdx].coins += 4;
  const loreNote = BLACK_BUNNY_LORE_NOTES[state.bunniesFoundCount % BLACK_BUNNY_LORE_NOTES.length];

  return {
    ...state,
    seats: nextSeats,
    bunnyFoundThisRound: true,
    bunniesFoundCount: state.bunniesFoundCount + 1,
    bunnyLoreNote: loreNote,
    logs: appendLog(
      state.logs,
      `🐇 Tìm thấy Thỏ Đen! +4 xu! (${loreNote.noteVi})`,
      `🐇 Found the Black Bunny! +4 coins! (${loreNote.noteEn})`,
      'system',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function resolveSoloEnding(
  state: Pick<RefluxMatchState, 'round' | 'keysCollected' | 'pukeyKissUsedCount' | 'seats'>
): RefluxEndingId {
  const player = state.seats.find((s) => s.team === 'A');
  if (
    state.round >= 4 &&
    state.keysCollected.includes('silver') &&
    state.keysCollected.includes('golden') &&
    state.pukeyKissUsedCount >= 1
  ) {
    return 'true';
  }
  if ((player?.overkills ?? 0) >= 2) {
    return 'overkill';
  }
  return 'normal';
}

export function claimSoloEnding(
  state: RefluxMatchState,
  actorId: string,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'shop' || state.mode !== 'solo' || state.round < 4) return state;
  const player = state.seats.find((s) => s.team === 'A');
  if (!canActorControlSeat(state, player, actorId)) return state;

  const endingId = resolveSoloEnding(state);
  const endingDef = REFLUX_ENDING_CATALOG[endingId];
  return {
    ...state,
    phase: 'gameover',
    winnerTeam: 'A',
    endingId,
    winnerReason: endingDef.titleVi,
    logs: appendLog(
      state.logs,
      `${endingDef.icon} Mở khóa ${endingDef.titleVi}!`,
      `${endingDef.icon} Unlocked ${endingDef.titleEn}!`,
      'ko',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function placeSpectatorBet(
  state: RefluxMatchState,
  sender: RefluxUserIdentity,
  team: RefluxTeam,
  amount: number,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase === 'gameover') return state;
  if (state.seats.some((s) => s.playerId === sender.id && !s.isBot)) return state;
  if (state.spectatorBets[sender.id]) return state;

  const safeAmount = Math.max(5, Math.min(200, Math.floor(amount)));
  const withSpec = addSpectator(state, sender, now);
  const teamLabelVi = team === 'A' ? 'Team Đỏ' : 'Team Xanh';
  const teamLabelEn = team === 'A' ? 'Red Team' : 'Blue Team';

  return {
    ...withSpec,
    spectatorBets: {
      ...withSpec.spectatorBets,
      [sender.id]: {
        spectatorId: sender.id,
        spectatorName: sender.name,
        team,
        amount: safeAmount,
        placedAt: now,
      },
    },
    logs: appendLog(
      withSpec.logs,
      `🎲 ${sender.name} đặt ${safeAmount} chip dự đoán ${teamLabelVi} thắng!`,
      `🎲 ${sender.name} wagered ${safeAmount} chips on ${teamLabelEn}!`,
      'info',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function continueFromShop(
  state: RefluxMatchState,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  if (state.phase !== 'shop' || state.mode !== 'solo') return state;
  const nextRound = state.round + 1;
  const nextSeats = state.seats.map((s) => {
    if (s.isBoss) {
      return {
        ...s,
        intoxication: 0,
        maxIntoxication: s.maxIntoxication + 6,
        knockedOut: false,
      };
    }
    return {
      ...s,
      intoxication: 0,
      knockedOut: false,
    };
  });

  const player = nextSeats.find((s) => s.team === 'A') ?? nextSeats[0];
  const boss = nextSeats.find((s) => s.team === 'B') ?? nextSeats[1];
  const nextRule = pickBarRuleForRound(
    'solo',
    nextRound,
    state.chaosRulesEnabled,
    state.activeBarRule,
    rng
  );
  const ruleDef = BAR_RULE_CATALOG[nextRule];
  const ruleNoteVi = nextRule !== 'straight' ? ` Luật Quỷ: ${ruleDef.icon} ${ruleDef.nameVi}!` : '';
  const ruleNoteEn = nextRule !== 'straight' ? ` Bar Rule: ${ruleDef.icon} ${ruleDef.nameEn}!` : '';

  return {
    ...state,
    phase: 'offer',
    round: nextRound,
    turnNumber: state.turnNumber + 1,
    activeBarRule: nextRule,
    blindOfferIndex: computeBlindOfferIndex(nextRule, rng),
    sinSoulOffers: [],
    bunnyLoreNote: null,
    seats: nextSeats,
    activeSeatKey: player.seatKey,
    targetSeatKey: boss.seatKey,
    offeredDrinkIds: rollThreeDrinks(nextRound, rng),
    glasses: [],
    rerollsUsedThisTurn: 0,
    turnModifiers: createEmptyTurnModifiers(),
    lastResolution: null,
    shopItems: [],
    logs: appendLog(
      state.logs,
      `Bước vào màn ${nextRound}! Femme Soule tăng giới hạn lên ${boss.maxIntoxication}.${ruleNoteVi}`,
      `Entering Round ${nextRound}! Femme Soule's limit rises to ${boss.maxIntoxication}.${ruleNoteEn}`,
      'system',
      rng,
      now
    ),
    updatedAt: now,
  };
}

export function returnToLobby(state: RefluxMatchState, now = Date.now()): RefluxMatchState {
  const nextSeats = state.seats.map((s) => ({
    ...s,
    intoxication: 0,
    maxIntoxication:
      state.mode === 'solo'
        ? s.isBoss
          ? 16
          : computeSoloPlayerBaseMaxIntox(state.soloProfileLevel)
        : state.maxIntoxSetting,
    candles:
      state.mode === 'solo' && !s.isBoss ? computeSoloPlayerBaseCandles(state.soloProfileLevel) : 0,
    coins: 4,
    hand: [],
    knockedOut: false,
    xpEarned: 0,
    overkills: 0,
    drinksTaken: 0,
  }));

  return {
    ...state,
    phase: 'lobby',
    round: 1,
    turnNumber: 1,
    activeBarRule: 'straight',
    blindOfferIndex: null,
    sinSouls: [],
    sinSoulOffers: [],
    keysCollected: [],
    bunnyFoundThisRound: false,
    bunnySpot: 0,
    bunnyLoreNote: null,
    bunniesFoundCount: 0,
    pukeyKissUsedCount: 0,
    endingId: null,
    spectatorBets: {},
    revivesUsedThisMatch: 0,
    maxGlassAbvHit: 0,
    cardsPlayedCount: 0,
    seats: nextSeats,
    glasses: [],
    offeredDrinkIds: [],
    rerollsUsedThisTurn: 0,
    turnModifiers: createEmptyTurnModifiers(),
    lastResolution: null,
    shopItems: [],
    winnerTeam: null,
    winnerReason: null,
    updatedAt: now,
  };
}

/**
 * Smart Bot AI decision helper for Solo boss (Femme Soule) and 2v2/3v3 AI teammates/opponents.
 */
export function computeNextBotAction(
  state: RefluxMatchState,
  rng: () => number = Math.random
): RefluxClientAction | null {
  if (state.mode === 'solo') return null;
  const activeSeat = state.seats.find((s) => s.seatKey === state.activeSeatKey);
  if (!activeSeat || !activeSeat.isBot) return null;

  if (state.phase === 'offer') {
    if (state.rerollsUsedThisTurn === 0 && state.offeredDrinkIds.length === 3) {
      const avgAbv =
        state.offeredDrinkIds.reduce((acc, id) => acc + DRINK_CATALOG[id].abv, 0) / 3;
      const hpLeft = activeSeat.maxIntoxication - activeSeat.intoxication;
      if (avgAbv >= hpLeft * 0.85) {
        return { type: 'reroll' };
      }
    }
    return { type: 'lock_in' };
  }

  if (state.phase === 'pick') {
    // 1. Target the enemy closest to Reflux KO
    const enemies = state.seats.filter((s) => s.team !== activeSeat.team && !s.knockedOut);
    if (enemies.length > 0) {
      const weakest = [...enemies].sort(
        (a, b) => a.maxIntoxication - a.intoxication - (b.maxIntoxication - b.intoxication)
      )[0];
      if (weakest && weakest.seatKey !== state.targetSeatKey) {
        return { type: 'select_target', targetSeatKey: weakest.seatKey };
      }
    }

    const availableGlasses = state.glasses.filter(
      (g) => !g.smashed && !state.turnModifiers.pickedGlassIndices.includes(g.index)
    );
    const knownGlasses = availableGlasses.filter((g) => g.revealedToTeams.includes(activeSeat.team));
    const unknownGlasses = availableGlasses.filter((g) => !g.revealedToTeams.includes(activeSeat.team));
    const hpLeft = activeSeat.maxIntoxication - activeSeat.intoxication;
    const targetSeat = state.seats.find((s) => s.seatKey === state.targetSeatKey);
    const targetHpLeft = targetSeat ? targetSeat.maxIntoxication - targetSeat.intoxication : 99;

    const playable = activeSeat.hand.filter(
      (c) => activeSeat.intoxication >= getEffectiveCardRequirement(state, activeSeat, c.cardId)
    );

    // 2. Smart card plays
    const coolOff = playable.find((c) => c.cardId === 'cool_off');
    if (coolOff && hpLeft <= 6 && activeSeat.maxIntoxication > 10) {
      return { type: 'play_card', cardInstanceId: coolOff.instanceId };
    }

    const pukey = playable.find((c) => c.cardId === 'pukey_kiss');
    if (pukey && !state.turnModifiers.pukeyKiss) {
      return { type: 'play_card', cardInstanceId: pukey.instanceId };
    }

    const bell = playable.find((c) => c.cardId === 'bell_of_confusion');
    if (bell && !state.turnModifiers.bellOfConfusion && targetHpLeft <= 14) {
      return { type: 'play_card', cardInstanceId: bell.instanceId };
    }

    const check = playable.find((c) => c.cardId === 'check');
    if (check && unknownGlasses.length > 0 && knownGlasses.length === 0) {
      return {
        type: 'play_card',
        cardInstanceId: check.instanceId,
        targetGlassIndex: unknownGlasses[0].index,
      };
    }

    const blessing = playable.find((c) => c.cardId === 'demons_blessing');
    if (blessing && knownGlasses.length >= 2) {
      const highestKnown = [...knownGlasses].sort((a, b) => b.abv - a.abv)[0];
      if (highestKnown && !highestKnown.multiplied && highestKnown.abv >= 4) {
        return {
          type: 'play_card',
          cardInstanceId: blessing.instanceId,
          targetGlassIndex: highestKnown.index,
        };
      }
    }

    const doping = playable.find((c) => c.cardId === 'doping');
    if (doping && !state.turnModifiers.doping && hpLeft <= 10) {
      return { type: 'play_card', cardInstanceId: doping.instanceId };
    }

    // 3. Pick safest glass
    if (knownGlasses.length > 0) {
      const safest = [...knownGlasses].sort((a, b) => a.abv - b.abv)[0];
      if (safest && (safest.abv < hpLeft || unknownGlasses.length === 0)) {
        return { type: 'pick_glass', glassIndex: safest.index };
      }
    }

    if (unknownGlasses.length > 0) {
      const pick = unknownGlasses[Math.floor(rng() * unknownGlasses.length) % unknownGlasses.length];
      return { type: 'pick_glass', glassIndex: pick.index };
    }

    if (availableGlasses.length > 0) {
      return { type: 'pick_glass', glassIndex: availableGlasses[0].index };
    }
  }

  return null;
}

export function buildLiveSummary(state: RefluxMatchState, ended = false): RefluxLiveSummary {
  const playerCount = state.seats.filter((s) => Boolean(s.playerId) && !s.isBot).length;
  return {
    matchId: state.matchId,
    hostId: state.hostId,
    hostName: state.hostName,
    mode: state.mode,
    phase: state.phase,
    playerCount: Math.max(1, playerCount),
    maxPlayers: getMaxPlayersForMode(state.mode),
    spectatorCount: state.spectators.length,
    round: state.round,
    ended,
    updatedAt: state.updatedAt,
  };
}

/**
 * Authoritative reducer run by Host whenever a local UI click or remote `reflux:action` arrives.
 */
export function applyClientAction(
  state: RefluxMatchState,
  action: RefluxClientAction,
  sender: RefluxUserIdentity,
  rng: () => number = Math.random,
  now = Date.now()
): RefluxMatchState {
  const isHost = sender.id === state.hostId;

  switch (action.type) {
    case 'join_seat':
      return joinSeat(state, sender, action.seatKey, now);
    case 'leave_seat':
      return leaveSeatToSpectate(state, sender.id, now);
    case 'set_mode':
      return isHost ? setLobbyMode(state, action.mode, now) : state;
    case 'toggle_bot':
      return isHost ? toggleBotInSeat(state, action.seatKey, rng, now) : state;
    case 'set_settings':
      return isHost
        ? setLobbySettings(
            state,
            {
              maxIntoxSetting: action.maxIntoxSetting,
              allowSpectatorXRay: action.allowSpectatorXRay,
              chaosRulesEnabled: action.chaosRulesEnabled,
            },
            now
          )
        : state;
    case 'start_match':
      return isHost && state.phase === 'lobby' ? startMatch(state, rng, now) : state;
    case 'reroll':
      return rerollOfferedDrinks(state, sender.id, rng, now);
    case 'lock_in':
      return lockInOfferedDrinks(state, sender.id, rng, now);
    case 'select_target':
      return selectTargetSeat(state, sender.id, action.targetSeatKey, now);
    case 'suggest_glass':
      return suggestGlassForTeammate(state, sender.id, action.glassIndex, now);
    case 'play_card':
      return playDeceptionCard(state, sender.id, action.cardInstanceId, action.targetGlassIndex, rng, now);
    case 'pick_glass':
      return pickShotGlass(state, sender.id, action.glassIndex, rng, now);
    case 'advance':
      return state.phase === 'resolve' ? advanceAfterResolve(state, rng, now) : state;
    case 'buy_shop':
      return buyShopItem(state, sender.id, action.itemId, rng, now);
    case 'buy_sin_soul':
      return buySinSoul(state, sender.id, action.soulId, rng, now);
    case 'find_bunny':
      return findBlackBunny(state, sender.id, rng, now);
    case 'claim_ending':
      return claimSoloEnding(state, sender.id, rng, now);
    case 'continue_shop':
      return state.phase === 'shop' ? continueFromShop(state, rng, now) : state;
    case 'place_bet':
      return placeSpectatorBet(state, sender, action.team, action.amount, rng, now);
    case 'rematch':
      return isHost ? startMatch(returnToLobby(state, now), rng, now) : state;
    case 'return_lobby':
      return isHost ? returnToLobby(state, now) : state;
    case 'spectate_join':
      return addSpectator(state, sender, now);
    case 'spectate_leave':
      return removeSpectator(state, sender.id, now);
    default:
      return state;
  }
}
