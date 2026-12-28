import { useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, ChevronLeft, Trash2 } from 'lucide-react';
import { NotificationCard } from '@/components/wallpanel/NotificationSheet';
import { useIconCatalog } from '@/lib/lucide-icon-map';
import { useFormats } from '@/hooks/useFormats';
import { useNow } from '@/hooks/useNow';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { Chip } from './PhoneRooms';
import { PHONE_ROUND, PHONE_TOP } from './PhoneShell';
import { dayOf } from './camera-timeline';
import { isUnread, type NotificationSource, type PhoneNotification } from './phone-notifications';

/** Glissée vers la gauche au-delà de cette distance, une notification est retirée. */
const SWIPE_PX = 100;

/**
 * Le centre de notifications du téléphone (maquettes « Notifications ») : celles
 * du dashboard et celles de Home Assistant, rangées par jour. Une notification
 * se retire à la croix ou d'un glissement vers la gauche.
 */
export function PhoneNotifications({
  items,
  seen,
  onRemove,
  onBack,
}: {
  items: PhoneNotification[];
  /** L'heure du passage précédent : ce qui est arrivé depuis porte une pastille. */
  seen: number;
  onRemove: (item: PhoneNotification) => void;
  onBack: () => void;
}) {
  // Les icônes hors du noyau arrivent avec le catalogue complet, chargé à la demande.
  useIconCatalog();
  const { t } = useI18n();
  const { formatDate } = useFormats();
  const now = useNow().getTime();
  const [source, setSource] = useState<NotificationSource | null>(null);
  const shown = source ? items.filter(n => n.source === source) : items;

  const days = new Map<string, PhoneNotification[]>();
  for (const n of shown) {
    const at = Date.parse(n.created_at);
    const day = dayOf(at, now);
    const key = day ? t(`layout.phone.cameras.${day}`) : formatDate(new Date(at));
    days.set(key, [...(days.get(key) ?? []), n]);
  }

  const chips: [NotificationSource | null, string][] = [
    [null, t('layout.phone.notifications.all')],
    ['home', t('layout.phone.notifications.home')],
    ['system', t('layout.phone.notifications.system')],
  ];

  return (
    <div className={cn('flex flex-col gap-2 px-4 pb-(--reserve-phone-music)', PHONE_TOP)}>
      <div className='flex h-11 items-center gap-3'>
        <button onClick={onBack} aria-label={t('layout.phone.back')} title={t('layout.phone.back')} className={PHONE_ROUND}>
          <ChevronLeft size={22} aria-hidden='true' />
        </button>
        <h1 className='min-w-0 flex-1 truncate text-[1.375rem] font-bold'>{t('layout.phone.notifications.title')}</h1>
        {shown.length > 0 && (
          <button onClick={() => shown.forEach(onRemove)} className='text-[0.9375rem] font-semibold text-[var(--ds-accent-text)]'>
            {t('layout.wallPanel.gestures.dismissAll')}
          </button>
        )}
      </div>
      <div className='-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none'>
        {chips.map(([id, label]) => {
          const count = id ? items.filter(n => n.source === id).length : items.length;
          return (
            <Chip key={id ?? 'all'} current={source === id} onClick={() => setSource(id)}>
              {label}
              {count > 0 && <span className='ml-2 opacity-70'>{count}</span>}
            </Chip>
          );
        })}
      </div>

      {shown.length === 0 && (
        <div className='flex flex-col items-center gap-4 px-4 pt-16 text-center'>
          <span className='flex size-24 items-center justify-center rounded-full bg-[var(--ds-surface-2)] text-[var(--ds-ink-muted)]'>
            <Bell size={40} aria-hidden='true' />
          </span>
          <h2 className='text-[1.375rem] font-bold'>{t('layout.phone.notifications.empty')}</h2>
          <p className='max-w-[290px] text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.notifications.emptyHint')}</p>
        </div>
      )}

      {[...days].map(([day, list]) => (
        <section key={day}>
          <h2 className='mb-2 mt-2 text-xs font-bold uppercase tracking-wide text-[var(--ds-ink-muted)]'>{day}</h2>
          <ul className='flex flex-col gap-2'>
            {list.map(item => (
              // Derrière la carte, ce que le glissement découvre : « Retirer ».
              <li key={item.id} className='relative'>
                {/* En retrait d'un pixel : sinon le rouge déborde au bord arrondi de la carte. */}
                <span
                  aria-hidden='true'
                  className='absolute inset-px flex items-center justify-end rounded-[var(--ds-radius-lg)] bg-[var(--ds-alert-fill)] pr-4 text-xs font-bold text-white'
                >
                  <span className='flex flex-col items-center gap-1'>
                    <Trash2 size={20} />
                    {t('layout.phone.notifications.remove')}
                  </span>
                </span>
                <motion.div
                  drag='x'
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={{ left: 0.8, right: 0 }}
                  onDragEnd={(_, info) => info.offset.x < -SWIPE_PX && onRemove(item)}
                  className='relative'
                >
                  <NotificationCard item={item} unread={isUnread(item, seen)} onDismiss={() => onRemove(item)} />
                </motion.div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
