// Copies the built pages into docs/ for GitHub Pages.
// Usage: node scripts/publish-docs.mjs [target directory, default docs]
// Search metadata that was added by hand to a published page is carried over to
// the new copy, and the service worker gets a new cache name when round.html changes.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const target = process.argv[2] ?? 'docs';

const TITLE = /<title>[\s\S]*?<\/title>/i;
const METADATA = [
  /<meta\s+name="(?:description|robots|twitter:[^"]*)"[^>]*>/gi,
  /<link\s+rel="canonical"[^>]*>/gi,
  /<meta\s+property="og:[^"]*"[^>]*>/gi,
  /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/gi,
];

export function mergeHead(built, published) {
  const cut = published.search(/<\/head>/i);
  const head = cut < 0 ? '' : published.slice(0, cut);
  const tags = METADATA.flatMap((pattern) => head.match(pattern) ?? []);
  if (tags.length === 0) return built;
  const title = head.match(TITLE)?.[0] ?? built.match(TITLE)?.[0] ?? '';
  const block = [title, ...tags].join('\n  ');
  return TITLE.test(built) ? built.replace(TITLE, () => block) : built.replace(/<\/head>/i, (end) => `  ${block}\n${end}`);
}

function publish() {
  for (const page of readdirSync('dist').filter((name) => name.endsWith('.html'))) {
    const destination = join(target, page);
    const built = readFileSync(join('dist', page), 'utf8');
    const published = existsSync(destination) ? readFileSync(destination, 'utf8') : '';
    writeFileSync(destination, mergeHead(built, published));
  }
  const worker = join(target, 'sw.js');
  if (existsSync(worker)) {
    const tag = createHash('sha256').update(readFileSync(join(target, 'round.html'))).digest('hex').slice(0, 8);
    const source = readFileSync(worker, 'utf8');
    writeFileSync(worker, source.replace(/const CACHE = '[^']*'/, `const CACHE = 'fastcalc-${tag}'`));
  }
}

if (process.argv[1]?.endsWith('publish-docs.mjs')) publish();
