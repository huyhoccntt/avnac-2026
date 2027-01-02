import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alignSelectedGroup,
  defaultMeasureTextWidth,
  runSmartAutoFit,
} from './anvaDesignAutoFit';
import {
  createShapeElement,
  createTextElement,
  type DesignTextElement,
} from './anvaDesignLogic';

describe('anvaDesignAutoFit', () => {
  it('smart mode harmonizes font, builds hierarchy, centers boxes, and removes overlap', () => {
    const headline = createTextElement(
      {
        id: 't1',
        text: 'DESIGN MODE',
        x: 200,
        y: 220,
        width: 720,
        height: 110,
        fontSize: 72,
        fontFamily: '"Montserrat", sans-serif',
        bold: true,
        align: 'center',
      },
      1280,
      720
    );
    const subtitle = createTextElement(
      {
        id: 't2',
        text: 'LÀM POWER POINT TRÊN WEB',
        x: 245,
        y: 295, // intentionally overlapping headline box!
        width: 680,
        height: 90,
        fontSize: 38,
        fontFamily: '"Playfair Display", Georgia, serif',
        bold: false,
        align: 'left',
      },
      1280,
      720
    );

    const res = runSmartAutoFit(
      [headline, subtitle],
      1280,
      720,
      'smart',
      defaultMeasureTextWidth
    );
    const u1 = res.updatedById.get('t1') as DesignTextElement;
    const u2 = res.updatedById.get('t2') as DesignTextElement;
    assert.ok(u1 && u2);

    // Same harmonized font & alignment
    assert.equal(u1.fontFamily, u2.fontFamily);
    assert.equal(u1.align, 'center');
    assert.equal(u2.align, 'center');

    // Clear hierarchy
    assert.ok(u1.fontSize > u2.fontSize);

    // Exact same horizontal center axis
    assert.equal(Math.round(u1.x + u1.width * 0.5), Math.round(u2.x + u2.width * 0.5));

    // Zero vertical overlap
    assert.ok(u2.y >= u1.y + u1.height);

    // Clamped inside canvas bounds
    assert.ok(u1.x >= 24 && u1.x + u1.width <= 1256);
    assert.ok(u2.x >= 24 && u2.x + u2.width <= 1256);
    assert.ok(u1.y >= 24 && u2.y + u2.height <= 696);
  });

  it('optical-lockup mode matches rendered optical widths edge-to-edge with zero overlap', () => {
    const t1 = createTextElement(
      { id: 'l1', text: 'ANVA WORLD', x: 200, y: 180, width: 600, height: 100, fontSize: 64 },
      1280,
      720
    );
    const t2 = createTextElement(
      {
        id: 'l2',
        text: 'DESIGN STUDIO EXPERIENCE',
        x: 200,
        y: 250,
        width: 600,
        height: 80,
        fontSize: 40,
      },
      1280,
      720
    );

    const res = runSmartAutoFit(
      [t1, t2],
      1280,
      720,
      'optical-lockup',
      defaultMeasureTextWidth
    );
    const u1 = res.updatedById.get('l1') as DesignTextElement;
    const u2 = res.updatedById.get('l2') as DesignTextElement;
    assert.ok(u1 && u2);
    assert.equal(u1.width, u2.width);
    assert.equal(u1.fontFamily, u2.fontFamily);
    assert.ok(u1.fontSize > u2.fontSize); // shorter line scales larger than longer line
    assert.ok(u2.y >= u1.y + u1.height);

    const w1 = defaultMeasureTextWidth(u1.text, u1.fontFamily, u1.fontSize, u1.bold, u1.italic);
    const w2 = defaultMeasureTextWidth(u2.text, u2.fontFamily, u2.fontSize, u2.bold, u2.italic);
    assert.ok(Math.abs(w1 - w2) <= w1 * 0.08, `Expected optical widths close: ${w1} vs ${w2}`);
  });

  it('uniform mode equalizes fontFamily, fontSize, alignment, and even spacing', () => {
    const a = createTextElement(
      { id: 'u1', text: 'Mục một', x: 100, y: 100, fontSize: 28, fontFamily: '"Montserrat", sans-serif', align: 'left' },
      1280,
      720
    );
    const b = createTextElement(
      { id: 'u2', text: 'Mục hai dài hơn', x: 140, y: 115, fontSize: 44, fontFamily: '"Lora", serif', align: 'right' },
      1280,
      720
    );
    const c = createTextElement(
      { id: 'u3', text: 'Mục ba', x: 120, y: 200, fontSize: 20, fontFamily: '"Inter", sans-serif', align: 'center' },
      1280,
      720
    );

    const res = runSmartAutoFit([a, b, c], 1280, 720, 'uniform', defaultMeasureTextWidth);
    const ua = res.updatedById.get('u1') as DesignTextElement;
    const ub = res.updatedById.get('u2') as DesignTextElement;
    const uc = res.updatedById.get('u3') as DesignTextElement;
    assert.equal(ua.fontFamily, ub.fontFamily);
    assert.equal(ub.fontFamily, uc.fontFamily);
    assert.equal(ua.fontSize, 28);
    assert.equal(ub.fontSize, 28);
    assert.equal(uc.fontSize, 28);
    assert.equal(ua.align, ub.align);
    assert.equal(ub.align, uc.align);
    const gap1 = ub.y - (ua.y + ua.height);
    const gap2 = uc.y - (ub.y + ub.height);
    assert.equal(gap1, gap2);
    assert.ok(gap1 >= 12);
  });

  it('tidy mode separates overlapping mixed elements and aligns cross-axis', () => {
    const s1 = createShapeElement('rect', { id: 's1', x: 100, y: 200, width: 120, height: 120 }, 1280, 720);
    const s2 = createShapeElement('ellipse', { id: 's2', x: 150, y: 240, width: 100, height: 100 }, 1280, 720);
    const s3 = createTextElement({ id: 's3', text: 'Label', x: 200, y: 210, width: 140, height: 50 }, 1280, 720);

    const res = runSmartAutoFit([s1, s2, s3], 1280, 720, 'tidy', defaultMeasureTextWidth);
    const items = [res.updatedById.get('s1')!, res.updatedById.get('s2')!, res.updatedById.get('s3')!];
    assert.equal(items.length, 3);
    // Horizontal layout aligns vertical centers and separates x cleanly
    const sorted = items.sort((a, b) => a.x - b.x);
    assert.ok(sorted[1].x >= sorted[0].x + sorted[0].width + 16);
    assert.ok(sorted[2].x >= sorted[1].x + sorted[1].width + 16);
    assert.equal(Math.round(sorted[0].y + sorted[0].height * 0.5), Math.round(sorted[1].y + sorted[1].height * 0.5));
  });

  it('skips locked elements and alignSelectedGroup aligns relative to group bounds', () => {
    const locked = createTextElement(
      { id: 'lk', text: 'Locked', x: 100, y: 100, width: 200, height: 60, locked: true },
      1280,
      720
    );
    const a = createTextElement({ id: 'a', text: 'One', x: 200, y: 200, width: 200, height: 60 }, 1280, 720);
    const b = createTextElement({ id: 'b', text: 'Two', x: 400, y: 300, width: 300, height: 80 }, 1280, 720);

    const fit = runSmartAutoFit([locked, a, b], 1280, 720, 'smart', defaultMeasureTextWidth);
    assert.equal(fit.updatedById.has('lk'), false);
    assert.equal(fit.updatedById.has('a'), true);
    assert.equal(fit.updatedById.has('b'), true);

    const aligned = alignSelectedGroup([locked, a, b], 'left', 1280, 720);
    assert.equal(aligned.has('lk'), false);
    assert.equal(aligned.get('a')!.x, 200);
    assert.equal(aligned.get('b')!.x, 200);
  });
});
