import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell } from 'lucide-react';
import { PhoneNotifications } from '@/components/phone/PhoneNotifications';
import { usePhoneNotifications } from '@/components/phone/phone-notifications';
import { useBackClose } from '@/hooks/useBackClose';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { useI18n } from '@/i18n';

/** La cloche en haut à droite et, plein écran, le même centre de notifications que le téléphone. */
export function NotificationCenter() {
  const { t } = useI18n();
  const { items, seen, unread, markSeen, remove } = usePhoneNotifications();
  // L'heure du passage précédent, figée à l'ouverture : les pastilles « non lue » restent le temps de lire.
  const [openedSeen, setOpenedSeen] = useState<number | null>(null);
  const open = openedSeen !== null;
  const close = () => setOpenedSeen(null);
  const dialogRef = useDialogFocus();
  useBackClose(open, close);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenedSeen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const label = t('layout.phone.notifications.bell', { count: unread });
  return (
    <>
      <button
        type='button'
        onClick={() => {
          setOpenedSeen(seen);
          markSeen();
        }}
        aria-label={label}
        title={label}
        className='pointer-events-auto relative flex size-14 items-center justify-center rounded-[var(--ds-radius-md)] bg-[var(--ds-accent)] text-[var(--ds-accent-ink)] transition-transform active:scale-95'
      >
        <Bell size={26} aria-hidden='true' />
        {unread > 0 && (
          <span className='absolute -right-1 -top-1 size-4 rounded-full border-2 border-[var(--ds-ground)] bg-[var(--ds-alert-fill)]' />
        )}
      </button>
      {/* Hors de la barre du haut : dans son plan, le rail passerait par-dessus. */}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={dialogRef}
              tabIndex={-1}
              role='dialog'
              aria-modal='true'
              aria-label={t('layout.phone.notifications.title')}
              data-overlay
              className='pointer-events-auto fixed inset-0 z-[61] overflow-y-auto bg-[var(--ds-ground)] text-[var(--ds-ink)] outline-none'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.13 }}
            >
              <div className='mx-auto max-w-2xl'>
                <PhoneNotifications items={items} seen={openedSeen} onRemove={remove} onBack={close} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
