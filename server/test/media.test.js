import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { createMedia, isJpeg, jpegFromBase64 } from '../src/modules/media.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1), Buffer.from([0xff, 0xd9])]);

test('görsel: yalnız JPEG kabul edilir, imzalı adres dışında erişilemez, yol dışına çıkılamaz', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'media-'));
  const media = createMedia({ config: { mediaDir: dir, jwtSecret: 'gizli', dbPath: ':memory:' } });
  assert.ok(isJpeg(JPEG));
  assert.equal(isJpeg(Buffer.from('<svg onload=alert(1)>')), false);
  assert.equal(jpegFromBase64(`data:image/jpeg;base64,${JPEG.toString('base64')}`, 1000).length, JPEG.length);
  assert.equal(jpegFromBase64(JPEG.toString('base64'), 50), null);
  assert.equal(jpegFromBase64('<script>', 1000), null);
  assert.throws(() => media.save('market', '../../etc/passwd', JPEG));
  assert.throws(() => media.save('baska', 'a.jpg', JPEG));
  media.save('market', '12.jpg', JPEG);
  const app = express(); media.register(app);
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const url = media.url('market', '12.jpg');
    const ok = await fetch(base + url);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'image/jpeg');
    assert.equal((await fetch(`${base}/media/market/12.jpg`)).status, 403);
    assert.equal((await fetch(base + url.replace(/s=.{4}/, 's=AAAA'))).status, 403);
    assert.equal((await fetch(base + url.replace('12.jpg', '13.jpg'))).status, 403);
    assert.equal((await fetch(base + url.replace(/e=\d+/, 'e=1000'))).status, 403);
    assert.equal((await fetch(base + media.url('market', '99.jpg'))).status, 404);
    const other = createMedia({ config: { mediaDir: dir, jwtSecret: 'baska', dbPath: ':memory:' } });
    assert.equal((await fetch(base + other.url('market', '12.jpg'))).status, 403);
  } finally { server.close(); }
});
