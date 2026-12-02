import i18next, { type i18n } from 'i18next';
import { en } from './en';
import { vi } from './vi';

export type Lang = 'vi' | 'en';

export function createI18n(lang: Lang): i18n {
  const instance = i18next.createInstance();
  void instance.init({
    lng: lang,
    fallbackLng: 'vi',
    resources: { vi: { translation: vi }, en: { translation: en } },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

export function localName(x: { nameVi: string; nameEn: string }, lang: Lang): string {
  return lang === 'en' ? x.nameEn : x.nameVi;
}
