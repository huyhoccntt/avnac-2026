import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alignElementToCanvas,
  computeSmartSnap,
  createDocumentFromTemplate,
  createShapeElement,
  DESIGN_TEMPLATES,
  duplicateDesignElement,
  reorderDesignElement,
  resolveCanvasFontFamily,
} from './anvaDesignLogic';

describe('anvaDesignLogic', () => {
  it('createDocumentFromTemplate creates valid documents for all starter templates', () => {
    for (const tpl of DESIGN_TEMPLATES) {
      const doc = createDocumentFromTemplate(tpl.id);
      assert.ok(doc.id.startsWith('doc_'));
      assert.equal(doc.width, tpl.width);
      assert.equal(doc.height, tpl.height);
      assert.ok(doc.pages.length >= 1);
      const ids = new Set<string>();
      for (const page of doc.pages) {
        assert.ok(!ids.has(page.id));
        ids.add(page.id);
        for (const el of page.elements) {
          assert.ok(!ids.has(el.id));
          ids.add(el.id);
        }
      }
    }
  });

  it('computeSmartSnap snaps to canvas center, sibling edges, and skips distant targets', () => {
    const snappedCenter = computeSmartSnap(
      { x: 453, y: 200, width: 100, height: 80 }, // center x = 503 vs canvas center 500
      [],
      1000,
      600,
      6
    );
    assert.equal(snappedCenter.x, 450);
    assert.equal(snappedCenter.guides.some((g) => g.axis === 'x' && g.pos === 500), true);

    const snappedSibling = computeSmartSnap(
      { x: 124, y: 200, width: 100, height: 80 },
      [{ x: 120, y: 50, width: 200, height: 60 }],
      1000,
      600,
      6
    );
    assert.equal(snappedSibling.x, 120);
    assert.equal(snappedSibling.guides.some((g) => g.axis === 'x' && g.pos === 120), true);

    const noSnap = computeSmartSnap(
      { x: 300, y: 150, width: 100, height: 80 },
      [{ x: 800, y: 400, width: 50, height: 50 }],
      1000,
      600,
      6
    );
    assert.equal(noSnap.x, 300);
    assert.equal(noSnap.y, 150);
    assert.equal(noSnap.guides.length, 0);
  });

  it('alignElementToCanvas computes all 6 canvas alignments accurately', () => {
    const box = { x: 10, y: 20, width: 200, height: 100 };
    assert.deepEqual(alignElementToCanvas(box, 'left', 1000, 600), { x: 0, y: 20 });
    assert.deepEqual(alignElementToCanvas(box, 'centerH', 1000, 600), { x: 400, y: 20 });
    assert.deepEqual(alignElementToCanvas(box, 'right', 1000, 600), { x: 800, y: 20 });
    assert.deepEqual(alignElementToCanvas(box, 'top', 1000, 600), { x: 10, y: 0 });
    assert.deepEqual(alignElementToCanvas(box, 'centerV', 1000, 600), { x: 10, y: 250 });
    assert.deepEqual(alignElementToCanvas(box, 'bottom', 1000, 600), { x: 10, y: 500 });
  });

  it('reorderDesignElement moves items forward, backward, front, and back', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    assert.deepEqual(reorderDesignElement(list, 'a', 'forward').map((i) => i.id), ['b', 'a', 'c']);
    assert.deepEqual(reorderDesignElement(list, 'c', 'backward').map((i) => i.id), ['a', 'c', 'b']);
    assert.deepEqual(reorderDesignElement(list, 'a', 'front').map((i) => i.id), ['b', 'c', 'a']);
    assert.deepEqual(reorderDesignElement(list, 'c', 'back').map((i) => i.id), ['c', 'a', 'b']);
  });

  it('duplicateDesignElement clones with new ID and offset without mutating source', () => {
    const src = createShapeElement('rect', { x: 100, y: 120, locked: true }, 1280, 720);
    const copy = duplicateDesignElement(src, 30);
    assert.notEqual(copy.id, src.id);
    assert.equal(copy.x, 130);
    assert.equal(copy.y, 150);
    assert.equal(copy.locked, false);
    assert.equal(src.x, 100);
    assert.equal(src.locked, true);
  });

  it('resolveCanvasFontFamily resolves CSS font variables to concrete canvas stacks', () => {
    assert.ok(resolveCanvasFontFamily('var(--font-display)').includes('HarmonyOS Sans'));
    assert.ok(resolveCanvasFontFamily('var(--font-numeric)').includes('Novecento'));
    assert.ok(resolveCanvasFontFamily('var(--font-mono)').includes('Iosevka'));
    assert.equal(resolveCanvasFontFamily("'AnvaFont_a_s_heartbeat', sans-serif"), "'AnvaFont_a_s_heartbeat', sans-serif");
    assert.equal(resolveCanvasFontFamily('"Montserrat", sans-serif'), '"Montserrat", sans-serif');
    assert.ok(resolveCanvasFontFamily('').includes('HarmonyOS Sans'));
  });
});
