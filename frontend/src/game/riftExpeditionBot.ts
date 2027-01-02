import {
  canBuildPath,
  coordKey,
  effectivePorts,
  getActivePlayer,
  getDemolishableCoords,
  getValidPlacements,
  GOAL_COORDS,
  parseCoordKey,
  discardCard,
  playDemolitionCard,
  playFieldScanCard,
  playPathCard,
  playRepairCard,
  playSabotageCard,
  useOperatorSkill,
  useSecuritySkill,
  useSupervisorSkill,
} from './riftExpeditionEngine.ts';
import {
  RIFT_ACTION_META,
  type EquipmentSlot,
  type ExpeditionGameState,
  type ExpeditionPlayer,
} from './riftExpeditionTypes.ts';

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function chooseTargetGoal(player: ExpeditionPlayer, state: ExpeditionGameState): [number, number] | null {
  const isSab = player.faction === 'saboteur';
  const unrevealed = GOAL_COORDS.filter(([gx, gy]) => !state.board[coordKey(gx, gy)]?.revealed);
  if (unrevealed.length === 0) return null;

  if (isSab) {
    const knownVoid = unrevealed.find(([gx, gy]) => player.knownGoals[coordKey(gx, gy)] === 'void');
    if (knownVoid) return knownVoid;
  } else {
    const knownExit = unrevealed.find(([gx, gy]) => player.knownGoals[coordKey(gx, gy)] === 'exit');
    if (knownExit) return knownExit;
    const unknown = unrevealed.find(([gx, gy]) => !player.knownGoals[coordKey(gx, gy)]);
    if (unknown) return unknown;
  }
  return unrevealed[0];
}

function scorePlacement(
  player: ExpeditionPlayer,
  state: ExpeditionGameState,
  x: number,
  y: number,
  connected: boolean,
  rotated180: boolean,
  basePorts: ('N' | 'E' | 'S' | 'W')[],
): number {
  const oriented = effectivePorts(basePorts, rotated180);
  const targetGoal = chooseTargetGoal(player, state);
  const distToTarget = targetGoal ? manhattan(x, y, targetGoal[0], targetGoal[1]) : 8;

  if (player.faction === 'exploration') {
    if (!connected) return -100 - distToTarget;
    let score = 40 - distToTarget * 6;
    if (oriented.includes('E')) score += 12;
    if (targetGoal) {
      if (targetGoal[1] < y && oriented.includes('N')) score += 6;
      if (targetGoal[1] > y && oriented.includes('S')) score += 6;
    }
    // Avoid accidentally opening toward known void gate
    for (const [gx, gy] of GOAL_COORDS) {
      const k = coordKey(gx, gy);
      if (!state.board[k]?.revealed && player.knownGoals[k] === 'void' && manhattan(x, y, gx, gy) <= 1) {
        score -= 200;
      }
    }
    return score;
  }

  // Saboteur scoring
  const knownVoid = GOAL_COORDS.find(
    ([gx, gy]) => !state.board[coordKey(gx, gy)]?.revealed && player.knownGoals[coordKey(gx, gy)] === 'void',
  );
  if (knownVoid && connected) {
    const dVoid = manhattan(x, y, knownVoid[0], knownVoid[1]);
    if (dVoid <= 2) return 120 - dVoid * 15;
  }
  if (!connected) {
    // Great block closer to the active front (x >= 2)
    return 65 + Math.min(x, 7) * 5;
  }
  // Connected path: steer away from right side / dead-end exits
  let score = 10 - (oriented.includes('E') ? 25 : 0) + (x < 0 ? 12 : 0);
  if (x >= 6 && oriented.includes('E')) score -= 60;
  return score;
}

/**
 * Executes a single bot turn (optional 1x/match role skill + 1 card play or discard).
 */
