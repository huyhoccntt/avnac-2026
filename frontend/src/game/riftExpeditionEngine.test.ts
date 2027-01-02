import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildActionDeck,
  buildPathDeck,
  canBuildPath,
  computeConnectedCoords,
  coordKey,
  createExpeditionGame,
  discardCard,
  getFactionPool,
  getInitialHandSize,
  getPublicRolePool,
  getValidPlacements,
  GOAL_COORDS,
  playDemolitionCard,
  playFieldScanCard,
  playPathCard,
  playRepairCard,
  playSabotageCard,
  rotatePorts180,
  useOperatorSkill,
  useSecuritySkill,
  useSupervisorSkill,
} from './riftExpeditionEngine.ts';
import { RIFT_ACTION_META, type ExpeditionCard, type ExpeditionGameState } from './riftExpeditionTypes.ts';

test('canonical deck counts match Saboteur + RIFT Expedition CSV exactly', () => {
  const paths = buildPathDeck();
  assert.equal(paths.length, 40);
  assert.equal(paths.filter((c) => c.category === 'path' && c.connected).length, 31);
  assert.equal(paths.filter((c) => c.category === 'path' && !c.connected).length, 9);

  const actions = buildActionDeck();
  assert.equal(actions.length, 27);
  const byKind = (k: 'break' | 'repair' | 'demolition' | 'scan') =>
    actions.filter((c) => c.category === 'action' && RIFT_ACTION_META[c.kind].kind === k).length;
  assert.equal(byKind('break'), 9);
  assert.equal(byKind('repair'), 9);
  assert.equal(byKind('demolition'), 3);
  assert.equal(byKind('scan'), 6);
});

test('faction pools, hand sizes, and public role pools scale cleanly from 3 to 10 players', () => {
  for (let n = 3; n <= 10; n++) {
    const factions = getFactionPool(n);
    assert.equal(factions.length, n + 1);
    const roles = getPublicRolePool(n);
    assert.equal(roles.length, n);
    const handSize = getInitialHandSize(n);
    assert.ok(handSize >= 4 && handSize <= 6);
  }
  assert.equal(getPublicRolePool(8).filter((r) => r === 'intern').length, 4);
  assert.equal(getInitialHandSize(3), 6);
  assert.equal(getInitialHandSize(6), 5);
  assert.equal(getInitialHandSize(9), 4);
});

test('rotation 180 and BFS connectivity enforce open ports and block dead-end traversal', () => {
  assert.deepEqual(rotatePorts180(['N', 'E']), ['S', 'W']);
  assert.deepEqual(rotatePorts180(['N', 'E', 'W']), ['S', 'W', 'E']);

  let state = createExpeditionGame({ playerCount: 4, mode: 'hotseat' });
  // Ensure active player can build and has P01 (EW) + D04 (blocked EW) + P01 (EW)
  const p0 = state.players[0];
  p0.equipment = { permit: 'ok', survey: 'ok', tactical: 'ok' };
  const c1: ExpeditionCard = { uid: 't_p01_a', category: 'path', templateId: 'P01', ports: ['E', 'W'], connected: true };
  const cDead: ExpeditionCard = { uid: 't_d04', category: 'path', templateId: 'D04', ports: ['E', 'W'], connected: false };
  state = { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, hand: [c1, cDead] } : p)) };

  const validForP01 = getValidPlacements(state, c1.ports, false).map(([x, y]) => coordKey(x, y));
  assert.ok(validForP01.includes('1,0'));
  assert.ok(validForP01.includes('-1,0'));

  state = playPathCard(state, c1.uid, 1, 0, false);
  const connected = computeConnectedCoords(state.board);
  assert.ok(connected.has('0,0'));
  assert.ok(connected.has('1,0'));

  // Force next turn to place D04 at (2,0) -> (2,0) itself is reachable, but cannot anchor (3,0)
  state = {
    ...state,
    activePlayerIndex: 0,
    players: state.players.map((p, i) =>
      i === 0 ? { ...p, equipment: { permit: 'ok', survey: 'ok', tactical: 'ok' }, hand: [cDead] } : p,
    ),
  };
  state = playPathCard(state, cDead.uid, 2, 0, false);
  const connectedAfterBlock = computeConnectedCoords(state.board);
  assert.equal(connectedAfterBlock.has('2,0'), false);
  assert.equal(getValidPlacements({ ...state, activePlayerIndex: 0 }, ['E', 'W'], false).some(([x, y]) => x === 3 && y === 0), false);
});

