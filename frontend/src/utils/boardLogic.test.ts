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
import {
  computeFollowTarget,
  CREATURE_WALK_SPEED,
  getCharacterWalkSpeed,
  HUMANOID_WALK_SPEED,
  stepChibiMotion,
} from './chibiPhysics';
import {
  getKeyframesForCharacter,
  getKeyframesForStyle,
  getWalkCycleStyleForCharacter,
  getWalkFrameIntervalMs,
  HUMANOID_WALK_KEYFRAMES,
  WADDLE_WALK_KEYFRAMES,
  WALK_CYCLE_FRAME_COUNT,
} from './walkCycleSpriteGen';
import {
  advanceServerActorMotion,
  createServerActorMotionState,
  processClientMoveAction,
  stepRemoteActionPlayback,
} from './serverMoveProcessor';
import { WorldSpatialStore } from './worldSpatialStore';
import { parseSpriteCropSpec, removeSolidBackgroundFromImageData } from './spriteCutout';
import { parseBoardDocument, serializeBoardDocument } from './boardSerializer';
import { AccountDatabase } from '../../server/accountDatabase';
import {
  cycleNextIdleVariant,
  getAngryAnimationForCharacter,
  getIdleMeta,
  getIdleVariantsForCharacter,
  IDLE_VARIANTS,
  getReactionIdle,
  pickAmbientIdle,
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
import {
  CHIBI_ROSTER,
  getCharacterDisplayScale,
  getCharacterSpriteForIdle,
  getChibiById,
  shouldFlipSprite,
} from '../data/chibiRoster';
import { getReactionOptionById, REACTION_OPTIONS } from '../data/reactions';
import { sanitizeReactionPayload } from '../../server/inputSanitizer';
import {
  DID_YOU_KNOW_FACTS,
  MOTIVATION_PSYCHOLOGY_QUOTES,
  pickRandomQuoteIndex,
} from '../data/studyQuotes';
import { canUserDeleteElement, filterDeletableByAuthor } from './boardPermissions';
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
  checkRectRestrictedPlacement,
  clampRectToWorld,
  computeAuthorDrawingZones,
  computeBarrierProtectedZones,
  computeLayerZIndex,
  extractAuthorBoardSlice,
  findBlockingAuthorZone,
  mergeAuthorBoardSlice,
  resolveCharacterLayerOffset,
  resolveObjectZIndex,
  resolveRoomHost,
} from './boardSyncLogic';
import {
  COUPLE_INTERACTIONS,
  COUPLE_TRIGGER_DWELL_SECONDS,
  createInitialCoupleProximityState,
  isSecretCouplePair,
  stepCoupleProximityState,
} from './coupleInteractions';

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
    infoCenter: {
      layout: 'two-column',
      stationLabel: 'LỚP GIẢI TÍCH',
      leftTitle: 'Bài tập hôm nay',
      leftBody: 'Làm câu 1-5 trang 42.',
      tickerItems: ['Nghỉ giải lao lúc 20:30.'],
    },
  });
  const parsed = parseBoardDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(parsed.title, 'Giải tích chương 2');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.shapes.length, 5);
  assert.equal(parsed.shapes[3].kind, 'line');
  assert.equal(parsed.infoCenter?.stationLabel, 'LỚP GIẢI TÍCH');
  assert.deepEqual(parsed.infoCenter?.tickerItems, ['Nghỉ giải lao lúc 20:30.']);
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

test('all avatars share six system reactions and cycle through ten distinct states', () => {
  assert.deepEqual(REACTION_OPTIONS.map(r => r.id), ['heart', 'idea', 'question', 'spark', 'wave', 'angry']);
  for (const rx of REACTION_OPTIONS) {
    assert.equal('emojiImage' in rx, false);
    assert.equal(sanitizeReactionPayload({ reactionId: rx.id })?.reactionId, rx.id);
  }
  for (const legacy of ['miku_heart', 'shizuku_sit', 'tomato_sleep', 'usagi_lady_angry']) {
    assert.equal(sanitizeReactionPayload({ reactionId: legacy }), null);
    assert.equal(getReactionOptionById(legacy), undefined);
  }
  for (const c of CHIBI_ROSTER) {
    const menu = getIdleVariantsForCharacter(c.id);
    const ids = menu.map(v => v.id);
    assert.equal(ids.length, 10, c.id);
    assert.equal(new Set(ids).size, 10, c.id);
    assert.equal(new Set(menu.map(v => v.cssClass)).size, menu.length, c.id + ' animation classes');
    const linked = REACTION_OPTIONS.map(rx => getReactionIdle(c.id, rx));
    assert.equal(new Set(linked).size, 6, c.id);
    assert.ok(linked.every(id => ids.includes(id)), c.id);
    const previews = ids.map(id => c.poseThumbnails?.[id] ?? c.poseSprites?.[id]).filter(Boolean);
    assert.equal(new Set(previews).size, previews.length, c.id);
    for (const key of Object.keys(c.poseSprites ?? {})) assert.ok(ids.some(id => id === key), c.id + '/' + key);
    let current = ids[0];
    for (const variant of menu) {
      assert.equal(current, variant.id);
      assert.equal(getIdleMeta(current).id, current);
      const choices = Array.from({ length: 9 }, (_, i) => pickAmbientIdle(c.id, current, (i + 0.5) / 9));
      assert.deepEqual(choices, ids.filter(id => id !== current), c.id);
      current = cycleNextIdleVariant(current, c.id);
    }
    assert.equal(current, ids[0]);
  }
});

