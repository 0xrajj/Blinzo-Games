import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgGrad,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export interface BounceMark {
  id: number;
  x: number;
  y: number;
}

export const RealisticTennisCourt: React.FC<{ w: number; h: number }> = React.memo(({ w, h }) => {
  const padX = 16;
  const padY = 18;
  const courtW = Math.max(40, w - padX * 2);
  const courtH = Math.max(80, h - padY * 2);
  const alleyW = Math.round(courtW * 0.11);
  const serviceTop = padY + courtH * 0.24;
  const serviceBot = padY + courtH * 0.76;
  const stripes = 10;
  const stripeH = courtH / stripes;

  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgGrad id="apronGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#0F172A" />
          <Stop offset="50%" stopColor="#1E3A5F" />
          <Stop offset="100%" stopColor="#0F172A" />
        </SvgGrad>
        <SvgGrad id="turfGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#047857" />
          <Stop offset="50%" stopColor="#059669" />
          <Stop offset="100%" stopColor="#047857" />
        </SvgGrad>
      </Defs>

      {/* Outer Stadium Surround */}
      <Rect x={0} y={0} width={w} height={h} fill="url(#apronGrad)" />

      {/* Inner Tournament Court */}
      <Rect x={padX} y={padY} width={courtW} height={courtH} fill="url(#turfGrad)" />

      {/* Mowed Grass / Court Stripes */}
      {Array.from({ length: stripes }).map((_, i) =>
        i % 2 === 0 ? (
          <Rect
            key={i}
            x={padX}
            y={padY + i * stripeH}
            width={courtW}
            height={stripeH}
            fill="rgba(255, 255, 255, 0.045)"
          />
        ) : null
      )}

      {/* Doubles Outer Boundary */}
      <Rect
        x={padX}
        y={padY}
        width={courtW}
        height={courtH}
        fill="none"
        stroke="rgba(255,255,255,0.88)"
        strokeWidth={2.5}
      />

      {/* Singles Sidelines */}
      <Line
        x1={padX + alleyW}
        y1={padY}
        x2={padX + alleyW}
        y2={padY + courtH}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth={2}
      />
      <Line
        x1={padX + courtW - alleyW}
        y1={padY}
        x2={padX + courtW - alleyW}
        y2={padY + courtH}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth={2}
      />

      {/* Service Lines */}
      <Line
        x1={padX + alleyW}
        y1={serviceTop}
        x2={padX + courtW - alleyW}
        y2={serviceTop}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth={2}
      />
      <Line
        x1={padX + alleyW}
        y1={serviceBot}
        x2={padX + courtW - alleyW}
        y2={serviceBot}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth={2}
      />

      {/* Center Service Line */}
      <Line
        x1={w / 2}
        y1={serviceTop}
        x2={w / 2}
        y2={serviceBot}
        stroke="rgba(255,255,255,0.72)"
        strokeWidth={2}
      />

      {/* Center Marks on Baselines */}
      <Line
        x1={w / 2}
        y1={padY}
        x2={w / 2}
        y2={padY + 9}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth={2.5}
      />
      <Line
        x1={w / 2}
        y1={padY + courtH - 9}
        x2={w / 2}
        y2={padY + courtH}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth={2.5}
      />
    </Svg>
  );
});

export const TennisNet: React.FC<{ w: number; h: number }> = React.memo(({ w, h }) => {
  const netY = h / 2;
  const netHeight = 18;
  const leftPost = 10;
  const rightPost = w - 10;
  const meshStep = 10;
  const meshCols = Math.floor((rightPost - leftPost) / meshStep);

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        top: netY - netHeight / 2 - 2,
        width: w,
        height: netHeight + 10,
      }}
    >
      <Svg width={w} height={netHeight + 10}>
        {/* Net Shadow on Court */}
        <Rect
          x={leftPost}
          y={netHeight / 2 + 4}
          width={rightPost - leftPost}
          height={6}
          fill="rgba(0, 0, 0, 0.28)"
          rx={2}
        />

        {/* Net Dark Mesh Backing */}
        <Rect
          x={leftPost}
          y={2}
          width={rightPost - leftPost}
          height={netHeight}
          fill="rgba(15, 23, 42, 0.36)"
        />

        {/* Vertical Mesh Threads */}
        {Array.from({ length: meshCols + 1 }).map((_, i) => {
          const x = leftPost + i * meshStep;
          return (
            <Line
              key={`v-${i}`}
              x1={x}
              y1={3}
              x2={x}
              y2={netHeight + 1}
              stroke="rgba(255, 255, 255, 0.32)"
              strokeWidth={1}
            />
          );
        })}

        {/* Horizontal Mesh Threads */}
        {[7, 12, 17].map((y) => (
          <Line
            key={`h-${y}`}
            x1={leftPost}
            y1={y}
            x2={rightPost}
            y2={y}
            stroke="rgba(255, 255, 255, 0.34)"
            strokeWidth={1}
          />
        ))}

        {/* Crisp White Net Headband Tape */}
        <Rect
          x={leftPost}
          y={1}
          width={rightPost - leftPost}
          height={4.5}
          fill="#FFFFFF"
          rx={1.5}
        />

        {/* Center Strap */}
        <Rect x={w / 2 - 2} y={1} width={4} height={netHeight + 1} fill="rgba(255,255,255,0.85)" />

        {/* Left & Right Metal Net Posts */}
        <Circle cx={leftPost} cy={4} r={4.5} fill="#CBD5E1" stroke="#0F172A" strokeWidth={1.5} />
        <Circle cx={rightPost} cy={4} r={4.5} fill="#CBD5E1" stroke="#0F172A" strokeWidth={1.5} />
      </Svg>
    </View>
  );
});

