import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  ageCategoryFor,
  cleanFileName,
  computeRanks,
  detectFile,
  embedUrl,
  formatRaceTime,
  normalizeBibs,
  parseRaceTime,
  parseVideoUrl,
  slugify,
  stripJpegLocation,
  videoThumbnail,
} from '../src/modules/content/content.util';
import { genderKey } from '../src/modules/content/results.service';

describe('content: file checks', () => {
  it('detects allowed files from their bytes and refuses everything else', () => {
    assert.equal(detectFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.contentType, 'image/jpeg');
    assert.equal(detectFile(Buffer.from('\x00\x00\x00\x18ftypmp42xxxx', 'latin1'))?.kind, 'VIDEO');
    assert.equal(detectFile(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2]))?.ext, 'webm');
    assert.equal(detectFile(Buffer.from('%PDF-1.7 ...'))?.kind, 'DOCUMENT');
    assert.equal(detectFile(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]))?.ext, 'zip');
    assert.equal(detectFile(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null, 'SVG is never accepted');
    assert.equal(detectFile(Buffer.from('<html><script>alert(1)</script>')), null);
  });

  it('keeps only a safe file name', () => {
    assert.equal(cleanFileName('C:\\photos\\IMG_0001.JPG'), 'IMG_0001.JPG');
    assert.equal(cleanFileName('../../etc/"passwd"'), 'passwd');
    assert.equal(cleanFileName(''), null);
  });
});

/** A minimal JPEG: SOI, an EXIF APP1 whose IFD0 points at a GPS IFD with one LATITUDE entry, an XMP APP1, then SOS. */
function jpegWithGps(): { jpeg: Buffer; latitude: Buffer } {
  const latitude = Buffer.from([0, 0, 0, 25, 0, 0, 0, 1, 0, 0, 0, 36, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1]); // 3 RATIONALs
  // TIFF (big endian): header(8) + IFD0 at 8 [count 1, entry 0x8825 LONG 1 -> 26, next 0] + GPS IFD at 26 [count 1, entry 2 RATIONAL 3 -> 44, next 0] + data at 44
  const tiff = Buffer.alloc(44 + latitude.length);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x8825, 10);
  tiff.writeUInt16BE(4, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt32BE(26, 18);
  tiff.writeUInt32BE(0, 22);
  tiff.writeUInt16BE(1, 26);
  tiff.writeUInt16BE(2, 28);
  tiff.writeUInt16BE(5, 30);
  tiff.writeUInt32BE(3, 32);
  tiff.writeUInt32BE(44, 36);
  tiff.writeUInt32BE(0, 40);
  latitude.copy(tiff, 44);
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), u16(exif.length + 2), exif]);
  const xmpBody = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPS 25.0</x:xmpmeta>', 'latin1');
  const xmp = Buffer.concat([Buffer.from([0xff, 0xe1]), u16(xmpBody.length + 2), xmpBody]);
  const sos = Buffer.from([0xff, 0xda, 0, 2, 0x11, 0x22, 0xff, 0xd9]);
  return { jpeg: Buffer.concat([Buffer.from([0xff, 0xd8]), app1, xmp, sos]), latitude };
}

function u16(n: number) {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n);
  return b;
}

describe('content: photo location removal', () => {
  it('blanks the GPS block, drops XMP and keeps the image data', () => {
    const { jpeg, latitude } = jpegWithGps();
    assert.ok(jpeg.includes(latitude), 'fixture has a GPS position');
    const out = stripJpegLocation(jpeg);
    assert.ok(!out.includes(latitude), 'GPS position removed');
    assert.ok(!out.toString('latin1').includes('xmpmeta'), 'XMP removed');
    assert.ok(out.toString('latin1').includes('Exif'), 'the rest of EXIF (orientation) is kept');
    assert.deepEqual(out.subarray(-8), Buffer.from([0xff, 0xda, 0, 2, 0x11, 0x22, 0xff, 0xd9]), 'image data untouched');
    assert.deepEqual(out.subarray(0, 2), Buffer.from([0xff, 0xd8]));
  });

  it('leaves other files and broken JPEGs alone', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    assert.equal(stripJpegLocation(png), png);
    const broken = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]);
    assert.doesNotThrow(() => stripJpegLocation(broken));
  });
});

