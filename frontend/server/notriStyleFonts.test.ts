import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_NOTRI_STYLE, getNotriNameFontFamily, NOTRI_NAME_FONT_PRESETS, normalizeNotriStyle } from '../src/utils/notriLogic.ts';
import { sanitizeNotriStylePayload } from './inputSanitizer.ts';

test('name font presets resolve and persist only when PRO access is confirmed', () => {
  assert.equal(NOTRI_NAME_FONT_PRESETS.length, 7);
  for (const preset of NOTRI_NAME_FONT_PRESETS) {
    assert.ok(getNotriNameFontFamily(preset.id).length > 0);
    const style = normalizeNotriStyle({ ...DEFAULT_NOTRI_STYLE, nameFontFamily: preset.id });
    assert.equal(style.nameFontFamily, preset.id);
  }

  const requested = { ...DEFAULT_NOTRI_STYLE, nameFontFamily: 'oswald' as const };
  assert.equal(sanitizeNotriStylePayload(requested, { allowCustomNameFont: false }).nameFontFamily, 'harmony');
  assert.equal(sanitizeNotriStylePayload(requested, { allowCustomNameFont: true }).nameFontFamily, 'oswald');
  assert.equal(
    sanitizeNotriStylePayload({ ...requested, nameFontFamily: 'unknown-font' } as never, { allowCustomNameFont: true }).nameFontFamily,
    'harmony',
  );
});
