import { describe, expect, it } from 'vitest';
import type { DashboardLayout } from '@/context/DashboardLayoutContext';
import { applyHomeView, conditionMatches, homeView, ruleEntityIds, sunUp, type Entities, type HomeRule } from './home-rules';

/** Le 9 décembre 2026 (un mercredi), à l'heure locale donnée. */
const at = (hhmm: string, date = '2026-12-09') => new Date(`${date}T${hhmm}:00`);

const rule = (patch: Partial<HomeRule>): HomeRule => ({ id: 'r', name: 'R', enabled: true, when: [], pin: [], hide: [], ...patch });

describe('conditions', () => {
  it('heure : une plage simple, bord de fin exclu', () => {
    const c = { kind: 'time', from: '06:00', to: '10:00', days: [] } as const;
    expect(conditionMatches(c, at('06:00'), {})).toBe(true);
    expect(conditionMatches(c, at('09:59'), {})).toBe(true);
    expect(conditionMatches(c, at('10:00'), {})).toBe(false);
  });

  it('heure : une plage qui passe minuit compte pour le jour où elle commence', () => {
    // Le 9 décembre 2026 est un mercredi (3) ; la nuit de mardi (2) s'étend jusqu'à mercredi 06:00.
    const tuesdayNight = { kind: 'time', from: '22:00', to: '06:00', days: [2] } as const;
    expect(conditionMatches(tuesdayNight, at('23:00', '2026-12-08'), {})).toBe(true);
    expect(conditionMatches(tuesdayNight, at('05:00'), {})).toBe(true);
    expect(conditionMatches(tuesdayNight, at('23:00'), {})).toBe(false);
  });

  it('soleil : jour, nuit, et décalage des bords', () => {
    // Coucher à 17:00 aujourd'hui, lever demain à 08:30.
    const sun: Entities = {
      'sun.sun': {
        state: 'above_horizon',
        attributes: { next_setting: at('17:00').toISOString(), next_rising: at('08:30', '2026-12-10').toISOString() },
      },
    };
    expect(sunUp(at('12:00').getTime(), sun['sun.sun'])).toBe(true);
    expect(conditionMatches({ kind: 'sun', period: 'night', offset: 0 }, at('16:45'), sun)).toBe(false);
    // 30 min avant le coucher : la nuit commence à 16:30.
    expect(conditionMatches({ kind: 'sun', period: 'night', offset: -30 }, at('16:45'), sun)).toBe(true);
    expect(conditionMatches({ kind: 'sun', period: 'day', offset: 0 }, at('09:00'), sun)).toBe(true);
    expect(conditionMatches({ kind: 'sun', period: 'day', offset: 0 }, at('08:00'), sun)).toBe(false);
    expect(conditionMatches({ kind: 'sun', period: 'day', offset: 0 }, at('09:00'), {})).toBe(false);
  });

  it('présence : quelqu’un, personne, une personne', () => {
    const entities: Entities = { 'person.marie': { state: 'not_home' }, 'person.thomas': { state: 'home' } };
    expect(conditionMatches({ kind: 'presence', person: 'anyone', home: true }, at('12:00'), entities)).toBe(true);
    expect(conditionMatches({ kind: 'presence', person: 'anyone', home: false }, at('12:00'), entities)).toBe(false);
    expect(conditionMatches({ kind: 'presence', person: 'person.marie', home: false }, at('12:00'), entities)).toBe(true);
    expect(conditionMatches({ kind: 'presence', person: 'person.inconnu', home: false }, at('12:00'), entities)).toBe(false);
  });

  it('état : égal, différent, entité absente', () => {
    const entities: Entities = { 'alarm_control_panel.maison': { state: 'armed_night' } };
    const c = { kind: 'state', entityId: 'alarm_control_panel.maison', state: 'armed_night', negate: false } as const;
    expect(conditionMatches(c, at('12:00'), entities)).toBe(true);
    expect(conditionMatches({ ...c, negate: true }, at('12:00'), entities)).toBe(false);
    expect(conditionMatches({ ...c, entityId: 'alarm_control_panel.autre', negate: true }, at('12:00'), entities)).toBe(false);
  });
});

describe('homeView', () => {
  const evening = { kind: 'time', from: '18:00', to: '23:00', days: [] } as const;

  it('cumule les règles qui s’appliquent, dans leur ordre ; la première page et les premières actions gagnent', () => {
    const rules = [
      rule({ id: 'a', when: [evening], pin: ['volets', 'lumieres'], page: 'soir', actions: ['scene.soir'] }),
      rule({ id: 'b', pin: ['lumieres', 'alarme'], hide: ['tempo'], page: 'autre', actions: ['scene.autre'] }),
      rule({ id: 'c', enabled: false, hide: ['volets'] }),
    ];
    expect(homeView(rules, at('19:00'), {})).toEqual({
      active: ['a', 'b'],
      pin: ['volets', 'lumieres', 'alarme'],
      hide: ['tempo'],
      page: 'soir',
      actions: ['scene.soir'],
    });
    expect(homeView(rules, at('12:00'), {}).active).toEqual(['b']);
  });

  it('applique la vue : remontées en tête du premier panneau, masquées retirées, masquer l’emporte', () => {
    const layout = {
      panels: [
        { id: 'p1', cols: 4, widgets: [{ id: 'alarme' }, { id: 'meteo' }] },
        { id: 'p2', cols: 4, widgets: [{ id: 'volets' }, { id: 'tempo' }] },
      ],
    } as unknown as DashboardLayout;
    const out = applyHomeView(layout, { pin: ['volets', 'meteo', 'tempo'], hide: ['tempo'] });
    expect(out.panels.map(p => p.widgets.map(w => w.id))).toEqual([['volets', 'meteo', 'alarme'], []]);
    expect(applyHomeView(layout, { pin: [], hide: [] })).toBe(layout);
  });

  it('ne suit que les entités lues par des règles actives', () => {
    const rules = [
      rule({
        when: [
          { kind: 'sun', period: 'night', offset: 0 },
          { kind: 'presence', person: 'anyone', home: true },
        ],
      }),
      rule({ enabled: false, when: [{ kind: 'state', entityId: 'switch.x', state: 'on', negate: false }] }),
    ];
    expect(ruleEntityIds(rules, { 'person.a': { state: 'home' }, 'light.b': { state: 'on' } })).toEqual(['person.a', 'sun.sun']);
  });
});
