import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Durée maximale d'un contrôle, d'un menu ou d'un panneau, en ms. */
const MAX = 300;

/** Mouvements plus longs, chacun avec sa raison. */
const LONG: Record<string, string> = {
  'components/cards/MediaPlayerCard/MediaPlayerCard.tsx': 'avance de la lecture, une seconde par seconde',
  'components/wallpanel/BackgroundSlideshow.tsx': "fondu entre deux photos de l'écran de veille",
  'components/wallpanel/NotificationBadge.tsx': "la cloche sonne une fois à l'arrivée d'une notification",
  'components/wallpanel/EdgeHints.tsx': 'indication de balayage, qui disparaît seule',
  'components/cards/AlarmCard/AlarmCard.tsx': "pulsation tant que l'alarme sonne ou se met en route",
};

/** Seul endroit où un rebond est permis : le retour après un balayage au doigt. */
const SPRING = ['components/wallpanel/GestureLayer.tsx'];

const files = (readdirSync('src', { recursive: true }) as string[])
  .map(f => f.replace(/\\/g, '/'))
  .filter(f => /\.tsx?$/.test(f) && !/\.(test|stories)\.tsx?$/.test(f) && !f.startsWith('lib/motion-'));

function problems(file: string, source: string): string[] {
  const found = [
    ...source.matchAll(/transition-all|transition:\s*['"`]?all\b|\bease-in\b(?!-)|['"]easeIn['"]|\bEASE_IN\b|behavior:\s*['"]smooth['"]/g),
  ].map(m => m[0]);
  if (!SPRING.includes(file)) found.push(...[...source.matchAll(/type:\s*['"]spring['"]|\bEASE_SPRING\b/g)].map(m => m[0]));
  if (!LONG[file]) {
    const ms = [
      ...[...source.matchAll(/(?<![\w-])duration-(\d+)/g)].map(m => Number(m[1])),
      ...[...source.matchAll(/transition=\{\{[^}]*duration:\s*([\d.]+)/g)].map(m => Number(m[1]) * 1000),
      ...[...source.matchAll(/transition:[^;\n]*?(?<![\w.])(\d*\.?\d+)s\b/g)].map(m => Number(m[1]) * 1000),
    ];
    found.push(...ms.filter(d => d > MAX).map(d => `${d} ms`));
    found.push(...[...source.matchAll(/\bDURATION_(?:SLOW|ENTRANCE|HERO|CINEMATIC)\b/g)].map(m => m[0]));
  }
  return found;
}

describe('mouvement', () => {
  it('repère les écarts', () => {
    expect(problems('x.tsx', `<a className='transition-all duration-500' />`)).toEqual(['transition-all', '500 ms']);
    expect(problems('x.tsx', `<a transition={{ type: 'spring' }} style={{ transition: 'width 1s' }} />`)).toEqual([
      "type: 'spring'",
      '1000 ms',
    ]);
    expect(problems('x.tsx', `<a className='transition-colors duration-200 ease-in-out' />`)).toEqual([]);
  });

  it('refuse un défilement animé qui ignore « réduire les animations »', () => {
    expect(problems('x.tsx', `el.scrollTo({ behavior: 'smooth' })`)).toEqual(["behavior: 'smooth'"]);
    expect(problems('x.tsx', `el.scrollTo({ behavior: motionAllowed ? 'smooth' : 'auto' })`)).toEqual([]);
  });

  it('reste court, sans rebond ni accélération à l’entrée', () => {
    const found = files.flatMap(f => problems(f, readFileSync(`src/${f}`, 'utf8')).map(p => `${f} : ${p}`));
    expect(found).toEqual([]);
  });
});
