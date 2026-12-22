import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Rect, Stop } from 'react-native-svg';

/** SVG source for the app icon. Kept in one place so assets and UI match. */
export const BRAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#13233A"/>
      <stop offset="1" stop-color="#060D18"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#CCFBF1"/>
      <stop offset="0.55" stop-color="#5EEAD4"/>
      <stop offset="1" stop-color="#14B8A6"/>
    </linearGradient>
  </defs>
  <Rect width="100" height="100" rx="24" fill="url(#bg)"/>
  <Circle cx="50" cy="44" r="34" fill="#2DD4BF" opacity="0.08"/>
  <Path d="M25 58 A25 25 0 0 1 75 58 Z" fill="url(#sun)"/>
  <Circle cx="50" cy="41" r="5.2" fill="#0B1624"/>
  <Path d="M48.5 43 L46.6 52.5 H53.4 L51.5 43 Z" fill="#0B1624"/>
  <Line x1="17" y1="62" x2="83" y2="62" stroke="#CCFBF1" stroke-width="3.6" stroke-linecap="round"/>
  <Line x1="29" y1="72" x2="71" y2="72" stroke="#5EEAD4" stroke-opacity="0.55" stroke-width="3.6" stroke-linecap="round"/>
  <Line x1="40" y1="81" x2="60" y2="81" stroke="#2DD4BF" stroke-opacity="0.32" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;

export function BrandMark({ size = 64 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Horizon logo">
      <Defs>
        <LinearGradient id="brandBg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#13233A" />
          <Stop offset="1" stopColor="#060D18" />
        </LinearGradient>
        <LinearGradient id="brandSun" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#CCFBF1" />
          <Stop offset="0.55" stopColor="#5EEAD4" />
          <Stop offset="1" stopColor="#14B8A6" />
        </LinearGradient>
      </Defs>
      <Rect width="100" height="100" rx="24" fill="url(#brandBg)" />
      <Circle cx="50" cy="44" r="34" fill="#2DD4BF" opacity={0.08} />
      <Path d="M25 58 A25 25 0 0 1 75 58 Z" fill="url(#brandSun)" />
      <Circle cx="50" cy="41" r="5.2" fill="#0B1624" />
      <Path d="M48.5 43 L46.6 52.5 H53.4 L51.5 43 Z" fill="#0B1624" />
      <Line x1="17" y1="62" x2="83" y2="62" stroke="#CCFBF1" strokeWidth={3.6} strokeLinecap="round" />
      <Line
        x1="29"
        y1="72"
        x2="71"
        y2="72"
        stroke="#5EEAD4"
        strokeOpacity={0.55}
        strokeWidth={3.6}
        strokeLinecap="round"
      />
      <Line
        x1="40"
        y1="81"
        x2="60"
        y2="81"
        stroke="#2DD4BF"
        strokeOpacity={0.32}
        strokeWidth={3.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}
