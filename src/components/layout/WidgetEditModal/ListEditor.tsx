import React, { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { SwitchTrack } from '@/components/ds/Switch';
import type { WidgetFieldDef } from '@/types/widget-configs';
import { IconPicker, GradientPicker } from '@/components/layout/WidgetPickers';
import { EntityPicker } from './EntityPicker';
import { FieldInput } from './FieldInput';
import { PanelSelectField } from './PanelSelectField';
import { useI18n } from '@/i18n';
import { useAreas } from '@hakit/core';

export function ListEditor({
  items,
  onChange,
  itemFields,
  label,
  twoCol = false,
}: {
  items: Record<string, unknown>[];
  onChange: (items: Record<string, unknown>[]) => void;
  itemFields: WidgetFieldDef[];
  label: string;
  twoCol?: boolean;
}) {
  const { t } = useI18n();
  const areas = useAreas();
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const addItem = () => {
    const newItem: Record<string, unknown> = {};
    itemFields.forEach(f => {
      if (f.fieldType === 'entity-list') newItem[f.key] = [];
      else if (f.fieldType === 'number') newItem[f.key] = 0;
      else newItem[f.key] = '';
    });
    onChange([...items, newItem]);
    setExpandedIdx(items.length);
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
    if (expandedIdx === idx) setExpandedIdx(null);
  };

  const updateItem = (idx: number, key: string, value: unknown) => {
    const updated = items.map((item, i) => (i === idx ? { ...item, [key]: value } : item));
    onChange(updated);
  };

  return (
    <div>
      <div className='flex items-center justify-between mb-2'>
        <label className='text-sm text-[var(--ds-ink-muted)]'>{label}</label>
        <button
          onClick={addItem}
          className='touch-target flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)] text-sm'
        >
          <Plus size={11} /> {t('common.add')}
        </button>
      </div>
      <div className='space-y-2'>
        {items.map((item, idx) => {
          const itemLabel = (item.label ||
            item.name ||
            item.id ||
            areas.find(a => a.area_id === item.area)?.name ||
            `Item ${idx + 1}`) as string;
          const isExpanded = expandedIdx === idx;
          return (
            <div key={idx} className='rounded-[var(--ds-radius-sm)] border border-[var(--ds-surface-3)] overflow-hidden'>
              <div className='flex min-h-11 items-center gap-2 px-3 cursor-pointer' onClick={() => setExpandedIdx(isExpanded ? null : idx)}>
                {/* Un vrai bouton pour le clavier ; son appui remonte à la ligne, qui déplie. */}
                <button
                  aria-expanded={isExpanded}
                  className='min-h-11 min-w-0 flex-1 truncate text-left text-sm text-[var(--ds-ink-muted)]'
                >
                  {itemLabel}
                </button>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    removeItem(idx);
                  }}
                  aria-label={`${t('common.delete')} : ${itemLabel}`}
                  title={t('common.delete')}
                  className='touch-target flex size-8 items-center justify-center rounded-full text-[var(--ds-alert-text)]'
                >
                  <Trash2 size={16} />
                </button>
                {isExpanded ? (
                  <ChevronUp size={13} className='text-[var(--ds-ink-muted)]' />
                ) : (
                  <ChevronDown size={13} className='text-[var(--ds-ink-muted)]' />
                )}
              </div>
              {isExpanded && (
                <div
                  className={
                    twoCol
                      ? 'px-3 pb-3 pt-2 border-t border-[var(--ds-surface-3)] grid grid-cols-2 gap-x-3 gap-y-2'
                      : 'px-3 pb-3 space-y-2 border-t border-[var(--ds-surface-3)]'
                  }
                >
                  {itemFields.map(field => {
                    const wide = twoCol && ['list', 'entity-list', 'multiselect', 'template'].includes(field.fieldType);
                    let content: React.ReactNode;

                    if (field.fieldType === 'entity') {
                      content = (
                        <EntityPicker
                          value={(item[field.key] as string) ?? ''}
                          onChange={v => updateItem(idx, field.key, v)}
                          domain={field.domain}
                          label={t(field.label)}
                        />
                      );
                    } else if (field.fieldType === 'entity-list') {
                      const list = (item[field.key] as string[]) ?? [];
                      content = (
                        <div>
                          <label className='text-sm text-[var(--ds-ink-muted)] mb-1 block'>{t(field.label)}</label>
                          {list.map((eid, eidx) => (
                            <div key={eidx} className='flex items-center gap-1 mb-1'>
                              <EntityPicker
                                value={eid}
                                onChange={v => {
                                  const nl = [...list];
                                  nl[eidx] = v;
                                  updateItem(idx, field.key, nl);
                                }}
                                domain={field.domain}
                                label=''
                              />
                              <button
                                onClick={() =>
                                  updateItem(
                                    idx,
                                    field.key,
                                    list.filter((_, i) => i !== eidx)
                                  )
                                }
                                aria-label={t('common.delete')}
                                title={t('common.delete')}
                                className='touch-target flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--ds-alert-text)]'
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          ))}
                          <button
                            onClick={() => updateItem(idx, field.key, [...list, ''])}
                            className='touch-target text-sm text-[var(--ds-accent-text)]'
                          >
                            + {t('layout.addEntityBtn')}
                          </button>
                        </div>
                      );
                    } else if (field.fieldType === 'icon') {
                      content = (
                        <IconPicker
                          value={(item[field.key] as string) ?? ''}
                          onChange={v => updateItem(idx, field.key, v)}
                          label={t(field.label)}
                        />
                      );
                    } else if (field.fieldType === 'gradient') {
                      content = (
                        <GradientPicker
                          value={(item[field.key] as string) ?? ''}
                          onChange={v => updateItem(idx, field.key, v)}
                          label={t(field.label)}
                        />
                      );
                    } else if (field.fieldType === 'select' && field.options) {
                      content = (
                        <div>
                          <label className='text-sm text-[var(--ds-ink-muted)] mb-1 block'>{t(field.label)}</label>
                          <select
                            value={(item[field.key] as string) || field.options[0].value}
                            onChange={e => updateItem(idx, field.key, e.target.value)}
                            className='h-11 w-full px-3 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-3)] text-sm text-[var(--ds-ink)] outline-none focus:outline-2 focus:outline-[var(--ds-accent)] cursor-pointer'
                          >
                            {field.options.map(opt => (
                              <option key={opt.value} value={opt.value}>
                                {t(opt.label)}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    } else if (field.fieldType === 'area') {
                      content = (
                        <div>
                          <label className='text-sm text-[var(--ds-ink-muted)] mb-1 block'>{t(field.label)}</label>
                          <select
                            value={(item[field.key] as string) ?? ''}
                            onChange={e => updateItem(idx, field.key, e.target.value)}
                            className='h-11 w-full px-3 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-3)] text-sm text-[var(--ds-ink)] outline-none focus:outline-2 focus:outline-[var(--ds-accent)] cursor-pointer'
                          >
                            <option value=''>{t('layout.areaControls.none')}</option>
                            {areas.map(a => (
                              <option key={a.area_id} value={a.area_id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    } else if (field.fieldType === 'boolean') {
                      content = (
                        <button
                          type='button'
                          role='switch'
                          aria-checked={Boolean(item[field.key])}
                          onClick={() => updateItem(idx, field.key, !item[field.key])}
                          className='flex min-h-11 w-full items-center justify-between gap-4 text-left text-sm text-[var(--ds-ink-muted)]'
                        >
                          {t(field.label)}
                          <SwitchTrack on={Boolean(item[field.key])} />
                        </button>
                      );
                    } else if (field.fieldType === 'panel-select') {
                      content = (
                        <PanelSelectField
                          value={(item[field.key] as string) ?? ''}
                          onChange={v => updateItem(idx, field.key, v)}
                          label={t(field.label)}
                        />
                      );
                    } else {
                      content = (
                        <FieldInput
                          value={(item[field.key] as string | number) ?? ''}
                          onChange={v => updateItem(idx, field.key, v)}
                          label={t(field.label)}
                          type={field.fieldType === 'number' ? 'number' : 'text'}
                        />
                      );
                    }

                    return twoCol ? (
                      <div key={field.key} className={wide ? 'col-span-2' : 'col-span-1'}>
                        {content}
                      </div>
                    ) : (
                      <React.Fragment key={field.key}>{content}</React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
