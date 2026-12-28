import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorldTransformString,
  clampCameraState,
  computeFitCamera,
  computeTargetFollowCamera,
  createInitialCamera,
  getPresetAngles,
  MAX_ZOOM,
  MIN_ZOOM,
  screenToWorld,
  stepCameraToward,
} from './cameraMath';
import {
  buildHighlighterSvgPath,
  buildPressureRibbon,
  buildRibbonSvgPath,
  computeEffectivePressure,
  hitTestStroke,
  smoothStrokePoint,
} from './stylusEngine';
import { computeFollowTarget, stepChibiMotion } from './chibiPhysics';
import {
  advanceServerActorMotion,
  createServerActorMotionState,
  processClientMoveAction,
  stepRemoteActionPlayback,
} from './serverMoveProcessor';
import { WorldSpatialStore } from './worldSpatialStore';
import { removeSolidBackgroundFromImageData } from './spriteCutout';
import { parseBoardDocument, serializeBoardDocument } from './boardSerializer';
import { VpsDatabase } from '../../server/vpsDatabase';
import {
  cycleNextIdleVariant,
  getIdleMeta,
  getIdleVariantsForCharacter,
  hashUserSeed,
  IDLE_VARIANTS,
  pickAutonomousIdleVariant,
  pickWeightedAmbientIdle,
} from './chibiIdleMachine';
import {
  advanceFemmeSoulDrunkState,
  applyDrunkWalkWobble,
  createInitialFemmeSoulState,
  FEMME_SOUL_DRUNK_THRESHOLD_S,
  FEMME_SOUL_SIP_THRESHOLD_S,
  FEMME_SOUL_TIPSY_THRESHOLD_S,
  FEMME_SOUL_WANDER_INTERVAL_S,
  pickDrunkWanderTarget,
} from './characterBehavior';
import { BOARD_TEXT_FONTS, FONT_CATEGORY_META, resolveBoardTextFont } from '../data/boardFonts';
import {
  buildLinearGradient,
  extractPrimaryHex,
  gradientAngleToSvgCoords,
  isGradientColor,
  parseLinearGradient,
} from './colorStyles';
import { CHIBI_ROSTER, getCharacterSpriteForIdle, getChibiById, REACTION_OPTIONS, shouldFlipSprite } from '../data/chibiRoster';
import {
  DID_YOU_KNOW_FACTS,
  MOTIVATION_PSYCHOLOGY_QUOTES,
  pickRandomQuoteIndex,
} from '../data/studyQuotes';
import {
  canUserDeleteElement,
  canUserManageImageLayer,
  canUserMoveStroke,
  filterDeletableByAuthor,
} from './boardPermissions';
import {
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ShapeItem,
  type StrokePoint,
  type WorldObstacle,
} from '../types/board';
import {
  computeBoundaryGlitchIntensity,
  computeDepthZIndex,
  findNearestWalkablePoint,
  INFO_CENTER_OBSTACLES,
  isCoordinateWalkable,
  isPointInsideObstacle,
  resolveCharacterDisplayName,
  resolveChibiCollision,
  worldToTileCoord,
} from './worldCollision';
import {
  buildWorldPositionsPacket,
  encodePositionPacket,
  stepRemoteActorInterpolation,
  validateServerPositionPacket,
} from './mmorpgNet';
import {
  clampRectToWorld,
  computeAuthorDrawingZones,
  computeBarrierProtectedZones,
  computeLayerZIndex,
  extractAuthorBoardSlice,
  findBlockingAuthorZone,
  mergeAuthorBoardSlice,
  resolveCharacterLayerOffset,
  resolveObjectZIndex,
  resolveRoomRole,
} from './boardSyncLogic';

test('cameraMath: flat screenToWorld is exact inverse of pan and zoom', () => {
  const cam = { ...createInitialCamera(), x: 2000, y: 1200, zoom: 2, pitch: 0, yaw: 0 };
  const center = screenToWorld(720, 450, 1440, 900, cam);
  assert.equal(center.x, 2000);
  assert.equal(center.y, 1200);

  const offset = screenToWorld(920, 550, 1440, 900, cam);
  assert.equal(offset.x, 2100);
  assert.equal(offset.y, 1250);
});

test('cameraMath: isometric screenToWorld projects center cleanly and stays within bounds', () => {
  const iso = getPresetAngles('isometric');
  const cam = { ...createInitialCamera(), pitch: iso.pitch, yaw: iso.yaw, zoom: 1 };
  const center = screenToWorld(720, 450, 1440, 900, cam);
  assert.ok(Math.abs(center.x - cam.x) < 0.01);
  assert.ok(Math.abs(center.y - cam.y) < 0.01);

  const stepped = stepCameraToward(createInitialCamera(), { pitch: 40, yaw: -16 }, 0.05);
  assert.ok(stepped.pitch > 0 && stepped.pitch <= 40);
  assert.ok(stepped.yaw < 0 && stepped.yaw >= -16);
});

test('cameraMath: computeFitCamera frames content bounds cleanly', () => {
  const fit = computeFitCamera(
    [],
    [
      {
        id: 't1',
        authorId: 'u1',
        x: 1000,
        y: 800,
        width: 400,
        text: 'Hello',
        fontSize: 24,
        fontFamily: 'display',
        fontWeight: 'bold',
        fontStyle: 'normal',
        align: 'left',
        color: '#111827',
        background: 'none',
      },
    ],
    [],
    [],
    1440,
    900
  );
  assert.ok(Math.abs(fit.x - 1200) < 1);
  assert.ok(fit.zoom >= 0.35 && fit.zoom <= 1.45);
});

test('stylusEngine: hardware stylus pressure responds monotonically and respects stylusModeEnabled toggle', () => {
  const light = computeEffectivePressure(0.15, 'pen', null, 100, 100, 10);
  const heavy = computeEffectivePressure(0.95, 'pen', null, 100, 100, 20);
  assert.ok(heavy > light, 'Heavy stylus pressure must exceed light pressure');

  const uniformWhenOff = computeEffectivePressure(0.95, 'pen', null, 100, 100, 20, {
    pressureSensitivity: 1,
    smoothing: 0.45,
    simulatePressureForMouse: true,
    stylusModeEnabled: false,
  });
  assert.equal(uniformWhenOff, 0.55);

  const p0 = smoothStrokePoint(null, 10, 10, 0.4, 0, 0.45);
  const p1 = smoothStrokePoint(p0, 30, 14, 0.7, 16, 0.45);
  const p2 = smoothStrokePoint(p1, 55, 20, 0.9, 32, 0.45);
  const points: StrokePoint[] = [p0, p1, p2];

  const ribbon = buildPressureRibbon(points, 6);
  assert.equal(ribbon.length, points.length * 2);
  const svgRibbonPath = buildRibbonSvgPath(points, 6);
  assert.ok(svgRibbonPath.startsWith('M '), 'Vector ribbon SVG path must start with moveto');
  assert.ok(svgRibbonPath.includes('Q ') && svgRibbonPath.endsWith('Z'), 'Vector ribbon SVG path must be closed quadratic path');
  const dotSvgPath = buildRibbonSvgPath([p0], 6);
  assert.ok(dotSvgPath.startsWith('M ') && dotSvgPath.endsWith('Z'), 'Single-point dot must render closed smooth SVG path');
  const hiSvgPath = buildHighlighterSvgPath(points);
  assert.ok(hiSvgPath.startsWith('M ') && hiSvgPath.includes('Q '), 'Highlighter SVG path must produce smooth quadratic curve');
  assert.equal(hitTestStroke(points, p1.x, p1.y, 12), true);
  assert.equal(hitTestStroke(points, 999, 999, 12), false);
});

