import React from 'react';
import Svg, {Path, Defs, LinearGradient, Stop} from 'react-native-svg';

// Shield containing an eye whose pupil is an X.
export default function Logo({size = 72, fill = '#111827'}: {size?: number; fill?: string}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="SECUREX logo">
      <Defs>
        <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#1677FF" />
          <Stop offset="1" stopColor="#35A7FF" />
        </LinearGradient>
      </Defs>
      <Path d="M32 4 54 12v18c0 14-10 24-22 30C20 54 10 44 10 30V12z" fill={fill} stroke="url(#g)" strokeWidth={3} strokeLinejoin="round" />
      <Path d="M16 32q16-14 32 0q-16 14-32 0z" fill="none" stroke="#35A7FF" strokeWidth={2.5} strokeLinejoin="round" />
      <Path d="M28 28l8 8M36 28l-8 8" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}
