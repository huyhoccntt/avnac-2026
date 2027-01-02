import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseStudioProjectFile,
  serializeStudioProjectFile,
  type ProStudioDraftRecord,
} from './proStudioDrafts';

describe('proStudioDrafts project file helpers', () => {
  it('round-trips layered .anvastudio.json with filters, paperId, and layer flags', () => {
    const record: ProStudioDraftRecord = {
      id: 'default',
      version: 2,
      projectName: 'Minh họa nhân vật',
      width: 1280,
      height: 800,
      activeLayerId: 'layer_2',
      fgColor: '#2563EB',
      bgColor: '#FFFFFF',
      paperId: 'watercolor_cold',
      layerFilters: {
        layer_2: [
          {
            uid: 'fx_1',
            filterId: 'exposure',
            nameVi: 'Phơi sáng',
            enabled: true,
            opacity: 0.85,
            params: { exposure: 0.2 },
          },
        ],
      },
      layers: [
        {
          meta: {
            id: 'layer_1',
            name: 'Lineart',
            visible: true,
            locked: false,
            alphaLock: true,
            clipped: false,
            isReference: true,
            opacity: 1,
            blendMode: 'source-over',
          },
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        },
        {
          meta: {
            id: 'layer_2',
            name: 'Tô màu',
            visible: false,
            locked: true,
            alphaLock: false,
            clipped: true,
            isReference: false,
            opacity: 0.75,
            blendMode: 'multiply',
          },
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        },
      ],
      savedAt: '2027-01-02T06:00:00.000Z',
    };

    const json = serializeStudioProjectFile(record);
    assert.ok(json.includes('anva-studio-project'));

    const parsed = parseStudioProjectFile(json);
    assert.ok(parsed);
    assert.equal(parsed.projectName, 'Minh họa nhân vật');
    assert.equal(parsed.paperId, 'watercolor_cold');
    assert.equal(parsed.activeLayerId, 'layer_2');
    assert.equal(parsed.layers.length, 2);
    assert.equal(parsed.layers[0].meta.isReference, true);
    assert.equal(parsed.layers[0].meta.alphaLock, true);
    assert.equal(parsed.layers[1].meta.visible, false);
    assert.equal(parsed.layers[1].meta.locked, true);
    assert.equal(parsed.layers[1].meta.clipped, true);
    assert.equal(parsed.layers[1].meta.blendMode, 'multiply');
    assert.equal(parsed.layerFilters?.layer_2?.[0]?.filterId, 'exposure');
  });

  it('parseStudioProjectFile safely rejects malformed or empty payloads', () => {
    assert.equal(parseStudioProjectFile('not-json'), null);
    assert.equal(parseStudioProjectFile('{}'), null);
    assert.equal(parseStudioProjectFile('{"layers":[]}'), null);
    assert.equal(parseStudioProjectFile('{"layers":[{"meta":{}}]}'), null);
  });
});