test('chibiPhysics: manual WASD moves and flips facing; follow-teacher slots do not overlap', () => {
  const start = { x: 2200, y: 1400, facing: 'right' as const, isMoving: false };
  const moved = stepChibiMotion(
    start,
    { up: false, down: false, left: true, right: false },
    null,
    0.05
  );
  assert.ok(moved.next.x < start.x);
  assert.equal(moved.next.facing, 'left');
  assert.equal(moved.next.isMoving, true);

  const slot0 = computeFollowTarget(2200, 1400, 'right', 0, 3);
  const slot1 = computeFollowTarget(2200, 1400, 'right', 1, 3);
  const slot2 = computeFollowTarget(2200, 1400, 'right', 2, 3);
  assert.ok(Math.hypot(slot0.x - slot1.x, slot0.y - slot1.y) > 30);
  assert.ok(Math.hypot(slot1.x - slot2.x, slot1.y - slot2.y) > 30);
});

test('boardSerializer: round-trips lesson document with multiple geometric shapes and line/arrow connectors', () => {
  const shapes: ShapeItem[] = [
    { id: 's1', authorId: 'u1', kind: 'circle', x: 100, y: 100, width: 120, height: 120, color: '#2563EB' },
    { id: 's2', authorId: 'u1', kind: 'triangle', x: 260, y: 100, width: 120, height: 110, color: '#111827' },
    { id: 's3', authorId: 'u2', kind: 'star', x: 420, y: 100, width: 100, height: 100, color: '#EAB308' },
    { id: 's4', authorId: 'u1', kind: 'line', x: 100, y: 300, width: 180, height: 0, color: '#111827' },
    { id: 's5', authorId: 'u2', kind: 'arrow', x: 100, y: 340, width: 180, height: 20, color: '#2563EB' },
  ];
  const doc = serializeBoardDocument({
    title: 'Giải tích chương 2',
    strokes: [],
    texts: [],
    images: [],
    shapes,
  });
  const parsed = parseBoardDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(parsed.title, 'Giải tích chương 2');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.shapes.length, 5);
  assert.equal(parsed.shapes[3].kind, 'line');
  assert.throws(() => parseBoardDocument(null));
});

test('boardPermissions: only element author can delete their own elements', () => {
  assert.equal(canUserDeleteElement('user-a', 'user-a'), true);
  assert.equal(canUserDeleteElement('user-b', 'user-a'), false);
  assert.equal(canUserDeleteElement(undefined, 'user-a'), true);

  const items = [
    { id: '1', authorId: 'user-a' },
    { id: '2', authorId: 'user-b' },
    { id: '3', authorId: 'user-a' },
  ];
  const remainingAfterUserAClear = filterDeletableByAuthor(items, 'user-a');
  assert.deepEqual(remainingAfterUserAClear, [{ id: '2', authorId: 'user-b' }]);
});

test('chibiIdleMachine: cycles through all 10 anime idle variants without repeating consecutively', () => {
  assert.equal(IDLE_VARIANTS.length, 10);
  let cur = IDLE_VARIANTS[0].id;
  const seen = new Set([cur]);
  for (let i = 0; i < IDLE_VARIANTS.length; i++) {
    cur = cycleNextIdleVariant(cur);
    seen.add(cur);
  }
  assert.equal(seen.size, 10);

  const seed = hashUserSeed('nian-dorm-1');
  const signaturePool = ['handsOnHips', 'scratchHead', 'stretchYawn', 'smugNod'] as const;
  let auto = IDLE_VARIANTS[0].id;
  for (let step = 1; step <= 12; step++) {
    const next = pickAutonomousIdleVariant(auto, step, seed, [...signaturePool]);
    assert.notEqual(next, auto, 'Autonomous idle transition should pick a different variant');
    assert.ok(getIdleMeta(next).cssClass.startsWith('animate-anime-'));
    auto = next;
  }
});

test('chibiIdleMachine: weighted ambient idle respects 50% sway / 30% scratch / 20% hips', () => {
  assert.equal(pickWeightedAmbientIdle(0.0), 'calmBreathe');
  assert.equal(pickWeightedAmbientIdle(0.49), 'calmBreathe');
  assert.equal(pickWeightedAmbientIdle(0.5), 'scratchHead');
  assert.equal(pickWeightedAmbientIdle(0.79), 'scratchHead');
  assert.equal(pickWeightedAmbientIdle(0.8), 'handsOnHips');
  assert.equal(pickWeightedAmbientIdle(0.99), 'handsOnHips');
});

test('chibiRoster: main characters have walking legRig, reactions link to valid animations, facing flips cleanly', () => {
  for (const c of CHIBI_ROSTER) {
    assert.equal(c.defaultFacing, 'left');
    assert.equal(shouldFlipSprite('left', c.defaultFacing), false);
    assert.equal(shouldFlipSprite('right', c.defaultFacing), true);
    if (c.group === 'Nhân vật chính') {
      assert.ok(
        c.legRig || (c.walkSprites && c.walkSprites.length >= 2),
        `Main character ${c.name} must define legRig or multi-frame walkSprites for walking animation`
      );
    } else {
      assert.equal(c.legRig, undefined);
    }
  }

  assert.equal(REACTION_OPTIONS.length, 5);
  assert.equal(
    REACTION_OPTIONS.some((r) => r.id === 'clap'),
    false,
    'Clap reaction must be removed'
  );
  const validIds = new Set(IDLE_VARIANTS.map((v) => v.id));
  for (const rx of REACTION_OPTIONS) {
    assert.ok(validIds.has(rx.linkedIdle), `Reaction ${rx.id} linkedIdle must exist`);
    assert.ok(rx.animationClass.startsWith('animate-reaction-'));
  }
});

test('studyQuotes: default Emoji fact matches requested copy and quote shuffler never repeats current index', () => {
  assert.equal(
    DID_YOU_KNOW_FACTS[0],
    'Bạn có biết: 90% người học trực tuyến thích dùng Emoji hơn là bật mic.'
  );
  assert.ok(MOTIVATION_PSYCHOLOGY_QUOTES.length >= 8);
  for (let i = 0; i < MOTIVATION_PSYCHOLOGY_QUOTES.length; i++) {
    const next = pickRandomQuoteIndex(i, i);
    assert.notEqual(next, i);
  }
});