test('chibiRoster: main characters have walking legRig, reactions link to valid animations, facing flips cleanly', () => {
  for (const c of CHIBI_ROSTER) {
    assert.ok(c.defaultFacing === 'left' || c.defaultFacing === 'right');
    const oppositeFacing = c.defaultFacing === 'left' ? 'right' : 'left';
    assert.equal(shouldFlipSprite(c.defaultFacing, c.defaultFacing), false);
    assert.equal(shouldFlipSprite(oppositeFacing, c.defaultFacing), true);
    if (c.group === 'Nhân vật chính') {
      assert.ok(
        c.legRig || (c.walkSprites && c.walkSprites.length >= 2) || c.walkSpriteSheet,
        `Main character ${c.name} must define a leg rig or multi-frame walk asset`
      );
    }
    if (c.isNew) {
      assert.notEqual(
        c.walkAlternateMirror,
        true,
        `New character ${c.name} must use real leg animation instead of left-right mirror swap`
      );
    }
    const charIdles = getIdleVariantsForCharacter(c.id).map((v) => v.id);
    assert.ok(charIdles.includes('angry'), `${c.name} must always include universal angry idle`);
  }

  // Universal rule: any future character automatically inherits the angry idle animation
  const futureCharIdles = getIdleVariantsForCharacter('future_character_999').map((v) => v.id);
  assert.ok(futureCharIdles.includes('angry'), 'Future characters must automatically include universal angry idle');

  assert.equal(REACTION_OPTIONS.length, 6);
  assert.equal(
    Boolean(getReactionOptionById('clap')),
    false,
    'Clap reaction must be removed'
  );
  const angryRx = REACTION_OPTIONS.find((r) => r.id === 'angry');
  assert.ok(angryRx && angryRx.linkedIdle === 'angry', 'Quick Angry reaction button must exist and link to angry pose');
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
  assert.equal(CHIBI_ROSTER.length, 26);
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
  assert.equal(min.isNew, undefined, 'Min must no longer show the new-character badge');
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
  assert.equal(usagi.isNew, undefined, 'Usagi must no longer show the new-character badge');
  assert.ok(usagi.legRig, 'Usagi must use real 2-foot legRig articulation while walking');
  assert.notEqual(usagi.walkAlternateMirror, true, 'Usagi must not mirror-swap while walking');
  assert.notEqual(usagi.poseSprites?.handsOnHips, usagi.poseSprites?.usagiYaha, 'Usagi hips pose must differ from Yaha cheer');
  assert.notEqual(usagi.poseSprites?.shyFidget, usagi.poseSprites?.scratchHead, 'Usagi shy pose must differ from confused scratch');
  const usagiIdles = getIdleVariantsForCharacter('usagi').map((v) => v.id);
  assert.ok(usagiIdles.includes('usagiYaha'));
  assert.ok(usagiIdles.includes('usagiSquish'));
  assert.equal(getWalkFrameIntervalMs('waddle', 'usagi'), 88);
  const calmerUsagiFrames = getKeyframesForCharacter('waddle', 'usagi');
  assert.equal(calmerUsagiFrames.length, 8);
  assert.ok(
    Math.max(...calmerUsagiFrames.map((frame) => Math.abs(frame.torsoTiltDeg))) <
      Math.max(...WADDLE_WALK_KEYFRAMES.map((frame) => Math.abs(frame.torsoTiltDeg))),
    'Usagi should keep alternating steps with a calmer, less tilted body'
  );

  const usagiLady = getChibiById('usagi_lady');
  assert.equal(usagiLady.name, 'Usagi Lady');
  assert.equal(usagiLady.group, 'Sinh vật nhỏ');
  assert.equal(usagiLady.kind, 'creature');
  assert.equal(usagiLady.image, '/sprites/usagi_lady.webp');
  assert.equal(usagiLady.walkSpriteSheet, undefined);
  assert.equal(usagiLady.walkSprites?.length, 4);
  assert.equal(usagiLady.walkDisplayScale, 1);
  assert.equal(usagiLady.walkFrameIntervalMs, 160);
  assert.equal(getWalkCycleStyleForCharacter(usagiLady), 'waddle');
  assert.equal(getCharacterSpriteForIdle(usagiLady, 'dozeOff', false), '/sprites/usagi-lady/sleeping.webp');
  assert.equal(getCharacterSpriteForIdle(usagiLady, 'rage', false), '/sprites/usagi-lady/angry-rage.webp');
  assert.equal(getCharacterSpriteForIdle(usagiLady, 'sadPout', false), '/sprites/usagi-lady/crying.webp');
  const reactionSprite = (id: string, reactionId: string) =>
    getCharacterSpriteForIdle(getChibiById(id), getReactionIdle(id, getReactionOptionById(reactionId)!), false);
  assert.equal(reactionSprite('usagi_lady', 'spark'), '/sprites/usagi-lady/laughing-balloon.webp');
  assert.equal(reactionSprite('usagi_lady', 'angry'), '/sprites/usagi-lady/angry.webp');
  assert.equal(reactionSprite('usagi_lady', 'heart'), '/sprites/usagi-lady/shy.webp');
  assert.equal(reactionSprite('usagi_lady', 'idea'), '/sprites/usagi-lady/confident.webp');

  const shizuku = getChibiById('shizuku');
  assert.equal(shizuku.kind, 'humanoid');
  assert.equal(shizuku.isNew, true);
  assert.equal(getCharacterDisplayScale(shizuku), 1, 'All characters should share the uniform 1.0 base scale');
  assert.equal(
    getCharacterDisplayScale(shizuku),
    getCharacterDisplayScale(getChibiById('tieu_dat')),
    'Humanoid actors should share the same uniform display scale'
  );
  assert.equal(
    getCharacterDisplayScale(getChibiById('main_nu')),
    getCharacterDisplayScale(getChibiById('nian')),
    'All characters across humanoid, chibi, and creature kinds should have equal display scale'
  );
  const hoshino = getChibiById('hoshino');
  assert.equal(hoshino.name, 'Takanashi Hoshino');
  assert.equal(hoshino.image, '/sprites/hoshino_idle.webp');
  assert.equal(hoshino.avatarImage, '/sprites/hoshino_avatar.webp');
  assert.equal(hoshino.walkSpriteSheet, '/sprites/hoshino_walk.webp');
  assert.equal(hoshino.walkFrameCount, 8);
  assert.equal(getCharacterDisplayScale(hoshino), 1);
  assert.equal(reactionSprite('hoshino', 'heart'), '/sprites/hoshino_heart.webp');
  assert.equal(reactionSprite('hoshino', 'spark'), '/sprites/hoshino_shield.webp');
  assert.equal(reactionSprite('hoshino', 'wave'), '/sprites/hoshino_idle.webp');
  assert.equal(reactionSprite('hoshino', 'question'), '/sprites/hoshino_surprised.webp');
  assert.equal(reactionSprite('hoshino', 'angry'), '/sprites/hoshino_angry.webp');
  assert.equal(getCharacterSpriteForIdle(hoshino, 'hoshinoWhale', false), '/sprites/hoshino_sleepy.webp');
  assert.equal(getCharacterSpriteForIdle(hoshino, 'sit', false), '/sprites/hoshino_sit.webp');
  assert.equal(getCharacterSpriteForIdle(hoshino, 'shyFidget', false), '/sprites/hoshino_shy.webp');
  assert.equal(shizuku.image, '/sprites/shizuku_idle.webp');
  assert.equal(shizuku.avatarImage, '/sprites/shizuku_avatar.webp');
  assert.equal(shizuku.walkSpriteSheet, '/sprites/shizuku_walk_2x.webp');
  assert.equal(shizuku.walkFrameCount, 8);
  assert.equal(reactionSprite('shizuku', 'angry'), '/sprites/shizuku-emotes/hmph.webp');
  assert.equal(reactionSprite('shizuku', 'heart'), '/sprites/shizuku-emotes/shy.webp');
  assert.equal(reactionSprite('shizuku', 'question'), '/sprites/shizuku-emotes/touch-glasses.webp');
  assert.equal(getCharacterSpriteForIdle(shizuku, 'sit', false), '/sprites/shizuku-emotes/sit.webp');
  assert.equal(getCharacterSpriteForIdle(shizuku, 'kick', false), '/sprites/shizuku-emotes/angry-kick.webp');
  assert.equal(reactionSprite('shizuku', 'spark'), '/sprites/shizuku-emotes/idle-1.webp');
  assert.deepEqual(
    CHIBI_ROSTER.filter((character) => character.isNew).map((character) => character.id),
    ['duolingo_owl', 'mochi', 'sora', 'yuzu', 'kuro', 'pudding', 'shizuku']
  );
  assert.deepEqual(CHIBI_ROSTER.map((character) => character.id), [
    'nian',
    'dusk',
    'duolingo_owl',
    'hoshino',
    'mochi',
    'sora',
    'yuzu',
    'kuro',
    'pudding',
    'shizuku',
    'usagi_lady',
    'tomato_boy',
    'miku',
    'herstam',
    'v1_ultra_kill',
    'owl_black_cat',
    'main_nu',
    'tieu_dat',
    'rukia',
    'usagi',
    'min',
    'mini_dusk_bean',
    'dusk_bean',
    'mini_nian_bean',
    'nian_bean',
    'femme_soul',
  ]);

  const duo = getChibiById('duolingo_owl');
  assert.equal(duo.kind, 'creature');
  assert.equal(duo.name, 'DuolinGà');
  assert.equal(duo.image, '/sprites/duolingo-owl/idle.webp');
  assert.equal(getIdleVariantsForCharacter('duolingo_owl').length, 10);
  assert.deepEqual(
    getIdleVariantsForCharacter('duolingo_owl').map((variant) => variant.id),
    ['calmBreathe', 'shyFidget', 'joyHop', 'scratchHead', 'duoSuper', 'waveHello', 'angry', 'dozeOff', 'sadPout', 'duoSuperFlex']
  );
  assert.equal(getCharacterSpriteForIdle(duo, 'duoSuper', false), '/sprites/duolingo-owl/super.webp');
  assert.equal(getCharacterSpriteForIdle(duo, 'duoSuperFlex', false), '/sprites/duolingo-owl/super-flex.webp');
  assert.equal(getAngryAnimationForCharacter('duolingo_owl').cssClass, 'animate-angry-duolingo-hoot');

  const tomatoBoy = getChibiById('tomato_boy');
  assert.equal(tomatoBoy.name, 'Tomato Boy');
  assert.equal(tomatoBoy.image, '/sprites/tomato_boy_idle.webp');
  assert.equal(tomatoBoy.walkSprites?.length, 4);
  assert.equal(tomatoBoy.walkFrameIntervalMs, 130);
  assert.equal(getCharacterSpriteForIdle(tomatoBoy, 'tomatoSleep', false), '/sprites/tomato_boy_sleep.webp');
  assert.equal(getCharacterSpriteForIdle(tomatoBoy, 'tomatoAngry', false), '/sprites/tomato_boy_angry.webp');
  const tomatoIdles = getIdleVariantsForCharacter('tomato_boy').map((v) => v.id);
  assert.ok(tomatoIdles.includes('tomatoSleep'));
  assert.ok(tomatoIdles.includes('angry'));
  assert.equal(tomatoIdles.includes('tomatoAngry'), false, 'Tomato Boy should not list a duplicate angry pose');
  assert.equal(tomatoIdles.includes('dozeOff'), false, 'Tomato Boy should not list a duplicate sleep pose');
  for (const id of ['tomatoCry', 'tomatoThumbsUp', 'tomatoSassy', 'tomatoFlex', 'tomatoDrool'] as const) {
    assert.ok(tomatoIdles.includes(id), `Tomato Boy must expose the distinct ${id} pose`);
  }
  assert.equal(reactionSprite('tomato_boy', 'idea'), '/sprites/tomato_boy_thumbs_up.webp');
  assert.equal(reactionSprite('tomato_boy', 'spark'), '/sprites/tomato_boy_flex.webp');

  const owlCat = getChibiById('owl_black_cat');
  assert.equal(owlCat.name, 'Owl Black Cat');
  assert.equal(owlCat.group, 'Sinh vật nhỏ');
  assert.equal(owlCat.isNew, undefined);
  assert.ok(owlCat.quadrupedLegRig, 'Owl Black Cat must use real 4-legged quadrupedLegRig');
  assert.notEqual(owlCat.walkAlternateMirror, true, 'Owl Black Cat must not mirror-swap while walking');
  assert.ok(owlCat.image.includes('owl_cat_orig_base'), 'Owl Black Cat base must use original hollow yellow-ring eyes');
  assert.ok(owlCat.poseSprites?.angry?.includes('owl_cat_angry_puffed'), 'Owl Black Cat angry pose must use puffed spiky fur sprite');
  assert.ok(owlCat.poseSprites?.owlPaperBag && owlCat.poseSprites?.owlCryFlood, 'Owl Black Cat must define LINE sticker poses');
  const owlIdles = getIdleVariantsForCharacter('owl_black_cat').map((v) => v.id);
  assert.ok(owlIdles.includes('owlPaperBag'));
  assert.ok(owlIdles.includes('owlFoodBowl'));
  assert.ok(owlIdles.includes('owlBellyUp'));
  assert.ok(owlIdles.includes('owlLoveHeart'));
  assert.ok(owlIdles.includes('owlCryFlood'));
  assert.ok(owlIdles.includes('angry'));
  assert.equal(owlIdles.includes('owlFlop'), false, 'owlFlop must be removed from Owl Black Cat');
  assert.equal(owlIdles.includes('inspectBoard'), false, 'inspectBoard must be removed from Owl Black Cat');
  assert.equal(owlIdles.includes('shyFidget'), false, 'shyFidget must be removed from Owl Black Cat');
  assert.equal(owlIdles.includes('smugNod'), false, 'smugNod must be removed from Owl Black Cat');

  const v1 = getChibiById('v1_ultra_kill');
  assert.equal(v1.name, 'V1 Ultra Kill');
  assert.equal(v1.group, 'Sinh vật nhỏ');
  assert.equal(v1.isNew, undefined);
  assert.ok(v1.legRig, 'V1 Ultra Kill must use real 2-legged legRig articulation');
  assert.notEqual(v1.walkAlternateMirror, true, 'V1 Ultra Kill must not mirror-swap while walking');
  assert.ok((v1.wormCrawlChance ?? 0) > 0 && (v1.wormCrawlChance ?? 0) < 1, 'V1 must have a probability to crawl like a Larva worm');
  assert.ok(v1.poseSprites?.v1Robot?.includes('v1_poses.webp'), 'V1 robot pose must use dual-pistol combat robot image');
  assert.ok(getCharacterSpriteForIdle(v1, 'angry', false).includes('v1_poses.webp'), 'V1 angry pose must transform into shooting robot');
  assert.ok(v1.poseSprites?.scratchHead?.includes('v1_stand_scratch'), 'V1 scratch head must stand upright with one hand scratching');
  assert.ok(v1.poseSprites?.v1Cry?.includes('v1_crying_larva'), 'V1 cry pose must use crying waterfall sprite');
  const v1Idles = getIdleVariantsForCharacter('v1_ultra_kill').map((v) => v.id);
  assert.ok(v1Idles.includes('v1Robot'));
  assert.ok(v1Idles.includes('v1Cry'));
  assert.ok(v1Idles.includes('angry'));
  assert.equal(v1Idles.includes('larvaWiggle'), false, 'larvaWiggle must be replaced by v1Robot');
  assert.equal(v1Idles.includes('daydream'), false, 'daydream must be replaced by v1Cry');

  // Personality-specific angry animation mapping: every character gets a distinct tailored animation
  const angryClasses = new Set(CHIBI_ROSTER.map((c) => getAngryAnimationForCharacter(c.id).cssClass));
  assert.equal(angryClasses.size, CHIBI_ROSTER.length, 'Every character must have a unique personality-specific angry animation');
  assert.equal(getAngryAnimationForCharacter('nian').isHumanoidFace, true);
  assert.equal(getAngryAnimationForCharacter('dusk').isHumanoidFace, true);
  assert.equal(getAngryAnimationForCharacter('femme_soul').isHumanoidFace, true);
  assert.equal(getAngryAnimationForCharacter('min').isHumanoidFace, true);

  const smallCreatures = CHIBI_ROSTER.filter((c) => c.group === 'Sinh vật nhỏ');
  assert.equal(smallCreatures.length, 12);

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

test('boardSyncLogic: public no-host, private creator-first host, clamping, and layer ordering', () => {
  assert.equal(resolveRoomHost([]), null);
  assert.equal(resolveRoomHost(['u1']), 'u1');
  assert.equal(resolveRoomHost(['u1', 'u2', 'u3'], 'PRIV-1'), 'u1');
  assert.equal(resolveRoomHost(['u2', 'u3'], 'PRIV-1'), 'u2');
  assert.equal(resolveRoomHost(['u1', 'u2'], 'ANVA-PUBLIC'), null);
  assert.equal(resolveRoomHost(['u1', 'u2'], 'ANVA-STUDY'), null);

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

  // 3. Uniform colored studio matte (e.g. sage green around V1 robot) is also flood-filled cleanly
  const matteData = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = x >= 4 && x <= 7 && y >= 4 && y <= 7;
      matteData[i] = inside ? 40 : 88;
      matteData[i + 1] = inside ? 86 : 122;
      matteData[i + 2] = inside ? 168 : 94;
      matteData[i + 3] = 255;
    }
  }
  const matteChanged = removeSolidBackgroundFromImageData(matteData, w, h);
  assert.equal(matteChanged, true, 'Uniform colored studio matte must be removed');
  assert.equal(matteData[(0 * w + 0) * 4 + 3], 0, 'Colored matte corner must become transparent');
  assert.equal(matteData[(5 * w + 5) * 4 + 3], 255, 'Blue robot body inside matte must remain opaque');

  // 4. Panel crop hash parser slices multi-panel sticker strips accurately
  const parsedCrop = parseSpriteCropSpec('/assets/aistudio/image_7071c9a3.png#crop=0.33,0.0,0.33,1.0');
  assert.equal(parsedCrop.baseUrl, '/assets/aistudio/image_7071c9a3.png');
  assert.deepEqual(parsedCrop.crop, { x: 0.33, y: 0, w: 0.33, h: 1 });
  assert.equal(parseSpriteCropSpec('/assets/aistudio/main_355b8e2b.png').crop, null);
});

