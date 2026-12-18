import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgGrad,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

export interface StadiumLayout {
  w: number;
  h: number;
  skyH: number;
  goalW: number;
  goalH: number;
  goalX: number;
  goalY: number;
  spotX: number;
  spotY: number;
}

export function getStadiumLayout(w: number, h: number): StadiumLayout {
  const skyH = h * 0.25;
  const goalW = Math.min(w * 0.82, 332);
  const goalH = Math.min(h * 0.27, 162);
  const goalX = (w - goalW) / 2;
  const goalY = skyH - 12;
  const spotX = w / 2;
  const spotY = h * 0.82;
  return { w, h, skyH, goalW, goalH, goalX, goalY, spotX, spotY };
}

export const StadiumBackdrop: React.FC<{ layout: StadiumLayout; netRipple: number }> = React.memo(
  ({ layout, netRipple }) => {
    const { w, h, skyH, goalW, goalH, goalX, goalY, spotX, spotY } = layout;
    const depthX = 18;
    const depthY = 16;
    const goalBottom = goalY + goalH;
    const backLeft = goalX + depthX;
    const backRight = goalX + goalW - depthX;
    const backTop = goalY + depthY;
    const backBottom = goalBottom - 4;
    const backW = backRight - backLeft;
    const backH = backBottom - backTop;

    const meshCols = 16;
    const meshRows = 8;

    return (
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGrad id="nightSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#020617" />
            <Stop offset="55%" stopColor="#0F172A" />
            <Stop offset="100%" stopColor="#1E3A8A" />
          </SvgGrad>
          <RadialGradient id="floodGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="rgba(255, 255, 255, 0.9)" />
            <Stop offset="35%" stopColor="rgba(186, 230, 253, 0.35)" />
            <Stop offset="100%" stopColor="rgba(186, 230, 253, 0)" />
          </RadialGradient>
          <SvgGrad id="lightBeam" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="rgba(224, 242, 254, 0.22)" />
            <Stop offset="100%" stopColor="rgba(224, 242, 254, 0)" />
          </SvgGrad>
          <SvgGrad id="pitchGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#16A34A" />
            <Stop offset="45%" stopColor="#15803D" />
            <Stop offset="100%" stopColor="#166534" />
          </SvgGrad>
          <SvgGrad id="netBackShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="rgba(2, 6, 23, 0.65)" />
            <Stop offset="65%" stopColor="rgba(15, 23, 42, 0.42)" />
            <Stop offset="100%" stopColor="rgba(20, 83, 45, 0.35)" />
          </SvgGrad>
        </Defs>

        {/* Night Sky */}
        <Rect x={0} y={0} width={w} height={skyH} fill="url(#nightSky)" />

        {/* Stadium Roof Canopy */}
        <Polygon
          points={`0,${skyH * 0.25} ${w * 0.14},${skyH * 0.4} ${w * 0.86},${skyH * 0.4} ${w},${skyH * 0.25} ${w},0 0,0`}
          fill="rgba(15, 23, 42, 0.72)"
        />

        {/* Floodlight Towers & Volumetric Light Cones */}
        {[w * 0.08, w * 0.92].map((fx, idx) => (
          <G key={idx}>
            <Polygon
              points={`${fx - 12},16 ${fx + 12},16 ${idx === 0 ? w * 0.52 : w * 0.88},${h * 0.65} ${idx === 0 ? w * 0.12 : w * 0.48},${h * 0.65}`}
              fill="url(#lightBeam)"
            />
            <Rect x={fx - 3} y={10} width={6} height={skyH * 0.5} fill="#334155" />
            <Rect x={fx - 16} y={6} width={32} height={11} rx={3} fill="#F8FAFC" />
            <Circle cx={fx} cy={12} r={46} fill="url(#floodGlow)" />
          </G>
        ))}

        {/* Stadium Multi-Tier Crowd Stands */}
        <Rect x={0} y={skyH * 0.42} width={w} height={skyH * 0.58} fill="#090D16" />
        {[0, 1, 2, 3].map((row) =>
          Array.from({ length: 28 }).map((_, i) => {
            const cx = (i + 0.5) * (w / 28);
            const cy = skyH * 0.48 + row * 9 + ((i % 2) * 2);
            const colors = ['#38BDF8', '#F43F5E', '#FACC15', '#E2E8F0', '#10B981', '#A855F7'];
            return (
              <Circle
                key={`${row}-${i}`}
                cx={cx}
                cy={cy}
                r={2.8}
                fill={colors[(i + row * 3) % colors.length]}
                opacity={0.62 - row * 0.08}
              />
            );
          })
        )}

        {/* Pitch Surface */}
        <Rect x={0} y={skyH} width={w} height={h - skyH} fill="url(#pitchGrad)" />

        {/* Mowed Grass Stripes */}
        {Array.from({ length: 10 }).map((_, stripe) => {
          const sh = (h - skyH) / 10;
          return stripe % 2 === 0 ? (
            <Rect
              key={stripe}
              x={0}
              y={skyH + stripe * sh}
              width={w}
              height={sh}
              fill="rgba(255, 255, 255, 0.055)"
            />
          ) : null;
        })}

        {/* LED Perimeter Boards flanking Left & Right of the Goal */}
        <Rect x={0} y={skyH - 18} width={Math.max(0, goalX - 4)} height={18} fill="#1D4ED8" stroke="#0F172A" strokeWidth={1} />
        <Rect x={goalX + goalW + 4} y={skyH - 18} width={Math.max(0, w - (goalX + goalW + 4))} height={18} fill="#BE123C" stroke="#0F172A" strokeWidth={1} />
        <SvgText x={Math.max(20, (goalX - 4) / 2)} y={skyH - 6} fontSize="7.5" fontWeight="900" fill="#FFFFFF" textAnchor="middle">
          BLINZO
        </SvgText>
        <SvgText x={Math.min(w - 20, goalX + goalW + 4 + (w - goalX - goalW - 4) / 2)} y={skyH - 6} fontSize="7.5" fontWeight="900" fill="#FACC15" textAnchor="middle">
          CUP
        </SvgText>

        {/* Worn Keeper Turf Box & White Goal Line */}
        <Rect
          x={goalX + 8}
          y={goalBottom - 10}
          width={goalW - 16}
          height={18}
          rx={6}
          fill="rgba(120, 53, 15, 0.22)"
        />
        <Line
          x1={0}
          y1={goalBottom}
          x2={w}
          y2={goalBottom}
          stroke="rgba(255,255,255,0.85)"
          strokeWidth={2.5}
        />

        {/* 18-Yard Penalty Box & 6-Yard Goal Box */}
        <Polygon
          points={`${w * 0.02},${h * 0.72} ${w * 0.12},${goalBottom} ${w * 0.88},${goalBottom} ${w * 0.98},${h * 0.72}`}
          fill="none"
          stroke="rgba(255,255,255,0.72)"
          strokeWidth={2.5}
        />
        <Polygon
          points={`${w * 0.2},${h * 0.56} ${w * 0.25},${goalBottom} ${w * 0.75},${goalBottom} ${w * 0.8},${h * 0.56}`}
          fill="none"
          stroke="rgba(255,255,255,0.58)"
          strokeWidth={2}
        />
        {/* Penalty Arc */}
        <Path
          d={`M ${w * 0.29} ${h * 0.72} Q ${w / 2} ${h * 0.83} ${w * 0.71} ${h * 0.72}`}
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth={2.5}
        />
        {/* Penalty Spot */}
        <Ellipse cx={spotX} cy={spotY + 4} rx={8} ry={4} fill="#FFFFFF" />

        {/* === REALISTIC 3D GOAL NET & STANCHIONS === */}
        {/* Back Dark Stadium Wall / Net Backing */}
        <Rect
          x={backLeft}
          y={backTop}
          width={backW}
          height={backH}
          fill="url(#netBackShade)"
        />
        {/* Top Roof Netting */}
        <Polygon
          points={`${goalX},${goalY} ${backLeft},${backTop} ${backRight},${backTop} ${goalX + goalW},${goalY}`}
          fill="rgba(15, 23, 42, 0.35)"
        />
        {/* Left Side Netting */}
        <Polygon
          points={`${goalX},${goalY} ${backLeft},${backTop} ${backLeft},${backBottom} ${goalX},${goalBottom}`}
          fill="rgba(15, 23, 42, 0.38)"
        />
        {/* Right Side Netting */}
        <Polygon
          points={`${goalX + goalW},${goalY} ${backRight},${backTop} ${backRight},${backBottom} ${goalX + goalW},${goalBottom}`}
          fill="rgba(15, 23, 42, 0.38)"
        />

        {/* Back Net Vertical & Horizontal Fine Mesh (with ripple on goal) */}
        {Array.from({ length: meshCols + 1 }).map((_, i) => {
          const rx = backLeft + (backW * i) / meshCols;
          const curve = netRipple * Math.sin((i / meshCols) * Math.PI) * 10;
          return (
            <Path
              key={`nv-${i}`}
              d={`M ${rx} ${backTop} Q ${rx + curve} ${backTop + backH * 0.5} ${rx} ${backBottom}`}
              stroke="rgba(255, 255, 255, 0.34)"
              strokeWidth={1}
              fill="none"
            />
          );
        })}
        {Array.from({ length: meshRows + 1 }).map((_, i) => {
          const ry = backTop + (backH * i) / meshRows;
          return (
            <Line
              key={`nh-${i}`}
              x1={backLeft}
              y1={ry}
              x2={backRight}
              y2={ry}
              stroke="rgba(255, 255, 255, 0.32)"
              strokeWidth={1}
            />
          );
        })}

        {/* Side & Roof Netting Perspective Threads */}
        {[0.25, 0.5, 0.75].map((r) => (
          <G key={`side-${r}`}>
            <Line
              x1={goalX}
              y1={goalY + goalH * r}
              x2={backLeft}
              y2={backTop + backH * r}
              stroke="rgba(255,255,255,0.34)"
              strokeWidth={1}
            />
            <Line
              x1={goalX + goalW}
              y1={goalY + goalH * r}
              x2={backRight}
              y2={backTop + backH * r}
              stroke="rgba(255,255,255,0.34)"
              strokeWidth={1}
            />
            <Line
              x1={goalX + goalW * r}
              y1={goalY}
              x2={backLeft + backW * r}
              y2={backTop}
              stroke="rgba(255,255,255,0.3)"
              strokeWidth={1}
            />
          </G>
        ))}

        {/* Rear Steel Support Stanchions */}
        <Line x1={backLeft} y1={backTop} x2={backLeft} y2={backBottom} stroke="rgba(203, 213, 225, 0.55)" strokeWidth={2.5} />
        <Line x1={backRight} y1={backTop} x2={backRight} y2={backBottom} stroke="rgba(203, 213, 225, 0.55)" strokeWidth={2.5} />
        <Line x1={backLeft} y1={backBottom} x2={backRight} y2={backBottom} stroke="rgba(203, 213, 225, 0.55)" strokeWidth={2.5} />

        {/* Goalpost Shadow on Grass */}
        <Line
          x1={goalX - 2}
          y1={goalBottom + 2}
          x2={goalX + goalW + 2}
          y2={goalBottom + 2}
          stroke="rgba(0,0,0,0.28)"
          strokeWidth={5}
        />

        {/* Crisp White 3D Front Goalposts & Crossbar */}
        <Path
          d={`M ${goalX} ${goalBottom} L ${goalX} ${goalY} L ${goalX + goalW} ${goalY} L ${goalX + goalW} ${goalBottom}`}
          fill="none"
          stroke="#CBD5E1"
          strokeWidth={8.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Path
          d={`M ${goalX} ${goalBottom} L ${goalX} ${goalY} L ${goalX + goalW} ${goalY} L ${goalX + goalW} ${goalBottom}`}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={5.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    );
  }
);

export const GoalkeeperSprite: React.FC<{
  x: number;
  y: number;
  diveLean: number;
  jerseyColor: string;
}> = React.memo(({ x, y, diveLean, jerseyColor }) => {
  const angle = diveLean * 40;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - 42,
        top: y - 40,
        width: 84,
        height: 80,
      }}
    >
      <Svg width={84} height={80} viewBox="0 0 84 80">
        <G transform={`rotate(${angle}, 42, 48)`}>
          {/* Ground Shadow */}
          <Ellipse cx={42} cy={69} rx={19} ry={5} fill="rgba(0,0,0,0.38)" />
          {/* Boots & Socks */}
          <Rect x={31} y={58} width={8} height={9} rx={3} fill="#FFFFFF" />
          <Rect x={45} y={58} width={8} height={9} rx={3} fill="#FFFFFF" />
          <Ellipse cx={34} cy={68} rx={5.5} ry={3} fill="#0F172A" />
          <Ellipse cx={50} cy={68} rx={5.5} ry={3} fill="#0F172A" />
          {/* Shorts */}
          <Rect x={30} y={47} width={10} height={13} rx={3} fill="#0F172A" />
          <Rect x={44} y={47} width={10} height={13} rx={3} fill="#0F172A" />
          {/* Jersey Torso */}
          <Rect
            x={27}
            y={22}
            width={30}
            height={28}
            rx={7}
            fill={jerseyColor}
            stroke="#FFFFFF"
            strokeWidth={1.8}
          />
          <SvgText x={42} y={40} fontSize="11" fontWeight="900" fill="#FFFFFF" textAnchor="middle">
            1
          </SvgText>
          {/* Arms */}
          <Path d="M 27 28 L 11 19" stroke={jerseyColor} strokeWidth={7} strokeLinecap="round" />
          <Path d="M 57 28 L 73 19" stroke={jerseyColor} strokeWidth={7} strokeLinecap="round" />
          {/* Padded Keeper Gloves */}
          <Circle cx={10} cy={18} r={6.8} fill="#FACC15" stroke="#0F172A" strokeWidth={1.5} />
          <Circle cx={74} cy={18} r={6.8} fill="#FACC15" stroke="#0F172A" strokeWidth={1.5} />
          {/* Head */}
          <Circle cx={42} cy={13} r={9} fill="#FDE68A" stroke="#0F172A" strokeWidth={1.5} />
          <Path d="M 33 10 Q 42 2 51 10" fill="#1E293B" />
        </G>
      </Svg>
    </View>
  );
});

