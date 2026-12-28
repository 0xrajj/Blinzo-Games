import React from 'react';
import Svg, { Circle, Ellipse, Path, Polygon, Rect } from 'react-native-svg';

export interface ZooAnimalMeta {
  id: number;
  name: string;
  bg: string;
  border: string;
  oopsText: string;
}

export const ZOO_ANIMALS: readonly ZooAnimalMeta[] = [
  { id: 0, name: 'Cat', bg: '#FFF7ED', border: '#FB923C', oopsText: 'MEOW NO!' },
  { id: 1, name: 'Dog', bg: '#FEF3C7', border: '#D97706', oopsText: 'WOOF NO!' },
  { id: 2, name: 'Panda', bg: '#F1F5F9', border: '#64748B', oopsText: 'NOPE!' },
  { id: 3, name: 'Frog', bg: '#ECFDF5', border: '#10B981', oopsText: 'RIBBIT!' },
  { id: 4, name: 'Fox', bg: '#FFEDD5', border: '#EA580C', oopsText: 'YIP NO!' },
  { id: 5, name: 'Bunny', bg: '#FDF2F8', border: '#EC4899', oopsText: 'HOP NO!' },
  { id: 6, name: 'Chick', bg: '#FEFCE8', border: '#EAB308', oopsText: 'CHEEP!' },
  { id: 7, name: 'Monkey', bg: '#F5EFE6', border: '#92400E', oopsText: 'OOH OOH!' },
  { id: 8, name: 'Penguin', bg: '#EFF6FF', border: '#2563EB', oopsText: 'NOOT!' },
] as const;

interface AnimalIconProps {
  id: number;
  size?: number;
  blinking?: boolean;
}

/**
 * Custom crisp SVG cartoon animals — renders identically across Android, iOS & Web
 * with zero font/emoji inconsistencies.
 */
