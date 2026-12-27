/**
 * Couleur primaire choisie dans les Paramètres → valeurs des jetons qui en dérivent.
 *
 * `ThemeContext` pose ces variables `--ds-user-*` sur `<html>` avec la classe
 * `theme-custom-accent` ; `index.css` les branche sur `--ds-accent`,
 * `--ds-tile-on`, `--ds-sheet`… Les variables héritent jusque dans la shadow
 * root du mode carte, la classe y est recopiée par `mirrorThemeClasses`.
 */
type RGB = [number, number, number];

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
/** `--ds-ink` du thème clair : le texte foncé posé sur une couleur claire. */
const DARK_INK: RGB = [27, 34, 48];
/** `--ds-ground` sombre, vers lequel on assombrit les feuilles. */
const GROUND: RGB = [7, 9, 12];

export const parse = (hex: string): RGB | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const toHex = (c: RGB) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/** `t` = part de `b` dans le mélange. */
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;

/** Luminance relative WCAG. */
const luminance = (c: RGB) => {
  const [r, g, b] = c.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Blanc ou encre foncée : celui qui se lit le mieux sur `bg`. */
const inkOn = (bg: RGB): RGB => (contrast(bg, WHITE) >= contrast(bg, DARK_INK) ? WHITE : DARK_INK);

/** Le contraste minimal d'un texte (WCAG AA). */
const READABLE = 4.5;
/** Mélange `color` vers `target` par pas de 5 %, juste assez pour se lire sur `bg`. */
const readableOn = (color: RGB, bg: RGB, target: RGB): RGB => {
  let t = 0;
  while (t < 1 && contrast(mix(color, target, t), bg) < READABLE) t += 0.05;
  return mix(color, target, Math.min(t, 1));
};
/** `--ds-surface-3` clair : la plus foncée des surfaces claires où l'accent s'écrit. */
const LIGHT_SURFACE: RGB = [211, 219, 232];
/** `--ds-surface-3` sombre : la plus claire des surfaces sombres. */
const DARK_SURFACE: RGB = [47, 58, 76];
/** `--ds-ink-muted` sombre, posé sur les feuilles teintées. */
const DARK_INK_MUTED: RGB = [180, 189, 203];

/** Blanc ou encre foncée pour du texte posé sur `hex` ; `undefined` si `hex` n'est pas `#rrggbb`. */
export function readableInk(hex: string): string | undefined {
  const c = parse(hex);
  return c ? toHex(inkOn(c)) : undefined;
}

/** Une couleur vive écrite en icône : tirée vers l'encre du thème, elle garde 3:1 sur toutes les surfaces. */
export const iconTint = (color: string) => `color-mix(in srgb, ${color} 50%, var(--ds-ink))`;

/** Assombrit un fond jusqu'à ce que `--ds-ink-muted` s'y lise. */
const readableUnder = (bg: RGB): RGB => {
  let t = 0;
  while (t < 1 && contrast(DARK_INK_MUTED, mix(bg, GROUND, t)) < READABLE) t += 0.05;
  return mix(bg, GROUND, t);
};

/** Les variables à poser pour `hex`, ou `null` si ce n'est pas une couleur `#rrggbb`. */
export function accentVars(hex: string): Record<string, string> | null {
  const accent = parse(hex);
  if (!accent) return null;
  // Comme le défaut (#1f6fb8 sous #3b74e8) : la tuile allumée, un ton sous l'accent.
  // Une teinte moyenne ne porte bien ni blanc ni encre foncée : on l'écarte alors de son encre.
  const tileBase = mix(accent, BLACK, 0.15);
  const tileOnInk = inkOn(tileBase);
  const tileOn = readableOn(tileBase, tileOnInk, tileOnInk === WHITE ? BLACK : WHITE);
  // Le bloc d'une feuille sombre, assez foncé pour que le texte secondaire s'y lise.
  const section = readableUnder(mix(accent, GROUND, 0.48));
  const sheet = readableUnder(mix(accent, GROUND, 0.6));
  const lightest = [sheet, section, DARK_SURFACE].sort((a, b) => luminance(b) - luminance(a))[0];
  return {
    '--ds-user-accent': toHex(accent),
    '--ds-user-accent-ink': toHex(inkOn(accent)),
    '--ds-user-tile-on': toHex(tileOn),
    '--ds-user-tile-on-ink': toHex(tileOnInk),
    '--ds-user-tile-on-muted': toHex(readableOn(mix(tileOnInk, tileOn, 0.2), tileOn, tileOnInk)),
    // Feuilles du thème sombre (lanceur) : l'accent, assez assombri pour porter `--ds-ink`.
    '--ds-user-sheet': toHex(sheet),
    '--ds-user-sheet-section': toHex(section),
    // L'accent écrit en texte : éclairci sur fond sombre, foncé sur fond clair.
    '--ds-user-accent-text': toHex(readableOn(accent, lightest, WHITE)),
    '--ds-user-accent-text-light': toHex(readableOn(accent, LIGHT_SURFACE, BLACK)),
  };
}

export const ACCENT_VAR_NAMES = Object.keys(accentVars('#000000')!);
