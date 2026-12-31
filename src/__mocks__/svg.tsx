import React from 'react';

type Props = { children?: React.ReactNode } & Record<string, unknown>;

const make = (name: string) => {
  const C = (props: Props) =>
    React.createElement(name, null, props.children ?? null);
  C.displayName = name;
  return C;
};

export const Svg = make('svg');
export const Text = make('text');
export const Circle = make('circle');
export const ClipPath = make('clipPath');
export const Defs = make('defs');
export const G = make('g');
export const Path = make('path');
export const Rect = make('rect');
export const Stop = make('stop');
export const Line = make('line');
export const Polyline = make('polyline');
export const LinearGradient = make('linearGradient');
export const RadialGradient = make('radialGradient');
export default Svg;
