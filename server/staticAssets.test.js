import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { brotliCompressSync, gzipSync } from 'zlib';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { staticAssets } from './staticAssets.js';

const JS = 'console.log("dashboard");';
let dist;
let app;

beforeAll(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<title>app</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js'), JS);
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js.br'), brotliCompressSync(JS));
  fs.writeFileSync(path.join(dist, 'assets', 'app-1.js.gz'), gzipSync(JS));
  fs.writeFileSync(path.join(dist, 'assets', 'small-1.js'), JS);
  app = express().use(staticAssets(dist));
});
afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));

const get = (url, encoding) => request(app).get(url).set('Accept-Encoding', encoding);

describe('staticAssets', () => {
  it.each([
    ['gzip, deflate, br', 'br'],
    ['gzip', 'gzip'],
    ['identity', undefined],
  ])('sert la copie que le client accepte (%s)', async (accepted, encoding) => {
    const res = await get('/assets/app-1.js', accepted);
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe(encoding);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers.vary).toMatch(/Accept-Encoding/);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.text).toBe(JS);
  });

  it("sert l'original quand aucune copie n'existe", async () => {
    const res = await get('/assets/small-1.js', 'br');
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.text).toBe(JS);
  });

  it('répond 404 pour un chunk disparu, pas la page', async () => {
    expect((await get('/assets/app-0.js', 'br')).status).toBe(404);
  });

  it('rend la page, sans la mettre en cache, pour toute autre adresse', async () => {
    const res = await get('/nimporte/quoi', 'br');
    expect(res.text).toContain('app');
    expect(res.headers['cache-control']).toBe('public, max-age=0');
  });
});
