import React from 'react';
import {ActivityIndicator, Pressable, ScrollView, Text, TextInput, View} from 'react-native';
import Svg, {Rect} from 'react-native-svg';
import type {P} from './theme';
const qrcode = require('qrcode-generator');

export type App = {
  p: P; dark: boolean; session: any; profile: any; canBack: boolean;
  nav: (n: string, params?: any) => void; back: () => void; reset: (n: string, params?: any) => void;
  reloadProfile: () => void; themeMode: string; setThemeMode: (m: string) => void;
};
export const AppCtx = React.createContext<App>(null as any);
export const useApp = () => React.useContext(AppCtx);

export function Btn({label, onPress, disabled, busy, kind = 'primary'}: {label: string; onPress?: () => void; disabled?: boolean; busy?: boolean; kind?: 'primary' | 'ghost' | 'danger'}) {
  const {p} = useApp();
  const bg = kind === 'primary' ? p.blue : kind === 'danger' ? p.danger : p.card;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy} onPress={onPress}
      style={{backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: p.line, opacity: disabled ? 0.5 : 1,
        borderRadius: 14, padding: 15, marginTop: 10, minHeight: 48, justifyContent: 'center'}}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={{color: kind === 'ghost' ? p.text : '#fff', fontWeight: '600', textAlign: 'center'}}>{label}</Text>}
    </Pressable>
  );
}

export const Field = (props: any) => {
  const {p} = useApp();
  return <TextInput placeholderTextColor={p.sub} autoCapitalize="none" {...props}
    style={[{backgroundColor: p.card, color: p.text, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 14, marginTop: 10}, props.style]} />;
};

export const T = ({children, sub, size, bold, style}: {children: React.ReactNode; sub?: boolean; size?: number; bold?: boolean; style?: any}) => {
  const {p} = useApp();
  return <Text style={[{color: sub ? p.sub : p.text, fontSize: size ?? 15, fontWeight: bold ? '700' : '400', lineHeight: (size ?? 15) * 1.4}, style]}>{children}</Text>;
};

export const Card = ({children, style}: {children: React.ReactNode; style?: any}) => {
  const {p} = useApp();
  return <View style={[{backgroundColor: p.card, borderRadius: 18, borderWidth: 1, borderColor: p.line, padding: 16, marginTop: 12}, style]}>{children}</View>;
};

export const Chip = ({label, on, onPress}: {label: string; on: boolean; onPress: () => void}) => {
  const {p} = useApp();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{paddingVertical: 9, paddingHorizontal: 14, borderRadius: 20, marginRight: 8, marginTop: 8,
      backgroundColor: on ? p.blue : p.card, borderWidth: 1, borderColor: on ? p.blue : p.line}}>
      <Text style={{color: on ? '#fff' : p.text}}>{label}</Text>
    </Pressable>
  );
};

export const Badge = ({label, color}: {label: string; color: string}) => (
  <View style={{borderRadius: 8, borderWidth: 1, borderColor: color, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start'}}>
    <Text style={{color, fontSize: 12, fontWeight: '700'}}>{label}</Text>
  </View>
);

export function Screen({title, children, noScroll}: {title?: string; children: React.ReactNode; noScroll?: boolean}) {
  const {p, back, canBack} = useApp();
  const head = (
    <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 8}}>
      {canBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={{paddingRight: 14, paddingVertical: 6}}><Text style={{color: p.electric, fontSize: 16}}>‹ Back</Text></Pressable> : null}
      {title ? <Text style={{color: p.text, fontSize: 22, fontWeight: '700', flex: 1}}>{title}</Text> : null}
    </View>
  );
  if (noScroll) return <View style={{flex: 1, backgroundColor: p.bg, padding: 20, paddingTop: 48}}>{head}{children}</View>;
  return <ScrollView style={{flex: 1, backgroundColor: p.bg}} contentContainerStyle={{padding: 20, paddingTop: 48, paddingBottom: 48}} keyboardShouldPersistTaps="handled">{head}{children}</ScrollView>;
}

export function QR({value, size = 190}: {value: string; size?: number}) {
  const q = qrcode(0, 'M');
  q.addData(value);
  q.make();
  const n = q.getModuleCount();
  const cell = size / n;
  const rects: React.ReactNode[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) rects.push(<Rect key={`${r}-${c}`} x={c * cell} y={r * cell} width={cell + 0.4} height={cell + 0.4} fill="#000" />);
  return <Svg width={size} height={size} accessibilityLabel="QR code for the share link"><Rect width={size} height={size} fill="#fff" />{rects}</Svg>;
}
