/**
 * « Maison selon le moment » : des règles qui adaptent l'onglet Maison du
 * téléphone à l'heure, au soleil, à la présence ou à l'état d'une entité.
 *
 * Une règle s'applique quand **toutes** ses conditions sont remplies (sans
 * condition, elle s'applique toujours). Plusieurs règles peuvent s'appliquer
 * ensemble ; leur ordre fait la priorité :
 * - les cards remontées s'empilent en tête, celles de la première règle d'abord ;
 * - une card masquée par une règle l'emporte sur une card remontée ;
 * - la page et les actions rapides viennent de la première règle qui en donne.
 *
 * Rien n'est écrit dans la disposition : Maison en montre une vue transformée.
 */
import type { DashboardLayout } from '@/context/DashboardLayoutContext';

export type RuleCondition =
  /** De `from` à `to` (« 22:00 » à « 06:00 » passe minuit), les jours choisis (0 = dimanche ; vide = tous). */
  | { kind: 'time'; from: string; to: string; days: readonly number[] }
  /** Le jour (du lever au coucher) ou la nuit, bords décalés de `offset` minutes (négatif = avant). */
  | { kind: 'sun'; period: 'day' | 'night'; offset: number }
  /** `person` : une entité `person.*`, ou `anyone` (quelqu'un / personne selon `home`). */
  | { kind: 'presence'; person: string; home: boolean }
  /** L'entité vaut `state` ; `negate` : elle ne le vaut pas. */
  | { kind: 'state'; entityId: string; state: string; negate: boolean };

export type RuleConditionKind = RuleCondition['kind'];

export interface HomeRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Un des modèles (`morning`, `evening`…), pour son icône et sa couleur. */
  template?: string;
  when: RuleCondition[];
  /** Cards remontées en tête de Maison, dans cet ordre. */
  pin: string[];
  /** Cards retirées de Maison. */
  hide: string[];
  /** Page montrée par Maison à la place de sa page d'accueil. */
  page?: string;
  /** Actions rapides à la place de celles des Paramètres. */
  actions?: string[];
}

type Entity = { state: string; attributes?: Record<string, unknown> };
export type Entities = Record<string, Entity | undefined>;

export interface HomeView {
  /** Règles qui s'appliquent, dans leur ordre. */
  active: string[];
  pin: string[];
  hide: string[];
  page?: string;
  actions?: string[];
}

const DAY_MS = 86_400_000;

/** « 06:30 » → minutes depuis minuit ; `null` si illisible. */
export function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes < 24 * 60 ? minutes : null;
}

function timeMatches(c: Extract<RuleCondition, { kind: 'time' }>, now: Date): boolean {
  const from = minutesOf(c.from);
  const to = minutesOf(c.to);
  if (from === null || to === null) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  // Une plage qui passe minuit compte pour le jour où elle commence : vendredi 22:00 → samedi 06:00.
  const overnight = to <= from;
  const inRange = overnight ? minute >= from || minute < to : minute >= from && minute < to;
  if (!inRange) return false;
  if (!c.days.length) return true;
  const day = overnight && minute < to ? (now.getDay() + 6) % 7 : now.getDay();
  return c.days.includes(day);
}

/**
 * Le soleil est-il levé à l'instant `t` ? `sun.sun` donne le prochain lever et
 * le prochain coucher ; la veille, à un jour près, suffit pour quelques heures
 * de décalage. Le dernier de ces événements avant `t` décide.
 */
export function sunUp(t: number, sun: Entity | undefined): boolean | null {
  const rising = Date.parse(String(sun?.attributes?.next_rising ?? ''));
  const setting = Date.parse(String(sun?.attributes?.next_setting ?? ''));
  if (!Number.isFinite(rising) || !Number.isFinite(setting)) return null;
  const events = [
    { at: rising, up: true },
    { at: setting, up: false },
    { at: rising - DAY_MS, up: true },
    { at: setting - DAY_MS, up: false },
  ].filter(e => e.at <= t);
  if (!events.length) return null;
  return events.reduce((last, e) => (e.at > last.at ? e : last)).up;
}

