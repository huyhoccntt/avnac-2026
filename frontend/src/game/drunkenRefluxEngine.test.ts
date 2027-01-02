import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addSpectator,
  advanceAfterResolve,
  applyClientAction,
  buildLiveSummary,
  buyShopItem,
  buySinSoul,
  claimSoloEnding,
  computeNextBotAction,
  continueFromShop,
  createRefluxLobby,
  findBlackBunny,
  finishShuffle,
  getEffectiveCardRequirement,
  getFreeRerollLimit,
  joinSeat,
  leaveSeatToSpectate,
  lockInOfferedDrinks,
  pickShotGlass,
  placeSpectatorBet,
  playDeceptionCard,
  removeSpectator,
  rerollOfferedDrinks,
  resolveSoloEnding,
  selectTargetSeat,
  setLobbySettings,
  startMatch,
  suggestGlassForTeammate,
  toggleBotInSeat,
  transferHostIfNeeded,
} from './drunkenRefluxEngine.ts';
import {
  DECEPTION_CARD_CATALOG,
  DRINK_CATALOG,
  REFLUX_MAX_GLASS_ABV,
  REFLUX_REROLL_COST,
  SIN_SOUL_CATALOG,
  type DeceptionCardId,
  type RefluxMatchState,
  type ShotGlassState,
} from './drunkenRefluxTypes.ts';
import {
  ALL_REFLUX_ACHIEVEMENT_IDS,
  applyProfileXp,
  createDefaultRefluxProfile,
  evaluateProfileProgress,
  xpForNextLevel,
} from './drunkenRefluxProfile.ts';
import { translateClientEmit } from '../utils/realtimeProtocol.ts';

function seqRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
}

function makePickPhase(mode: 'solo' | '2v2' | '3v3', rng = seqRng([0.3, 0.5, 0.7, 0.2, 0.8])): RefluxMatchState {
  const lobby = createRefluxLobby({
    matchId: 'test_match',
    roomId: 'ANVA-PUBLIC',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode,
    soloLevel: 1,
    now: 1000,
  });
  const started = startMatch(lobby, rng, 1001);
  const locked = lockInOfferedDrinks(started, 'p1', rng, 1002);
  return finishShuffle(locked, 1003);
}

function withGlasses(state: RefluxMatchState, abvs: [number, number, number]): RefluxMatchState {
  const drinkByAbv = (abv: number) =>
    abv >= 15
      ? 'soul_inferno'
      : abv >= 12
        ? 'hellspirytus'
        : abv >= 9
          ? 'lucifabsinthe'
          : abv >= 7
            ? 'blood_tequila'
            : abv >= 5
              ? 'crimson_wine'
              : abv >= 4
                ? 'demon_beer'
                : abv >= 2
                  ? 'peach_fizz'
                  : 'hell_water';
  const glasses: ShotGlassState[] = ([0, 1, 2] as const).map((index) => {
    const abv = abvs[index];
    return {
      index,
      drinkId: drinkByAbv(abv),
      abv,
      smashed: false,
      multiplied: false,
      revealedToTeams: [],
      pickedByPlayerId: null,
      suggestedByNames: [],
    };
  });
  return { ...state, glasses };
}

function giveCard(state: RefluxMatchState, seatKey: string, cardId: DeceptionCardId, instanceId = `c_${cardId}`): RefluxMatchState {
  return {
    ...state,
    seats: state.seats.map((s) =>
      s.seatKey === seatKey ? { ...s, hand: [...s.hand, { instanceId, cardId }] } : s
    ),
  };
}

