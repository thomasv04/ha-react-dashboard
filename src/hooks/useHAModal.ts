import { useHass } from '@hakit/core';
import { useModal } from '@/context/ModalContext';
import { useHAEvent } from '@/hooks/useHAEvent';
import { HA_EVENT_TYPES, modalFromEvent, type HAModalEvent } from '@/lib/ha-events';

export function useHAModal() {
  const { openModal } = useModal();
  const helpers = useHass(s => s.helpers);

  useHAEvent<HAModalEvent>(HA_EVENT_TYPES.modal, data => {
    // Une modale du dashboard : `useHAPanel` s'en charge, sous les contextes des modales.
    if (data?.panel) return;
    openModal(modalFromEvent(data, helpers));
  });
}