export function conditionMatches(c: RuleCondition, now: Date, entities: Entities): boolean {
  switch (c.kind) {
    case 'time':
      return timeMatches(c, now);
    case 'sun': {
      // Avancer les bords de 30 min, c'est regarder le soleil 30 min plus tard.
      const up = sunUp(now.getTime() - c.offset * 60_000, entities['sun.sun']);
      return up !== null && up === (c.period === 'day');
    }
    case 'presence': {
      if (c.person === 'anyone') {
        const someone = Object.keys(entities).some(id => id.startsWith('person.') && entities[id]?.state === 'home');
        return someone === c.home;
      }
      const state = entities[c.person]?.state;
      return state !== undefined && (state === 'home') === c.home;
    }
    case 'state': {
      // Une entité absente n'a pas d'état à comparer : la règle ne s'applique pas.
      const state = entities[c.entityId]?.state;
      return state !== undefined && (state === c.state) !== c.negate;
    }
  }
}

export function ruleMatches(rule: HomeRule, now: Date, entities: Entities): boolean {
  return rule.enabled && rule.when.every(c => conditionMatches(c, now, entities));
}

/** Ce que les règles qui s'appliquent font de Maison. */
export function homeView(rules: HomeRule[], now: Date, entities: Entities): HomeView {
  const view: HomeView = { active: [], pin: [], hide: [] };
  for (const rule of rules) {
    if (!ruleMatches(rule, now, entities)) continue;
    view.active.push(rule.id);
    for (const id of rule.pin) if (!view.pin.includes(id)) view.pin.push(id);
    for (const id of rule.hide) if (!view.hide.includes(id)) view.hide.push(id);
    if (view.page === undefined && rule.page) view.page = rule.page;
    if (view.actions === undefined && rule.actions) view.actions = rule.actions;
  }
  return view;
}

/**
 * La disposition vue par Maison : cards masquées retirées, cards remontées en
 * tête du premier panneau, dans l'ordre des règles. Sans effet, la même
 * disposition est rendue (pas de nouveau rendu).
 */
export function applyHomeView(layout: DashboardLayout, view: Pick<HomeView, 'pin' | 'hide'>): DashboardLayout {
  if (!layout.panels.length) return layout;
  const all = layout.panels.flatMap(p => p.widgets);
  const pinned = view.pin.filter(id => !view.hide.includes(id)).flatMap(id => all.filter(w => w.id === id));
  const removed = new Set([...view.hide, ...pinned.map(w => w.id)]);
  if (!removed.size) return layout;
  const panels = layout.panels.map((panel, i) => {
    const kept = panel.widgets.filter(w => !removed.has(w.id));
    return { ...panel, widgets: i === 0 ? [...pinned, ...kept] : kept };
  });
  return { ...layout, panels };
}

/** Les entités que lisent les règles : pour ne suivre qu'elles dans le store de HA. */
export function ruleEntityIds(rules: HomeRule[], entities: Entities): string[] {
  const ids = new Set<string>();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const c of rule.when) {
      if (c.kind === 'sun') ids.add('sun.sun');
      if (c.kind === 'state') ids.add(c.entityId);
      if (c.kind === 'presence') {
        if (c.person !== 'anyone') ids.add(c.person);
        else for (const id of Object.keys(entities)) if (id.startsWith('person.')) ids.add(id);
      }
    }
  }
  return [...ids].sort();
}

/** Modèles proposés pour une nouvelle règle : un point de départ, à ajuster. */
export const RULE_TEMPLATES = {
  morning: { when: [{ kind: 'time', from: '06:00', to: '10:00', days: [] }] },
  evening: {
    when: [
      { kind: 'sun', period: 'night', offset: -30 },
      { kind: 'time', from: '16:00', to: '23:30', days: [] },
    ],
  },
  night: { when: [{ kind: 'time', from: '23:30', to: '06:00', days: [] }] },
  away: { when: [{ kind: 'presence', person: 'anyone', home: false }] },
  blank: { when: [] },
} satisfies Record<string, { when: RuleCondition[] }>;

export type RuleTemplate = keyof typeof RULE_TEMPLATES;

export function newRule(template: RuleTemplate, name: string): HomeRule {
  return {
    id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    enabled: true,
    template,
    when: structuredClone(RULE_TEMPLATES[template].when) as RuleCondition[],
    pin: [],
    hide: [],
  };
}
