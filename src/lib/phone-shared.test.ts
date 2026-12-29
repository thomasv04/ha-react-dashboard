import { describe, expect, it } from 'vitest';
import type { BehaviourSettings } from '@/context/ThemeContext';
import { pickSharedPhone, sharedPhoneChanges } from './phone-shared';
import { phoneTabPages } from '@/components/phone/PhoneShell';
import type { Page } from '@/context/PageContext';

const base: BehaviourSettings = {
  returnHomeAfter: 0,
  doNotDisturb: false,
  brightness: 100,
  editPin: '',
  showUser: true,
  pageScroll: 'continuous',
  phoneCameras: [],
  phoneHomePage: '',
  phoneTabs: [],
  phoneActions: [],
  phoneHomeRules: [],
  phoneDoorLock: '',
  doorbellAlert: 'ring',
};

describe('réglages communs aux téléphones', () => {
  it('ne retient que les réglages communs modifiés', () => {
    const next = { ...base, phoneTabs: ['volets'], doNotDisturb: true, doorbellAlert: 'silent' as const };
    expect(sharedPhoneChanges(base, next)).toEqual({ phoneTabs: ['volets'] });
  });

  it('ne pousse rien quand un autre réglage change', () => {
    expect(sharedPhoneChanges(base, { ...base, showUser: false })).toEqual({});
  });

  it('lit les clés communes, même dans le jeu complet recopié sur tous les appareils', () => {
    const data = { themeId: 'dark', behaviourSettings: { ...base, phoneCameras: ['camera.sonnette'], doorbellAlert: 'silent' as const } };
    expect(pickSharedPhone(data)).toEqual({
      phoneHomePage: '',
      phoneTabs: [],
      phoneActions: [],
      phoneHomeRules: [],
      phoneCameras: ['camera.sonnette'],
      phoneDoorLock: '',
    });
    expect(pickSharedPhone(undefined)).toEqual({});
  });
});

describe('phoneTabPages', () => {
  const pages = [
    { id: 'home', label: 'Accueil', type: 'grid', order: 0 },
    { id: 'volets', label: 'Volets', type: 'grid', order: 1 },
    { id: 'plan', label: 'Plan', type: 'floorplan', order: 2 },
  ] as Page[];

  it('garde l’ordre choisi, sans page supprimée ni plan', () => {
    expect(phoneTabPages(pages, ['volets', 'disparue', 'plan', 'home']).map(p => p.id)).toEqual(['volets', 'home']);
  });
});
