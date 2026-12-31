import assert from 'node:assert/strict';
import test from 'node:test';
import { getChibiById, getCharacterSpriteForIdle } from '../data/chibiRoster';
import { getWalkFrameIntervalMs } from './walkCycleSpriteGen';

test('the three authored walkers use one WebP sheet without PNG frame references', () => {
  for (const id of ['tieu_dat', 'main_nu', 'femme_soul']) {
    const character = getChibiById(id);
    assert.match(character.walkSpriteSheet ?? '', new RegExp(`/sprites/${id}_walk\\.webp`));
    assert.equal(character.walkSprites, undefined);
    assert.equal(character.walkFrameIntervalMs, 100);
    assert.equal(getWalkFrameIntervalMs('humanoid', id), 100);
    assert.equal(getCharacterSpriteForIdle(character, 'daydream', true), character.image);
  }
});