test('Solo flow: offer, free & paid reroll, lock-in, shuffle, pick, Overkill, Soul Shop, candle revival & gameover', () => {
  const rng = seqRng([0.2, 0.5, 0.9, 0.4, 0.6]);
  let s = createRefluxLobby({
    matchId: 'solo_1',
    roomId: 'ANVA-PUBLIC',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: 'solo',
    soloLevel: 1,
    now: 100,
  });
  s = startMatch(s, rng, 101);
  assert.equal(s.phase, 'offer');
  assert.equal(s.seats.length, 2);
  assert.equal(s.seats[1].isBoss, true);
  assert.equal(s.seats[0].coins, 4);
  assert.equal(s.seats[0].candles, 1);

  // First reroll free
  s = rerollOfferedDrinks(s, 'p1', rng, 102);
  assert.equal(s.seats[0].coins, 4);
  assert.equal(s.rerollsUsedThisTurn, 1);

  // Second reroll costs coins
  s = rerollOfferedDrinks(s, 'p1', rng, 103);
  assert.equal(s.seats[0].coins, 4 - REFLUX_REROLL_COST);

  // Lock-in -> shuffle -> pick
  s = lockInOfferedDrinks(s, 'p1', rng, 104);
  assert.equal(s.phase, 'shuffle');
  s = finishShuffle(s, 105);
  assert.equal(s.phase, 'pick');

  // Force Overkill against Femme Soule (boss max=16, +26 ABV => Overkill!)
  s = withGlasses(s, [0, 30, 30]);
  s = pickShotGlass(s, 'p1', 0, rng, 106);
  assert.equal(s.phase, 'resolve');
  assert.equal(s.lastResolution?.targetKo, true);
  assert.equal(s.lastResolution?.targetOverkill, true);

  // Advance -> Solo Soul Shop
  const coinsBeforeShop = s.seats[0].coins;
  s = advanceAfterResolve(s, rng, 107);
  assert.equal(s.phase, 'shop');
  assert.equal(s.shopItems.length, 3);
  assert.equal(s.seats[0].coins, coinsBeforeShop + 10); // +6 win +4 overkill bonus

  // Purchase Iron Liver Soul (+5 max)
  const ironLiver = s.shopItems.find((it) => it.kind === 'max_intox')!;
  const maxBefore = s.seats[0].maxIntoxication;
  s = buyShopItem(s, 'p1', ironLiver.id, rng, 108);
  assert.equal(s.seats[0].maxIntoxication, maxBefore + 5);
  assert.equal(s.shopItems.find((it) => it.id === ironLiver.id)?.purchased, true);

  // Continue shop -> Round 2, Femme Soule maxIntox +6
  s = continueFromShop(s, rng, 109);
  assert.equal(s.phase, 'offer');
  assert.equal(s.round, 2);
  assert.equal(s.seats[1].maxIntoxication, 22);

  // Candle revival when player hits maxIntoxication
  s = finishShuffle(lockInOfferedDrinks(s, 'p1', rng, 110), 111);
  s = withGlasses(s, [40, 0, 0]);
  s = pickShotGlass(s, 'p1', 0, rng, 112);
  assert.equal(s.lastResolution?.activeKo, true);
  s = advanceAfterResolve(s, rng, 113);
  assert.equal(s.phase, 'offer');
  assert.equal(s.seats[0].candles, 0);
  assert.equal(s.seats[0].intoxication, 0);

  // Second blackout with 0 candles -> gameover
  s = finishShuffle(lockInOfferedDrinks(s, 'p1', rng, 114), 115);
  s = withGlasses(s, [40, 0, 0]);
  s = pickShotGlass(s, 'p1', 0, rng, 116);
  s = advanceAfterResolve(s, rng, 117);
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winnerTeam, 'B');
});