test('accountDatabase: registration, scrypt login, session revocation, profile sync, and strict board owner isolation', () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper-secret' });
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
      roomId: 'ANVA-PUBLIC',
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

test('accountDatabase hybrid Firebase Auth: upserts Firebase user, links verified email safely, blocks unverified takeover & password bypass', () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper-hybrid' });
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

    // 2. Existing local account with saved board gets linked ONLY when Firebase emailVerified === true
    const localReg = db.registerUser({
      username: 'existing_local',
      email: 'linked@anva.local',
      password: 'LocalPassword123!',
    });
    const localBoard = db.saveUserBoard(localReg.user.id, {
      roomId: 'ANVA-PUBLIC',
      title: 'Existing Local Board',
      documentJson: JSON.stringify({ version: 1, strokes: [], texts: [], images: [], shapes: [] }),
    });

    // Unverified email attempt MUST NOT hijack existing local account
    assert.throws(() =>
      db.upsertFirebaseUser({
        firebaseUid: 'fb_uid_unverified',
        email: 'linked@anva.local',
        emailVerified: false,
        displayName: 'Attacker',
      })
    );

    // Verified email links cleanly, preserves existing saved boards, AND revokes pre-registered password & sessions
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
    assert.equal(
      db.verifySessionToken(localReg.token),
      null,
      'Pre-existing local sessions must be revoked when Google/Firebase links an email account'
    );
    assert.throws(
      () => db.loginUser({ identifier: 'linked@anva.local', password: 'LocalPassword123!' }),
      'Pre-registered local password must be disabled when Google/Firebase links an email account'
    );
  } finally {
    db.close();
  }
});

