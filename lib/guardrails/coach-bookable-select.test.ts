import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

/**
 * coachIsBookable requires the `active` column: for a status-'active' coach it
 * returns `coach.active === true`, so a caller whose select omits `active`
 * gets undefined and 404s EVERY established coach. That exact miss shipped on
 * 18 Nov 2026 and broke /book/<id> for a month (found 12 Dec via Sabino
 * Portella's link). This test walks every file that calls coachIsBookable and
 * requires each athletes select that feeds it to name both status and active.
 */

const ROOT = join(__dirname, '..', '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !name.includes('.test.')) out.push(full);
  }
  return out;
}

const callers = [...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'lib'))].filter((f) =>
  readFileSync(f, 'utf8').includes('coachIsBookable('),
);

describe('every coachIsBookable caller selects status AND active', () => {
  it('found the callers (the import moved if this is zero)', () => {
    expect(callers.length).toBeGreaterThanOrEqual(4);
  });

  for (const file of callers) {
    it(file.slice(ROOT.length + 1), () => {
      const src = readFileSync(file, 'utf8');
      // Every select naming status on an athletes-shaped row in these files
      // must also name active; a miss reproduces the 18 Nov 404.
      const selects = src.match(/\.select\(\s*'[^']*'/g) ?? [];
      // 1. A coach-row select (it names first_name and status) must name active.
      for (const s of selects) {
        if (/\bfirst_name\b/.test(s) && /\bstatus\b/.test(s)) {
          expect(s, `${file}: ${s}`).toMatch(/\bactive\b/);
        }
      }
      // 2. The file must hold at least one select carrying BOTH columns —
      // the one that feeds coachIsBookable.
      const feeds = selects.filter((s) => /\bstatus\b/.test(s) && /\bactive\b/.test(s));
      expect(feeds.length, `${file} has no select naming both status and active`).toBeGreaterThan(0);
    });
  }
});