test('All 10 Drunken Deception cards and Required Intoxication gating', () => {
  const rng = seqRng([0.1, 0.9, 0.3, 0.7]);
  let base = withGlasses(makePickPhase('solo', rng), [4, 7, 12]);
  // Give player high intoxication card while sober (0) -> must be rejected!
  base = giveCard(base, 'A-0', 'pukey_kiss', 'pk1');
  const blocked = playDeceptionCard(base, 'p1', 'pk1', undefined, rng);
  assert.equal(blocked.turnModifiers.pukeyKiss, false);
  assert.ok(blocked.seats[0].hand.some((c) => c.instanceId === 'pk1'));

  // Set player intoxication to 10 (max 16) so all 10 cards unlock
  base = {
    ...base,
    seats: base.seats.map((seat) =>
      seat.seatKey === 'A-0' ? { ...seat, intoxication: 10, maxIntoxication: 24, hand: [] } : seat
    ),
  };

  // 1. check
  let s = giveCard(base, 'A-0', 'check', 'c1');
  s = playDeceptionCard(s, 'p1', 'c1', 1, rng);
  assert.deepEqual(s.glasses[1].revealedToTeams, ['A']);

  // 2. resetting_shot
  s = giveCard(base, 'A-0', 'resetting_shot', 'rs1');
  s = giveCard(s, 'A-0', 'check', 'old1');
  s = playDeceptionCard(s, 'p1', 'rs1', undefined, rng);
  assert.equal(s.seats[0].hand.length, 1);
  assert.notEqual(s.seats[0].hand[0].cardId, 'resetting_shot');

  // 3. double_fist
  s = giveCard(base, 'A-0', 'double_fist', 'df1');
  s = playDeceptionCard(s, 'p1', 'df1', undefined, rng);
  assert.equal(s.turnModifiers.doubleFist, true);
  s = pickShotGlass(s, 'p1', 0, rng);
  assert.equal(s.phase, 'pick'); // needs 2nd pick
  s = pickShotGlass(s, 'p1', 1, rng);
  assert.equal(s.phase, 'resolve');
  assert.equal(s.lastResolution?.activeRawAbv, 11);

  // 4. demons_blessing (99 cap)
  s = withGlasses(base, [60, 4, 2]);
  s = giveCard(s, 'A-0', 'demons_blessing', 'db1');
  s = playDeceptionCard(s, 'p1', 'db1', 0, rng);
  assert.equal(s.glasses[0].abv, REFLUX_MAX_GLASS_ABV);
  assert.equal(s.glasses[0].multiplied, true);

  // 5. doping (halve active intake)
  s = giveCard(base, 'A-0', 'doping', 'dp1');
  s = playDeceptionCard(s, 'p1', 'dp1', undefined, rng);
  s = pickShotGlass(s, 'p1', 2, rng); // 12 ABV -> floor(12/2) = 6
  assert.equal(s.lastResolution?.activeDelta, 6);

  // 6. cool_off (-6 intox, -2 max)
  s = giveCard(base, 'A-0', 'cool_off', 'co1');
  s = playDeceptionCard(s, 'p1', 'co1', undefined, rng);
  assert.equal(s.seats[0].intoxication, 4);
  assert.equal(s.seats[0].maxIntoxication, 22);

  // 7. breakthrough (smashes glass, active skips drinking)
  s = giveCard(base, 'A-0', 'breakthrough', 'bt1');
  s = playDeceptionCard(s, 'p1', 'bt1', 0, rng);
  assert.equal(s.phase, 'resolve');
  assert.equal(s.glasses[0].smashed, true);
  assert.equal(s.lastResolution?.activeDelta, 0);
  assert.ok((s.lastResolution?.targetDelta ?? 0) > 0);

  // 8. heaven_or_hell (rng 0.1 -> heaven/0 ABV; rng 0.9 -> hell/15 ABV)
  s = giveCard(base, 'A-0', 'heaven_or_hell', 'hh1');
  s = playDeceptionCard(s, 'p1', 'hh1', 2, seqRng([0.1]));
  assert.equal(s.glasses[2].abv, DRINK_CATALOG.hell_water.abv);
  s = giveCard(base, 'A-0', 'heaven_or_hell', 'hh2');
  s = playDeceptionCard(s, 'p1', 'hh2', 2, seqRng([0.9]));
  assert.equal(s.glasses[2].abv, DRINK_CATALOG.soul_inferno.abv);

  // 9. bell_of_confusion (opponent drinks 2 remaining glasses)
  s = giveCard(base, 'A-0', 'bell_of_confusion', 'bc1');
  s = playDeceptionCard(s, 'p1', 'bc1', undefined, rng);
  s = pickShotGlass(s, 'p1', 0, rng);
  assert.equal(s.lastResolution?.targetRawAbv, 7 + 12);

  // 10. pukey_kiss (transfers active intake to target)
  s = giveCard(base, 'A-0', 'pukey_kiss', 'pk2');
  s = playDeceptionCard(s, 'p1', 'pk2', undefined, rng);
  s = pickShotGlass(s, 'p1', 2, rng); // active picked 12, target gets both
  assert.equal(s.lastResolution?.activeDelta, 0);
  assert.equal(s.lastResolution?.targetDelta, 12 + s.lastResolution!.targetRawAbv);
  assert.equal(Object.keys(DECEPTION_CARD_CATALOG).length, 10);
});

