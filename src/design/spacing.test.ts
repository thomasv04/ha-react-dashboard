import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Une seule échelle d'espacement pour les marges et les écarts, en px. */
const SCALE = [0, 4, 8, 12, 16, 24, 32, 48, 64, 96];

const CLASS =
  /(?<![\w-])-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.\d+)?|px|\[[^\]]+\]|\([^)]+\))(?![\w.])/g;
const STYLE =
  /(?<![\w-])(?:padding|margin|gap|rowGap|columnGap|row-gap|column-gap)(?:-?(?:top|right|bottom|left|inline|block|start|end)){0,2}['"]?\s*:\s*(-?[\d.]+(?![\w.%])|['"][^'"]*['"]|[^;{}'"\n]*;)/gi;

/** Longueurs d'une valeur en px ; `null` si une unité ne se rattache pas à l'échelle. */
function lengths(value: string): (number | null)[] {
  const known = value.replace(/var\(--(?:ds-space|reserve)-[\w-]+\)|--reserve-[\w-]+|env\(safe-area-inset-\w+\)/g, '');
  return [...known.matchAll(/(?<![\w-])-?(\d*\.?\d+)(px|rem|[a-z]+|%)?/g)].map(([, n, unit]) =>
    unit === 'rem' ? Number(n) * 16 : !unit || unit === 'px' ? Number(n) : null
  );
}

/** Valeurs hors de l'échelle. Tolérés : 1 à 2 px, avec « Correction optique » écrit juste au-dessus. */
function offScale(source: string): string[] {
  const found = [
    ...[...source.matchAll(CLASS)].map(m => {
      const v = m[1];
      return { m, px: v === 'px' ? [1] : /^\d/.test(v) ? [Number(v) * 4] : lengths(v.replace(/_/g, ' ')) };
    }),
    ...[...source.matchAll(STYLE)].map(m => ({ m, px: lengths(m[1]) })),
  ];
  return found.flatMap(({ m, px }) => {
    const bad = px.filter(n => n === null || !SCALE.includes(n));
    if (!bad.length) return [];
    const lines = source.slice(0, m.index).split('\n');
    const reason = lines.slice(-6).join('\n') + source.slice(m.index).split('\n')[0];
    if (bad.every(n => n !== null && n <= 2) && reason.includes('Correction optique')) return [];
    return [`${lines.length}: ${m[0]}`];
  });
}

describe("échelle d'espacement", () => {
  it('repère une valeur hors échelle et laisse passer les autres', () => {
    for (const bad of [
      'p-1.5',
      'phone:gap-5',
      '-mt-[22px]',
      'px-[3cqw]',
      'mb-px',
      'ml-0.5',
      'gap-[4px_10px]',
      'style={{ padding: 10 }}',
      "style={{ marginTop: '0.3em' }}",
      'a { margin: 4px 18px; }',
      'a { row-gap: 5px; }',
    ])
      expect(offScale(bad), bad).toHaveLength(1);
    for (const ok of [
      'p-4 phone:-mx-2 gap-[24px] mx-auto',
      'pb-(--reserve-topbar) p-[var(--ds-space-4)]',
      'pt-[calc(env(safe-area-inset-top)+16px)]',
      '/* Correction optique : triangle. */ ml-0.5',
      "style={{ gap: 8, margin: '0 auto' }}",
      'top-5 w-10',
    ])
      expect(offScale(ok), ok).toEqual([]);
  });

  it("aucune marge ni aucun écart de src n'est hors échelle", () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(
      f => /\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f)
    );
    expect(files.length).toBeGreaterThan(100);
    expect(files.flatMap(f => offScale(readFileSync(`src/${f}`, 'utf8')).map(hit => `${f}:${hit}`))).toEqual([]);
  });

  it("les jetons d'espacement suivent l'échelle", () => {
    const tokens = [...readFileSync('src/design/tokens.css', 'utf8').matchAll(/--ds-space-\w+:\s*(\d+)px/g)].map(m => Number(m[1]));
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter(n => !SCALE.includes(n))).toEqual([]);
  });
});