export const AnimalIcon: React.FC<AnimalIconProps> = React.memo(
  ({ id, size = 34, blinking = false }) => {
    const renderEyes = (lx: number, rx: number, y: number, r = 2.8) =>
      blinking ? (
        <>
          <Path d={`M${lx - r} ${y} Q${lx} ${y + 2} ${lx + r} ${y}`} stroke="#0F172A" strokeWidth={2} strokeLinecap="round" fill="none" />
          <Path d={`M${rx - r} ${y} Q${rx} ${y + 2} ${rx + r} ${y}`} stroke="#0F172A" strokeWidth={2} strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <Circle cx={lx} cy={y} r={r} fill="#0F172A" />
          <Circle cx={rx} cy={y} r={r} fill="#0F172A" />
          <Circle cx={lx - r * 0.3} cy={y - r * 0.3} r={r * 0.38} fill="#FFFFFF" />
          <Circle cx={rx - r * 0.3} cy={y - r * 0.3} r={r * 0.38} fill="#FFFFFF" />
        </>
      );

    switch (id % 9) {
      case 0: // Cat — glossy cartoon finish with soft forehead sheen & ear depth
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Polygon points="10,22 13,5.5 23,15.5" fill="#EA580C" />
            <Polygon points="38,22 35,5.5 25,15.5" fill="#EA580C" />
            <Polygon points="13,18.5 14.8,10.2 20.5,16" fill="#FED7AA" />
            <Polygon points="35,18.5 33.2,10.2 27.5,16" fill="#FED7AA" />
            <Circle cx={24} cy={27.5} r={14.5} fill="#FB923C" stroke="#C2410C" strokeWidth={1.4} />
            <Ellipse cx={24} cy={29.5} rx={12.5} ry={10.8} fill="#FDBA74" />
            <Ellipse cx={18.5} cy={18.5} rx={5.5} ry={2.8} fill="#FFFFFF" opacity={0.38} transform="rotate(-18 18.5 18.5)" />
            <Circle cx={14.5} cy={30.5} r={3.1} fill="#FB7185" opacity={0.55} />
            <Circle cx={33.5} cy={30.5} r={3.1} fill="#FB7185" opacity={0.55} />
            {renderEyes(18.5, 29.5, 25.5, 3.1)}
            <Polygon points="21.5,29 26.5,29 24,32.5" fill="#F43F5E" />
            <Path d="M24 32.5 Q21 35.8 18 33.2 M24 32.5 Q27 35.8 30 33.2" stroke="#7C2D12" strokeWidth={1.8} strokeLinecap="round" fill="none" />
            <Path d="M7.5 27 L15 28 M7.5 31.5 L15 30.8 M40.5 27 L33 28 M40.5 31.5 L33 30.8" stroke="#7C2D12" strokeWidth={1.5} strokeLinecap="round" />
          </Svg>
        );

      case 1: // Dog — velvety floppy ears, glossy snout & cheerful tongue
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Ellipse cx={9.5} cy={25} rx={6} ry={10.8} fill="#78350F" transform="rotate(14 9.5 25)" />
            <Ellipse cx={38.5} cy={25} rx={6} ry={10.8} fill="#78350F" transform="rotate(-14 38.5 25)" />
            <Circle cx={24} cy={26.5} r={14.5} fill="#F59E0B" stroke="#B45309" strokeWidth={1.4} />
            <Ellipse cx={18.5} cy={17.5} rx={5.5} ry={2.6} fill="#FFFFFF" opacity={0.35} transform="rotate(-18 18.5 17.5)" />
            <Ellipse cx={24} cy={32} rx={9} ry={6.8} fill="#FEF3C7" />
            <Circle cx={14.2} cy={29.5} r={2.8} fill="#FB7185" opacity={0.45} />
            <Circle cx={33.8} cy={29.5} r={2.8} fill="#FB7185" opacity={0.45} />
            {renderEyes(18.5, 29.5, 23.8, 3.1)}
            <Ellipse cx={24} cy={29.5} rx={4} ry={2.8} fill="#1E293B" />
            <Ellipse cx={22.8} cy={28.5} rx={1.3} ry={0.7} fill="#FFFFFF" opacity={0.7} />
            <Path d="M21.2 33.8 Q24 39.2 26.8 33.8 Z" fill="#FB7185" stroke="#E11D48" strokeWidth={0.8} />
          </Svg>
        );

      case 2: // Panda — crisp plush contrast, soft shading & happy smile
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Circle cx={12} cy={13.5} r={6} fill="#0F172A" />
            <Circle cx={36} cy={13.5} r={6} fill="#0F172A" />
            <Circle cx={24} cy={26.5} r={14.8} fill="#FFFFFF" stroke="#94A3B8" strokeWidth={1.5} />
            <Ellipse cx={18.5} cy={17} rx={5.2} ry={2.5} fill="#E0F2FE" opacity={0.65} transform="rotate(-15 18.5 17)" />
            <Ellipse cx={17.5} cy={24.8} rx={5.2} ry={6.2} fill="#1E293B" transform="rotate(12 17.5 24.8)" />
            <Ellipse cx={30.5} cy={24.8} rx={5.2} ry={6.2} fill="#1E293B" transform="rotate(-12 30.5 24.8)" />
            {blinking ? (
              <>
                <Path d="M15 24.8 Q17.5 27 20 24.8" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" fill="none" />
                <Path d="M28 24.8 Q30.5 27 33 24.8" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" fill="none" />
              </>
            ) : (
              <>
                <Circle cx={17.8} cy={24.5} r={2.6} fill="#FFFFFF" />
                <Circle cx={30.2} cy={24.5} r={2.6} fill="#FFFFFF" />
                <Circle cx={17.8} cy={24.6} r={1.25} fill="#0F172A" />
                <Circle cx={30.2} cy={24.6} r={1.25} fill="#0F172A" />
                <Circle cx={17} cy={23.7} r={0.7} fill="#FFFFFF" />
                <Circle cx={29.4} cy={23.7} r={0.7} fill="#FFFFFF" />
              </>
            )}
            <Circle cx={13} cy={30.5} r={2.9} fill="#FDA4AF" opacity={0.6} />
            <Circle cx={35} cy={30.5} r={2.9} fill="#FDA4AF" opacity={0.6} />
            <Ellipse cx={24} cy={30.8} rx={3.4} ry={2.4} fill="#0F172A" />
            <Path d="M20 34 Q24 37.5 28 34" stroke="#0F172A" strokeWidth={1.8} strokeLinecap="round" fill="none" />
          </Svg>
        );

      case 3: // Frog — juicy glossy green with bright smiling cheeks
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Circle cx={14.5} cy={15.5} r={7} fill="#16A34A" />
            <Circle cx={33.5} cy={15.5} r={7} fill="#16A34A" />
            <Ellipse cx={24} cy={28.5} rx={15.5} ry={12.8} fill="#22C55E" stroke="#15803D" strokeWidth={1.3} />
            <Ellipse cx={24} cy={32.5} rx={11.5} ry={7.2} fill="#DCFCE7" />
            <Ellipse cx={24} cy={21.5} rx={7} ry={2.4} fill="#FFFFFF" opacity={0.32} />
            <Circle cx={12.5} cy={29.5} r={3.2} fill="#FB7185" opacity={0.6} />
            <Circle cx={35.5} cy={29.5} r={3.2} fill="#FB7185" opacity={0.6} />
            <Circle cx={14.5} cy={15.2} r={4.5} fill="#FFFFFF" />
            <Circle cx={33.5} cy={15.2} r={4.5} fill="#FFFFFF" />
            {renderEyes(14.5, 33.5, 15.2, 2.5)}
            <Path d="M17.5 31.5 Q24 37.2 30.5 31.5" stroke="#14532D" strokeWidth={2.4} strokeLinecap="round" fill="none" />
          </Svg>
        );

      case 4: // Fox — vivid tangerine coat, sleek dark ears & glossy cheek shine
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Polygon points="10.5,22 9,5.5 22,16" fill="#C2410C" />
            <Polygon points="37.5,22 39,5.5 26,16" fill="#C2410C" />
            <Polygon points="12.5,19 12,10 19,16" fill="#0F172A" />
            <Polygon points="35.5,19 36,10 29,16" fill="#0F172A" />
            <Path d="M8.5 26.5 Q24 9.5 39.5 26.5 Q36.5 38.5 24 41.5 Q11.5 38.5 8.5 26.5 Z" fill="#F97316" stroke="#C2410C" strokeWidth={1.3} />
            <Path d="M9.5 27 Q18 31.5 24 41 Q13.5 38.2 9.5 27 Z" fill="#FFF7ED" />
            <Path d="M38.5 27 Q30 31.5 24 41 Q34.5 38.2 38.5 27 Z" fill="#FFF7ED" />
            <Ellipse cx={20} cy={17.8} rx={4.8} ry={2.2} fill="#FFFFFF" opacity={0.34} transform="rotate(-18 20 17.8)" />
            {renderEyes(18, 30, 25, 3.0)}
            <Circle cx={24} cy={35.2} r={3.2} fill="#0F172A" />
            <Circle cx={23} cy={34.2} r={1.0} fill="#FFFFFF" opacity={0.75} />
          </Svg>
        );

      case 5: // Bunny — pastel strawberry cream, glossy sheen & happy grin
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Ellipse cx={17.2} cy={12} rx={5} ry={10.5} fill="#EC4899" transform="rotate(-10 17.2 12)" />
            <Ellipse cx={30.8} cy={12} rx={5} ry={10.5} fill="#EC4899" transform="rotate(10 30.8 12)" />
            <Ellipse cx={17.2} cy={12.4} rx={2.5} ry={6.8} fill="#FCE7F3" transform="rotate(-10 17.2 12.4)" />
            <Ellipse cx={30.8} cy={12.4} rx={2.5} ry={6.8} fill="#FCE7F3" transform="rotate(10 30.8 12.4)" />
            <Circle cx={24} cy={29.5} r={13.8} fill="#FBCFE8" stroke="#DB2777" strokeWidth={1.3} />
            <Ellipse cx={19} cy={21} rx={5} ry={2.4} fill="#FFFFFF" opacity={0.5} transform="rotate(-18 19 21)" />
            <Circle cx={14.8} cy={31.8} r={3} fill="#F43F5E" opacity={0.52} />
            <Circle cx={33.2} cy={31.8} r={3} fill="#F43F5E" opacity={0.52} />
            {renderEyes(18.5, 29.5, 27.5, 3.0)}
            <Ellipse cx={24} cy={31.8} rx={2.8} ry={2.0} fill="#EC4899" />
            <Rect x={21.6} y={34} width={2.1} height={3.2} rx={0.7} fill="#FFFFFF" />
            <Rect x={24.3} y={34} width={2.1} height={3.2} rx={0.7} fill="#FFFFFF" />
          </Svg>
        );

      case 6: // Chick
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Path d="M21 10 Q24 4 27 10 Q29 7 29 12" stroke="#F59E0B" strokeWidth={3} strokeLinecap="round" fill="none" />
            <Circle cx={24} cy={27} r={14.5} fill="#FDE047" />
            <Circle cx={15} cy={30} r={2.8} fill="#FB923C" opacity={0.55} />
            <Circle cx={33} cy={30} r={2.8} fill="#FB923C" opacity={0.55} />
            {renderEyes(18, 30, 25)}
            <Polygon points="20,29 28,29 24,35.5" fill="#F97316" />
          </Svg>
        );

      case 7: // Monkey
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Circle cx={10} cy={26} r={5.5} fill="#92400E" />
            <Circle cx={38} cy={26} r={5.5} fill="#92400E" />
            <Circle cx={10} cy={26} r={3} fill="#FDE68A" />
            <Circle cx={38} cy={26} r={3} fill="#FDE68A" />
            <Circle cx={24} cy={26} r={14} fill="#92400E" />
            <Ellipse cx={24} cy={29.5} rx={10.5} ry={8.2} fill="#FDE68A" />
            <Circle cx={19} cy={22.5} r={5.2} fill="#FDE68A" />
            <Circle cx={29} cy={22.5} r={5.2} fill="#FDE68A" />
            {renderEyes(19, 29, 22.8, 2.5)}
            <Path d="M19 31 Q24 35.5 29 31" stroke="#78350F" strokeWidth={2} strokeLinecap="round" fill="none" />
          </Svg>
        );

      default: // Penguin
        return (
          <Svg width={size} height={size} viewBox="0 0 48 48">
            <Ellipse cx={24} cy={27} rx={14} ry={15} fill="#1E293B" />
            <Ellipse cx={24} cy={30} rx={10.2} ry={10.8} fill="#F8FAFC" />
            <Circle cx={18.5} cy={22.5} r={4.5} fill="#F8FAFC" />
            <Circle cx={29.5} cy={22.5} r={4.5} fill="#F8FAFC" />
            <Circle cx={14.5} cy={28.5} r={2.6} fill="#FB7185" opacity={0.5} />
            <Circle cx={33.5} cy={28.5} r={2.6} fill="#FB7185" opacity={0.5} />
            {renderEyes(18.5, 29.5, 22.5, 2.4)}
            <Polygon points="20,26.5 28,26.5 24,33" fill="#F59E0B" />
          </Svg>
        );
    }
  }
);