test('worldCollision: Info Center and future objects act as solid colliders with smooth sliding', () => {
  const infoObs = INFO_CENTER_OBSTACLES[0];
  // Character standing directly below Info Center trying to walk straight up into it
  const startX = WORLD_CENTER_X;
  const startY = infoObs.y + infoObs.height + 32; // Just outside bottom edge (radius = 28)

  const blocked = stepChibiMotion(
    { x: startX, y: startY, facing: 'right', isMoving: false },
    { up: true, down: false, left: false, right: false },
    null,
    0.08
  );
  assert.equal(
    isPointInsideObstacle(blocked.next.x, blocked.next.y, infoObs),
    false,
    'Character must never walk inside Info Center boards'
  );

  // Diagonal walk into Info Center should slide cleanly along X without penetrating Y
  const diag = resolveChibiCollision(startX, infoObs.y + infoObs.height + 29, startX + 20, infoObs.y + infoObs.height + 10);
  assert.equal(diag.collided, true);
  assert.ok(diag.x > startX, 'Should slide smoothly horizontally along obstacle wall');
  assert.equal(isPointInsideObstacle(diag.x, diag.y, infoObs), false);

  // Future obstacle added dynamically also blocks movement & snaps walk target outside
  const futureKiosk: WorldObstacle = { id: 'future-kiosk', x: 1000, y: 1000, width: 200, height: 150 };
  const safeTarget = findNearestWalkablePoint(1100, 1075, [futureKiosk]);
  assert.equal(isPointInsideObstacle(safeTarget.x, safeTarget.y, futureKiosk), false);
});

test('worldCollision: character display name supports custom edit and falls back to character default', () => {
  assert.equal(resolveCharacterDisplayName('Minh Khôi', 'Nian'), 'Minh Khôi');
  assert.equal(resolveCharacterDisplayName('  ', 'Dusk'), 'Dusk');
  assert.equal(resolveCharacterDisplayName('', 'Đậu Nian'), 'Đậu Nian');
  assert.equal(resolveCharacterDisplayName(undefined, 'Bé Đậu Dusk'), 'Bé Đậu Dusk');
});

test('worldBounds & glitchFog: enforces 5000x5000 world, bounded zoom, and glitch intensity near edges', () => {
  assert.equal(WORLD_WIDTH, 5000);
  assert.equal(WORLD_HEIGHT, 5000);
  assert.equal(MIN_ZOOM, 0.45);
  assert.equal(MAX_ZOOM, 2.2);

  const clampedOut = clampCameraState({
    x: -500,
    y: 9999,
    zoom: 0.1,
    pitch: 0,
    yaw: 0,
    preset: 'flat',
  });
  assert.ok(clampedOut.x >= 140 && clampedOut.y <= 5000 - 140);
  assert.equal(clampedOut.zoom, MIN_ZOOM);

  assert.equal(computeBoundaryGlitchIntensity(WORLD_CENTER_X, WORLD_CENTER_Y), 0);
  assert.ok(computeBoundaryGlitchIntensity(80, WORLD_CENTER_Y) > 0.5);
  assert.equal(computeBoundaryGlitchIntensity(0, 0), 1);
});

test('boardFonts: prioritizes website typography fonts (HarmonyOS Sans, Novecento Sans, Iosevka) first', () => {
  assert.equal(BOARD_TEXT_FONTS[0].id, 'harmony');
  assert.equal(BOARD_TEXT_FONTS[1].id, 'novecento');
  assert.equal(BOARD_TEXT_FONTS[2].id, 'iosevka');
  assert.equal(BOARD_TEXT_FONTS[0].isWebStyle, true);
  assert.equal(BOARD_TEXT_FONTS[1].isWebStyle, true);
  assert.equal(BOARD_TEXT_FONTS[2].isWebStyle, true);
  assert.equal(resolveBoardTextFont('display').id, 'harmony');
  assert.equal(resolveBoardTextFont('mono').id, 'iosevka');
});

test('characterBehavior: Femme Soule drinks when idle, gets tipsy then drunk, and staggers wobblily', () => {
  assert.equal(CHIBI_ROSTER.length, 15);
  assert.equal(getChibiById('mochi').name, 'Mochi');
  assert.equal(getChibiById('sora').name, 'Sora');
  assert.equal(getChibiById('yuzu').name, 'Yuzu');
  assert.equal(getChibiById('kuro').name, 'Kuro');
  assert.equal(getChibiById('pudding').name, 'Pudding');
  const femme = getChibiById('femme_soul');
  assert.equal(femme.name, 'Femme Soule');
  assert.equal(femme.group, 'Nhân vật chính');
  assert.ok(femme.legRig, 'Femme Soule must define legRig');

  const nian = getChibiById('nian');
  assert.ok(nian.image.includes('nian_default_relaxed'), 'Nian default pose must have arms relaxed down');

  assert.ok(femme.image.includes('femme_soule_toast_default'), 'Femme Soule default pose must be wine toast');

  const min = getChibiById('min');
  assert.equal(min.name, 'Min');
  assert.equal(min.group, 'Nhân vật chính');
  assert.equal(min.isNew, true, 'Min must be tagged as a newly added character');
  assert.ok(!nian.isNew, 'Original characters must not carry the Mới badge');
  assert.ok(min.legRig, 'Min must define calibrated legRig matching Nian and Dusk');
  assert.ok(min.image.includes('min_2d_hips_flat'), 'Min default & avatar must use winking hands-on-hips 2D sprite');
  assert.equal(getCharacterSpriteForIdle(min, 'waveHello', false), min.poseSprites?.waveHello);
  const minIdles = getIdleVariantsForCharacter('min').map((v) => v.id);
  assert.ok(minIdles.includes('waveHello'));
  assert.ok(minIdles.includes('joyHop'));
  assert.ok(minIdles.includes('sadPout'));

  const miniDusk = getChibiById('mini_dusk_bean');
  assert.ok(miniDusk.image.includes('mini_dusk_bean_matched'), 'Bé Đậu Dusk must match Đậu Dusk palette');

  const usagi = getChibiById('usagi');
  assert.equal(usagi.name, 'Usagi');
  assert.equal(usagi.group, 'Sinh vật nhỏ');
  assert.equal(usagi.isNew, true, 'Usagi must be tagged as a newly added character');
  assert.ok(usagi.walkSprites && usagi.walkSprites.length >= 1, 'Usagi must define alternating walk step sprite');
  assert.equal(usagi.walkAlternateMirror, true, 'Usagi must alternate left/right footsteps while walking');
  assert.ok((usagi.walkFrameIntervalMs ?? 0) > 0, 'Usagi must define footstep alternation interval');
  assert.equal(getCharacterSpriteForIdle(usagi, 'calmBreathe', true, 0, 0), usagi.walkSprites[0]);
  assert.notEqual(usagi.poseSprites?.handsOnHips, usagi.poseSprites?.usagiYaha, 'Usagi hips pose must differ from Yaha cheer');
  assert.notEqual(usagi.poseSprites?.shyFidget, usagi.poseSprites?.scratchHead, 'Usagi shy pose must differ from confused scratch');
  const usagiIdles = getIdleVariantsForCharacter('usagi').map((v) => v.id);
  assert.ok(usagiIdles.includes('usagiYaha'));
  assert.ok(usagiIdles.includes('usagiSquish'));

  const smallCreatures = CHIBI_ROSTER.filter((c) => c.group === 'Sinh vật nhỏ');
  assert.equal(smallCreatures.length, 6);

  const femmeIdles = getIdleVariantsForCharacter('femme_soul').map((v) => v.id);
  assert.ok(femmeIdles.includes('sipDrink'));
  assert.ok(femmeIdles.includes('tipsySway'));
  assert.ok(femmeIdles.includes('drunkStagger'));
  assert.ok(femmeIdles.includes('skullCoin'));

  // Simulate standing still over time: sober -> sipDrink -> tipsySway -> drunkStagger -> auto wander
  let state = createInitialFemmeSoulState();
  for (let i = 0; i < Math.ceil(FEMME_SOUL_SIP_THRESHOLD_S / 0.25); i++) {
    state = advanceFemmeSoulDrunkState(state, 0.25, {
      isMovingManually: false,
      isAutoWandering: false,
      manualPoseLocked: false,
    }).next;
  }
  assert.equal(state.drunkLevel, 1);
  assert.equal(state.recommendedIdle, 'sipDrink');

  for (let i = 0; i < Math.ceil((FEMME_SOUL_TIPSY_THRESHOLD_S - FEMME_SOUL_SIP_THRESHOLD_S) / 0.25); i++) {
    state = advanceFemmeSoulDrunkState(state, 0.25, {
      isMovingManually: false,
      isAutoWandering: false,
      manualPoseLocked: false,
    }).next;
  }
  assert.equal(state.drunkLevel, 2);
  assert.equal(state.recommendedIdle, 'tipsySway');

  for (let i = 0; i < Math.ceil((FEMME_SOUL_DRUNK_THRESHOLD_S - FEMME_SOUL_TIPSY_THRESHOLD_S) / 0.25); i++) {
    state = advanceFemmeSoulDrunkState(state, 0.25, {
      isMovingManually: false,
      isAutoWandering: false,
      manualPoseLocked: false,
    }).next;
  }
  assert.equal(state.drunkLevel, 3);
  assert.equal(state.isDrunk, true);
  assert.equal(state.recommendedIdle, 'drunkStagger');

  let triggeredWander = false;
  for (let i = 0; i < Math.ceil(FEMME_SOUL_WANDER_INTERVAL_S / 0.25) + 1; i++) {
    const res = advanceFemmeSoulDrunkState(state, 0.25, {
      isMovingManually: false,
      isAutoWandering: false,
      manualPoseLocked: false,
    });
    state = res.next;
    if (res.shouldStartWander) triggeredWander = true;
  }
  assert.equal(triggeredWander, true, 'Drunk Femme Soul must periodically start staggering wander');

  // Drunk walk applies perpendicular sinusoidal wobble; sober walk stays straight
  const straight = applyDrunkWalkWobble(10, 0, 0.3, 0);
  assert.equal(straight.vx, 10);
  assert.equal(straight.vy, 0);

  const wobbled = applyDrunkWalkWobble(10, 0, 0.3, 3);
  assert.ok(Math.abs(wobbled.vy) > 1.5, 'Drunk walk must weave laterally');

  // Drunk walking uses drunk sprite and stays outside Info Center obstacles
  assert.equal(
    getCharacterSpriteForIdle(femme, 'drunkStagger', true, 3),
    femme.poseSprites?.drunkStagger
  );
  const wanderTarget = pickDrunkWanderTarget(WORLD_CENTER_X, WORLD_CENTER_Y + 60, 1, INFO_CENTER_OBSTACLES);
  assert.equal(isPointInsideObstacle(wanderTarget.x, wanderTarget.y, INFO_CENTER_OBSTACLES[0]), false);
});