test('2v2 and 3v3 team turn rotation, target switching, teammate suggestion, AI backfill & victory', () => {
  const rng = seqRng([0.2, 0.5, 0.8, 0.1, 0.6]);
  let s = createRefluxLobby({
    matchId: 'team_3v3',
    roomId: 'ANVA-PUBLIC',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: '3v3',
  });
  s = joinSeat(s, { id: 'p2', name: 'An', avatarId: 'dusk' }, 'A-1');
  s = toggleBotInSeat(s, 'B-1', rng);
  s = startMatch(s, rng);
  // Empty seats auto-filled with bots
  assert.equal(s.seats.length, 6);
  assert.ok(s.seats.every((seat) => Boolean(seat.playerId)));

  // Active A-0 switches target to B-2
  s = selectTargetSeat(s, 'p1', 'B-2');
  assert.equal(s.targetSeatKey, 'B-2');

  // Lock in -> shuffle -> pick
  s = finishShuffle(lockInOfferedDrinks(s, 'p1', rng));

  // Teammate p2 suggests glass #1
  s = suggestGlassForTeammate(s, 'p2', 1);
  assert.deepEqual(s.glasses[1].suggestedByNames, ['An']);

  // Eliminate B-2 directly on pick
  s = withGlasses(s, [0, 20, 20]);
  s = pickShotGlass(s, 'p1', 0, rng);
  s = advanceAfterResolve(s, rng);
  assert.equal(s.seats.find((seat) => seat.seatKey === 'B-2')?.knockedOut, true);
  // Alternates A-0 -> B-0
  assert.equal(s.activeSeatKey, 'B-0');

  // Bot AI produces valid action for B-0
  const botAction = computeNextBotAction(s, rng);
  assert.ok(botAction !== null);
  assert.ok(botAction.type === 'reroll' || botAction.type === 'lock_in');

  // Knock out remaining B team -> Team A wins!
  s = {
    ...s,
    phase: 'resolve',
    seats: s.seats.map((seat) =>
      seat.team === 'B' ? { ...seat, intoxication: seat.maxIntoxication } : seat
    ),
    lastResolution: {
      headlineVi: 'KO',
      headlineEn: 'KO',
      activeSeatKey: 'A-0',
      activeName: 'Huy',
      activeDelta: 0,
      activeRawAbv: 0,
      activeKo: false,
      activeOverkill: false,
      targetSeatKey: 'B-0',
      targetName: 'Bot',
      targetDelta: 20,
      targetRawAbv: 20,
      targetKo: true,
      targetOverkill: false,
      isDraw: false,
      pukeyKissTriggered: false,
      dopingTriggered: false,
      breakthroughTriggered: false,
      glasses: [],
      cardsGranted: [],
    },
  };
  s = advanceAfterResolve(s, rng);
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winnerTeam, 'A');
});

test('Spectator join/leave, host handoff, buildLiveSummary, and realtimeProtocol reflux:* events', () => {
  let s = createRefluxLobby({
    matchId: 'spec_1',
    roomId: 'ANVA-PUBLIC',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: '2v2',
  });
  s = joinSeat(s, { id: 'p2', name: 'Linh', avatarId: 'miku' }, 'B-0');
  s = addSpectator(s, { id: 'specA', name: 'Khán Giả', avatarId: 'sora' }, 500);
  assert.equal(s.spectators.length, 1);

  const summary = buildLiveSummary(s);
  assert.equal(summary.mode, '2v2');
  assert.equal(summary.playerCount, 2);
  assert.equal(summary.maxPlayers, 4);
  assert.equal(summary.spectatorCount, 1);
  assert.equal(summary.ended, false);

  // p1 switches to spectate -> host transfers to p2
  s = leaveSeatToSpectate(s, 'p1', 600);
  assert.equal(s.hostId, 'p2');
  assert.equal(s.spectators.length, 2);

  // removeSpectator
  s = removeSpectator(s, 'specA', 700);
  assert.equal(s.spectators.length, 1);

  // Explicit transferHostIfNeeded
  s = transferHostIfNeeded(s, 'p2', 800);
  assert.equal(s.hostId, 'p1');

  // applyClientAction authorization: non-host cannot change mode
  const unchanged = applyClientAction(s, { type: 'set_mode', mode: '3v3' }, { id: 'p2', name: 'Linh', avatarId: 'miku' });
  assert.equal(unchanged.mode, '2v2');

  // realtimeProtocol reflux:* routing
  const sender = { id: 'u1', name: 'Huy', avatarId: 'nian', role: 'student' as const };
  assert.equal(translateClientEmit('reflux:state', s, sender, 1000)?.broadcastEvent, 'reflux:state');
  assert.equal(translateClientEmit('reflux:presence', summary, sender, 1000)?.broadcastEvent, 'reflux:presence');
  const act = translateClientEmit('reflux:action', { matchId: 'spec_1', action: { type: 'lock_in' } }, sender, 1000);
  assert.equal(act?.broadcastEvent, 'reflux:action');
  assert.deepEqual((act?.broadcastPayload as { sender: { id: string } }).sender.id, 'u1');

  const syncReq = translateClientEmit('reflux:sync-request', { intent: 'spectate' }, sender, 1000);
  assert.equal((syncReq?.broadcastPayload as { requesterId: string }).requesterId, 'u1');

  const cheer = translateClientEmit('reflux:cheer', { emoji: '🍻', text: 'Cạn ly!' }, sender, 1000);
  assert.equal(cheer?.broadcastEvent, 'reflux:cheer');
  assert.equal(cheer?.localEchoEvent, 'reflux:cheer');

  const chat = translateClientEmit('reflux:chat', { text: 'Hay quá!', isSpectator: true }, sender, 1000);
  assert.equal(chat?.broadcastEvent, 'reflux:chat');
  assert.equal(chat?.localEchoEvent, 'reflux:chat');
});