export const RealisticFootball: React.FC<{
  x: number;
  y: number;
  r: number;
  spinDeg: number;
}> = React.memo(({ x, y, r, spinDeg }) => {
  const size = r * 2;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - r,
        top: y - r,
        width: size,
        height: size,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Defs>
          <RadialGradient id="soccerBallGrad" cx="32%" cy="28%" r="72%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="58%" stopColor="#E2E8F0" />
            <Stop offset="100%" stopColor="#475569" />
          </RadialGradient>
        </Defs>
        <Circle cx={20} cy={20} r={18.5} fill="url(#soccerBallGrad)" stroke="#0F172A" strokeWidth={1.5} />
        <G transform={`rotate(${spinDeg}, 20, 20)`}>
          <Polygon points="20,12 26,17 24,24 16,24 14,17" fill="#0F172A" />
          <Line x1={20} y1={12} x2={20} y2={2} stroke="#0F172A" strokeWidth={1.8} />
          <Line x1={26} y1={17} x2={36} y2={13} stroke="#0F172A" strokeWidth={1.8} />
          <Line x1={24} y1={24} x2={31} y2={34} stroke="#0F172A" strokeWidth={1.8} />
          <Line x1={16} y1={24} x2={9} y2={34} stroke="#0F172A" strokeWidth={1.8} />
          <Line x1={14} y1={17} x2={4} y2={13} stroke="#0F172A" strokeWidth={1.8} />
        </G>
        <Circle cx={13} cy={12} r={3.6} fill="rgba(255,255,255,0.72)" />
      </Svg>
    </View>
  );
});
