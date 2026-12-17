import { useMemo } from 'react';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { colors, lightColors } from '../theme/design-tokens';
import { getTranslationBundle } from '../core/i18n/registry';
import english from '../lib/i18n/en.json';

export function useSection<T extends Record<string,string>>(namespace:string, fallback:T) {
  const {locale} = useI18n();
  const {theme} = useStore();
  const tokens = theme.name === 'dark' ? colors : lightColors;
  const messages = useMemo(() => {
    const registered = getTranslationBundle(locale,namespace)?.messages;
    return Object.fromEntries(Object.keys(fallback).map(key => {
      const translated = locale === 'en'
        ? (english as Record<string,string>)['ns.'+namespace+'.'+key] : undefined;
      return [key, registered?.[key] ?? translated ?? fallback[key]];
    })) as Record<keyof T,string>;
  },[fallback,locale,namespace]);
  return {messages,theme,tokens};
}
