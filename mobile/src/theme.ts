export const palette = (dark: boolean) => ({
  bg: dark ? '#080B12' : '#F5F7FB',
  card: dark ? '#111827' : '#FFFFFF',
  text: dark ? '#FFFFFF' : '#0B1220',
  sub: dark ? '#A8B3C7' : '#51617A',
  line: dark ? '#1F2937' : '#E3E8F0',
  blue: '#1677FF', electric: '#35A7FF',
  ok: '#16C784', warn: '#F5B942', danger: '#F04452',
});
export type P = ReturnType<typeof palette>;