test('2.5D map walkability & Y-sorting: solid plinths block, central corridor & back lane allow walking with depth occlusion', () => {
  const mainBoard = INFO_CENTER_OBSTACLES[0];
  const tipsKiosk = INFO_CENTER_OBSTACLES[1];
  const mainFootY = mainBoard.footY ?? mainBoard.y + mainBoard.height;

  // Inside Main Info Center plinth -> BLOCKED
  assert.equal(isCoordinateWalkable(mainBoard.x + 120, mainBoard.y + 40), false);
  // Inside Today Tips Kiosk plinth -> BLOCKED
  assert.equal(isCoordinateWalkable(tipsKiosk.x + 100, tipsKiosk.y + 40), false);
  // Open central corridor between Main Board (x<=2590) and Tips Kiosk (x>=2674) -> WALKABLE
  const corridorMidX = (mainBoard.x + mainBoard.width + tipsKiosk.x) / 2;
  assert.equal(isCoordinateWalkable(corridorMidX, mainBoard.y + 40), true);
  // Open lane behind the 2.5D billboard -> WALKABLE, and Y-sorting zIndex is behind the billboard!
  const behindY = mainBoard.y - 40;
  assert.equal(isCoordinateWalkable(WORLD_CENTER_X, behindY), true);
  assert.ok(
    computeDepthZIndex(behindY) < computeDepthZIndex(mainFootY),
    'Character walking behind 2.5D billboard must render behind it'
  );
  // Open plaza in front of the 2.5D billboard -> WALKABLE, and Y-sorting zIndex is in front!
  const frontY = mainFootY + 40;
  assert.equal(isCoordinateWalkable(WORLD_CENTER_X, frontY), true);
  assert.ok(
    computeDepthZIndex(frontY) > computeDepthZIndex(mainFootY),
    'Character standing in front of 2.5D billboard must render in front of it'
  );

  // Tile coordinates map cleanly onto 64px grid
  const tile = worldToTileCoord(2500, 2500);
  assert.equal(tile.tx, 39);
  assert.equal(tile.ty, 39);
});

test('mmorpgNet: server validates X:Y packets, blocks plinth entry, prevents tunneling, and interpolates remote actors smoothly', () => {
  const mainBoard = INFO_CENTER_OBSTACLES[0];
  const prev = { x: 2420, y: 2560, facing: 'right' as const };

  // Valid walkable move
  const okPkt = encodePositionPacket(2460, 2560, 'right', true, 1);
  const okRes = validateServerPositionPacket(prev, okPkt);
  assert.equal(okRes.x, 2460);
  assert.equal(okRes.y, 2560);
  assert.equal(okRes.corrected, false);
  assert.equal(okRes.blocked, false);

  // Attempt to walk straight into the blocked plinth coordinate -> server rejects & corrects
  const blockedPkt = encodePositionPacket(
    mainBoard.x + 200,
    mainBoard.y + 40,
    'left',
    true,
    2
  );
  const blockedRes = validateServerPositionPacket(
    { x: mainBoard.x + 200, y: (mainBoard.footY ?? mainBoard.y + mainBoard.height) + 30, facing: 'left' },
    blockedPkt
  );
  assert.equal(blockedRes.blocked, true);
  assert.equal(blockedRes.corrected, true);
  assert.equal(isCoordinateWalkable(blockedRes.x, blockedRes.y), true);

  // Teleport packet into blocked zone snaps cleanly to nearest walkable coordinate
  const tpPkt = encodePositionPacket(mainBoard.x + 120, mainBoard.y + 40, 'right', false, 3, true);
  const tpRes = validateServerPositionPacket(prev, tpPkt);
  assert.equal(tpRes.blocked, true);
  assert.equal(isCoordinateWalkable(tpRes.x, tpRes.y), true);

  // Batched room packet structure
  const batch = buildWorldPositionsPacket([{ id: 'p2', x: 2460, y: 2560, f: 'R', m: 1, seq: 1 }], 12345);
  assert.equal(batch.t, 12345);
  assert.equal(batch.p.length, 1);

  // Remote actor 60fps interpolation converges smoothly without overshoot
  const remote = {
    x: 2400,
    y: 2560,
    targetX: 2520,
    targetY: 2560,
    facing: 'right' as const,
    isMoving: false,
    serverMoving: false,
  };
  for (let i = 0; i < 40; i++) {
    stepRemoteActorInterpolation(remote, 1 / 60);
  }
  assert.ok(remote.x > 2515 && remote.x <= 2520, 'Remote actor must smoothly converge to targetX');
  for (let i = 0; i < 40; i++) {
    stepRemoteActorInterpolation(remote, 1 / 60);
  }
  assert.equal(remote.x, 2520);
  assert.equal(remote.isMoving, false);
});

