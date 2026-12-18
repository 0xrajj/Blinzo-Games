import React from 'react';
import { View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { PieceColor, PieceType } from './engine';

interface ChessPiece3DProps {
  color: PieceColor;
  type: PieceType;
  size: number;
}

export const ChessPiece3D: React.FC<ChessPiece3DProps> = React.memo(({ color, type, size }) => {
  const gradId = `staunton-${color}`;
  const baseGradId = `staunton-base-${color}`;
  const rimColor = color === 'w' ? '#785937' : '#94A3B8';
  const detailStroke = color === 'w' ? '#926F47' : '#64748B';
  const highlight = color === 'w' ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.28)';

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={gradId} x1="0.12" y1="0.08" x2="0.88" y2="0.92">
            <Stop offset="0%" stopColor={color === 'w' ? '#FFFDF7' : '#475569'} />
            <Stop offset="48%" stopColor={color === 'w' ? '#F3E5AB' : '#1E293B'} />
            <Stop offset="100%" stopColor={color === 'w' ? '#C4A26E' : '#090D16'} />
          </LinearGradient>
          <LinearGradient id={baseGradId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={color === 'w' ? '#D6B888' : '#0F172A'} />
            <Stop offset="35%" stopColor={color === 'w' ? '#FFF9E6' : '#475569'} />
            <Stop offset="100%" stopColor={color === 'w' ? '#B8925A' : '#020617'} />
          </LinearGradient>
        </Defs>

        {/* Soft Cast Shadow */}
        <Ellipse cx={32.5} cy={56.5} rx={18.5} ry={4.6} fill="rgba(15, 23, 42, 0.34)" />

        {/* Felt Rim & Turned Staunton Pedestal */}
        <Ellipse
          cx={32}
          cy={54}
          rx={17}
          ry={3.8}
          fill={color === 'w' ? '#15803D' : '#1E293B'}
          stroke={rimColor}
          strokeWidth={1.3}
        />
        <Rect
          x={17.5}
          y={49.2}
          width={29}
          height={4.8}
          rx={2.4}
          fill={`url(#${baseGradId})`}
          stroke={rimColor}
          strokeWidth={1.4}
        />
        <Rect
          x={20.5}
          y={46.2}
          width={23}
          height={3.2}
          rx={1.6}
          fill={`url(#${baseGradId})`}
          stroke={rimColor}
          strokeWidth={1.2}
        />

        {/* Piece Silhouette */}
        {type === 'p' ? (
          <G>
            <Path
              d="M23 46.2 C24.5 37 27.5 31.5 28.5 27.5 L35.5 27.5 C36.5 31.5 39.5 37 41 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
            />
            <Ellipse
              cx={32}
              cy={27.5}
              rx={7}
              ry={2}
              fill={`url(#${baseGradId})`}
              stroke={rimColor}
              strokeWidth={1.2}
            />
            <Circle cx={32} cy={19.5} r={8} fill={`url(#${gradId})`} stroke={rimColor} strokeWidth={1.6} />
            <Circle cx={29.2} cy={17} r={2.3} fill={highlight} />
          </G>
        ) : type === 'r' ? (
          <G>
            <Path
              d="M22.5 46.2 L24.5 23.5 L39.5 23.5 L41.5 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
            />
            <Path d="M25.5 31 L38.5 31 M24.5 38.5 L39.5 38.5" stroke={detailStroke} strokeWidth={1.1} opacity={0.55} />
            <Path
              d="M19 13 L24 13 L24 17.5 L29 17.5 L29 13 L35 13 L35 17.5 L40 17.5 L40 13 L45 13 L45 24 L19 24 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Path d="M21 15 L22.5 15 M30.5 15 L33.5 15 M41.5 15 L43 15" stroke={highlight} strokeWidth={1.3} strokeLinecap="round" />
          </G>
        ) : type === 'n' ? (
          <G>
            <Path
              d="M22 46.2 C22 37 24.5 31.5 27.5 28 C22.5 28 18.5 25.5 18.5 21.5 C18.5 16.5 23.5 12.5 29.5 11.5 L32.5 8 L35 12 C41.5 14 44.5 20.5 43.5 28.5 C42.5 35.5 42.5 40.5 43.2 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            {/* Mane & Ear Highlights */}
            <Path d="M35.5 15 C39 18 40 24 39.5 32" stroke={detailStroke} strokeWidth={1.6} strokeLinecap="round" fill="none" />
            <Path d="M23 23.5 L26 24.5" stroke={detailStroke} strokeWidth={1.3} strokeLinecap="round" />
            <Circle cx={26.5} cy={18.5} r={1.8} fill={rimColor} />
            <Circle cx={25.8} cy={18} r={0.6} fill={highlight} />
          </G>
        ) : type === 'b' ? (
          <G>
            <Path
              d="M22.5 46.2 C23.5 35.5 26 27.5 32 15.5 C38 27.5 40.5 35.5 41.5 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Ellipse
              cx={32}
              cy={31}
              rx={7.2}
              ry={1.9}
              fill={`url(#${baseGradId})`}
              stroke={rimColor}
              strokeWidth={1.2}
            />
            <Circle cx={32} cy={11.5} r={3.3} fill={`url(#${gradId})`} stroke={rimColor} strokeWidth={1.5} />
            <Path d="M29 22.5 L34.5 28" stroke={rimColor} strokeWidth={1.9} strokeLinecap="round" />
            <Circle cx={30} cy={18.5} r={1.5} fill={highlight} />
          </G>
        ) : type === 'q' ? (
          <G>
            <Path
              d="M21.5 46.2 L17.5 20.5 L25 29.5 L32 15 L39 29.5 L46.5 20.5 L42.5 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Ellipse
              cx={32}
              cy={34}
              rx={8.5}
              ry={2}
              fill={`url(#${baseGradId})`}
              stroke={rimColor}
              strokeWidth={1.2}
            />
            <Circle cx={17.5} cy={17.5} r={2.4} fill="#FACC15" stroke={rimColor} strokeWidth={1.1} />
            <Circle cx={32} cy={12} r={3} fill="#FACC15" stroke={rimColor} strokeWidth={1.1} />
            <Circle cx={46.5} cy={17.5} r={2.4} fill="#FACC15" stroke={rimColor} strokeWidth={1.1} />
          </G>
        ) : (
          <G>
            <Path
              d="M21.5 46.2 C21.5 35.5 23.5 25.5 32 21.5 C40.5 25.5 42.5 35.5 42.5 46.2 Z"
              fill={`url(#${gradId})`}
              stroke={rimColor}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Ellipse
              cx={32}
              cy={33}
              rx={8.8}
              ry={2.1}
              fill={`url(#${baseGradId})`}
              stroke={rimColor}
              strokeWidth={1.2}
            />
            <Path d="M32 8.5 L32 19.5 M27 13.5 L37 13.5" stroke="#FACC15" strokeWidth={3.2} strokeLinecap="round" />
            <Circle cx={28.5} cy={26} r={1.8} fill={highlight} />
          </G>
        )}
      </Svg>
    </View>
  );
});