describe('content: video links', () => {
  it('reads YouTube, Vimeo and Cloudflare Stream links', () => {
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/live/dQw4w9WgXcQ']) {
      assert.deepEqual(parseVideoUrl(url), { provider: 'YOUTUBE', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, url);
    }
    assert.equal(parseVideoUrl('https://vimeo.com/76979871')?.id, '76979871');
    assert.equal(parseVideoUrl('https://vimeo.com/76979871/abc123def')?.id, '76979871:abc123def');
    const uid = '5d5bc37ffcf54c9b82e996823bffbb81';
    assert.equal(parseVideoUrl(`https://customer-f33zs165nr7gyfy4.cloudflarestream.com/${uid}/watch`)?.id, `customer-f33zs165nr7gyfy4/${uid}`);
    assert.equal(parseVideoUrl(`https://watch.cloudflarestream.com/${uid}`)?.id, uid);
  });

  it('refuses anything else', () => {
    for (const url of ['https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtube.com/watch?v=short', 'not a url', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ']) {
      assert.equal(parseVideoUrl(url), null, url);
    }
  });

  it('builds embed and thumbnail addresses', () => {
    assert.equal(embedUrl('YOUTUBE', 'dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
    assert.equal(embedUrl('VIMEO', '1:ab12cd'), 'https://player.vimeo.com/video/1?h=ab12cd');
    assert.equal(embedUrl('CLOUDFLARE', 'customer-x/uid'), 'https://customer-x.cloudflarestream.com/uid/iframe');
    assert.equal(videoThumbnail('YOUTUBE', 'dQw4w9WgXcQ'), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    assert.equal(embedUrl(null, null), null);
  });
});

describe('content: text helpers', () => {
  it('slugifies titles', () => {
    assert.equal(slugify('Start Line 2027!'), 'start-line-2027');
    assert.equal(slugify('Café — Finish'), 'cafe-finish');
    assert.equal(slugify('!!!'), 'item');
  });

  it('normalises bib numbers', () => {
    assert.deepEqual(normalizeBibs('101, 2045 ;b-77 101'), ['101', '2045', 'B-77']);
    assert.deepEqual(normalizeBibs(['  7 ', '<script>']), ['7']);
    assert.deepEqual(normalizeBibs(undefined), []);
  });
});

describe('content: race times and ranks', () => {
  it('parses and formats race times', () => {
    assert.equal(parseRaceTime('1:02:03'), 3723);
    assert.equal(parseRaceTime('62:03'), 3723);
    assert.equal(parseRaceTime('01:02:03.7'), 3723);
    assert.equal(parseRaceTime('3723'), 3723);
    assert.equal(parseRaceTime(''), null);
    assert.equal(parseRaceTime(undefined), null);
    assert.ok(Number.isNaN(parseRaceTime('1:75:00')));
    assert.ok(Number.isNaN(parseRaceTime('abc')));
    assert.equal(formatRaceTime(3723), '1:02:03');
    assert.equal(formatRaceTime(null), null);
  });

  it('works out age groups', () => {
    assert.equal(ageCategoryFor('Male', 40), 'M 35-44');
    assert.equal(ageCategoryFor('female', 22), 'F 18-34');
    assert.equal(ageCategoryFor('Other', 70), 'Open 65+');
    assert.equal(ageCategoryFor('Male', null), null);
    assert.equal(genderKey('Female'), 'F');
    assert.equal(genderKey(''), null);
  });

  it('ranks finishers by chip time with shared ranks for ties; others get no rank', () => {
    const rows = [
      { id: 'a', status: 'FINISHED', gunTimeSeconds: 3700, netTimeSeconds: 3650, gender: 'M', ageCategory: 'M 35-44' },
      { id: 'b', status: 'FINISHED', gunTimeSeconds: 3600, netTimeSeconds: 3600, gender: 'F', ageCategory: 'F 18-34' },
      { id: 'c', status: 'FINISHED', gunTimeSeconds: 3660, netTimeSeconds: 3650, gender: 'M', ageCategory: 'M 35-44' },
      { id: 'd', status: 'DNF', gunTimeSeconds: null, netTimeSeconds: null, gender: 'M', ageCategory: 'M 35-44' },
      { id: 'e', status: 'FINISHED', gunTimeSeconds: 4000, netTimeSeconds: null, gender: 'M', ageCategory: 'M 18-34' },
    ];
    const r = Object.fromEntries(computeRanks(rows).map((x) => [x.id, x]));
    assert.equal(r.b.overallRank, 1);
    assert.equal(r.c.overallRank, 2, 'same chip time as a, but a faster gun time puts c first in order');
    assert.equal(r.a.overallRank, 2, 'a ties c on chip time, so shares rank 2');
    assert.equal(r.e.overallRank, 4, 'gun time used when there is no chip time');
    assert.equal(r.d.overallRank, null);
    assert.equal(r.b.genderRank, 1);
    assert.equal(r.e.genderRank, 3);
    assert.equal(r.e.categoryRank, 1);
    assert.equal(r.d.categoryRank, null);
  });
});
