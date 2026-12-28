import { describe, expect, it } from 'vitest';
import tokens from './tokens.json';
import { accentVars, contrast, parse } from '@/lib/accent';

type Theme = 'dark' | 'light';
const THEMES: Theme[] = ['dark', 'light'];
const token = (name: string, theme: Theme) => tokens.color.tokens.find(t => t.name === name)!.value[theme];
const ratio = (a: string, b: string) => contrast(parse(a)!, parse(b)!);

const SURFACES = ['ground', 'surface-1', 'surface-2', 'surface-3', 'sheet', 'sheet-section'];
const TEXTS = ['ink', 'ink-muted', 'accent-text', 'good-text', 'warm-text', 'alert-text', 'heat-ink'];

describe('contraste des couleurs de texte (WCAG AA, 4,5:1)', () => {
  for (const theme of THEMES) {
    it.each(TEXTS.flatMap(text => SURFACES.map(surface => [text, surface])))(`${theme} : %s sur %s`, (text, surface) => {
      expect(ratio(token(text, theme), token(surface, theme))).toBeGreaterThanOrEqual(4.5);
    });
    it.each([
      ['tile-on-ink', 'tile-on'],
      ['tile-on-muted', 'tile-on'],
      ['good-ink', 'good'],
      ['good-ink', 'heat'],
      ['cool-ink', 'cool'],
      ['warm-light-ink', 'warm-light'],
    ])(`${theme} : %s sur %s`, (ink, fill) => {
      expect(ratio(token(ink, theme), token(fill, theme))).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme} : blanc sur alert-fill`, () => expect(ratio('#ffffff', token('alert-fill', theme))).toBeGreaterThanOrEqual(4.5));
    it.each(['sun', 'cool', 'field-border'].flatMap(color => SURFACES.map(surface => [color, surface])))(
      `${theme} : icône ou bord %s sur %s (3:1)`,
      (color, surface) => expect(ratio(token(color, theme), token(surface, theme))).toBeGreaterThanOrEqual(3)
    );
    it.each(['music', 'tv', 'photo', 'calendar', 'home', 'help'])(`${theme} : icône blanche sur app-%s (3:1)`, app =>
      expect(ratio('#ffffff', token(`app-${app}`, theme))).toBeGreaterThanOrEqual(3)
    );
  }

  it.each(['#3b74e8', '#7a5cf0', '#c04fd6', '#e8466b', '#f07b2e', '#e0b03a', '#2f9e5c', '#14a3a3', '#ffffff', '#000000'])(
    'reste lisible avec la couleur choisie %s',
    hex => {
      const v = accentVars(hex)!;
      const section = v['--ds-user-sheet-section'];
      expect(ratio(v['--ds-user-tile-on-muted'], v['--ds-user-tile-on'])).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token('ink-muted', 'dark'), section)).toBeGreaterThanOrEqual(4.5);
      for (const surface of [section, v['--ds-user-sheet'], ...SURFACES.slice(0, 4).map(s => token(s, 'dark'))])
        expect(ratio(v['--ds-user-accent-text'], surface)).toBeGreaterThanOrEqual(4.5);
      for (const surface of SURFACES) expect(ratio(v['--ds-user-accent-text-light'], token(surface, 'light'))).toBeGreaterThanOrEqual(4.5);
    }
  );
});
