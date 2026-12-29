import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { GameId } from '@/types';
import { Colors } from '@/theme';

interface GameArtworkProps {
  gameId: GameId;
  size?: number;
}

export const GameArtwork: React.FC<GameArtworkProps> = React.memo(({ gameId, size = 76 }) => {
  switch (gameId) {
    case 'arrowEscape':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          {/* Up arrow */}
          <Path
            d="M28 52 L28 24 M20 32 L28 22 L36 32"
            stroke={Colors.yellow}
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          {/* Right arrow */}
          <Path
            d="M36 52 L60 52 M52 44 L62 52 L52 60"
            stroke={Colors.cyanLight}
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Circle cx={54} cy={26} r={6} fill={Colors.mint} />
        </Svg>
      );

    case 'arrowOut':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#FFFFFF" />
          {/* 3 tiny red hearts */}
          <Circle cx={28} cy={19} r={3.2} fill="#FF4D6D" />
          <Circle cx={40} cy={19} r={3.2} fill="#FF4D6D" />
          <Circle cx={52} cy={19} r={3.2} fill="#FF4D6D" />
          {/* Winding dark navy maze arrows */}
          <Path
            d="M20 34 L46 34 L46 46 L58 46"
            stroke="#1E293B"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Path d="M54 41 L61 46 L54 51 Z" fill="#1E293B" />
          <Path
            d="M60 32 L34 32 L34 58 L22 58"
            stroke="#0EA5E9"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Path d="M26 53 L19 58 L26 63 Z" fill="#0EA5E9" />
          <Path
            d="M22 44 L22 50 M42 56 L58 56"
            stroke="#1E293B"
            strokeWidth={3.5}
            strokeLinecap="round"
            fill="none"
          />
          <Path d="M54 52 L61 56 L54 60 Z" fill="#1E293B" />
        </Svg>
      );

    case 'waterSort':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          <Rect x={20} y={22} width={14} height={38} rx={7} fill="#1E293B" stroke="#E2E8F0" strokeWidth={2} />
          <Rect x={22} y={40} width={10} height={18} rx={4} fill="#EF4444" />
          <Rect x={22} y={30} width={10} height={10} fill="#3B82F6" />
          <Rect x={46} y={22} width={14} height={38} rx={7} fill="#1E293B" stroke="#E2E8F0" strokeWidth={2} />
          <Rect x={48} y={36} width={10} height={22} rx={4} fill="#10B981" />
          <Rect x={48} y={26} width={10} height={10} fill="#F59E0B" />
        </Svg>
      );

    case 'oneLine':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#FFFFFF" />
          <Path d="M22 54 L40 20 L58 54 L22 36 L58 36 Z" stroke="#0EA5E9" strokeWidth={4} fill="none" strokeLinejoin="round" />
          <Circle cx={22} cy={54} r={4.5} fill="#1E293B" />
          <Circle cx={40} cy={20} r={4.5} fill="#F59E0B" />
          <Circle cx={58} cy={54} r={4.5} fill="#1E293B" />
        </Svg>
      );

    case 'flowConnect':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          <Path d="M22 24 L42 24 L42 54 L58 54" stroke="#EF4444" strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M22 54 L28 54 L28 38 L58 38 L58 24" stroke="#3B82F6" strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={22} cy={24} r={6} fill="#EF4444" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={58} cy={54} r={6} fill="#EF4444" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={22} cy={54} r={6} fill="#3B82F6" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={58} cy={24} r={6} fill="#3B82F6" stroke="#FFF" strokeWidth={1.5} />
        </Svg>
      );

    case 'trafficJam':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#1E293B" />
          <Rect x={16} y={36} width={30} height={14} rx={5} fill="#EF4444" stroke="#FFF" strokeWidth={1.5} />
          <Rect x={50} y={20} width={14} height={30} rx={5} fill="#3B82F6" stroke="#FFF" strokeWidth={1.5} />
          <Rect x={24} y={54} width={28} height={12} rx={4} fill="#F59E0B" />
          <Path d="M52 43 L66 43" stroke="#FACC15" strokeWidth={3} strokeLinecap="round" />
        </Svg>
      );

    case 'blockFit':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0B1120" />
          <Rect x={18} y={20} width={14} height={14} rx={3} fill="#10B981" />
          <Rect x={34} y={20} width={14} height={14} rx={3} fill="#10B981" />
          <Rect x={50} y={20} width={14} height={14} rx={3} fill="#06B6D4" />
          <Rect x={18} y={36} width={14} height={14} rx={3} fill="#F59E0B" />
          <Rect x={34} y={36} width={14} height={14} rx={3} fill="#EC4899" />
          <Rect x={34} y={52} width={14} height={14} rx={3} fill="#EC4899" />
        </Svg>
      );

    case 'boltOut':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#785937" />
          <Rect x={18} y={24} width={44} height={14} rx={6} fill="#EF4444" stroke="#FFF" strokeWidth={1.5} />
          <Rect x={32} y={18} width={14} height={44} rx={6} fill="#3B82F6" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={25} cy={31} r={4.5} fill="#FACC15" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={55} cy={31} r={4.5} fill="#FACC15" stroke="#FFF" strokeWidth={1.5} />
          <Circle cx={39} cy={55} r={4.5} fill="#10B981" stroke="#FFF" strokeWidth={1.5} />
        </Svg>
      );

    case 'twoHands':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={26} cy={40} r={14} fill={Colors.yellow} stroke="#FFF" strokeWidth={2.5} />
          <Circle cx={54} cy={40} r={14} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2.5} />
          <Circle cx={26} cy={40} r={5} fill={Colors.coral} />
          <Circle cx={54} cy={40} r={5} fill={Colors.electricBlue} />
          <Path d="M40 18 L40 62" stroke="#FFFFFF" strokeWidth={2.5} strokeDasharray="4 4" />
        </Svg>
      );

    case 'perfectStack':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={18} y={52} width={44} height={12} rx={4} fill={Colors.yellow} />
          <Rect x={22} y={38} width={36} height={12} rx={4} fill={Colors.cyanLight} />
          <Rect x={26} y={24} width={28} height={12} rx={4} fill={Colors.pinkLight} />
          <Path d="M40 12 L43 18 L37 18 Z" fill="#FFFFFF" />
        </Svg>
      );

    case 'colorSwitch':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M40 16 A24 24 0 0 1 64 40" stroke={Colors.yellow} strokeWidth={7} fill="none" strokeLinecap="round" />
          <Path d="M64 40 A24 24 0 0 1 40 64" stroke={Colors.cyanLight} strokeWidth={7} fill="none" strokeLinecap="round" />
          <Path d="M40 64 A24 24 0 0 1 16 40" stroke={Colors.mint} strokeWidth={7} fill="none" strokeLinecap="round" />
          <Path d="M16 40 A24 24 0 0 1 40 16" stroke={Colors.coral} strokeWidth={7} fill="none" strokeLinecap="round" />
          <Circle cx={40} cy={40} r={9} fill="#FFFFFF" />
          <Circle cx={40} cy={40} r={5} fill={Colors.pink} />
        </Svg>
      );

    case 'drawSolve':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path
            d="M18 54 Q34 38 58 50"
            stroke="#FFFFFF"
            strokeWidth={6}
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx={26} cy={34} r={9} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2.5} />
          <Path
            d="M58 22 L60.5 27 L66 27.6 L62 31.2 L63 36.5 L58 33.8 L53 36.5 L54 31.2 L50 27.6 L55.5 27 Z"
            fill={Colors.yellow}
          />
        </Svg>
      );

    case 'ballRush':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          {/* 3D perspective track */}
          <Path d="M24 66 L34 22 L46 22 L56 66 Z" fill="rgba(255,255,255,0.28)" />
          <Path d="M40 24 L40 64" stroke={Colors.cyanLight} strokeWidth={2.5} strokeDasharray="5 4" />
          {/* 3D Ball */}
          <Circle cx={40} cy={48} r={12} fill={Colors.yellow} stroke="#FFF" strokeWidth={2.5} />
          <Circle cx={36} cy={44} r={3.5} fill="#FFFFFF" opacity={0.85} />
          {/* Finish flag */}
          <Rect x={34} y={16} width={12} height={6} rx={2} fill={Colors.mint} />
        </Svg>
      );

    case 'fruitMerge':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={48} cy={48} r={16} fill={Colors.mint} stroke="#FFF" strokeWidth={2.5} />
          <Circle cx={48} cy={48} r={11} fill={Colors.coral} />
          <Circle cx={28} cy={48} r={11} fill={Colors.orange} stroke="#FFF" strokeWidth={2} />
          <Circle cx={38} cy={27} r={8} fill={Colors.yellow} stroke="#FFF" strokeWidth={2} />
          <Path d="M38 15 L40 20" stroke={Colors.mintDark} strokeWidth={3} strokeLinecap="round" />
        </Svg>
      );

    case 'orbitHop':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={40} cy={40} r={22} stroke="rgba(255,255,255,0.45)" strokeWidth={2} strokeDasharray="4 4" fill="none" />
          <Circle cx={40} cy={40} r={12} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2.5} />
          <Circle cx={58} cy={26} r={6} fill={Colors.yellow} stroke="#FFF" strokeWidth={2} />
          <Circle cx={20} cy={54} r={4} fill={Colors.coral} />
        </Svg>
      );

    case 'fruitSlice':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M22 46 A20 20 0 0 0 58 46 Z" fill={Colors.mint} stroke="#FFF" strokeWidth={2.5} />
          <Path d="M26 46 A16 16 0 0 0 54 46 Z" fill={Colors.coral} />
          <Path d="M18 24 L62 56" stroke={Colors.yellow} strokeWidth={5} strokeLinecap="round" />
          <Circle cx={38} cy={52} r={2} fill="#14213D" />
          <Circle cx={44} cy={51} r={2} fill="#14213D" />
        </Svg>
      );

    case 'bubblePop':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={28} cy={28} r={9} fill={Colors.coral} stroke="#FFF" strokeWidth={2} />
          <Circle cx={48} cy={28} r={9} fill={Colors.yellow} stroke="#FFF" strokeWidth={2} />
          <Circle cx={38} cy={44} r={9} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2} />
          <Circle cx={40} cy={61} r={7} fill={Colors.mint} stroke="#FFF" strokeWidth={2} />
        </Svg>
      );

    case 'tileFlip':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={19} y={19} width={18} height={18} rx={5} fill={Colors.yellow} />
          <Rect x={43} y={19} width={18} height={18} rx={5} fill="rgba(255,255,255,0.38)" />
          <Rect x={19} y={43} width={18} height={18} rx={5} fill="rgba(255,255,255,0.38)" />
          <Rect x={43} y={43} width={18} height={18} rx={5} fill={Colors.cyanLight} />
        </Svg>
      );

    case 'laserBounce':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M18 58 L54 58 L54 24" stroke={Colors.yellow} strokeWidth={4.5} strokeLinecap="round" fill="none" />
          <Path d="M47 64 L61 52" stroke="#FFF" strokeWidth={5} strokeLinecap="round" />
          <Circle cx={54} cy={22} r={7} fill={Colors.mint} stroke="#FFF" strokeWidth={2} />
        </Svg>
      );

    case 'chess':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={20} y={20} width={20} height={20} rx={3} fill="rgba(255,255,255,0.28)" />
          <Rect x={40} y={40} width={20} height={20} rx={3} fill="rgba(255,255,255,0.28)" />
          <Path
            d="M40 16 L40 24 M36 20 L44 20 M28 56 L52 56 L49 48 C49 38 45 28 40 26 C35 28 31 38 31 48 Z"
            fill={Colors.yellow}
            stroke="#FFFFFF"
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      );

    case 'mathSprint':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M26 20 L26 36 M18 28 L34 28" stroke={Colors.yellow} strokeWidth={5} strokeLinecap="round" />
          <Path d="M46 28 L62 28" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
          <Path d="M20 48 L32 60 M32 48 L20 60" stroke={Colors.cyanLight} strokeWidth={5} strokeLinecap="round" />
          <Path d="M46 50 L62 50 M46 58 L62 58" stroke={Colors.yellow} strokeWidth={5} strokeLinecap="round" />
        </Svg>
      );

    case 'memoryMatch':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={17} y={20} width={20} height={26} rx={5} fill="#FFFFFF" />
          <Rect x={43} y={34} width={20} height={26} rx={5} fill={Colors.yellow} />
          <Circle cx={27} cy={33} r={5} fill={Colors.coral} />
          <Circle cx={53} cy={47} r={5} fill={Colors.electricBlue} />
        </Svg>
      );

    case 'patternSeq':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={29} cy={29} r={10} fill={Colors.yellow} stroke="#FFF" strokeWidth={2} />
          <Circle cx={51} cy={29} r={10} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2} />
          <Circle cx={29} cy={51} r={10} fill={Colors.mint} stroke="#FFF" strokeWidth={2} />
          <Circle cx={51} cy={51} r={10} fill={Colors.coral} stroke="#FFF" strokeWidth={2} />
        </Svg>
      );

    case 'numberOrder':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={16} y={18} width={20} height={20} rx={5} fill={Colors.yellow} />
          <Rect x={44} y={18} width={20} height={20} rx={5} fill="#FFFFFF" />
          <Rect x={16} y={44} width={20} height={20} rx={5} fill="#FFFFFF" />
          <Rect x={44} y={44} width={20} height={20} rx={5} fill={Colors.mint} />
        </Svg>
      );

    case 'wordScramble':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={14} y={30} width={16} height={22} rx={4} fill="#FFFFFF" />
          <Rect x={32} y={24} width={16} height={22} rx={4} fill={Colors.yellow} />
          <Rect x={50} y={32} width={16} height={22} rx={4} fill={Colors.cyanLight} />
        </Svg>
      );

    case 'oddOneOut':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={28} cy={28} r={9} fill="#FFFFFF" />
          <Circle cx={52} cy={28} r={9} fill="#FFFFFF" />
          <Circle cx={28} cy={52} r={9} fill="#FFFFFF" />
          <Circle cx={52} cy={52} r={10} fill={Colors.yellow} stroke="#14213D" strokeWidth={2} />
        </Svg>
      );

    case 'candy2048':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={16} y={16} width={21} height={21} rx={5} fill="#FFFFFF" />
          <Rect x={43} y={16} width={21} height={21} rx={5} fill={Colors.yellow} />
          <Rect x={16} y={43} width={21} height={21} rx={5} fill={Colors.cyanLight} />
          <Rect x={43} y={43} width={21} height={21} rx={5} fill={Colors.mint} />
        </Svg>
      );

    case 'brickBreaker':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={16} y={18} width={22} height={10} rx={3} fill={Colors.coral} />
          <Rect x={42} y={18} width={22} height={10} rx={3} fill={Colors.yellow} />
          <Rect x={24} y={32} width={32} height={10} rx={3} fill={Colors.mint} />
          <Circle cx={40} cy={49} r={6} fill="#FFFFFF" />
          <Rect x={24} y={60} width={32} height={6} rx={3} fill={Colors.cyanLight} />
        </Svg>
      );

    case 'whackSparky':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={40} cy={48} r={18} fill="rgba(15,23,42,0.35)" />
          <Rect x={26} y={24} width={28} height={24} rx={10} fill={Colors.cyanLight} stroke="#FFF" strokeWidth={2} />
          <Circle cx={35} cy={35} r={3} fill="#14213D" />
          <Circle cx={45} cy={35} r={3} fill="#14213D" />
        </Svg>
      );

    case 'ticTacToe':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M32 16 L32 64 M48 16 L48 64 M16 32 L64 32 M16 48 L64 48" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
          <Path d="M18 18 L28 28 M28 18 L18 28" stroke={Colors.yellow} strokeWidth={3.5} strokeLinecap="round" />
          <Circle cx={56} cy={56} r={5.5} stroke={Colors.coral} strokeWidth={3.5} fill="none" />
        </Svg>
      );

    case 'gravityFlip':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={14} y={18} width={52} height={5} rx={2.5} fill="#FFFFFF" />
          <Rect x={14} y={57} width={52} height={5} rx={2.5} fill="#FFFFFF" />
          <Circle cx={28} cy={50} r={6} fill={Colors.yellow} />
          <Path d="M40 46 L40 28 M34 34 L40 28 L46 34" stroke={Colors.cyanLight} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
          <Rect x={52} y={23} width={6} height={18} rx={3} fill={Colors.coral} />
        </Svg>
      );

    case 'pulseLock':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={40} cy={40} r={22} stroke="rgba(255,255,255,0.4)" strokeWidth={6} fill="none" />
          <Circle cx={56} cy={25} r={6.5} fill={Colors.yellow} stroke="#FFFFFF" strokeWidth={2} />
          <Path d="M40 40 L52 28" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" />
          <Circle cx={40} cy={40} r={5} fill="#FFFFFF" />
        </Svg>
      );

    case 'hexaChain':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={28} cy={30} r={9} fill={Colors.cyanLight} />
          <Circle cx={52} cy={30} r={9} fill={Colors.yellow} />
          <Circle cx={40} cy={50} r={10} fill={Colors.coral} />
          <Path d="M35 34 L45 34 M33 38 L37 43 M47 38 L43 43" stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
        </Svg>
      );

    case 'tennis2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Line x1={16} y1={40} x2={64} y2={40} stroke="#FFFFFF" strokeWidth={2.5} strokeDasharray="4 3" />
          <Rect x={24} y={18} width={32} height={7} rx={3.5} fill={Colors.coral} />
          <Rect x={24} y={55} width={32} height={7} rx={3.5} fill={Colors.cyanLight} />
          <Circle cx={40} cy={34} r={6} fill={Colors.yellow} />
        </Svg>
      );

    case 'pool2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={30} cy={46} r={9} fill="#FFFFFF" />
          <Circle cx={48} cy={34} r={9} fill="#111827" stroke="#FFFFFF" strokeWidth={1.5} />
          <Circle cx={48} cy={34} r={4} fill="#FFFFFF" />
          <Line x1={16} y1={58} x2={26} y2={50} stroke={Colors.yellow} strokeWidth={4} strokeLinecap="round" />
        </Svg>
      );

    case 'penalty2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path d="M18 36 L18 20 L62 20 L62 36" stroke="#FFFFFF" strokeWidth={3.5} fill="none" strokeLinejoin="round" />
          <Circle cx={40} cy={52} r={9} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2} />
          <Circle cx={40} cy={52} r={3.5} fill="#0F172A" />
        </Svg>
      );

    case 'redHands2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={22} y={18} width={36} height={18} rx={9} fill={Colors.coral} stroke="#FFFFFF" strokeWidth={2} />
          <Rect x={22} y={44} width={36} height={18} rx={9} fill={Colors.yellow} stroke="#FFFFFF" strokeWidth={2} />
        </Svg>
      );

    case 'tugOfWar2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Line x1={14} y1={40} x2={66} y2={40} stroke={Colors.yellow} strokeWidth={5} strokeLinecap="round" />
          <Circle cx={40} cy={40} r={7} fill={Colors.coral} stroke="#FFFFFF" strokeWidth={2} />
          <Circle cx={20} cy={40} r={5} fill={Colors.cyanLight} />
          <Circle cx={60} cy={40} r={5} fill={Colors.coral} />
        </Svg>
      );

    case 'rps2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={28} cy={30} r={9} fill={Colors.yellow} />
          <Rect x={44} y={21} width={16} height={18} rx={4} fill="#FFFFFF" />
          <Path d="M32 58 L40 44 L48 58" stroke={Colors.cyanLight} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case 'spinWar2p':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Circle cx={40} cy={40} r={22} stroke="rgba(255,255,255,0.45)" strokeWidth={3} fill="none" />
          <Circle cx={31} cy={38} r={9} fill={Colors.cyanLight} stroke="#FFFFFF" strokeWidth={2} />
          <Circle cx={49} cy={42} r={9} fill={Colors.coral} stroke="#FFFFFF" strokeWidth={2} />
        </Svg>
      );

    case 'barrierDash':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={14} y={22} width={22} height={8} rx={4} fill={Colors.coral} />
          <Rect x={48} y={22} width={18} height={8} rx={4} fill={Colors.coral} />
          <Rect x={14} y={40} width={14} height={8} rx={4} fill={Colors.orange} />
          <Rect x={40} y={40} width={26} height={8} rx={4} fill={Colors.orange} />
          <Circle cx={34} cy={58} r={7} fill={Colors.cyanLight} stroke="#FFFFFF" strokeWidth={2} />
        </Svg>
      );

    case 'unoClassic':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Rect x={18} y={22} width={24} height={36} rx={5} fill="#DC2626" stroke="#FFFFFF" strokeWidth={2.5} />
          <Rect x={38} y={18} width={24} height={36} rx={5} fill="#FACC15" stroke="#FFFFFF" strokeWidth={2.5} />
          <Circle cx={50} cy={36} r={7} fill="#2563EB" />
        </Svg>
      );

    case 'snakeArena':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="rgba(255,255,255,0.18)" />
          <Path
            d="M18 54 Q30 34 42 48 T60 28"
            fill="none"
            stroke={Colors.cyanLight}
            strokeWidth={10}
            strokeLinecap="round"
          />
          <Circle cx={60} cy={28} r={7} fill="#FFFFFF" />
          <Circle cx={62} cy={26} r={2} fill="#0F172A" />
          <Circle cx={28} cy={26} r={5} fill={Colors.coral} />
          <Circle cx={54} cy={54} r={5} fill={Colors.yellow} />
        </Svg>
      );

    case 'zooDoku':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#FFFFFF" stroke="#1E3A8A" strokeWidth={3} />
          {/* 2x2 mini animal grid */}
          <Rect x={11} y={11} width={28} height={28} rx={7} fill="#FFF7ED" />
          <Rect x={41} y={11} width={28} height={28} rx={7} fill="#ECFDF5" />
          <Rect x={11} y={41} width={28} height={28} rx={7} fill="#FDF2F8" />
          <Rect x={41} y={41} width={28} height={28} rx={7} fill="#FEF3C7" />
          <Line x1={40} y1={10} x2={40} y2={70} stroke="#1E3A8A" strokeWidth={2.5} />
          <Line x1={10} y1={40} x2={70} y2={40} stroke="#1E3A8A" strokeWidth={2.5} />
          {/* Cute Cat (top-left) */}
          <Circle cx={25} cy={26} r={9} fill="#FDBA74" />
          <Circle cx={22} cy={25} r={1.6} fill="#0F172A" />
          <Circle cx={28} cy={25} r={1.6} fill="#0F172A" />
          {/* Cute Frog (top-right) */}
          <Circle cx={51} cy={19} r={3.5} fill="#22C55E" />
          <Circle cx={59} cy={19} r={3.5} fill="#22C55E" />
          <Circle cx={55} cy={27} r={8.5} fill="#4ADE80" />
          <Circle cx={52} cy={26} r={1.5} fill="#0F172A" />
          <Circle cx={58} cy={26} r={1.5} fill="#0F172A" />
          {/* Cute Bunny (bottom-left) */}
          <Circle cx={25} cy={56} r={8.5} fill="#FBCFE8" />
          <Circle cx={22} cy={55} r={1.5} fill="#0F172A" />
          <Circle cx={28} cy={55} r={1.5} fill="#0F172A" />
          {/* Cute Dog (bottom-right) */}
          <Circle cx={55} cy={55} r={8.5} fill="#F59E0B" />
          <Circle cx={52} cy={54} r={1.5} fill="#0F172A" />
          <Circle cx={58} cy={54} r={1.5} fill="#0F172A" />
        </Svg>
      );

    case 'helixDrop':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          {/* Central tower pole */}
          <Rect x={35} y={14} width={10} height={54} rx={4} fill="#CBD5E1" />
          {/* Layered helix ring platforms */}
          <Rect x={16} y={48} width={48} height={9} rx={4.5} fill="#38BDF8" />
          <Rect x={16} y={34} width={34} height={9} rx={4.5} fill="#F97316" />
          <Rect x={30} y={20} width={34} height={9} rx={4.5} fill="#10B981" />
          {/* Bouncing ball */}
          <Circle cx={55} cy={30} r={6.5} fill="#FACC15" stroke="#FFFFFF" strokeWidth={1.6} />
        </Svg>
      );

    case 'arrowChain':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          {/* Cast shadows */}
          <Rect x={16} y={20} width={22} height={22} rx={6} fill="rgba(0,0,0,0.45)" />
          <Rect x={46} y={20} width={22} height={22} rx={6} fill="rgba(0,0,0,0.45)" />
          <Rect x={46} y={48} width={22} height={22} rx={6} fill="rgba(0,0,0,0.45)" />
          {/* Domino glowing arrows */}
          <Rect x={14} y={17} width={22} height={22} rx={6} fill="#0EA5E9" />
          <Path d="M19 28 L31 28 M27 24 L31 28 L27 32" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Rect x={44} y={17} width={22} height={22} rx={6} fill="#FACC15" />
          <Path d="M55 22 L55 34 M51 30 L55 34 L59 30" stroke="#78350F" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Rect x={44} y={45} width={22} height={22} rx={6} fill="#10B981" />
          <Path d="M60 56 L48 56 M52 52 L48 56 L52 60" stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {/* Chain spark link */}
          <Circle cx={40} cy={28} r={3.5} fill="#FEF08A" />
          <Circle cx={55} cy={42} r={3.5} fill="#38BDF8" />
        </Svg>
      );

    case 'targetHit':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          {/* Embedded pins around wheel */}
          <Path d="M40 12 L40 24" stroke="#E2E8F0" strokeWidth={3} strokeLinecap="round" />
          <Circle cx={40} cy={12} r={2.8} fill="#0EA5E9" />
          <Path d="M62 34 L53 34" stroke="#E2E8F0" strokeWidth={3} strokeLinecap="round" />
          <Circle cx={63} cy={34} r={2.8} fill="#22D3EE" />
          <Path d="M18 34 L27 34" stroke="#E2E8F0" strokeWidth={3} strokeLinecap="round" />
          <Circle cx={17} cy={34} r={2.8} fill="#F59E0B" />
          {/* Target wheel */}
          <Circle cx={40} cy={36} r={18} fill="#78350F" />
          <Circle cx={40} cy={36} r={14.5} fill="#F43F5E" />
          <Circle cx={40} cy={36} r={9.5} fill="#FDE047" />
          <Circle cx={40} cy={36} r={4.5} fill="#FFFFFF" />
          {/* Throwing pin flying up */}
          <Path d="M40 53 L40 68" stroke="#FFFFFF" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M40 50 L36.5 57 L43.5 57 Z" fill="#38BDF8" />
          <Circle cx={40} cy={68} r={3.2} fill="#F43F5E" />
        </Svg>
      );

    case 'shadowStitch':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          {/* Light rays */}
          <Path d="M22 22 L44 36 M22 22 L38 50" stroke="#FDE047" strokeWidth={1.8} strokeDasharray="3,3" opacity={0.65} />
          {/* Cast shadow */}
          <Circle cx={50} cy={46} r={12} fill="rgba(14,165,233,0.35)" stroke="#38BDF8" strokeWidth={2} strokeDasharray="4,3" />
          {/* Floating paper shape */}
          <Rect x={30} y={32} width={16} height={16} rx={4} fill="#F8FAFC" />
          {/* Draggable spotlight sun */}
          <Circle cx={22} cy={22} r={9} fill="rgba(253,224,71,0.28)" />
          <Circle cx={22} cy={22} r={5.5} fill="#FDE047" stroke="#FFFFFF" strokeWidth={1.5} />
        </Svg>
      );

    case 'magnetSplit':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#0F172A" />
          {/* Center hazard spike */}
          <Rect x={31} y={18} width={18} height={14} rx={4} fill="#F43F5E" />
          {/* Plasma tether */}
          <Path d="M23 50 L57 50" stroke="#38BDF8" strokeWidth={7} strokeLinecap="round" opacity={0.35} />
          <Path d="M23 50 L57 50" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" />
          {/* + North orb */}
          <Circle cx={23} cy={50} r={10} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={2} />
          <Path d="M19.5 50 L26.5 50 M23 46.5 L23 53.5" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
          {/* − South orb */}
          <Circle cx={57} cy={50} r={10} fill="#F43F5E" stroke="#FFFFFF" strokeWidth={2} />
          <Path d="M53.5 50 L60.5 50" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );

    case 'gemCannon':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x={8} y={8} width={64} height={64} rx={18} fill="#FFF7ED" />
          {/* Aim dots */}
          <Circle cx={40} cy={28} r={2} fill="#F97316" opacity={0.7} />
          <Circle cx={46} cy={35} r={2} fill="#F97316" opacity={0.5} />
          {/* Top cannon */}
          <Rect x={34} y={10} width={12} height={14} rx={5} fill="#0F172A" />
          <Circle cx={40} cy={14} r={7} fill="#F59E0B" stroke="#FFFFFF" strokeWidth={2} />
          {/* Gem pegs */}
          <Circle cx={24} cy={44} r={6.5} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={1.8} />
          <Circle cx={40} cy={46} r={7.5} fill="#F97316" stroke="#FFFFFF" strokeWidth={2} />
          <Circle cx={56} cy={44} r={6.5} fill="#10B981" stroke="#FFFFFF" strokeWidth={1.8} />
          <Circle cx={32} cy={58} r={6} fill="#F97316" stroke="#FFFFFF" strokeWidth={1.8} />
          <Circle cx={48} cy={58} r={6} fill="#0EA5E9" stroke="#FFFFFF" strokeWidth={1.8} />
          {/* Falling pearl */}
          <Circle cx={50} cy={36} r={5} fill="#FFFFFF" stroke="#0EA5E9" strokeWidth={2} />
        </Svg>
      );
  }
});
