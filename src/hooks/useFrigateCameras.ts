import { useEffect, useMemo, useState } from 'react';
import { useAreas, useHass } from '@hakit/core';
import { useFrigateEvents } from '@/hooks/useFrigateEvents';
import { useTheme } from '@/context/ThemeContext';
import { frigateOf, shownCameras } from '@/lib/phone-cameras';
import type { FrigateEvent } from '@/lib/frigate';
import { CAMERA_HOURS } from '@/components/camera/camera-window';

/** Pas de caméra Frigate connue : pas de Frigate, et rien à dire quand il ne répond pas. */
const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Les caméras de l'intégration Frigate d'après le registre de HA : quand
 * Frigate tombe, ses caméras deviennent indisponibles et perdent leurs
 * attributs, seul le registre les reconnaît encore.
 */
export function useFrigateCameraIds(): ReadonlySet<string> {
  const connection = useHass(s => s.connection);
  const [ids, setIds] = useState(NO_IDS);
  useEffect(() => {
    if (!connection) return;
    let live = true;
    connection.sendMessagePromise<{ entities?: { ei: string; pl?: string }[] }>({ type: 'config/entity_registry/list_for_display' }).then(
      r => live && setIds(new Set((r.entities ?? []).filter(e => e.pl === 'frigate' && e.ei.startsWith('camera.')).map(e => e.ei))),
      // Sans le registre, les caméras Frigate se reconnaissent encore à leurs attributs.
      () => {}
    );
    return () => {
      live = false;
    };
  }, [connection]);
  return ids;
}

/**
 * Les caméras à montrer et leurs événements Frigate : l'onglet Caméras du
 * téléphone et la page Caméras du grand écran lisent la même chose.
 *
 * Les caméras montrées se choisissent dans les Paramètres (Disposition) ; à
 * défaut, celles de Frigate. Un événement retrouve sa caméra par le nom Frigate
 * que l'intégration pose sur l'entité (`camera_name`), pas par son identifiant.
 */
export function useFrigateCameras() {
  const { behaviourSettings } = useTheme();
  // En texte : une liste neuve à chaque mise à jour de HA relancerait tout l'onglet.
  const frigateIds = useFrigateCameraIds();
  const joined = useHass(s => shownCameras(s.entities, behaviourSettings.phoneCameras, frigateIds).join(','));
  // `entité=instance/caméra Frigate` pour chacune de ces caméras qui vient de Frigate.
  const frigateJoined = useHass(s =>
    (joined ? joined.split(',') : [])
      .map(id => [id, frigateOf(s.entities[id])] as const)
      .filter(([, f]) => f)
      .map(([id, f]) => `${id}=${f!.instance}/${f!.camera}`)
      .join(',')
  );
  const frigate = useMemo(
    () => (frigateJoined ? frigateJoined.split(',') : []).map(pair => pair.split(/[=/]/) as [string, string, string]),
    [frigateJoined]
  );
  // ponytail: une seule instance Frigate, celle de la première caméra ; plusieurs instances
  // demanderaient une interrogation par instance.
  const instance = frigate[0]?.[1];
  const areas = useAreas();
  // Une seule interrogation de Frigate pour l'onglet et l'écran d'une caméra, limitée à ses caméras.
  const { events: polled, status } = useFrigateEvents({
    instanceId: instance ?? 'frigate',
    cameras: frigate
      .filter(([, i]) => i === instance)
      .map(([, , c]) => c)
      .join(','),
    hours: CAMERA_HOURS,
    limit: 300,
  });
  const events = instance ? polled : [];
  const hasFrigate = frigateIds.size > 0 || frigate.length > 0;
  const entityOfCamera = useMemo(() => new Map(frigate.map(([id, , camera]) => [camera, id])), [frigate]);
  const entityOf = (event: FrigateEvent) => entityOfCamera.get(event.camera) ?? `camera.${event.camera}`;

  const all = useMemo(() => (joined ? joined.split(',') : []), [joined]);
  const floorOf = useMemo(() => {
    const map = new Map<string, { id: string; name: string; level: number }>();
    for (const a of areas) {
      if (!a.floor) continue;
      for (const e of a.entities) {
        if (e.entity_id.startsWith('camera.'))
          map.set(e.entity_id, { id: a.floor.floor_id, name: a.floor.name, level: a.floor.level ?? 0 });
      }
    }
    return map;
  }, [areas]);
  // Les seuls étages des caméras montrées : un autre ne filtrerait que du vide.
  const floors = [...new Map(all.flatMap(id => floorOf.get(id) ?? []).map(f => [f.id, f])).values()].sort((a, b) => a.level - b.level);

  /** La caméra côté Frigate, ou rien si elle n'en vient pas. */
  const frigateCamera = (id: string): { instance: string; camera: string } | undefined => {
    const found = frigate.find(([entity]) => entity === id);
    return found && { instance: found[1], camera: found[2] };
  };

  /** Même tombée, sans ses attributs : le registre s'en souvient. */
  const isFrigate = (id: string) => frigateIds.has(id) || !!frigateCamera(id);

  return {
    /** Les caméras à montrer, dans l'ordre. */
    all,
    events,
    status,
    hasFrigate,
    // Frigate tombé : ses caméras sont hors ligne et ses événements ne viennent plus.
    frigateDown: hasFrigate && status === 'error',
    entityOf,
    frigateCamera,
    isFrigate,
    floorOf,
    floors,
  };
}