test('boardSyncLogic: per-author Undo/Redo slice sync never deletes or mutates other users elements', () => {
  const fullBoard = {
    strokes: [
      {
        id: 'st-a1',
        authorId: 'user-a',
        authorName: 'Nian',
        color: '#111827',
        baseWidth: 5,
        opacity: 1,
        tool: 'pen' as const,
        isPenInput: false,
        points: [
          { x: 300, y: 300, pressure: 0.5, timestamp: 0 },
          { x: 420, y: 360, pressure: 0.5, timestamp: 10 },
        ],
      },
      {
        id: 'st-b1',
        authorId: 'user-b',
        authorName: 'Dusk',
        color: '#2563EB',
        baseWidth: 5,
        opacity: 1,
        tool: 'pen' as const,
        isPenInput: false,
        points: [
          { x: 1000, y: 1000, pressure: 0.5, timestamp: 0 },
          { x: 1120, y: 1060, pressure: 0.5, timestamp: 10 },
        ],
      },
    ],
    texts: [
      {
        id: 'tx-b1',
        authorId: 'user-b',
        authorName: 'Dusk',
        x: 1100,
        y: 1100,
        width: 240,
        text: 'Dusk note',
        fontSize: 20,
        fontFamily: 'harmony' as const,
        fontWeight: 'normal' as const,
        fontStyle: 'normal' as const,
        align: 'left' as const,
        color: '#111827',
        background: 'none' as const,
      },
    ],
    images: [],
    shapes: [],
  };

  // User A undoes back to empty slice -> User B's stroke & text MUST remain untouched
  const emptyA = extractAuthorBoardSlice({ strokes: [], texts: [], images: [], shapes: [] }, 'user-a');
  const afterAUndo = mergeAuthorBoardSlice(fullBoard, 'user-a', emptyA);
  assert.equal(afterAUndo.strokes.length, 1);
  assert.equal(afterAUndo.strokes[0].id, 'st-b1');
  assert.equal(afterAUndo.texts.length, 1);
  assert.equal(afterAUndo.texts[0].id, 'tx-b1');

  // Even if a malicious/stale slice includes another user's item, merge normalizes authorId safely
  const sliceA = extractAuthorBoardSlice(fullBoard, 'user-a');
  assert.equal(sliceA.strokes.length, 1);
  assert.equal(sliceA.strokes[0].authorId, 'user-a');
  assert.equal(sliceA.texts.length, 0);
});

test('boardSyncLogic: exclusive first-entrant host role, 5000x5000 clamping, locked author zones, and layer ordering', () => {
  // Exclusive host: first entrant can choose Chủ phòng ('teacher') or Thành viên ('student')
  const firstAsHost = resolveRoomRole({
    requestedRole: 'teacher',
    userId: 'u1',
    firstUserId: 'u1',
    hostId: null,
  });
  assert.equal(firstAsHost.role, 'teacher');
  assert.equal(firstAsHost.canSelectHost, true);

  // Second entrant requesting Chủ phòng is forced to Thành viên ('student')
  const secondForcedStudent = resolveRoomRole({
    requestedRole: 'teacher',
    userId: 'u2',
    firstUserId: 'u1',
    hostId: 'u1',
  });
  assert.equal(secondForcedStudent.role, 'student');
  assert.equal(secondForcedStudent.canSelectHost, false);

  // Strict 5000x5000 clamping for dragged/resized images
  const clampedNeg = clampRectToWorld(-400, -250, 480, 320, WORLD_WIDTH, WORLD_HEIGHT, 80);
  assert.equal(clampedNeg.x, 0);
  assert.equal(clampedNeg.y, 0);
  const clampedOverflow = clampRectToWorld(4800, 4900, 480, 320, WORLD_WIDTH, WORLD_HEIGHT, 80);
  assert.equal(clampedOverflow.x + clampedOverflow.width, WORLD_WIDTH);
  assert.equal(clampedOverflow.y + clampedOverflow.height, WORLD_HEIGHT);

  // Locked author drawing zone computed around author's items and blocks other authors
  const zones = computeAuthorDrawingZones(
    [
      {
        id: 'st1',
        authorId: 'u1',
        authorName: 'Nian',
        color: '#111827',
        baseWidth: 5,
        opacity: 1,
        tool: 'pen',
        isPenInput: false,
        points: [
          { x: 600, y: 600, pressure: 0.5, timestamp: 0 },
          { x: 800, y: 720, pressure: 0.5, timestamp: 10 },
        ],
      },
    ],
    [],
    [],
    [],
    [{ id: 'u1', name: 'Nian' }]
  );
  assert.equal(zones.length, 1);
  assert.equal(zones[0].authorName, 'Nian');
  assert.equal(findBlockingAuthorZone(700, 660, 0, 0, 'u1', zones), null, 'Owner can draw inside own zone');
  const blocked = findBlockingAuthorZone(700, 660, 0, 0, 'u2', zones);
  assert.ok(blocked && blocked.authorId === 'u1', 'Other users cannot draw inside locked zone');

  // Layer ordering helper
  assert.equal(computeLayerZIndex([13, 15, 19], 13, 'front'), 20);
  assert.equal(computeLayerZIndex([13, 15, 19], 19, 'back'), 12);
  assert.equal(computeLayerZIndex([13, 15, 19], 15, 'forward'), 16);
  assert.equal(computeLayerZIndex([13, 15, 19], 15, 'backward'), 14);
});

test('target camera follow & GPU transform: tracks character when ON, frees camera when OFF', () => {
  const initial = { ...createInitialCamera(), x: 2500, y: 2500, zoom: 1.25 };

  // When Target Follow is ON, camera target centers smoothly on player X/Y while preserving zoom
  const followed = computeTargetFollowCamera(initial, 3120, 2840, true);
  assert.equal(followed.x, 3120);
  assert.equal(followed.y, 2816); // y - 24 visual center offset
  assert.equal(followed.zoom, 1.25);

  // Clamps cleanly inside 5000x5000 world bounds even if character stands near edge
  const clampedEdge = computeTargetFollowCamera(initial, 10, 4995, true);
  assert.ok(clampedEdge.x >= 140 && clampedEdge.y <= 5000 - 140);

  // When Target Follow is OFF, camera target stays untouched (free camera)
  const free = computeTargetFollowCamera(initial, 3600, 1900, false);
  assert.deepEqual(free, initial);

  // GPU-composited world transform collapses into a single translate3d + scale
  const tf = buildWorldTransformString({ ...initial, x: 2500, y: 2500, zoom: 1 }, 1440, 900);
  assert.equal(tf, 'translate3d(-1780px, -2050px, 0) scale(1)');
  const tfZoomed = buildWorldTransformString({ ...initial, x: 2500, y: 2500, zoom: 1.5 }, 1440, 900);
  assert.equal(tfZoomed, 'translate3d(-3030px, -3300px, 0) scale(1.5)');
});

