import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { UNO_HEX, UnoCard, UnoCardColor } from './unoEngine';

interface UnoCardViewProps {
  card?: UnoCard;
  faceDown?: boolean;
  width?: number;
  height?: number;
  dimmed?: boolean;
}

const UNO_GRADIENT_STOPS: Record<UnoCardColor, readonly [string, string]> = {
  red: ['#EF4444', '#B91C1C'],
  blue: ['#3B82F6', '#1D4ED8'],
  green: ['#22C55E', '#15803D'],
  yellow: ['#FACC15', '#CA8A04'],
  wild: ['#334155', '#090D16'],
};

function getCornerLabel(val: UnoCard['value']): string {
  switch (val) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⇄';
    case 'draw2':
      return '+2';
    case 'wild':
      return 'W';
    case 'wild4':
      return '+4';
    default:
      return val;
  }
}

export const UnoCardView: React.FC<UnoCardViewProps> = React.memo(
  ({ card, faceDown = false, width = 76, height = 112, dimmed = false }) => {
    if (faceDown || !card) {
      return (
        <View style={[styles.shadowWrap, { width, height }]}>
          <Svg width={width} height={height} viewBox="0 0 80 118">
            <Defs>
              <SvgLinearGradient id="backBg" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#1E293B" />
                <Stop offset="100%" stopColor="#090D16" />
              </SvgLinearGradient>
              <SvgLinearGradient id="backOval" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#EF4444" />
                <Stop offset="100%" stopColor="#B91C1C" />
              </SvgLinearGradient>
            </Defs>
            <Rect x={1} y={1} width={78} height={116} rx={11} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth={1.5} />
            <Rect x={6} y={6} width={68} height={106} rx={8} fill="url(#backBg)" />
            <Rect x={8.5} y={8.5} width={63} height={101} rx={6.5} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={1} />
            <Ellipse
              cx={40}
              cy={59}
              rx={26}
              ry={40}
              fill="url(#backOval)"
              stroke="#FACC15"
              strokeWidth={1.8}
              transform="rotate(-22 40 59)"
            />
            <SvgText
              x={40}
              y={65}
              fontSize="20"
              fontWeight="900"
              fill="#FACC15"
              stroke="#0F172A"
              strokeWidth={1.2}
              textAnchor="middle"
              transform="rotate(-14 40 59)"
            >
              UNO
            </SvgText>
          </Svg>
        </View>
      );
    }

    const bgHex = UNO_HEX[card.color];
    const [gradStart, gradEnd] = UNO_GRADIENT_STOPS[card.color];
    const gradId = `cardGrad_${card.color}`;
    const corner = getCornerLabel(card.value);
    const isWild = card.value === 'wild' || card.value === 'wild4';

    return (
      <View style={[styles.shadowWrap, { width, height, opacity: dimmed ? 0.52 : 1 }]}>
        <Svg width={width} height={height} viewBox="0 0 80 118">
          <Defs>
            <SvgLinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={gradStart} />
              <Stop offset="100%" stopColor={gradEnd} />
            </SvgLinearGradient>
            <SvgLinearGradient id="glossSheen" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.28} />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
            </SvgLinearGradient>
          </Defs>

          {/* Outer White UNO Border */}
          <Rect x={1} y={1} width={78} height={116} rx={11} fill="#FFFFFF" stroke="#CBD5E1" strokeWidth={1.5} />
          {/* Inner Colored Card Body with Rich Gradient */}
          <Rect x={6} y={6} width={68} height={106} rx={8} fill={`url(#${gradId})`} />
          {/* Top Glossy Sheen */}
          <Path d="M 10 8 Q 40 6 70 8 L 70 46 Q 40 34 10 46 Z" fill="url(#glossSheen)" />

          {/* Top-left & Bottom-right Corner Indices */}
          <SvgText
            x={13}
            y={23}
            fontSize="13"
            fontWeight="900"
            fill="#FFFFFF"
            textAnchor="start"
          >
            {corner}
          </SvgText>
          <G transform="rotate(180 40 59)">
            <SvgText
              x={13}
              y={23}
              fontSize="13"
              fontWeight="900"
              fill="#FFFFFF"
              textAnchor="start"
            >
              {corner}
            </SvgText>
          </G>

          {/* Tilted White Center Oval with Subtle Rim */}
          <Ellipse
            cx={40}
            cy={59}
            rx={24}
            ry={37}
            fill="#FFFFFF"
            stroke="rgba(15,23,42,0.10)"
            strokeWidth={1.5}
            opacity={0.97}
            transform="rotate(-22 40 59)"
          />

          {/* Center Symbol / Number / Wild Quadrants / +4 Mini Cards */}
          {card.value === 'wild4' ? (
            <G>
              <Rect x={20} y={42} width={18} height={26} rx={3} fill="#EF4444" stroke="#0F172A" strokeWidth={1.2} />
              <Rect x={29} y={36} width={18} height={26} rx={3} fill="#3B82F6" stroke="#0F172A" strokeWidth={1.2} />
              <Rect x={35} y={48} width={18} height={26} rx={3} fill="#FACC15" stroke="#0F172A" strokeWidth={1.2} />
              <Rect x={42} y={42} width={18} height={26} rx={3} fill="#22C55E" stroke="#0F172A" strokeWidth={1.2} />
              <SvgText
                x={40}
                y={88}
                fontSize="14"
                fontWeight="900"
                fill="#111827"
                textAnchor="middle"
              >
                +4
              </SvgText>
            </G>
          ) : isWild ? (
            <G>
              <Path d="M40 59 L40 34 A25 25 0 0 1 65 59 Z" fill="#EF4444" />
              <Path d="M40 59 L65 59 A25 25 0 0 1 40 84 Z" fill="#3B82F6" />
              <Path d="M40 59 L40 84 A25 25 0 0 1 15 59 Z" fill="#FACC15" />
              <Path d="M40 59 L15 59 A25 25 0 0 1 40 34 Z" fill="#22C55E" />
              <Circle cx={40} cy={59} r={25} fill="none" stroke="#FFFFFF" strokeWidth={2.5} />
            </G>
          ) : card.value === 'skip' ? (
            <G>
              <Circle cx={40} cy={59} r={17} fill="none" stroke={bgHex} strokeWidth={5.5} />
              <Path d="M28 47 L52 71" stroke={bgHex} strokeWidth={5.5} strokeLinecap="round" />
            </G>
          ) : card.value === 'reverse' ? (
            <G>
              <Path
                d="M27 52 L50 52 M44 45 L51 52 L44 59"
                stroke={bgHex}
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Path
                d="M53 67 L30 67 M36 60 L29 67 L36 74"
                stroke={bgHex}
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </G>
          ) : (
            <G>
              <SvgText
                x={41.5}
                y={72.5}
                fontSize={card.value === 'draw2' ? '26' : '34'}
                fontWeight="900"
                fill="rgba(15,23,42,0.16)"
                textAnchor="middle"
              >
                {card.value === 'draw2' ? '+2' : card.value}
              </SvgText>
              <SvgText
                x={40}
                y={71}
                fontSize={card.value === 'draw2' ? '26' : '34'}
                fontWeight="900"
                fill={bgHex}
                textAnchor="middle"
              >
                {card.value === 'draw2' ? '+2' : card.value}
              </SvgText>
            </G>
          )}
        </Svg>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  shadowWrap: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.34,
    shadowRadius: 6,
    elevation: 6,
  },
});
