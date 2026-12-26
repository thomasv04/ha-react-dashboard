import { useMemo, useState } from 'react';
import type { HistoryPoint } from '@/hooks/useEntityHistory';
import { JUST_NOW, relativeTime } from '@/hooks/useRelativeTime';
import { useI18n } from '@/i18n';

interface BinaryTimelineProps {
  data: HistoryPoint[];
}

export function BinaryTimeline({ data }: BinaryTimelineProps) {
  const { t, language } = useI18n();
  // Initialiseur paresseux de `useState` plutôt qu'un ref écrit pendant le
  // rendu : même sémantique — l'instant de référence est figé au montage — mais
  // sans lecture ni écriture de ref en phase de rendu.
  const [now] = useState(() => Date.now());
  const ago = (time: Date) => {
    const since = relativeTime(time.getTime(), language, now);
    return since === JUST_NOW ? t('widgets.sensor.justNow') : t('widgets.sensor.updatedAgo', { value: since });
  };

  const { segments, events } = useMemo(() => {
    if (data.length === 0) return { segments: [], events: [] };

    const first = data[0].time.getTime();
    const totalRange = now - first || 1;

    const segs: { start: number; end: number; on: boolean }[] = [];
    for (let i = 0; i < data.length; i++) {
      const isOn = data[i].state === 'on';
      const start = ((data[i].time.getTime() - first) / totalRange) * 100;
      const end = i < data.length - 1 ? ((data[i + 1].time.getTime() - first) / totalRange) * 100 : 100;
      segs.push({ start, end, on: isOn });
    }

    const evts = [...data]
      .reverse()
      .slice(0, 8)
      .map(p => ({ state: p.state, time: p.time, on: p.state === 'on' }));

    return { segments: segs, events: evts };
  }, [data, now]);

  if (segments.length === 0) {
    return <div className='text-[var(--ds-ink-muted)] text-sm text-center py-4'>{t('common.noData')}</div>;
  }

  return (
    <div className='space-y-4'>
      <div className='relative h-6 rounded-full overflow-hidden bg-[var(--ds-surface-2)]'>
        {segments.map((seg, i) => (
          <div
            key={i}
            className='absolute top-0 h-full'
            style={{
              left: `${seg.start}%`,
              width: `${Math.max(0.5, seg.end - seg.start)}%`,
              backgroundColor: seg.on ? '#10b981' : '#6b7280',
            }}
          />
        ))}
      </div>
      <div className='space-y-1.5'>
        {events.map((evt, i) => (
          <div key={i} className='flex items-center gap-2 text-xs'>
            <span className='w-2 h-2 rounded-full shrink-0' style={{ backgroundColor: evt.on ? '#10b981' : '#6b7280' }} />
            <span className='text-[var(--ds-ink)] font-medium uppercase'>{evt.state}</span>
            <span className='text-[var(--ds-ink-muted)] ml-auto'>{ago(evt.time)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