test('boardFonts categories: exposes App Default, Canva, and Google font groups with valid font definitions', () => {
  assert.deepEqual(
    FONT_CATEGORY_META.map((c) => c.id),
    ['app', 'canva', 'google', 'anva']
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
    const minimumShadowLift = c.id === 'shizuku' ? 2 : 6;
    assert.ok(c.shadowConfig && c.shadowConfig.liftPx >= minimumShadowLift, `${c.name} must define calibrated shadowConfig`);
  }

  // Strict restricted placement: blocks objects overlapping ANY barrier zone or outside 5000x5000
  const oobCheck = checkRectRestrictedPlacement(-20, 400, 180, 120, barriers, [{ id: 'u1', name: 'Nian' }]);
  assert.equal(oobCheck.blocked, true);
  assert.equal(oobCheck.reason, 'out-of-bounds');

  const overflowCheck = checkRectRestrictedPlacement(4900, 4900, 200, 180, barriers, [{ id: 'u1', name: 'Nian' }]);
  assert.equal(overflowCheck.blocked, true);
  assert.equal(overflowCheck.reason, 'out-of-bounds');

  // Draw-over over legacy barriers is allowed inside 5000x5000; only out-of-bounds is blocked
  const barrierOverlap = checkRectRestrictedPlacement(1080, 1050, 120, 80, barriers, [{ id: 'u1', name: 'Nian' }]);
  assert.equal(barrierOverlap.blocked, false);
  assert.equal(barrierOverlap.reason, null);

  const clearDrop = checkRectRestrictedPlacement(2000, 2000, 180, 120, barriers, [{ id: 'u1', name: 'Nian' }]);
  assert.equal(clearDrop.blocked, false);
  assert.equal(clearDrop.reason, null);
});

