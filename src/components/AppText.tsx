import { KeyboardInput } from './KeyboardScrollView';
import React from 'react';
import { Platform, StyleSheet, Text as NativeText, type TextInput as NativeTextInput } from 'react-native';
import type { TextStyle } from 'react-native';
import { useI18n } from '../lib/i18n';
import { typography } from '../theme/design-tokens';

function fontStyle(locale: string, style: TextStyle = {}): TextStyle {
  const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight ?? 400);
  const numeric = style.fontVariant?.includes('tabular-nums');
  if (style.fontFamily === typography.fontFamily.mono) {
    return { fontFamily: typography.fontFamily.mono, fontWeight: '500' };
  }
  if (style.fontFamily && !Object.values(typography.fontFamily).includes(style.fontFamily as never)) {
    return {};
  }
  if (numeric || locale === 'en' || style.fontFamily === typography.fontFamily.latin) {
    return { fontFamily: typography.fontFamily.latin, fontWeight: weight >= 700 ? '700' : weight >= 600 ? '600' : weight >= 500 ? '500' : '400' };
  }
  return {
    fontFamily: weight >= 700 ? typography.fontFamily.display : weight >= 600 ? typography.fontFamily.bold : weight >= 500 ? typography.fontFamily.medium : typography.fontFamily.regular,
    // Each Arabic weight has its own registered face; do not synthesize bold.
    fontWeight: 'normal',
    letterSpacing: 0,
    ...(Platform.OS === 'web' ? { wordSpacing: '0.1em' } : {}),
  };
}

// Native Plex has a narrow Arabic space at caption sizes. Adjust the visible
// phrases only. Inputs, translated keys and saved user data remain untouched.
const narrowPhrases = /السوق المعتد|تحديث الأسعار بالأسفل|وقتاً للعودة|مساحات المستخدم|مخزن النظام|للمعاملات المتكررة|المستخدمون والمساحات|— تُحسب كل العملات معاً/g;
function caption(value: React.ReactNode, locale: string) {
  if (locale !== 'ar' || typeof value !== 'string') return value;
  return value.replace(narrowPhrases, phrase => phrase.replace(/ /g, ' \u2009'));
}

export function Text({ style, children, ...props }: React.ComponentProps<typeof NativeText>) {
  const { locale } = useI18n();
  return <NativeText {...props} style={[style, fontStyle(locale, StyleSheet.flatten(style) ?? {})]}>{Array.isArray(children) ? children.map(child => caption(child, locale)) : caption(children, locale)}</NativeText>;
}

export function TextInput({ style, ...props }: React.ComponentProps<typeof NativeTextInput> & { keyboardGroup?: string }) {
  const { locale } = useI18n();
  return <KeyboardInput {...props} style={[style, fontStyle(locale, StyleSheet.flatten(style) ?? {})]} />;
}