export const TennisRacket: React.FC<{
  width: number;
  height: number;
  color: string;
  accent: string;
  isTop?: boolean;
}> = React.memo(({ width, height, color, accent, isTop }) => {
  const headW = width;
  const headH = height + 8;
  return (
    <Svg width={headW} height={headH + 14} viewBox={`0 0 ${headW} ${headH + 14}`}>
      <Defs>
        <SvgGrad id={`rack-${color}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={accent} />
          <Stop offset="100%" stopColor={color} />
        </SvgGrad>
      </Defs>
      <G transform={isTop ? `rotate(180, ${headW / 2}, ${(headH + 14) / 2})` : undefined}>
        {/* Drop Shadow */}
        <Ellipse
          cx={headW / 2}
          cy={headH / 2 + 2}
          rx={headW / 2 - 2}
          ry={headH / 2 - 1}
          fill="rgba(0,0,0,0.28)"
        />
        {/* String Bed */}
        <Ellipse
          cx={headW / 2}
          cy={headH / 2}
          rx={headW / 2 - 4}
          ry={headH / 2 - 3}
          fill="rgba(255, 255, 255, 0.16)"
        />
        {/* Strings */}
        {[-24, -12, 0, 12, 24].map((dx) => (
          <Line
            key={dx}
            x1={headW / 2 + dx}
            y1={4}
            x2={headW / 2 + dx}
            y2={headH - 4}
            stroke="rgba(255,255,255,0.45)"
            strokeWidth={1}
          />
        ))}
        <Line
          x1={6}
          y1={headH / 2}
          x2={headW - 6}
          y2={headH / 2}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1}
        />
        {/* Racket Frame */}
        <Ellipse
          cx={headW / 2}
          cy={headH / 2}
          rx={headW / 2 - 3}
          ry={headH / 2 - 2}
          fill="none"
          stroke={`url(#rack-${color})`}
          strokeWidth={4.5}
        />
        {/* Grip / Handle */}
        <Rect
          x={headW / 2 - 4}
          y={headH - 2}
          width={8}
          height={13}
          rx={3}
          fill="#1E293B"
          stroke="#FFFFFF"
          strokeWidth={1}
        />
      </G>
    </Svg>
  );
});

export const RealisticTennisBall: React.FC<{ radius: number }> = React.memo(({ radius }) => {
  const size = radius * 2;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <RadialGradient id="tennisBallGrad" cx="32%" cy="28%" r="72%">
          <Stop offset="0%" stopColor="#FEF9C3" />
          <Stop offset="35%" stopColor="#D9F99D" />
          <Stop offset="75%" stopColor="#A3E635" />
          <Stop offset="100%" stopColor="#4D7C0F" />
        </RadialGradient>
      </Defs>
      <Circle cx={16} cy={16} r={14.5} fill="url(#tennisBallGrad)" stroke="#3F6212" strokeWidth={1} />
      {/* Classic Tennis Ball Seam */}
      <Path
        d="M 5.5 7.5 Q 14 16 5.5 24.5"
        fill="none"
        stroke="rgba(255, 255, 255, 0.9)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M 26.5 7.5 Q 18 16 26.5 24.5"
        fill="none"
        stroke="rgba(255, 255, 255, 0.9)"
        strokeWidth={2}
        strokeLinecap="round"
      />
      {/* Specular Glint */}
      <Circle cx={11} cy={10} r={2.8} fill="rgba(255, 255, 255, 0.65)" />
    </Svg>
  );
});

export const BounceRipple: React.FC<{ mark: BounceMark }> = ({ mark }) => {
  const scale = useSharedValue(0.3);
  const opacity = useSharedValue(0.95);

  useEffect(() => {
    scale.value = withTiming(1.8, { duration: 360, easing: Easing.out(Easing.quad) });
    opacity.value = withTiming(0, { duration: 360 });
  }, [scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.bounceRing,
        { left: mark.x - 12, top: mark.y - 12 },
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  bounceRing: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.85)',
  },
});