test('surveyor starts with 1 known goal and missing tactical device until repaired', () => {
  const state = createExpeditionGame({ playerCount: 5, humanSeatRole: 'surveyor', mode: 'hotseat' });
  const surveyor = state.players[0];
  assert.equal(surveyor.publicRole, 'surveyor');
  assert.equal(surveyor.equipment.tactical, 'missing');
  assert.equal(canBuildPath(surveyor), false);
  assert.equal(Object.keys(surveyor.knownGoals).length, 1);

  // Repair card unlocks Surveyor to build
  const repairCard: ExpeditionCard = { uid: 'rep_t', category: 'action', kind: 'repair_tactical' };
  const s2 = playRepairCard(
    { ...state, players: state.players.map((p, i) => (i === 0 ? { ...p, hand: [repairCard] } : p)) },
    repairCard.uid,
    surveyor.id,
    'tactical',
  );
  assert.equal(canBuildPath(s2.players[0]), true);
});

test('once-per-match skills work for supervisor (self-restore), security, and operator', () => {
  // Supervisor self-restores permit once
  let s = createExpeditionGame({ playerCount: 5, humanSeatRole: 'supervisor', mode: 'hotseat' });
  s = {
    ...s,
    players: s.players.map((p, i) => (i === 0 ? { ...p, equipment: { ...p.equipment, permit: 'broken' } } : p)),
  };
  assert.equal(canBuildPath(s.players[0]), false);
  s = useSupervisorSkill(s, s.players[0].id);
  assert.equal(s.players[0].equipment.permit, 'ok');
  assert.equal(s.players[0].skillUsed, true);
  assert.equal(canBuildPath(s.players[0]), true);

  // Security restores tactical on Surveyor
  let sec = createExpeditionGame({ playerCount: 5, humanSeatRole: 'security', mode: 'hotseat' });
  const surv = sec.players.find((p) => p.publicRole === 'surveyor')!;
  assert.equal(surv.equipment.tactical, 'missing');
  sec = useSecuritySkill(sec, surv.id, 'tactical');
  assert.equal(sec.players.find((p) => p.id === surv.id)?.equipment.tactical, 'ok');
  assert.equal(sec.players[0].skillUsed, true);

  // Operator demolishes placed path tile
  let op = createExpeditionGame({ playerCount: 5, humanSeatRole: 'operator', mode: 'hotseat' });
  op = {
    ...op,
    board: {
      ...op.board,
      '1,0': { x: 1, y: 0, kind: 'path', templateId: 'P01', ports: ['E', 'W'], connected: true, rotated180: false },
    },
  };
  op = useOperatorSkill(op, 1, 0);
  assert.equal(op.board['1,0'], undefined);
  assert.equal(op.players[0].skillUsed, true);
});