test('new roster (Herstam, Rukia, Tieu Dat, Main Nu) & secret 7-animation couple proximity engine', () => {
  // 1. Verify all 4 new characters, smooth 2-leg rigs, and signature poses
  const herstam = getChibiById('herstam');
  assert.equal(herstam.name, 'Chuột Herstam');
  assert.equal(herstam.group, 'Sinh vật nhỏ');
  assert.equal(herstam.isNew, undefined);
  assert.ok(herstam.legRig, 'Chuột Herstam must have real 2-foot legRig');
  assert.equal(herstam.walkMotionClass, 'animate-usagi-waddle');
  const herstamIdles = getIdleVariantsForCharacter('herstam').map((v) => v.id);
  assert.ok(herstamIdles.includes('calmBreathe') && herstamIdles.includes('herstamNerd') && herstamIdles.includes('herstamSaiyan') && herstamIdles.includes('herstamFairy'));
  assert.ok(herstamIdles.includes('angry'));

  const rukia = getChibiById('rukia');
  assert.equal(rukia.name, 'Rukia');
  assert.equal(rukia.group, 'Nhân vật chính');
  assert.equal(rukia.isNew, undefined);
  assert.ok(rukia.legRig, 'Rukia must have smooth 2-leg legRig');
  assert.ok(rukia.poseSprites?.rukiaSeductive?.includes('rukia_chibi_seductive'), 'Rukia seductive pose must use pink loungewear sitting art');
  assert.equal(getAngryAnimationForCharacter('rukia').isHumanoidFace, true);
  const rukiaIdles = getIdleVariantsForCharacter('rukia').map((v) => v.id);
  assert.ok(rukiaIdles.includes('rukiaSeductive') && rukiaIdles.includes('rukiaIceDance') && rukiaIdles.includes('rukiaChappy'));

  const tieuDat = getChibiById('tieu_dat');
  assert.equal(tieuDat.name, 'Tiêu Dật');
  assert.equal(tieuDat.group, 'Nhân vật chính');
  assert.equal(tieuDat.isNew, undefined);
  assert.ok(tieuDat.legRig, 'Tiêu Dật must have smooth 2-leg legRig');
  const tieuDatWalk = getKeyframesForCharacter('humanoid', 'tieu_dat');
  assert.equal(tieuDatWalk.length, 8);
  assert.ok(Math.abs(tieuDatWalk[0].leftAngleDeg) < Math.abs(HUMANOID_WALK_KEYFRAMES[0].leftAngleDeg));
  assert.equal(tieuDatWalk[0].frontLeg, 'left');
  assert.equal(tieuDatWalk[4].frontLeg, 'right');
  assert.equal(getAngryAnimationForCharacter('tieu_dat').isHumanoidFace, true);
  const tieuDatIdles = getIdleVariantsForCharacter('tieu_dat').map((v) => v.id);
  assert.ok(tieuDatIdles.includes('tieuDatIris') && tieuDatIdles.includes('tieuDatSmirk') && tieuDatIdles.includes('tieuDatJacket'));

  const mainNu = getChibiById('main_nu');
  assert.equal(mainNu.name, 'Main Nữ');
  assert.equal(mainNu.group, 'Nhân vật chính');
  assert.equal(mainNu.isNew, undefined);
  assert.ok(mainNu.legRig, 'Main Nữ must have smooth 2-leg legRig');
  assert.equal(mainNu.displayScale, 1, 'Main Nữ should use the original app display size');
  assert.equal(tieuDat.displayScale, 1.08, 'Tiêu Dật should be slightly taller in the app');
  const mainNuWalk = getKeyframesForCharacter('humanoid', 'main_nu');
  assert.equal(mainNuWalk.length, 8);
  assert.ok(Math.abs(mainNuWalk[0].leftAngleDeg) < Math.abs(tieuDatWalk[0].leftAngleDeg));
  assert.equal(mainNuWalk[0].frontLeg, 'left');
  assert.equal(mainNuWalk[4].frontLeg, 'right');
  assert.equal(getAngryAnimationForCharacter('main_nu').isHumanoidFace, true);
  const mainNuIdles = getIdleVariantsForCharacter('main_nu').map((v) => v.id);
  assert.ok(mainNuIdles.includes('mainNuTwirl') && mainNuIdles.includes('mainNuBloom') && mainNuIdles.includes('mainNuHeart'));

  // 2. Secret couple proximity engine: strict pair matching, 7 animations, ~1 min (60s) dwell
  assert.equal(COUPLE_INTERACTIONS.length, 7);
  assert.equal(COUPLE_TRIGGER_DWELL_SECONDS, 60);
  assert.equal(isSecretCouplePair('tieu_dat', 'main_nu'), true);
  assert.equal(isSecretCouplePair('main_nu', 'tieu_dat'), true);
  assert.equal(isSecretCouplePair('tieu_dat', 'rukia'), false);
  assert.equal(isSecretCouplePair('main_nu', 'nian'), false);
  assert.equal(isSecretCouplePair('tieu_dat', 'tieu_dat'), false);
  assert.equal(isSecretCouplePair('main_nu', 'main_nu'), false);

  // Non-couple pair standing close for 120s MUST NEVER trigger
  let nonCoupleState = createInitialCoupleProximityState();
  for (let s = 1; s <= 120; s++) {
    nonCoupleState = stepCoupleProximityState(
      nonCoupleState,
      [
        { id: 'u1', avatarId: 'tieu_dat', x: 2500, y: 2500, isMoving: false },
        { id: 'u2', avatarId: 'rukia', x: 2560, y: 2500, isMoving: false },
      ],
      1,
      s * 1000,
      0.2
    );
  }
  assert.equal(nonCoupleState.activeEvent, null, 'Non-couple pair must never trigger couple animations');

  // Tiêu Dật + Main Nữ standing close: NO trigger at 59s, TRIGGERS at 60s
  let coupleState = createInitialCoupleProximityState();
  for (let s = 1; s <= 59; s++) {
    coupleState = stepCoupleProximityState(
      coupleState,
      [
        { id: 'u_male', avatarId: 'tieu_dat', x: 2500, y: 2500, isMoving: false },
        { id: 'u_female', avatarId: 'main_nu', x: 2590, y: 2500, isMoving: false },
      ],
      1,
      s * 1000,
      0.15
    );
  }
  assert.equal(coupleState.activeEvent, null, 'Couple must stand together ~1 minute (60s) before triggering');

  coupleState = stepCoupleProximityState(
    coupleState,
    [
      { id: 'u_male', avatarId: 'tieu_dat', x: 2500, y: 2500, isMoving: false },
      { id: 'u_female', avatarId: 'main_nu', x: 2590, y: 2500, isMoving: false },
    ],
    1,
    60_000,
    0.15
  );
  assert.ok(coupleState.activeEvent, 'Couple must trigger a secret interaction at 60s proximity');
  assert.equal(coupleState.activeEvent.maleUserId, 'u_male');
  assert.equal(coupleState.activeEvent.femaleUserId, 'u_female');
  const firstId = coupleState.activeEvent.interactionId;

  // Moving apart immediately cancels active couple interaction & resets dwell timer
  const separated = stepCoupleProximityState(
    coupleState,
    [
      { id: 'u_male', avatarId: 'tieu_dat', x: 2500, y: 2500, isMoving: false },
      { id: 'u_female', avatarId: 'main_nu', x: 2900, y: 2500, isMoving: false },
    ],
    1,
    61_000,
    0.5
  );
  assert.equal(separated.activeEvent, null, 'Separating must cancel active couple interaction');
  assert.equal(Object.keys(separated.pairs).length, 0, 'Separating must reset dwell tracker');

  // Staying together after cooldown triggers a DIFFERENT interaction (no consecutive repeats)
  let stayState = coupleState;
  for (let s = 61; s <= 80; s++) {
    stayState = stepCoupleProximityState(
      stayState,
      [
        { id: 'u_male', avatarId: 'tieu_dat', x: 2500, y: 2500, isMoving: false },
        { id: 'u_female', avatarId: 'main_nu', x: 2590, y: 2500, isMoving: false },
      ],
      1,
      s * 1000,
      0.15
    );
    if (stayState.activeEvent && stayState.activeEvent.startedAt > 60_000) break;
  }
  assert.ok(stayState.activeEvent && stayState.activeEvent.interactionId !== firstId, 'Next secret couple animation must differ from previous');
});