test('serverMoveProcessor: validates walkTo/steer/stop actions on server and replays walking animation locally on remote clients', () => {
  const startX = 2400;
  const startY = 2620;
  const initial = createServerActorMotionState('u1', startX, startY, 'right', 1000);

  // 1. Click-to-walk action produces 1 compact broadcast with validated walkable target (no instant teleport)
  const walkRes = processClientMoveAction(
    initial,
    { kind: 'walkTo', x: 2720, y: 2620, f: 'R', seq: 1 },
    INFO_CENTER_OBSTACLES,
    1050
  );
  assert.equal(walkRes.broadcast.kind, 'walkTo');
  assert.equal(walkRes.broadcast.tx, 2720);
  assert.equal(walkRes.broadcast.ty, 2620);
  assert.equal(walkRes.actor.isMoving, true);
  assert.equal(walkRes.actor.x, startX, 'Server starts walking smoothly from origin rather than teleporting');

  // Server simulation advances authoritatively toward destination
  const simActor = { ...walkRes.actor };
  for (let i = 0; i < 20; i++) {
    advanceServerActorMotion(simActor, 0.05, INFO_CENTER_OBSTACLES, 1100 + i * 50);
  }
  assert.ok(simActor.x > 2650, 'Server coordinate processor advances character along walk path');

  // 2. Remote client replays that single walkTo action locally at 60fps with continuous walking state
  const remoteActor = {
    x: startX,
    y: startY,
    facing: 'right' as const,
    isMoving: false,
    actionKind: 'walkTo' as const,
    targetX: walkRes.broadcast.tx!,
    targetY: walkRes.broadcast.ty!,
    vx: 0,
    vy: 0,
    speed: walkRes.broadcast.speed,
  };
  stepRemoteActionPlayback(remoteActor, 0.016, INFO_CENTER_OBSTACLES);
  assert.equal(remoteActor.isMoving, true, 'Remote actor immediately plays walking animation');
  assert.ok(remoteActor.x > startX && remoteActor.x < 2420, 'Remote actor walks step-by-step instead of teleporting');

  // Continue local 60fps replay until arrival -> cleanly transitions back to idle at exact target
  for (let i = 0; i < 120; i++) {
    stepRemoteActionPlayback(remoteActor, 0.016, INFO_CENTER_OBSTACLES);
  }
  assert.equal(Math.round(remoteActor.x), 2720);
  assert.equal(remoteActor.isMoving, false, 'Remote actor stops walking animation upon arrival');

  // 3. WASD directional steer action sets continuous movement vector and stops cleanly on release
  const steerRes = processClientMoveAction(
    initial,
    { kind: 'steer', x: startX, y: startY, vx: -1, vy: 0, f: 'L', seq: 2 },
    INFO_CENTER_OBSTACLES,
    2000
  );
  assert.equal(steerRes.broadcast.kind, 'steer');
  assert.equal(steerRes.broadcast.vx, -1);
  assert.equal(steerRes.broadcast.f, 'L');

  const stopRes = processClientMoveAction(
    steerRes.actor,
    { kind: 'stop', x: startX - 90, y: startY, f: 'L', seq: 3 },
    INFO_CENTER_OBSTACLES,
    2350
  );
  assert.equal(stopRes.broadcast.kind, 'stop');
  assert.equal(stopRes.actor.isMoving, false);
});

test('WorldSpatialStore: preserves DOM & walking-animation callbacks when child registers before parent syncRoster', () => {
  const store = new WorldSpatialStore();
  const makeMockEl = () =>
    ({
      style: { transform: '', zIndex: '' },
      dataset: {} as Record<string, string>,
    }) as unknown as HTMLDivElement;

  const selfEl = makeMockEl();
  const remoteEl = makeMockEl();
  const selfEvents: Array<{ facing: string; isMoving: boolean }> = [];
  const remoteEvents: Array<{ facing: string; isMoving: boolean }> = [];

  // React runs child useEffect BEFORE parent useEffect(syncRoster)
  store.registerActorElement('u_self', selfEl, (facing, isMoving) => {
    selfEvents.push({ facing, isMoving });
  });
  store.registerActorElement('u_peer', remoteEl, (facing, isMoving) => {
    remoteEvents.push({ facing, isMoving });
  });

  // Parent syncRoster runs afterwards
  store.syncRoster(
    [
      {
        id: 'u_self',
        name: 'Self',
        role: 'teacher',
        avatarId: 'nian',
        x: 2420,
        y: 2560,
        facing: 'right',
        isMoving: false,
        isMicOn: false,
        audioLevel: 0,
        isFollowingTeacher: false,
        cursorX: 2420,
        cursorY: 2560,
        color: '#2563EB',
      },
      {
        id: 'u_peer',
        name: 'Peer',
        role: 'student',
        avatarId: 'dusk',
        x: 2420,
        y: 2620,
        facing: 'right',
        isMoving: false,
        isMicOn: false,
        audioLevel: 0,
        isFollowingTeacher: false,
        cursorX: 2420,
        cursorY: 2620,
        color: '#10B981',
      },
    ],
    'u_self'
  );

  // Local player steps via WASD -> DOM transform & walking animation callback fire immediately
  store.setSelfTransform('u_self', 2480, 2560, 'right', true);
  assert.equal(selfEl.dataset.worldX, '2480');
  assert.ok(selfEl.style.transform.includes('2480px'));
  assert.equal(selfEvents[selfEvents.length - 1]?.isMoving, true);

  // Remote peer receives 1 walkTo packet -> remote DOM walks step-by-step with isMoving=true then false
  store.applyServerMoveAction(
    {
      id: 'u_peer',
      kind: 'walkTo',
      x: 2420,
      y: 2620,
      tx: 2620,
      ty: 2620,
      f: 'R',
      speed: 290,
      seq: 1,
      t: 1000,
    },
    'u_self'
  );
  assert.equal(remoteEvents[remoteEvents.length - 1]?.isMoving, true);

  for (let i = 0; i < 15; i++) {
    store.tickRemoteActors(1 / 60, 'u_self', null);
  }
  const midX = Number(remoteEl.dataset.worldX);
  assert.ok(midX > 2460 && midX < 2600, `Expected remote actor mid-walk, got ${midX}`);

  for (let i = 0; i < 60; i++) {
    store.tickRemoteActors(1 / 60, 'u_self', null);
  }
  assert.equal(remoteEl.dataset.worldX, '2620');
  assert.equal(remoteEvents[remoteEvents.length - 1]?.isMoving, false);
});

