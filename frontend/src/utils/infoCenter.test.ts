import assert from 'node:assert/strict';
import test from 'node:test';
import { hasMeaningfulBoardContent } from '../services/privateRoomDrafts';
import { parseBoardDocument, serializeBoardDocument } from './boardSerializer';
import {
  hasCustomInfoCenterContent,
  INFO_CENTER_LIMITS,
  INFO_CENTER_PRESETS,
  sanitizeInfoCenterNotice,
} from './infoCenter';
import { translateClientEmit } from './realtimeProtocol';

test('infoCenter: sanitizeInfoCenterNotice normalizes, strips control chars, enforces limits, and resets empty payloads to null', () => {
  assert.equal(sanitizeInfoCenterNotice(null), null);
  assert.equal(sanitizeInfoCenterNotice(undefined), null);
  assert.equal(sanitizeInfoCenterNotice({ layout: 'two-column', leftTitle: '   ', tickerItems: ['  '] }), null);

  const sanitized = sanitizeInfoCenterNotice(
    {
      layout: 'banner',
      stationLabel: `  LỚP TOÁN 12A\u0007  ${'X'.repeat(50)}`,
      leftTitle: '  Thông báo\tquan trọng  ',
      leftBody: 'Dòng 1\r\n\r\n\r\n\r\nDòng 2\u0000ẩn',
      rightTitle: 'Should be ignored in banner mode',
      rightBody: 'Should also be ignored in banner mode',
      tickerItems: [
        '  Tin 1  ',
        '',
        'Tin 2',
        'Tin 3',
        'Tin 4',
        'Tin 5',
        'Tin 6',
        'Tin 7 vượt quá giới hạn',
      ],
    },
    { updatedByName: 'Admin Huy', updatedAt: 1735660800000 }
  );

  assert.ok(sanitized);
  assert.equal(sanitized.layout, 'banner');
  assert.equal(sanitized.stationLabel?.length, INFO_CENTER_LIMITS.stationLabel);
  assert.equal(sanitized.leftTitle, 'Thông báo quan trọng');
  assert.equal(sanitized.leftBody, 'Dòng 1\n\nDòng 2ẩn');
  assert.equal(sanitized.rightTitle, undefined);
  assert.equal(sanitized.rightBody, undefined);
  assert.deepEqual(sanitized.tickerItems, ['Tin 1', 'Tin 2', 'Tin 3', 'Tin 4', 'Tin 5', 'Tin 6']);
  assert.equal(sanitized.updatedByName, 'Admin Huy');
  assert.equal(sanitized.updatedAt, 1735660800000);
  assert.equal(hasCustomInfoCenterContent(sanitized), true);
});

test('infoCenter: all built-in presets sanitize cleanly and preserve custom content', () => {
  assert.ok(INFO_CENTER_PRESETS.length >= 3);
  for (const preset of INFO_CENTER_PRESETS) {
    const clean = sanitizeInfoCenterNotice(preset.notice);
    assert.ok(clean, `Preset ${preset.id} must produce valid notice`);
    assert.equal(hasCustomInfoCenterContent(clean), true);
  }
});

test('infoCenter: boardSerializer and hasMeaningfulBoardContent preserve custom notice', () => {
  const notice = sanitizeInfoCenterNotice(
    {
      layout: 'two-column',
      stationLabel: 'PHÒNG ÔN THI',
      leftTitle: 'Lịch học',
      leftBody: 'Ôn tập chương 3 từ 20:00 đến 21:30.',
      rightTitle: 'Lưu ý',
      rightBody: 'Ghi câu hỏi bằng Sticky Note màu vàng.',
      tickerItems: ['Nghỉ giải lao 5 phút sau mỗi 25 phút học.'],
    },
    { updatedByName: 'Chủ phòng', updatedAt: 1735660800000 }
  );

  assert.equal(hasMeaningfulBoardContent({ strokes: [], texts: [], images: [], shapes: [], barriers: [], infoCenter: notice }), true);
  assert.equal(hasMeaningfulBoardContent({ strokes: [], texts: [], images: [], shapes: [], barriers: [], infoCenter: null }), false);

  const doc = serializeBoardDocument({
    title: 'Phòng ôn thi',
    strokes: [],
    texts: [],
    images: [],
    shapes: [],
    barriers: [],
    infoCenter: notice,
  });

  const roundTripped = parseBoardDocument(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(roundTripped.infoCenter, notice);
});

test('infoCenter: translateClientEmit handles info-center:update broadcast, echo, persistence flag, and reset', () => {
  const sender = { id: 'host-1', name: 'Thầy Huy', avatarId: 'nian', role: 'teacher' as const };
  const nowMs = 1735660900000;

  const updateAction = translateClientEmit(
    'info-center:update',
    {
      layout: 'banner',
      stationLabel: 'LỚP HÓA 11',
      leftTitle: 'Kiểm tra 15 phút',
      leftBody: 'Bắt đầu lúc 19:30, mọi người nộp bài trên bảng.',
    },
    sender,
    nowMs
  );

  assert.ok(updateAction);
  assert.equal(updateAction.broadcastEvent, 'info-center:updated');
  assert.equal(updateAction.localEchoEvent, 'info-center:updated');
  assert.equal(updateAction.mutatesBoard, true);
  assert.deepEqual(updateAction.broadcastPayload, {
    layout: 'banner',
    stationLabel: 'LỚP HÓA 11',
    leftTitle: 'Kiểm tra 15 phút',
    leftBody: 'Bắt đầu lúc 19:30, mọi người nộp bài trên bảng.',
    updatedByName: 'Thầy Huy',
    updatedAt: nowMs,
  });

  const resetAction = translateClientEmit('info-center:update', null, sender, nowMs);
  assert.ok(resetAction);
  assert.equal(resetAction.broadcastEvent, 'info-center:updated');
  assert.equal(resetAction.broadcastPayload, null);
  assert.equal(resetAction.localEchoPayload, null);
  assert.equal(resetAction.mutatesBoard, true);
});