test('all 3 win conditions and non-ending sealed gate trigger properly', () => {
  const buildBridgeTo = (variantAtCenter: 'exit' | 'void' | 'sealed'): ExpeditionGameState => {
    let s = createExpeditionGame({ playerCount: 4, mode: 'hotseat' });
    const board = { ...s.board };
    for (let x = 1; x <= 6; x++) {
      board[coordKey(x, 0)] = {
        x, y: 0, kind: 'path', templateId: 'P01', ports: ['E', 'W'], connected: true, rotated180: false,
      };
    }
    board[coordKey(8, 0)] = {
      x: 8, y: 0, kind: 'goal',
      templateId: variantAtCenter === 'exit' ? 'G01' : variantAtCenter === 'void' ? 'G02' : 'G03',
      ports: ['W'], connected: true, rotated180: false, goalVariant: variantAtCenter, revealed: false,
    };
    const p01: ExpeditionCard = { uid: 'final_bridge', category: 'path', templateId: 'P01', ports: ['E', 'W'], connected: true };
    s = {
      ...s,
      board,
      players: s.players.map((p, i) =>
        i === 0 ? { ...p, equipment: { permit: 'ok', survey: 'ok', tactical: 'ok' }, hand: [p01] } : p,
      ),
    };
    return playPathCard(s, p01.uid, 7, 0, false);
  };

  const exitState = buildBridgeTo('exit');
  assert.equal(exitState.phase, 'ended');
  assert.equal(exitState.winner, 'exploration');
  assert.equal(exitState.winReason, 'exit_reached');

  const voidState = buildBridgeTo('void');
  assert.equal(voidState.phase, 'ended');
  assert.equal(voidState.winner, 'saboteur');
  assert.equal(voidState.winReason, 'void_breached');

  const sealedState = buildBridgeTo('sealed');
  assert.equal(sealedState.phase, 'playing');
  assert.equal(sealedState.board[coordKey(8, 0)]?.revealed, true);

  // Saboteur win by stranded no cards (2nd missed draw)
  let stranded = createExpeditionGame({ playerCount: 3, mode: 'hotseat' });
  const d1: ExpeditionCard = { uid: 'disc_1', category: 'action', kind: 'field_scan' };
  const d2: ExpeditionCard = { uid: 'disc_2', category: 'action', kind: 'field_scan' };
  stranded = {
    ...stranded,
    drawDeck: [],
    activePlayerIndex: 0,
    players: stranded.players.map((p, i) => (i === 0 ? { ...p, hand: [d1, d2], missedDraws: 0 } : p)),
  };
  stranded = discardCard(stranded, d1.uid);
  assert.equal(stranded.phase, 'playing');
  assert.equal(stranded.players[0].missedDraws, 1);
  stranded = { ...stranded, activePlayerIndex: 0 };
  stranded = discardCard(stranded, d2.uid);
  assert.equal(stranded.phase, 'ended');
  assert.equal(stranded.winner, 'saboteur');
  assert.equal(stranded.winReason, 'stranded_no_cards');
});

test('sabotage, field scan, and demolition cards behave as expected', () => {
  let s = createExpeditionGame({ playerCount: 4, mode: 'hotseat' });
  const breakCard: ExpeditionCard = { uid: 'brk_1', category: 'action', kind: 'permit_suspended' };
  const scanCard: ExpeditionCard = { uid: 'scn_1', category: 'action', kind: 'field_scan' };
  const demoCard: ExpeditionCard = { uid: 'dem_1', category: 'action', kind: 'demolition' };
  s = {
    ...s,
    board: {
      ...s.board,
      '1,0': { x: 1, y: 0, kind: 'path', templateId: 'P01', ports: ['E', 'W'], connected: true, rotated180: false },
    },
    players: s.players.map((p, i) => (i === 0 ? { ...p, hand: [breakCard, scanCard, demoCard] } : p)),
  };
  s = playSabotageCard(s, breakCard.uid, s.players[1].id);
  assert.equal(s.players[1].equipment.permit, 'broken');

  s = { ...s, activePlayerIndex: 0 };
  const [gx, gy] = GOAL_COORDS[0];
  const scanRes = playFieldScanCard(s, scanCard.uid, gx, gy);
  assert.ok(scanRes.revealedVariant);
  assert.equal(scanRes.state.players[0].knownGoals[coordKey(gx, gy)], scanRes.revealedVariant);

  s = { ...scanRes.state, activePlayerIndex: 0 };
  s = playDemolitionCard(s, demoCard.uid, 1, 0);
  assert.equal(s.board['1,0'], undefined);
});
