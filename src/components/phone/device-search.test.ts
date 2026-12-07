import { describe, expect, it } from 'vitest';
import { pushRecent, searchDevices, type SearchItem } from './device-search';

const items: SearchItem[] = [
  { id: 'light.appoint', name: 'Lampe d’appoint', area: 'Salon', domain: 'light' },
  { id: 'light.plafonnier', name: 'Plafonnier', area: 'Salon', domain: 'light' },
  { id: 'light.chevet', name: 'Chevet', area: 'Chambre', domain: 'light' },
  { id: 'cover.salon', name: 'Volet', area: 'Salon', domain: 'cover' },
];
const keywords = { light: 'lumière lampe', cover: 'volet store' };
const ids = (q: string) => searchDevices(items, q, keywords).map(i => i.id);

describe('recherche d’appareils du téléphone', () => {
  it('chaque mot doit se trouver dans le nom, la pièce ou le domaine', () => {
    expect(ids('lampe salon')).toEqual(['light.appoint', 'light.plafonnier']);
    expect(ids('chambre')).toEqual(['light.chevet']);
  });

  it('accents et casse ignorés ; rubriques dans l’ordre des domaines', () => {
    expect(ids('LUMIERE')).toEqual(['light.chevet', 'light.appoint', 'light.plafonnier']);
    expect(ids('salon')).toEqual(['light.appoint', 'light.plafonnier', 'cover.salon']);
  });

  it('rien tapé, rien trouvé', () => {
    expect(ids('  ')).toEqual([]);
  });

  it('les récentes : la dernière en tête, sans doublon, cinq au plus', () => {
    expect(pushRecent(['volet', 'Lampe'], 'lampe')).toEqual(['lampe', 'volet']);
    expect(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['f', 'a', 'b', 'c', 'd']);
    expect(pushRecent(['a'], ' ')).toEqual(['a']);
  });
});
