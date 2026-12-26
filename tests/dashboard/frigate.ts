/**
 * Un faux Frigate pour les specs du dashboard : le mock de `@hakit/core` ne
 * connaît ni ses attributs, ni ses messages. Les modules servis par Vite reçoivent
 * ici une suite qui les ajoute, le temps de la page.
 */
import type { Page } from '@playwright/test';

export interface MockFrigateEvent {
  id: string;
  camera: string;
  label: string;
  /** Minutes avant maintenant. */
  ago: number;
  has_clip?: boolean;
  sub_label?: string;
}

const EVENTS: MockFrigateEvent[] = [
  { id: 'e1', camera: 'sonnette', label: 'person', ago: 12, sub_label: 'Thomas' },
  { id: 'e2', camera: 'sonnette', label: 'package', ago: 55 },
  { id: 'e3', camera: 'cuisine', label: 'cat', ago: 90 },
  { id: 'e4', camera: 'sonnette', label: 'car', ago: 200, has_clip: false },
  { id: 'e5', camera: 'salon', label: 'person', ago: 320 },
  { id: 'e6', camera: 'sonnette', label: 'person', ago: 600 },
];

/** Les caméras Frigate du mock : entité, nom Frigate, étage. */
const CAMERAS = [
  ['camera.couloir_frigate', 'couloir', 'Couloir', 'etage'],
  ['camera.cuisine', 'cuisine', 'Cuisine', 'rdc'],
  ['camera.salon_frigate', 'salon', 'Salon', 'rdc'],
  ['camera.sonnette_frigate', 'sonnette', 'Sonnette', 'rdc'],
];

const FLOORS: Record<string, { floor_id: string; name: string; level: number }> = {
  rdc: { floor_id: 'rdc', name: 'Rez-de-chaussée', level: 0 },
  etage: { floor_id: 'etage', name: 'Étage', level: 1 },
};

const picture = (id: string) => {
  const hue = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue} 35% 42%)"/><stop offset="1" stop-color="hsl(${hue} 30% 16%)"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/><path d="M0 720 480 330h320l480 390z" fill="hsl(${hue} 20% 30%)"/><rect x="560" y="210" width="160" height="250" rx="8" fill="hsl(${hue} 25% 22%)"/></svg>`;
};

/**
 * `down` : Frigate ne répond pas, et ses caméras ont perdu leurs attributs.
 * `eventsDown` : ses caméras répondent, pas ses événements.
 * `silent` : il garde la demande des événements sans jamais répondre.
 * À appeler avant `page.goto`.
 */
export async function mockFrigate(
  page: Page,
  {
    down = false,
    eventsDown = down,
    silent = false,
    events = EVENTS,
  }: { down?: boolean; eventsDown?: boolean; silent?: boolean; events?: MockFrigateEvent[] } = {}
) {
  const now = Math.floor(Date.now() / 1000);
  const list = events.map(({ ago, ...e }) => ({ has_clip: true, ...e, start_time: now - ago * 60, end_time: now - ago * 60 + 45 }));
  await page.route('**/.storybook/mocks/hakit-core.tsx*', async route => {
    const res = await route.fetch();
    const body = `${await res.text()}
;(() => {
  const cameras = ${JSON.stringify(CAMERAS)};
  for (const [id, camera_name, friendly_name] of cameras)
    ENTITIES[id] = ${down}
      ? { entity_id: id, state: 'unavailable', attributes: { friendly_name } }
      : { entity_id: id, state: 'recording', attributes: { friendly_name, camera_name, client_id: 'frigate', access_token: 'jeton', entity_picture: '/api/camera_proxy/' + id + '?token=jeton' } };
  ENTITIES['camera.front_door'] = { entity_id: 'camera.front_door', state: 'idle', attributes: { friendly_name: 'Entrée', access_token: 'jeton' } };
  const send = mockConnection.sendMessagePromise;
  mockConnection.sendMessagePromise = async msg => {
    if (msg.type === 'config/entity_registry/list_for_display') return { entities: cameras.map(([ei]) => ({ ei, pl: 'frigate' })) };
    if (msg.type === 'frigate/events/get') {
      if (${eventsDown}) throw new Error('Frigate injoignable');
      if (${silent}) return new Promise(() => {});
      return JSON.stringify(${JSON.stringify(list)}.filter(e => !msg.cameras || msg.cameras.includes(e.camera)));
    }
    if (msg.type === 'auth/sign_path') return { path: msg.path + '?authSig=test' };
    return send(msg);
  };
})();`;
    await route.fulfill({ response: res, body });
  });
  await page.route('**/tests/mocks/hakit-core.tsx*', async route => {
    const res = await route.fetch();
    const body = `${await res.text()}
;useCamera = id => ({ entity_id: id, state: 'recording', attributes: { access_token: 'jeton' }, stream: { url: '' }, mjpeg: { url: '/api/camera_proxy_stream/' + id + '?token=jeton', shouldRenderMJPEG: true } });`;
    await route.fulfill({ response: res, body });
  });
  const areas = CAMERAS.map(([entity_id, area_id, name, floor]) => ({
    area_id,
    name,
    floor_id: floor,
    floor: FLOORS[floor],
    picture: null,
    icon: null,
    entities: [{ entity_id, state: 'recording', attributes: {} }],
  }));
  await page.addInitScript(a => Object.assign(window, { __mockAreas: a }), areas);
  await page.route(/\/api\/(camera_proxy(_stream)?|frigate\/notifications)\//, route =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: picture(new URL(route.request().url()).pathname.replace(/.*(camera\.\w+|notifications\/\w+).*/, '$1')),
    })
  );
}
