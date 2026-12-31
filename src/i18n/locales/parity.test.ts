import { describe, it, expect } from 'vitest';
import en from './en/index';
import fr from './fr/index';

/** `a.b.c` de chaque feuille. */
const keys = (node: unknown, prefix = ''): string[] =>
  node && typeof node === 'object' ? Object.entries(node).flatMap(([k, v]) => keys(v, `${prefix}.${k}`)) : [prefix];

// Une seule langue est chargée : une clé absente ne retombe plus sur l'anglais.
describe('traductions', () => {
  it('ont les mêmes clés en anglais et en français', () => {
    expect(keys(fr).sort()).toEqual(keys(en).sort());
  });
});
