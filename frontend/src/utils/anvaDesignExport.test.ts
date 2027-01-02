import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPdfFromJpegPages,
  buildPptxArchive,
  buildZipArchive,
  crc32,
  sanitizeExportFileName,
} from './anvaDesignExport';
import { createDocumentFromTemplate } from './anvaDesignLogic';

const decoder = new TextDecoder('utf-8', { fatal: false });

describe('anvaDesignExport', () => {
  it('sanitizeExportFileName handles Vietnamese titles and special characters', () => {
    assert.equal(sanitizeExportFileName('Thiết kế Slide 2027!', 'pptx'), 'thiet-ke-slide-2027.pptx');
    assert.equal(sanitizeExportFileName('   ', '.PDF'), 'anva-design.pdf');
    assert.equal(sanitizeExportFileName('Poster Sự Kiện', 'anvadesign.json'), 'poster-su-kien.anvadesign.json');
  });

  it('crc32 and buildZipArchive produce a valid PKZIP archive', () => {
    const checkBytes = new TextEncoder().encode('123456789');
    assert.equal(crc32(checkBytes), 0xcbf43926);

    const zip = buildZipArchive([
      { name: 'hello.txt', data: new TextEncoder().encode('hello anva') },
      { name: 'dir/page2.txt', data: new TextEncoder().encode('slide two') },
    ]);
    // Local file header signature: PK\x03\x04
    assert.equal(zip[0], 0x50);
    assert.equal(zip[1], 0x4b);
    assert.equal(zip[2], 0x03);
    assert.equal(zip[3], 0x04);
    const asText = decoder.decode(zip);
    assert.ok(asText.includes('hello.txt'));
    assert.ok(asText.includes('hello anva'));
    assert.ok(asText.includes('dir/page2.txt'));
    // EOCD signature: PK\x05\x06
    const eocdIdx = zip.length - 22;
    assert.equal(zip[eocdIdx], 0x50);
    assert.equal(zip[eocdIdx + 1], 0x4b);
    assert.equal(zip[eocdIdx + 2], 0x05);
    assert.equal(zip[eocdIdx + 3], 0x06);
  });

  it('buildPdfFromJpegPages creates valid multi-page PDF 1.4 with exact MediaBox and xref', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages(
      [
        { widthPx: 1280, heightPx: 720, imageWidthPx: 1920, imageHeightPx: 1080, jpegBytes: fakeJpeg },
        { widthPx: 1280, heightPx: 720, imageWidthPx: 1920, imageHeightPx: 1080, jpegBytes: fakeJpeg },
      ],
      'Slide Anva Design'
    );
    const text = decoder.decode(pdf);
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.includes('/Count 2'));
    assert.ok(text.includes('/MediaBox [0 0 960 540]'));
    assert.ok(text.includes('/Filter /DCTDecode'));
    assert.ok(text.includes('xref'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
  });

  it('buildPptxArchive creates valid editable and flattened PPTX OOXML packages', () => {
    const doc = createDocumentFromTemplate('pitch-slide');

    // Editable mode
    const editablePptx = buildPptxArchive(
      doc,
      doc.pages.map((page) => ({ page })),
      'editable'
    );
    assert.equal(editablePptx[0], 0x50);
    assert.equal(editablePptx[1], 0x4b);
    const editableText = decoder.decode(editablePptx);
    assert.ok(editableText.includes('[Content_Types].xml'));
    assert.ok(editableText.includes('ppt/presentation.xml'));
    assert.ok(editableText.includes('cx="12192000" cy="6858000"'));
    assert.ok(editableText.includes('ppt/slides/slide1.xml'));
    assert.ok(editableText.includes('ppt/slides/slide2.xml'));
    assert.ok(editableText.includes('Thiết kế nhanh'));

    // Flattened mode
    const fakeSlideJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const flattenedPptx = buildPptxArchive(
      doc,
      doc.pages.map((page) => ({
        page,
        flattenedImageBytes: fakeSlideJpeg,
        flattenedExt: 'jpg',
      })),
      'flattened'
    );
    const flattenedText = decoder.decode(flattenedPptx);
    assert.ok(flattenedText.includes('ppt/media/slide1.jpg'));
    assert.ok(flattenedText.includes('<p:pic>'));
  });
});
