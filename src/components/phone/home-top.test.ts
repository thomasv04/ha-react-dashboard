import { describe, expect, it } from 'vitest';
import { quickActionIds, sinceUnit } from './home-top';

describe('haut de Maison au téléphone', () => {
  it('propose les scènes et scripts disponibles, rien d’autre', () => {
    const entities = {
      'script.je_pars': { state: 'off' },
      'scene.bonne_nuit': { state: 'scening' },
      'script.casse': { state: 'unavailable' },
      'light.salon': { state: 'on' },
    };
    expect(quickActionIds(entities)).toEqual(['scene.bonne_nuit', 'script.je_pars']);
  });

  it('dit depuis combien de temps, à l’unité entière', () => {
    expect(sinceUnit(30_000)).toBeNull();
    expect(sinceUnit(59 * 60_000)).toEqual({ unit: 'minutes', count: 59 });
    expect(sinceUnit(2.5 * 3_600_000)).toEqual({ unit: 'hours', count: 2 });
    expect(sinceUnit(50 * 3_600_000)).toEqual({ unit: 'days', count: 2 });
  });

  it('ne dit rien sans date lisible, plutôt que « NaN j »', () => {
    expect(sinceUnit(Date.now() - Date.parse(undefined as unknown as string))).toBeNull();
    expect(sinceUnit(Date.now() - Date.parse('hier'))).toBeNull();
  });
});