test('8-frame Nian/Dusk-style walk-cycle sprites, open-bottom white hamster protection, Main Nu facing, calm speeds, and bespoke angry sprites', () => {
  // 1. 8-frame Richard Williams walk-cycle keyframes are complete, symmetric, and alternate front legs cleanly
  assert.equal(WALK_CYCLE_FRAME_COUNT, 8);
  assert.equal(HUMANOID_WALK_KEYFRAMES.length, 8);
  assert.equal(WADDLE_WALK_KEYFRAMES.length, 8);

  const tieuDat = getChibiById('tieu_dat');
  for (const style of ['humanoid', 'waddle', 'drunk'] as const) {
    const kfs = getKeyframesForStyle(style);
    assert.equal(kfs.length, 8, `${style} must expose 8 smooth animation frames`);
    assert.equal(kfs[0].frontLeg, 'left');
    assert.equal(kfs[4].frontLeg, 'right');
    for (const kf of kfs) {
      assert.ok(Number.isFinite(kf.leftAngleDeg) && Number.isFinite(kf.rightAngleDeg));
      assert.ok(Math.abs(kf.leftAngleDeg) <= 16 && Math.abs(kf.rightAngleDeg) <= 16);
    }
  }

  // 2. Humanoid vs creature walk styles, frame intervals, and calm vs playful walk speeds
  assert.equal(getWalkCycleStyleForCharacter(tieuDat), 'humanoid');
  // Authored walkers use one sheet each; the step interval sets CSS playback.
  for (const id of ['tieu_dat', 'main_nu', 'femme_soul']) {
    const character = getChibiById(id);
    const interval = getWalkFrameIntervalMs('humanoid', id);
    assert.equal(interval, 100);
    assert.equal(character.walkFrameIntervalMs, interval);
    assert.ok(character.walkSpriteSheet, `${id} needs a dedicated WebP sheet`);
    assert.equal(character.walkSprites, undefined);
    assert.equal(8 * interval, 800);
  }
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('nian')), 'humanoid');
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('dusk')), 'humanoid');
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('usagi')), 'waddle');
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('herstam')), 'waddle');
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('owl_black_cat')), 'quadruped');
  assert.equal(getWalkCycleStyleForCharacter(getChibiById('v1_ultra_kill'), { isWormCrawling: true }), 'worm');
  assert.ok(
    getWalkFrameIntervalMs('humanoid') > getWalkFrameIntervalMs('waddle'),
    'Humanoids walk with calmer, more graceful stride cadence than playful creatures'
  );

  assert.equal(getCharacterWalkSpeed('tieu_dat'), HUMANOID_WALK_SPEED);
  assert.equal(getCharacterWalkSpeed('main_nu'), HUMANOID_WALK_SPEED);
  assert.equal(getCharacterWalkSpeed('usagi'), CREATURE_WALK_SPEED);
  assert.equal(getCharacterWalkSpeed('herstam'), CREATURE_WALK_SPEED);
  assert.ok(HUMANOID_WALK_SPEED < CREATURE_WALK_SPEED, 'Humanoids must walk more calmly than funny creatures');

  // 3. Main Nu defaultFacing fixed to right so she faces her movement direction
  const mainNu = getChibiById('main_nu');
  assert.equal(mainNu.defaultFacing, 'right');
  assert.equal(shouldFlipSprite('right', mainNu.defaultFacing), false);
  assert.equal(shouldFlipSprite('left', mainNu.defaultFacing), true);

  // 4. V1 Ultra Kill uses faithful reference artwork, Owl Black Cat uses full-size cry/love, Herstam uses full-size solid-white meme art
  const v1 = getChibiById('v1_ultra_kill');
  assert.ok(v1.image.includes('v1_base.png'));
  const owl = getChibiById('owl_black_cat');
  assert.ok(owl.poseSprites?.owlCryFlood?.includes('owl_cat_cry_love_pair'));
  assert.ok(owl.poseSprites?.owlLoveHeart?.includes('owl_cat_cry_love_pair'));
  const herstam = getChibiById('herstam');
  assert.ok(herstam.image.includes('herstam_fullsize_meme'));

  // 5. All 7 humanoid characters have bespoke drawn angry sprites (no floating SVG overlay!)
  for (const id of ['nian', 'dusk', 'femme_soul', 'min', 'rukia', 'tieu_dat', 'main_nu']) {
    const ch = getChibiById(id);
    assert.ok(
      ch.poseSprites?.angry && ch.poseSprites.angry !== ch.image,
      `${id} must have a bespoke drawn angry sprite`
    );
  }

  // 6. Open-bottom white hamster sticker cutout keeps white interior 100% opaque while removing outer corners
  const w = 32;
  const h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Fill entire image white
  for (let i = 0; i < w * h * 4; i += 4) {
    rgba[i] = 255;
    rgba[i + 1] = 255;
    rgba[i + 2] = 255;
    rgba[i + 3] = 255;
  }
  // Draw an upside-down U-shaped black outline (open at the bottom y=31!) from x=8..23, y=6..31
  const setBlack = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    rgba[idx] = 20;
    rgba[idx + 1] = 20;
    rgba[idx + 2] = 20;
    rgba[idx + 3] = 255;
  };
  for (let x = 8; x <= 23; x++) setBlack(x, 6);
  for (let y = 6; y <= 31; y++) {
    setBlack(8, y);
    setBlack(23, y);
  }

  const changed = removeSolidBackgroundFromImageData(rgba, w, h);
  assert.equal(changed, true);
  // Outside corner must be transparent
  assert.equal(rgba[3], 0, 'Top-left outer corner must be transparent');
  // Interior white belly at (15, 20) MUST stay 100% solid opaque white!
  const bellyIdx = (20 * w + 15) * 4;
  assert.equal(rgba[bellyIdx + 3], 255, 'Open-bottom white hamster belly must remain 100% opaque');
});