test('Solo rework: player controls every turn offer/pick while Em Femi only drinks remaining glass(es)', () => {
  const rng = seqRng([0.25, 0.75, 0.4, 0.9]);
  let s = createRefluxLobby({
    matchId: 'solo_player_only',
    roomId: 'ANVA-PUBLIC',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: 'solo',
    soloLevel: 1,
    now: 2000,
  });
  s = startMatch(s, rng, 2001);
  // Make sure Femme Soule starts with empty hand so we can assert no cards are granted to her
  s = {
    ...s,
    seats: s.seats.map((seat) => (seat.isBoss ? { ...seat, hand: [] } : seat)),
  };

  assert.equal(s.activeSeatKey, 'A-0');
  assert.equal(s.targetSeatKey, 'B-0');
  assert.equal(computeNextBotAction(s, rng), null);

  // Turn 1: non-KO pick
  s = finishShuffle(lockInOfferedDrinks(s, 'p1', rng, 2002), 2003);
  s = withGlasses(s, [2, 4, 2]);
  s = pickShotGlass(s, 'p1', 0, rng, 2004);
  assert.equal(s.phase, 'resolve');
  assert.match(s.lastResolution?.headlineVi ?? '', /Em Femi chọn ly #/);
  assert.equal(s.seats.find((seat) => seat.isBoss)?.hand.length, 0);
  assert.equal(
    s.lastResolution?.cardsGranted.some((c) => c.seatKey === 'B-0'),
    false
  );

  // Advance -> STILL player's turn (A-0), never Femme Soule's turn
  s = advanceAfterResolve(s, rng, 2005);
  assert.equal(s.phase, 'offer');
  assert.equal(s.activeSeatKey, 'A-0');
  assert.equal(s.targetSeatKey, 'B-0');
  assert.equal(computeNextBotAction(s, rng), null);

  // Turn 2: non-KO pick with Bell of Confusion -> Femme drinks 2 remaining glasses
  s = finishShuffle(lockInOfferedDrinks(s, 'p1', rng, 2006), 2007);
  s = withGlasses(s, [0, 3, 2]);
  s = {
    ...s,
    seats: s.seats.map((seat) =>
      seat.seatKey === 'A-0'
        ? {
            ...seat,
            intoxication: Math.max(seat.intoxication, 6),
            hand: [...seat.hand, { instanceId: 'bell_solo', cardId: 'bell_of_confusion' }],
          }
        : seat
    ),
  };
  s = playDeceptionCard(s, 'p1', 'bell_solo', undefined, rng, 2008);
  s = pickShotGlass(s, 'p1', 0, rng, 2009);
  assert.equal(s.lastResolution?.targetRawAbv, 5);
  assert.equal(s.seats.find((seat) => seat.isBoss)?.hand.length, 0);

  // Advance again -> STILL A-0
  s = advanceAfterResolve(s, rng, 2010);
  assert.equal(s.activeSeatKey, 'A-0');
  assert.equal(s.targetSeatKey, 'B-0');
});

test('Bar Rules (hangover, double_proof, blind_offer, soul_tax, blood_moon) and team chaos rotation', () => {
  const rng = seqRng([0.2, 0.5, 0.8, 0.1, 0.6]);

  // 1. hangover: reroll adds +2 ABV per reroll onto a glass on lock_in
  let hang = startMatch(
    createRefluxLobby({
      matchId: 'br_hang',
      roomId: 'R1',
      host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
      mode: 'solo',
    }),
    rng
  );
  hang = { ...hang, activeBarRule: 'hangover', offeredDrinkIds: ['demon_beer', 'demon_beer', 'demon_beer'] };
  hang = rerollOfferedDrinks(hang, 'p1', rng);
  hang = { ...hang, offeredDrinkIds: ['demon_beer', 'demon_beer', 'demon_beer'] };
  hang = lockInOfferedDrinks(hang, 'p1', rng);
  const sumHangAbv = hang.glasses.reduce((acc, g) => acc + g.abv, 0);
  assert.equal(sumHangAbv, 4 * 3 + 2);

  // 2. double_proof: 7+ base ABV gains +3 ABV and awards +1 bonus coin on drink
  let dp = startMatch(
    createRefluxLobby({
      matchId: 'br_dp',
      roomId: 'R1',
      host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
      mode: 'solo',
    }),
    rng
  );
  dp = { ...dp, activeBarRule: 'double_proof', offeredDrinkIds: ['blood_tequila', 'demon_beer', 'peach_fizz'] };
  dp = finishShuffle(lockInOfferedDrinks(dp, 'p1', rng));
  const boostedGlass = dp.glasses.find((g) => g.drinkId === 'blood_tequila')!;
  assert.equal(boostedGlass.abv, 10);
  const coinsBeforeDp = dp.seats[0].coins;
  dp = pickShotGlass(dp, 'p1', boostedGlass.index, rng);
  // 10 ABV grants >=9 coin bonus (+2) + double_proof bonus (+1) = +3 coins
  assert.equal(dp.seats[0].coins, coinsBeforeDp + 3);

  // 3. blind_offer: blindOfferIndex in {0, 1, 2} on roll & reroll
  let bo = startMatch(
    createRefluxLobby({
      matchId: 'br_bo',
      roomId: 'R1',
      host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
      mode: 'solo',
    }),
    rng
  );
  bo = { ...bo, activeBarRule: 'blind_offer' };
  bo = rerollOfferedDrinks(bo, 'p1', seqRng([0.9]));
  assert.ok(bo.blindOfferIndex === 0 || bo.blindOfferIndex === 1 || bo.blindOfferIndex === 2);

  // 4. soul_tax: 0-ABV Water grants bonus Check card + coin; Solo overkill bonus is +8
  let st = makePickPhase('solo', rng);
  st = { ...st, activeBarRule: 'soul_tax' };
  st = {
    ...st,
    seats: st.seats.map((seat) => (seat.seatKey === 'A-0' ? { ...seat, hand: [], coins: 4 } : seat)),
  };
  st = withGlasses(st, [0, 30, 30]);
  st = pickShotGlass(st, 'p1', 0, rng);
  assert.ok(st.seats[0].hand.some((c) => c.cardId === 'check'));
  assert.equal(st.seats[0].coins, 9); // 4 start + 1 base + 1 soul_tax + 3 overkill
  st = advanceAfterResolve(st, rng);
  assert.equal(st.phase, 'shop');
  assert.equal(st.seats[0].coins, 9 + 6 + 8); // +6 win + 8 soul_tax overkill

  // 5. blood_moon: all glasses +2 ABV, card requirement -1
  let bm = startMatch(
    createRefluxLobby({
      matchId: 'br_bm',
      roomId: 'R1',
      host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
      mode: 'solo',
    }),
    rng
  );
  bm = { ...bm, activeBarRule: 'blood_moon', offeredDrinkIds: ['hell_water', 'demon_beer', 'blood_tequila'] };
  assert.equal(getEffectiveCardRequirement(bm, bm.seats[0], 'pukey_kiss'), 7);
  bm = lockInOfferedDrinks(bm, 'p1', rng);
  assert.equal(bm.glasses.reduce((acc, g) => acc + g.abv, 0), 2 + 6 + 9);

  // 6. 2v2 chaosRulesEnabled toggle & rotation on turnNumber % 3 === 0
  let team = createRefluxLobby({
    matchId: 'br_team',
    roomId: 'R1',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: '2v2',
  });
  team = setLobbySettings(team, { chaosRulesEnabled: true });
  assert.equal(team.chaosRulesEnabled, true);
  team = startMatch(team, rng);
  assert.notEqual(team.activeBarRule, 'straight');
  const prevRule = team.activeBarRule;
  team = {
    ...team,
    turnNumber: 3,
    phase: 'resolve',
    lastResolution: {
      headlineVi: 'ok',
      headlineEn: 'ok',
      activeSeatKey: 'A-0',
      activeName: 'Huy',
      activeDelta: 2,
      activeRawAbv: 2,
      activeKo: false,
      activeOverkill: false,
      targetSeatKey: 'B-0',
      targetName: 'Bot',
      targetDelta: 2,
      targetRawAbv: 2,
      targetKo: false,
      targetOverkill: false,
      isDraw: false,
      pukeyKissTriggered: false,
      dopingTriggered: false,
      breakthroughTriggered: false,
      glasses: [],
      cardsGranted: [],
    },
  };
  team = advanceAfterResolve(team, seqRng([0.5, 0.2]));
  assert.notEqual(team.activeBarRule, prevRule);
});

test('Seven Deadly Sins Souls, Hidden Black Bunny, Keys, and all 4 Solo Endings', () => {
  const rng = seqRng([0.1, 0.5, 0.8, 0.3]);
  let s = makePickPhase('solo', rng);
  // Enter shop at Round 1 with lots of coins
  s = {
    ...s,
    phase: 'shop',
    sinSoulOffers: ['pride', 'lust'],
    bunnyFoundThisRound: false,
    seats: s.seats.map((seat) => (seat.seatKey === 'A-0' ? { ...seat, coins: 30, hand: [] } : seat)),
  };

  // Buy pride (+4 maxIntox) and lust (grants pukey_kiss & -2 req)
  const maxBefore = s.seats[0].maxIntoxication;
  s = buySinSoul(s, 'p1', 'pride', rng);
  assert.equal(s.seats[0].maxIntoxication, maxBefore + 4);
  assert.ok(s.sinSouls.includes('pride'));

  s = buySinSoul(s, 'p1', 'lust', rng);
  assert.ok(s.sinSouls.includes('lust'));
  assert.ok(s.seats[0].hand.some((c) => c.cardId === 'pukey_kiss'));
  assert.equal(getEffectiveCardRequirement(s, s.seats[0], 'pukey_kiss'), 6);
  assert.equal(Object.keys(SIN_SOUL_CATALOG).length, 7);

  // Hidden Black Bunny: +4 coins once per round
  const coinsBeforeBunny = s.seats[0].coins;
  s = findBlackBunny(s, 'p1', rng);
  assert.equal(s.seats[0].coins, coinsBeforeBunny + 4);
  assert.ok(s.bunnyLoreNote !== null);
  const secondBunny = findBlackBunny(s, 'p1', rng);
  assert.equal(secondBunny.seats[0].coins, coinsBeforeBunny + 4);

  // Test remaining passives: envy, greed, wrath, sloth, gluttony
  let passive = makePickPhase('solo', rng);
  passive = {
    ...passive,
    sinSouls: ['envy', 'greed', 'wrath', 'sloth', 'gluttony'],
    seats: passive.seats.map((seat) =>
      seat.seatKey === 'A-0' ? { ...seat, coins: 4, intoxication: 0, maxIntoxication: 30 } : seat
    ),
  };
  assert.equal(getFreeRerollLimit(passive, passive.seats[0]), 2);
  passive = { ...passive, phase: 'offer', rerollsUsedThisTurn: 1 };
  const afterSecondFree = rerollOfferedDrinks(passive, 'p1', rng);
  assert.equal(afterSecondFree.seats[0].coins, 4); // still free!

  passive = finishShuffle(lockInOfferedDrinks(passive, 'p1', rng));
  passive = withGlasses(passive, [6, 4, 0]);
  passive = pickShotGlass(passive, 'p1', 0, rng); // sloth: 6 -> 5; greed: +2 coins; wrath: target +2
  assert.equal(passive.lastResolution?.activeDelta, 5);
  assert.equal(passive.lastResolution?.targetDelta, passive.lastResolution!.targetRawAbv + 2);
  assert.equal(passive.seats[0].coins, 4 + 1 + 2);

  // Gluttony heals -2 intox on next turn
  const intoxBeforeNext = passive.seats[0].intoxication;
  passive = advanceAfterResolve(passive, rng);
  assert.equal(passive.seats[0].intoxication, Math.max(0, intoxBeforeNext - 2));

  // Keys: Round 2 clear grants Silver Key, Round 3 clear grants Golden Key
  let keyRun = makePickPhase('solo', rng);
  keyRun = { ...keyRun, round: 2 };
  keyRun = withGlasses(keyRun, [0, 30, 30]);
  keyRun = pickShotGlass(keyRun, 'p1', 0, rng);
  keyRun = advanceAfterResolve(keyRun, rng);
  assert.ok(keyRun.keysCollected.includes('silver'));
  assert.equal(keyRun.keysCollected.includes('golden'), false);

  keyRun = { ...keyRun, round: 3, phase: 'pick' };
  keyRun = withGlasses(keyRun, [0, 40, 40]);
  keyRun = pickShotGlass(keyRun, 'p1', 0, rng);
  keyRun = advanceAfterResolve(keyRun, rng);
  assert.ok(keyRun.keysCollected.includes('silver'));
  assert.ok(keyRun.keysCollected.includes('golden'));

  // Endings: normal, overkill, true, bad
  const shopR4 = { ...keyRun, round: 4, phase: 'shop' as const };
  assert.equal(resolveSoloEnding({ ...shopR4, pukeyKissUsedCount: 0, seats: shopR4.seats.map((st) => ({ ...st, overkills: 0 })) }), 'normal');
  assert.equal(resolveSoloEnding({ ...shopR4, pukeyKissUsedCount: 0, seats: shopR4.seats.map((st) => ({ ...st, overkills: 2 })) }), 'overkill');
  assert.equal(resolveSoloEnding({ ...shopR4, pukeyKissUsedCount: 1 }), 'true');

  const claimed = claimSoloEnding({ ...shopR4, pukeyKissUsedCount: 1 }, 'p1', rng);
  assert.equal(claimed.phase, 'gameover');
  assert.equal(claimed.endingId, 'true');
  assert.equal(claimed.winnerTeam, 'A');
});

test('Spectator live prediction betting rules', () => {
  const rng = seqRng([0.3, 0.7]);
  let s = createRefluxLobby({
    matchId: 'bet_match',
    roomId: 'R1',
    host: { id: 'p1', name: 'Huy', avatarId: 'nian' },
    mode: '2v2',
  });
  s = startMatch(s, rng);

  // Active seated player cannot bet
  const seatedTry = placeSpectatorBet(s, { id: 'p1', name: 'Huy', avatarId: 'nian' }, 'A', 25, rng);
  assert.equal(Object.keys(seatedTry.spectatorBets).length, 0);

  // Spectator places bet -> auto-added to spectators list
  s = placeSpectatorBet(s, { id: 'spec1', name: 'Khán Giả 1', avatarId: 'sora' }, 'A', 25, rng);
  assert.equal(s.spectatorBets.spec1?.amount, 25);
  assert.equal(s.spectatorBets.spec1?.team, 'A');
  assert.ok(s.spectators.some((sp) => sp.id === 'spec1'));

  // Duplicate bet in same match is ignored
  const dup = placeSpectatorBet(s, { id: 'spec1', name: 'Khán Giả 1', avatarId: 'sora' }, 'B', 50, rng);
  assert.equal(dup.spectatorBets.spec1?.team, 'A');
  assert.equal(dup.spectatorBets.spec1?.amount, 25);
});

test('Persistent Tavern Profile XP carryover and all 10 Achievements', () => {
  assert.equal(xpForNextLevel(1), 35);
  const start = createDefaultRefluxProfile(1);
  // Multi-level carryover: LV1 needs 35, LV2 needs 50 -> 90 XP => LV3 with 5 XP remaining
  const xpRes = applyProfileXp(start, 90);
  assert.equal(xpRes.leveledUp, true);
  assert.equal(xpRes.profile.level, 3);
  assert.equal(xpRes.profile.xp, 5);

  // Unlock all 10 achievements with zero duplicates
  const unlocked = evaluateProfileProgress(start, {
    xpDelta: 50,
    drinksDelta: 5,
    cardsPlayedDelta: 10,
    overkillsDelta: 3,
    soloRoundCleared: 4,
    wonMode: '2v2',
    wonPukeyKiss: true,
    hitAbv99: true,
    revivedWithCandle: true,
    foundBunny: true,
    sinSoulsCount: 3,
    unlockedEnding: 'true',
  });
  assert.equal(unlocked.newlyUnlocked.length, 10);
  assert.equal(unlocked.profile.unlockedAchievements.length, ALL_REFLUX_ACHIEVEMENT_IDS.length);
  assert.ok(unlocked.profile.unlockedEndings.includes('true'));

  // Re-evaluating same update yields 0 newly unlocked duplicates
  const repeat = evaluateProfileProgress(unlocked.profile, {
    soloRoundCleared: 4,
    wonMode: '2v2',
    wonPukeyKiss: true,
    hitAbv99: true,
    revivedWithCandle: true,
    foundBunny: true,
    sinSoulsCount: 3,
    unlockedEnding: 'true',
  });
  assert.equal(repeat.newlyUnlocked.length, 0);
  assert.equal(repeat.profile.unlockedAchievements.length, 10);
});


