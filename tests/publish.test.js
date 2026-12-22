import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mergeHead } from '../scripts/publish-docs.mjs';

test('search metadata survives, the build supplies the rest', () => {
  const published = '<head><title>Old $& title</title><meta name="description" content="d" />'
    + '<link rel="canonical" href="u" /><script type="application/ld+json">{"a":1}</script></head><body>old</body>';
  const merged = mergeHead('<head><meta charset="utf-8" /><title>New</title></head><body>new</body>', published);
  for (const part of ['Old $& title', 'name="description"', 'rel="canonical"', '{"a":1}', 'charset', '<body>new</body>']) {
    assert.ok(merged.includes(part), part);
  }
  assert.ok(!merged.includes('New') && !merged.includes('old</body>'));
  assert.equal(mergeHead('<head><title>New</title></head>', '<head><title>Old</title></head>'), '<head><title>New</title></head>');
});

test('publishing into a copy of docs is stable and renames the cache', () => {
  const copy = mkdtempSync(join(tmpdir(), 'docs-'));
  try {
    cpSync('docs', copy, { recursive: true });
    const run = () => execFileSync('node', ['scripts/publish-docs.mjs', copy]);
    const read = (name) => readFileSync(join(copy, name), 'utf8');
    run();
    const first = ['round.html', 'clock.html', 'sw.js'].map(read);
    run();
    assert.deepEqual(['round.html', 'clock.html', 'sw.js'].map(read), first);
    for (const page of first.slice(0, 2)) {
      assert.equal(page.match(/<title>/g).length, 1);
      assert.equal(page.match(/rel="canonical"/g).length, 1);
      assert.ok(page.includes('og:title') && page.includes('application/ld+json'));
    }
    assert.match(first[2], /const CACHE = 'fastcalc-[0-9a-f]{8}'/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});