test('Rabbit Hole Miku character (Nian/Dusk style) uses its six stickers only in the state picker', () => {
  const miku = getChibiById('miku');
  assert.equal(miku.id, 'miku');
  assert.equal(miku.name, 'Miku');
  assert.equal(miku.group, 'Nhân vật chính');
  assert.equal(miku.defaultFacing, 'left');
  assert.ok(miku.legRig, 'Miku must have a Nian/Dusk-style 2-leg walk rig');
  assert.equal(getCharacterWalkSpeed('miku'), HUMANOID_WALK_SPEED);
  assert.ok(miku.poseSprites?.mikuHeart && miku.poseSprites?.mikuDonut && miku.poseSprites?.mikuExcited);
  assert.ok(miku.poseSprites?.angry && miku.poseSprites.angry !== miku.image);

  const mikuIdles = getIdleVariantsForCharacter('miku').map((v) => v.id);
  for (const id of ['mikuHeart', 'mikuDonut', 'mikuExcited', 'mikuTease', 'angry'] as const) {
    assert.ok(mikuIdles.includes(id), `Miku idle pool must include ${id}`);
  }
  assert.equal(getAngryAnimationForCharacter('miku').isHumanoidFace, true);

  const thumbnails = Object.values(miku.poseThumbnails ?? {});
  assert.equal(thumbnails.length, 6);
  assert.ok(thumbnails.every(url => url.startsWith('/sprites/miku_emoji_') && url.endsWith('.webp')));
  for (const rx of REACTION_OPTIONS) {
    const pose = getReactionIdle('miku', rx);
    assert.ok(mikuIdles.includes(pose));
    assert.ok(!getCharacterSpriteForIdle(miku, pose, false).includes('_emoji_'));
  }
});


