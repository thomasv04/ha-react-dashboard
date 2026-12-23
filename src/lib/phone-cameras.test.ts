import { describe, expect, it } from 'vitest';
import { availableCameras, cameraLink, findCamera, frigateOf, shownCameras } from './phone-cameras';

const frigate = (name: string) => ({ state: 'idle', attributes: { camera_name: name, client_id: 'frigate' } });
const ENTITIES = {
  'camera.salon_frigate': frigate('salon_frigate'),
  'camera.allee': { state: 'idle', attributes: { camera_name: 'allee_cam', client_id: 'maison' } },
  'camera.birdseye': { state: 'streaming', attributes: {} },
  'camera.salon_fluide': { state: 'idle', attributes: {} },
  'camera.hors_ligne': { state: 'unavailable', attributes: { camera_name: 'x' } },
  'light.salon': { state: 'on' },
};

describe('caméras du téléphone', () => {
  it('ignore les caméras indisponibles et le reste', () => {
    expect(availableCameras(ENTITIES)).toEqual(['camera.allee', 'camera.birdseye', 'camera.salon_fluide', 'camera.salon_frigate']);
  });

  it('lit le nom et l’instance Frigate, même quand l’entité a été renommée', () => {
    expect(frigateOf(ENTITIES['camera.allee'])).toEqual({ camera: 'allee_cam', instance: 'maison' });
    expect(frigateOf(ENTITIES['camera.birdseye'])).toBeUndefined();
  });

  it('par défaut, les caméras Frigate seulement, même hors ligne ; sans Frigate, toutes', () => {
    expect(shownCameras(ENTITIES, [])).toEqual(['camera.allee', 'camera.hors_ligne', 'camera.salon_frigate']);
    // Indisponible, une caméra Frigate n'a plus ses attributs : le registre la reconnaît.
    const down = {
      'camera.sonnette': { state: 'unavailable', attributes: {} },
      'camera.birdseye': { state: 'idle', attributes: {} },
      'camera.rtsp': { state: 'idle', attributes: {} },
    };
    expect(shownCameras(down, [], new Set(['camera.sonnette', 'camera.birdseye']))).toEqual(['camera.sonnette']);
    expect(shownCameras(down, [])).toEqual(['camera.birdseye', 'camera.rtsp']);
    expect(shownCameras({ 'camera.a': { state: 'idle' }, 'camera.b': { state: 'idle' } }, [])).toEqual(['camera.a', 'camera.b']);
  });

  it('le choix des Paramètres l’emporte, dans son ordre, sans les caméras disparues', () => {
    expect(shownCameras(ENTITIES, ['camera.salon_fluide', 'camera.disparue', 'camera.allee', 'camera.hors_ligne'])).toEqual([
      'camera.salon_fluide',
      'camera.allee',
      'camera.hors_ligne',
    ]);
  });

  it('lit le lien d’une notification', () => {
    expect(cameraLink('#camera=sonnette')).toEqual({ name: 'sonnette', ring: false });
    expect(cameraLink('#camera=Entr%C3%A9e')).toEqual({ name: 'Entrée', ring: false });
    expect(cameraLink('#doorbell=sonnette')).toEqual({ name: 'sonnette', ring: true });
    expect(cameraLink('#salon')).toBeNull();
    // Un `%` mal formé fait lever `decodeURIComponent`.
    expect(cameraLink('#camera=100%')).toBeNull();
  });

  it('retrouve la caméra par son identifiant, son nom Frigate ou son nom affiché', () => {
    const entities = {
      ...ENTITIES,
      'camera.sonnette': { state: 'idle', attributes: { friendly_name: 'Sonnette' } },
      'camera.sonnette_frigate': { state: 'idle', attributes: { camera_name: 'sonnette', client_id: 'frigate' } },
    };
    expect(findCamera(entities, 'camera.allee')).toBe('camera.allee');
    expect(findCamera(entities, 'allee_cam')).toBe('camera.allee');
    expect(findCamera(entities, 'SONNETTE')).toBe('camera.sonnette_frigate');
    expect(findCamera(entities, 'hors_ligne')).toBeUndefined();
    expect(findCamera(entities, 'hors_ligne', true)).toBe('camera.hors_ligne');
    expect(findCamera(entities, 'inconnue')).toBeUndefined();
  });

  it('à défaut de nom identique, prend un nom qui commence par le lien', () => {
    const entities = {
      'camera.rtsp_sonnette': { state: 'idle', attributes: { friendly_name: 'rtsp sonnette' } },
      'camera.sonnette_frigate': frigate('sonnette_frigate'),
    };
    expect(findCamera(entities, 'sonnette')).toBe('camera.sonnette_frigate');
    expect(findCamera(entities, 'rtsp')).toBe('camera.rtsp_sonnette');
  });
});