test('spriteCutout: removes solid white/off-white borders for all characters while preserving enclosed white clothes and native PNG alpha', () => {
  // 1. 12x12 synthetic chibi: off-white background (250,249,247), dark outline box (3..8), pure-white shirt inside (5..6)
  const w = 12;
  const h = 12;
  const data = new Uint8ClampedArray(w * h * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const i = (y * w + x) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      setPx(x, y, 250, 249, 247, 255);
    }
  }
  // Dark cel-shaded outline rectangle (3..8, 3..8) with pastel pink hair + pure white interior shirt
  for (let y = 3; y <= 8; y++) {
    for (let x = 3; x <= 8; x++) {
      const isBorder = x === 3 || x === 8 || y === 3 || y === 8;
      if (isBorder) {
        setPx(x, y, 42, 32, 36, 255);
      } else if (y === 4) {
        setPx(x, y, 250, 205, 222, 255); // Femme Soule pastel pink hair
      } else {
        setPx(x, y, 255, 255, 255, 255); // Interior white blouse
      }
    }
  }

  const changed = removeSolidBackgroundFromImageData(data, w, h);
  assert.equal(changed, true);
  assert.equal(data[(0 * w + 0) * 4 + 3], 0, 'Outer corner must become fully transparent');
  assert.equal(data[(11 * w + 11) * 4 + 3], 0, 'Bottom-right corner must become fully transparent');
  assert.equal(data[(3 * w + 3) * 4 + 3], 255, 'Dark cel-shaded outline must stay opaque');
  assert.equal(data[(4 * w + 5) * 4 + 3], 255, 'Pastel pink hair must stay opaque');
  assert.equal(data[(6 * w + 6) * 4 + 3], 255, 'White blouse inside dark outline must stay 100% opaque');

  // 2. Native transparent PNG sprite (already alpha=0 on corners) is preserved untouched
  const pngData = new Uint8ClampedArray(w * h * 4);
  for (let y = 4; y <= 7; y++) {
    for (let x = 4; x <= 7; x++) {
      const i = (y * w + x) * 4;
      pngData[i] = 255;
      pngData[i + 1] = 255;
      pngData[i + 2] = 255;
      pngData[i + 3] = 255;
    }
  }
  const pngChanged = removeSolidBackgroundFromImageData(pngData, w, h);
  assert.equal(pngChanged, false, 'Already-transparent PNG sprite must be left untouched');
  assert.equal(pngData[(5 * w + 5) * 4 + 3], 255);
});

test('vpsDatabase: registration, scrypt login, session revocation, profile sync, and strict board owner isolation', () => {
  const db = new VpsDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper-secret' });
  try {
    // 1. Register User A
    const regA = db.registerUser({
      username: 'Nian_Dev',
      email: 'Nian@Anva.local',
      password: 'StrongPassword123!',
      displayName: 'Nian Leader',
      avatarId: 'nian',
    });
    assert.equal(regA.user.username, 'nian_dev');
    assert.equal(regA.user.email, 'nian@anva.local');
    assert.equal(regA.user.displayName, 'Nian Leader');
    assert.equal(regA.user.avatarId, 'nian');
    assert.equal('passwordHash' in regA.user, false);
    assert.ok(regA.token.length >= 32);

    // 2. Duplicate username or email rejected
    assert.throws(() =>
      db.registerUser({
        username: 'nian_dev',
        email: 'other@anva.local',
        password: 'StrongPassword123!',
      })
    );
    assert.throws(() =>
      db.registerUser({
        username: 'other_user',
        email: 'nian@anva.local',
        password: 'StrongPassword123!',
      })
    );

    // 3. Login with username and with email both succeed; wrong password fails
    const loginByUser = db.loginUser({ identifier: 'nian_dev', password: 'StrongPassword123!' });
    assert.equal(loginByUser.user.id, regA.user.id);
    const loginByEmail = db.loginUser({ identifier: 'NIAN@anva.local', password: 'StrongPassword123!' });
    assert.equal(loginByEmail.user.id, regA.user.id);
    assert.throws(() => db.loginUser({ identifier: 'nian_dev', password: 'WrongPassword!' }));

    // 4. Verify & revoke session token
    assert.equal(db.verifySessionToken(loginByUser.token)?.id, regA.user.id);
    db.revokeSessionToken(loginByUser.token);
    assert.equal(db.verifySessionToken(loginByUser.token), null);

    // 5. Update user profile persists displayName & avatarId
    const updatedA = db.updateUserProfile(regA.user.id, {
      displayName: 'Femme Queen',
      avatarId: 'femme-soul',
    });
    assert.equal(updatedA?.displayName, 'Femme Queen');
    assert.equal(updatedA?.avatarId, 'femme-soul');
    assert.equal(db.getUserById(regA.user.id)?.avatarId, 'femme-soul');

    // 6. Saved boards CRUD + strict owner isolation against User B
    const regB = db.registerUser({
      username: 'dusk_member',
      email: 'dusk@anva.local',
      password: 'AnotherPassword123!',
    });

    const saved = db.saveUserBoard(regA.user.id, {
      roomId: 'ANVA-01',
      title: 'Bài giảng đại số',
      documentJson: JSON.stringify({ version: 1, strokes: [], texts: [], images: [], shapes: [] }),
    });
    assert.equal(db.listUserBoards(regA.user.id).length, 1);
    assert.equal(db.getUserBoard(regA.user.id, saved.id)?.title, 'Bài giảng đại số');

    // User B cannot list, read, overwrite, or delete User A's board
    assert.equal(db.listUserBoards(regB.user.id).length, 0);
    assert.equal(db.getUserBoard(regB.user.id, saved.id), null);
    assert.equal(db.deleteUserBoard(regB.user.id, saved.id), false);
    assert.equal(db.getUserBoard(regA.user.id, saved.id)?.id, saved.id);

    // User A can delete their own board
    assert.equal(db.deleteUserBoard(regA.user.id, saved.id), true);
    assert.equal(db.listUserBoards(regA.user.id).length, 0);
  } finally {
    db.close();
  }
});

test('vpsDatabase hybrid Firebase Auth: upserts Firebase user, links verified email safely, blocks unverified takeover & password bypass', () => {
  const db = new VpsDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper-hybrid' });
  try {
    // 1. Fresh Google/Firebase user creates SQLite row with authProvider='firebase'
    const fbUser = db.upsertFirebaseUser({
      firebaseUid: 'fb_uid_1001',
      email: 'google.student@gmail.com',
      emailVerified: true,
      displayName: 'Google Student',
      avatarId: 'femme-soul',
    });
    assert.equal(fbUser.firebaseUid, 'fb_uid_1001');
    assert.equal(fbUser.authProvider, 'firebase');
    assert.equal(fbUser.avatarId, 'femme-soul');

    // Password login MUST fail for Firebase-managed account
    assert.throws(() =>
      db.loginUser({ identifier: 'google.student@gmail.com', password: 'firebase-managed' })
    );

    // Repeat login preserves user-updated profile instead of overwriting it
    db.updateUserProfile(fbUser.id, { displayName: 'Custom Chibi', avatarId: 'dusk' });
    const fbRepeat = db.upsertFirebaseUser({
      firebaseUid: 'fb_uid_1001',
      email: 'google.student@gmail.com',
      emailVerified: true,
      displayName: 'Google Student',
      avatarId: 'nian',
    });
    assert.equal(fbRepeat.id, fbUser.id);
    assert.equal(fbRepeat.displayName, 'Custom Chibi');
    assert.equal(fbRepeat.avatarId, 'dusk');

    // 2. Existing local VPS account with saved board gets linked ONLY when Firebase emailVerified === true
    const localReg = db.registerUser({
      username: 'existing_vps',
      email: 'linked@anva.local',
      password: 'LocalPassword123!',
    });
    const localBoard = db.saveUserBoard(localReg.user.id, {
      roomId: 'ANVA-01',
      title: 'Existing VPS Board',
      documentJson: JSON.stringify({ version: 1, strokes: [], texts: [], images: [], shapes: [] }),
    });

    // Unverified email attempt MUST NOT hijack existing local VPS account
    assert.throws(() =>
      db.upsertFirebaseUser({
        firebaseUid: 'fb_uid_unverified',
        email: 'linked@anva.local',
        emailVerified: false,
        displayName: 'Attacker',
      })
    );

    // Verified email links cleanly and preserves existing saved boards!
    const linked = db.upsertFirebaseUser({
      firebaseUid: 'fb_uid_verified_2002',
      email: 'linked@anva.local',
      emailVerified: true,
      displayName: 'Linked Owner',
    });
    assert.equal(linked.id, localReg.user.id);
    assert.equal(linked.firebaseUid, 'fb_uid_verified_2002');
    assert.equal(db.listUserBoards(linked.id).length, 1);
    assert.equal(db.listUserBoards(linked.id)[0].id, localBoard.id);
  } finally {
    db.close();
  }
});

