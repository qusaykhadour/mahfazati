import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppIcon, type AppIconName } from './AppIcon';
import { Text } from './AppText';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { IconTile, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { subscribeAppLocked } from '../lib/lock-signal';
import { CURRENCY_ORDER, CURRENCIES } from '../lib/money';
import type { Currency } from '../lib/types';

type Choice<T extends string> = { value: T; label: string; icon: AppIconName };
export function ChoiceSheet<T extends string>({ title, value, options, onChange, placeholder }: {
  title: string; value?: T; options: Choice<T>[]; onChange: (choice: T) => void; placeholder?: string;
}) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const [open, setOpen] = useState(false);
  useEffect(() => subscribeAppLocked(() => setOpen(false)), []);
  const selected = options.find(item => item.value === value);
  return (
    <View style={{gap:6}}>
      <Text style={[textStyle,{color:theme.muted,fontSize:14,fontWeight:'500'}]}>{title}</Text>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
        accessibilityState={{expanded:open, disabled:!options.length}} disabled={!options.length}
        style={[rowStyle,{minHeight:54,gap:10,alignItems:'center',paddingHorizontal:12,
          paddingVertical:10,borderWidth:1,borderRadius:12,borderColor:theme.muted}]}>
        {selected ? <AppIcon name={selected.icon} color={theme.primary} size={21} /> : null}
        <Text style={[textStyle,{flex:1,fontSize:16,color:theme.text}]}>{selected?.label || placeholder || title}</Text>
        <AppIcon name="chevron-down" size={18} color={theme.muted} />
      </Pressable>
      {open && <KeyboardAwareModal visible title={title} presentation="sheet" onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup">
          {options.map((item, index) => {
            const active = item.value === value;
            return <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{checked:active}}
              onPress={() => { onChange(item.value); setOpen(false); }}
              style={[rowStyle,{alignItems:'center',gap:10,minHeight:66,paddingVertical:9,
                borderTopWidth:index ? 1 : 0,borderTopColor:theme.border}]}>
              <IconTile name={item.icon} tone={index} />
              <Text style={[textStyle,{flex:1,fontWeight:'600',color:theme.text,fontSize:15}]}>{item.label}</Text>
              <AppIcon name={active?'circle-check':'circle'} size={22} color={active?theme.primary:theme.muted} />
            </Pressable>;
          })}
        </View>
      </KeyboardAwareModal>}
    </View>
  );
}

export function CurrencySheet({ value, onChange }: {value:Currency; onChange:(currency:Currency)=>void}) {
  const { t, currencyLabel } = useI18n();
  return <ChoiceSheet<Currency> title={t('accounts.form.currency')} value={value} onChange={onChange}
    options={CURRENCY_ORDER.map(code=>({value:code,label:CURRENCIES[code].symbol+' '+currencyLabel(code),icon:'coins'}))} />;
}