export function runBotTurn(state: ExpeditionGameState): ExpeditionGameState {
  if (state.phase !== 'playing') return state;
  let cur = state;
  const actor = getActivePlayer(cur);
  if (actor.isHuman) return cur;

  // 1. Optional once-per-match tactical skill
  if (!actor.skillUsed && !cur.skillUsedThisTurn) {
    if (actor.publicRole === 'supervisor') {
      if (actor.equipment.permit !== 'ok') {
        cur = useSupervisorSkill(cur, actor.id);
      } else if (actor.faction === 'exploration') {
        const teammate = cur.players.find((p) => p.id !== actor.id && p.equipment.permit !== 'ok');
        if (teammate && Math.random() < 0.6) cur = useSupervisorSkill(cur, teammate.id);
      }
    } else if (actor.publicRole === 'security') {
      const needSelf = (['survey', 'tactical'] as const).find((s) => actor.equipment[s] !== 'ok');
      if (needSelf) {
        cur = useSecuritySkill(cur, actor.id, needSelf);
      } else if (actor.faction === 'exploration') {
        const target = cur.players.find(
          (p) => p.id !== actor.id && (p.equipment.survey !== 'ok' || p.equipment.tactical !== 'ok'),
        );
        if (target && Math.random() < 0.55) {
          const slot = target.equipment.tactical !== 'ok' ? 'tactical' : 'survey';
          cur = useSecuritySkill(cur, target.id, slot);
        }
      }
    } else if (actor.publicRole === 'operator') {
      const demoTargets = getDemolishableCoords(cur);
      if (demoTargets.length >= 3) {
        if (actor.faction === 'exploration') {
          const deadEnd = demoTargets.find((k) => !cur.board[k]?.connected && parseCoordKey(k)[0] >= 2);
          if (deadEnd) {
            const [dx, dy] = parseCoordKey(deadEnd);
            cur = useOperatorSkill(cur, dx, dy);
          }
        } else if (Math.random() < 0.35) {
          const front = demoTargets
            .filter((k) => cur.board[k]?.connected)
            .sort((a, b) => parseCoordKey(b)[0] - parseCoordKey(a)[0])[0];
          if (front && parseCoordKey(front)[0] >= 4) {
            const [dx, dy] = parseCoordKey(front);
            cur = useOperatorSkill(cur, dx, dy);
          }
        }
      }
    }
  }

  const me = getActivePlayer(cur);

  // 2. If broken and holding a self-repair card, fix yourself first!
  for (const slot of ['permit', 'survey', 'tactical'] as EquipmentSlot[]) {
    if (me.equipment[slot] === 'ok') continue;
    const repair = me.hand.find(
      (c) => c.category === 'action' && RIFT_ACTION_META[c.kind].kind === 'repair' && RIFT_ACTION_META[c.kind].slots?.includes(slot),
    );
    if (repair) return playRepairCard(cur, repair.uid, me.id, slot);
  }

  // 3. Field scan if any gate is unknown to me
  const scanCard = me.hand.find((c) => c.category === 'action' && c.kind === 'field_scan');
  if (scanCard) {
    const unknownGate = GOAL_COORDS.find(
      ([gx, gy]) => !cur.board[coordKey(gx, gy)]?.revealed && !me.knownGoals[coordKey(gx, gy)],
    );
    if (unknownGate && Math.random() < 0.65) {
      return playFieldScanCard(cur, scanCard.uid, unknownGate[0], unknownGate[1]).state;
    }
  }

  // 4. Demolition card
  const demoCard = me.hand.find((c) => c.category === 'action' && c.kind === 'demolition');
  if (demoCard) {
    const tiles = getDemolishableCoords(cur);
    if (me.faction === 'exploration') {
      const blocker = tiles.find((k) => !cur.board[k]?.connected && parseCoordKey(k)[0] >= 2);
      if (blocker) {
        const [dx, dy] = parseCoordKey(blocker);
        return playDemolitionCard(cur, demoCard.uid, dx, dy);
      }
    } else {
      const bridge = tiles
        .filter((k) => cur.board[k]?.connected && parseCoordKey(k)[0] >= 3)
        .sort((a, b) => parseCoordKey(b)[0] - parseCoordKey(a)[0])[0];
      if (bridge) {
        const [dx, dy] = parseCoordKey(bridge);
        return playDemolitionCard(cur, demoCard.uid, dx, dy);
      }
    }
  }

  // 5. Sabotage card (Saboteurs aggressively lock healthy builders; Explorers only rarely block suspect)
  const breakCard = me.hand.find((c) => c.category === 'action' && RIFT_ACTION_META[c.kind].kind === 'break');
  if (breakCard && breakCard.category === 'action') {
    const slot = RIFT_ACTION_META[breakCard.kind].slots?.[0];
    if (slot) {
      const candidates = cur.players.filter((p) => p.id !== me.id && p.equipment[slot] === 'ok');
      if (me.faction === 'saboteur' && candidates.length > 0) {
        const target = candidates.find((p) => canBuildPath(p)) ?? candidates[0];
        return playSabotageCard(cur, breakCard.uid, target.id);
      }
    }
  }

  // 6. Exploration AI repairs a healthy teammate (like Surveyor)
  if (me.faction === 'exploration') {
    const brokenPeer = cur.players.find(
      (p) => p.id !== me.id && (p.equipment.permit !== 'ok' || p.equipment.survey !== 'ok' || p.equipment.tactical !== 'ok'),
    );
    if (brokenPeer) {
      for (const slot of ['tactical', 'survey', 'permit'] as EquipmentSlot[]) {
        if (brokenPeer.equipment[slot] === 'ok') continue;
        const rep = me.hand.find(
          (c) => c.category === 'action' && RIFT_ACTION_META[c.kind].kind === 'repair' && RIFT_ACTION_META[c.kind].slots?.includes(slot),
        );
        if (rep && Math.random() < 0.7) {
          return playRepairCard(cur, rep.uid, brokenPeer.id, slot);
        }
      }
    }
  }

  // 7. Best path card placement (if able to build)
  if (canBuildPath(me)) {
    let best: { uid: string; x: number; y: number; rot: boolean; score: number } | null = null;
    for (const card of me.hand) {
      if (card.category !== 'path') continue;
      for (const rot of [false, true]) {
        const placements = getValidPlacements(cur, card.ports, rot);
        for (const [x, y] of placements) {
          const score = scorePlacement(me, cur, x, y, card.connected, rot, card.ports);
          if (!best || score > best.score) {
            best = { uid: card.uid, x, y, rot, score };
          }
        }
      }
    }
    if (best && (me.faction === 'saboteur' ? best.score >= -10 : best.score >= -40)) {
      return playPathCard(cur, best.uid, best.x, best.y, best.rot);
    }
  }

  // 8. Fallback: discard least useful card
  const discardTarget =
    me.faction === 'exploration'
      ? me.hand.find((c) => c.category === 'path' && !c.connected) ?? me.hand[0]
      : me.hand.find((c) => c.category === 'action' && RIFT_ACTION_META[c.kind].kind === 'repair') ?? me.hand[0];
  return discardCard(cur, discardTarget.uid);
}