test('boardFonts categories: exposes App Default, Canva, and Google font groups with valid font definitions', () => {
  assert.deepEqual(
    FONT_CATEGORY_META.map((c) => c.id),
    ['app', 'canva', 'google']
  );
  const appFonts = BOARD_TEXT_FONTS.filter((f) => f.category === 'app');
  const canvaFonts = BOARD_TEXT_FONTS.filter((f) => f.category === 'canva');
  const googleFonts = BOARD_TEXT_FONTS.filter((f) => f.category === 'google');
  assert.ok(appFonts.length >= 3);
  assert.ok(canvaFonts.length >= 6);
  assert.ok(googleFonts.length >= 6);
  assert.equal(resolveBoardTextFont('montserrat').category, 'canva');
  assert.equal(resolveBoardTextFont('jakarta').category, 'google');
});

test('colorStyles: builds, detects, parses gradients and computes SVG gradient coordinates', () => {
  const grad = buildLinearGradient(135, '#2563EB', '#EC4899');
  assert.equal(isGradientColor(grad), true);
  assert.equal(isGradientColor('#2563EB'), false);

  const parsed = parseLinearGradient(grad);
  assert.equal(parsed.angle, 135);
  assert.equal(parsed.color1.toUpperCase(), '#2563EB');
  assert.equal(parsed.color2.toUpperCase(), '#EC4899');
  assert.equal(extractPrimaryHex(grad).toUpperCase(), '#2563EB');

  const coords = gradientAngleToSvgCoords(90);
  assert.ok(coords.x1.endsWith('%') && coords.x2.endsWith('%'));
});

test('barrier zones & split layers: barriers protect owner space and Global/Character layer offsets resolve accurately', () => {
  const barriers = [
    {
      id: 'bar-1',
      authorId: 'u1',
      authorName: 'Nian',
      x: 1000,
      y: 1000,
      width: 300,
      height: 200,
      color: '#6366F1',
      label: 'Khu vực Nian',
    },
  ];
  const zones = computeBarrierProtectedZones(barriers, [{ id: 'u1', name: 'Nian' }]);
  assert.equal(zones.length, 1);
  assert.equal(findBlockingAuthorZone(1100, 1100, 20, 20, 'u1', zones), null, 'Owner can edit inside own barrier');
  const blocked = findBlockingAuthorZone(1100, 1100, 20, 20, 'u2', zones);
  assert.ok(blocked && blocked.authorId === 'u1', 'Other users are blocked inside barrier zone');

  const belowZ = resolveObjectZIndex(15, 'below-characters');
  const aboveZ = resolveObjectZIndex(15, 'above-characters');
  const normalCharZ = computeDepthZIndex(2500) + resolveCharacterLayerOffset('normal');
  const aboveAllCharZ = computeDepthZIndex(2500) + resolveCharacterLayerOffset('above-all');
  assert.ok(belowZ < normalCharZ, 'Below-characters band stays under 2.5D character plane');
  assert.ok(aboveZ > normalCharZ, 'Above-characters band renders above normal 2.5D character plane');
  assert.ok(aboveAllCharZ > aboveZ, 'Above-all character mode floats over every board overlay');
  assert.equal(resolveCharacterLayerOffset('normal'), 0);
  assert.ok(resolveCharacterLayerOffset('hidden-behind') < 0);

  for (const c of CHIBI_ROSTER) {
    assert.ok(c.shadowConfig && c.shadowConfig.liftPx >= 6, `${c.name} must define calibrated shadowConfig`);
  }
});

test('boardPermissions offline-author rules: images allow layer/move when author leaves; strokes move but cannot be deleted', () => {
  const onlineBoth = ['user-a', 'user-b'];
  const onlineOnlyB = ['user-b'];

  // While user-a is online, user-b cannot manage user-a's image or move/delete user-a's stroke
  assert.equal(canUserManageImageLayer('user-a', 'user-b', onlineBoth), false);
  assert.equal(canUserMoveStroke('user-a', 'user-b', onlineBoth), false);
  assert.equal(canUserDeleteElement('user-a', 'user-b'), false);

  // When user-a leaves ("out"), user-b CAN move/reorder user-a's image and move user-a's stroke
  assert.equal(canUserManageImageLayer('user-a', 'user-b', onlineOnlyB), true);
  assert.equal(canUserMoveStroke('user-a', 'user-b', onlineOnlyB), true);

  // Even when user-a has left ("out"), user-b STILL CANNOT delete user-a's stroke or image
  assert.equal(canUserDeleteElement('user-a', 'user-b'), false);
});

import {
  pickRoomHostId,
  sanitizeRoomChatText,
  translateClientEmit,
} from './realtimeProtocol';

test('realtimeProtocol: translates strokes, movement, chat, clears, and elects earliest-joined host', () => {
  const sender = { id: 'u-1', name: 'Mochi', avatarId: 'mochi', role: 'student' as const };

  const strokeAction = translateClientEmit(
    'stroke:add',
    { id: 's-1', points: [], color: '#000', width: 3, tool: 'pen', authorId: '' },
    sender
  );
  assert.equal(strokeAction?.broadcastEvent, 'stroke:add');
  assert.equal((strokeAction?.broadcastPayload as { authorId: string }).authorId, 'u-1');
  assert.equal(strokeAction?.mutatesBoard, true);

  const clearAction = translateClientEmit('board:clear', undefined, sender);
  assert.equal(clearAction?.broadcastEvent, 'board:clear-author');
  assert.equal(clearAction?.broadcastPayload, 'u-1');

  const moveAction = translateClientEmit(
    'move:action',
    { kind: 'walkTo', x: 2600, y: 2520, f: 'R', seq: 3 },
    sender,
    12345
  );
  assert.equal(moveAction?.broadcastEvent, 'world:move-action');
  assert.equal(moveAction?.throttleBucket, 'move');
  assert.equal((moveAction?.broadcastPayload as { id: string; t: number }).id, 'u-1');
  assert.equal((moveAction?.broadcastPayload as { t: number }).t, 12345);

  const chatAction = translateClientEmit('chat:send', { text: '  Xin chào   fuck  world  ' }, sender, 999);
  assert.equal(chatAction?.broadcastEvent, 'chat:message');
  assert.equal(chatAction?.localEchoEvent, 'chat:message');
  assert.equal((chatAction?.broadcastPayload as { text: string }).text, 'Xin chào *** world');
  assert.equal(sanitizeRoomChatText('   '), '');

  const hostId = pickRoomHostId([
    { user: { id: 'late' } as never, joinedAt: 2000 },
    { user: { id: 'first' } as never, joinedAt: 1000 },
    { user: { id: 'mid' } as never, joinedAt: 1500 },
  ]);
  assert.equal(hostId, 'first');
});


