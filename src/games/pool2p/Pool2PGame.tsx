import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { UniverseBackground } from '@/components';
import { ConfettiBurst } from '@/components/game/ConfettiBurst';
import { GameHUD } from '@/components/game/GameHUD';
import { GameOverlayModal, OverlayMode } from '@/components/game/GameOverlayModal';
import { useBlinzo } from '@/context/BlinzoContext';
import { useAppStatePause } from '@/hooks/useAppStatePause';
import { AudioService } from '@/services/audio/audioService';
import { Colors, Radii, Typography } from '@/theme';

type BallGroup = 'solid' | 'stripe';

interface PoolBall {
  num: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  isStripe: boolean;
  pocketed: boolean;
}

const BALL_R = 11.5;
const BALL_D = BALL_R * 2;
const RAIL = 24;
const POCKET_R = 19;

const POOL_COLORS: Record<number, string> = {
  1: '#FACC15',
  2: '#2563EB',
  3: '#EF4444',
  4: '#7C3AED',
  5: '#F97316',
  6: '#16A34A',
  7: '#991B1B',
  8: '#111827',
  9: '#FACC15',
  10: '#2563EB',
  11: '#EF4444',
  12: '#7C3AED',
  13: '#F97316',
  14: '#16A34A',
  15: '#991B1B',
};

function createEightBallRack(w: number, h: number): PoolBall[] {
  const cx = w / 2;
  const apexY = h * 0.34;
  const rowDy = BALL_R * 1.82;
  const colDx = BALL_R * 2.08;

  const balls: PoolBall[] = [
    {
      num: 0,
      x: cx,
      y: h * 0.76,
      vx: 0,
      vy: 0,
      color: '#FFFFFF',
      isStripe: false,
      pocketed: false,
    },
  ];

  const rackRows: number[][] = [
    [1],
    [9, 2],
    [3, 8, 10],
    [11, 4, 12, 5],
    [6, 13, 14, 7, 15],
  ];

  rackRows.forEach((row, rIdx) => {
    const rowY = apexY - rIdx * rowDy;
    const startX = cx - ((row.length - 1) * colDx) / 2;
    row.forEach((num, cIdx) => {
      balls.push({
        num,
        x: startX + cIdx * colDx,
        y: rowY,
        vx: 0,
        vy: 0,
        color: POOL_COLORS[num],
        isStripe: num >= 9,
        pocketed: false,
      });
    });
  });

  return balls;
}

function computeAimPreview(
  cue: PoolBall,
  dirX: number,
  dirY: number,
  balls: PoolBall[],
  w: number,
  h: number
) {
  let minT = 9999;
  let hitBall: PoolBall | null = null;
  const minDist = BALL_R * 2;

  for (const b of balls) {
    if (b.num === 0 || b.pocketed) continue;
    const ocX = cue.x - b.x;
    const ocY = cue.y - b.y;
    const proj = ocX * dirX + ocY * dirY;
    const c = ocX * ocX + ocY * ocY - minDist * minDist;
    const disc = proj * proj - c;
    if (disc >= 0) {
      const t = -proj - Math.sqrt(disc);
      if (t > 0 && t < minT) {
        minT = t;
        hitBall = b;
      }
    }
  }

  const railTLeft = dirX < -0.001 ? (RAIL + BALL_R - cue.x) / dirX : 9999;
  const railTRight = dirX > 0.001 ? (w - RAIL - BALL_R - cue.x) / dirX : 9999;
  const railTTop = dirY < -0.001 ? (RAIL + BALL_R - cue.y) / dirY : 9999;
  const railTBot = dirY > 0.001 ? (h - RAIL - BALL_R - cue.y) / dirY : 9999;
  const railT = Math.max(0, Math.min(railTLeft, railTRight, railTTop, railTBot));

  if (hitBall && minT <= railT) {
    const gx = cue.x + dirX * minT;
    const gy = cue.y + dirY * minT;
    const tdx = hitBall.x - gx;
    const tdy = hitBall.y - gy;
    const td = Math.max(1, Math.hypot(tdx, tdy));
    return {
      ghostX: gx,
      ghostY: gy,
      hitBall,
      targetLineEndX: hitBall.x + (tdx / td) * 115,
      targetLineEndY: hitBall.y + (tdy / td) * 115,
    };
  }

  return {
    ghostX: cue.x + dirX * railT,
    ghostY: cue.y + dirY * railT,
    hitBall: null,
    targetLineEndX: 0,
    targetLineEndY: 0,
  };
}

type ViewNode = React.ComponentRef<typeof View>;

function moveBallNode(node: ViewNode | null, x: number, y: number, pocketed: boolean) {
  if (!node) return;
  if (Platform.OS === 'web') {
    const el = node as unknown as HTMLElement;
    if (el.style) {
      el.style.transform = `translate3d(${x - BALL_R}px, ${y - BALL_R}px, 0)`;
      el.style.display = pocketed ? 'none' : 'flex';
    }
  } else {
    (node as unknown as { setNativeProps?: (p: object) => void }).setNativeProps?.({
      style: {
        transform: [{ translateX: x - BALL_R }, { translateY: y - BALL_R }],
        opacity: pocketed ? 0 : 1,
      },
    });
  }
}

const StaticPoolTable = React.memo<{ w: number; h: number }>(({ w, h }) => {
  const pockets = [
    [RAIL + 4, RAIL + 4],
    [w - RAIL - 4, RAIL + 4],
    [RAIL + 2, h / 2],
    [w - RAIL - 2, h / 2],
    [RAIL + 4, h - RAIL - 4],
    [w - RAIL - 4, h - RAIL - 4],
  ];

  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <SvgLinearGradient id="woodRail" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor="#92400E" />
          <Stop offset="50%" stopColor="#78350F" />
          <Stop offset="100%" stopColor="#451A03" />
        </SvgLinearGradient>
        <SvgLinearGradient id="feltGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#047857" />
          <Stop offset="50%" stopColor="#059669" />
          <Stop offset="100%" stopColor="#065F46" />
        </SvgLinearGradient>
      </Defs>

      <Rect x={0} y={0} width={w} height={h} fill="url(#woodRail)" />
      {[0.25, 0.5, 0.75].map((r) => (
        <React.Fragment key={`d-${r}`}>
          <Circle cx={RAIL / 2} cy={h * r} r={2.4} fill="#FDE047" />
          <Circle cx={w - RAIL / 2} cy={h * r} r={2.4} fill="#FDE047" />
          <Circle cx={w * r} cy={RAIL / 2} r={2.4} fill="#FDE047" />
          <Circle cx={w * r} cy={h - RAIL / 2} r={2.4} fill="#FDE047" />
        </React.Fragment>
      ))}

      <Rect
        x={RAIL}
        y={RAIL}
        width={Math.max(20, w - RAIL * 2)}
        height={Math.max(20, h - RAIL * 2)}
        rx={12}
        fill="url(#feltGrad)"
        stroke="#064E3B"
        strokeWidth={4}
      />
      <Line
        x1={RAIL}
        y1={h * 0.76}
        x2={w - RAIL}
        y2={h * 0.76}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth={1.5}
      />
      <Circle cx={w / 2} cy={h * 0.34} r={3} fill="rgba(255,255,255,0.35)" />

      {pockets.map(([px, py], i) => (
        <React.Fragment key={i}>
          <Circle cx={px} cy={py} r={POCKET_R + 2} fill="#B45309" />
          <Circle cx={px} cy={py} r={POCKET_R - 1} fill="#020617" />
        </React.Fragment>
      ))}
    </Svg>
  );
});

export const Pool2PGame: React.FC = () => {
  const router = useRouter();
  const { recordGameResult, selectedPlayMode } = useBlinzo();
  const isBotMode = selectedPlayMode === 'bot';

  const [size, setSize] = useState({ w: 360, h: 560 });
  const sizeRef = useRef({ w: 360, h: 560 });

  const [turn, setTurn] = useState<1 | 2>(1);
  const [groups, setGroups] = useState<{ p1: BallGroup | null; p2: BallGroup | null }>({
    p1: null,
    p2: null,
  });
  const [pottedCount, setPottedCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Break Shot! Table is Open');
  const [rackSeed, setRackSeed] = useState(() => createEightBallRack(360, 560));
  const [aim, setAim] = useState<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const [showConfetti, setShowConfetti] = useState(false);

  const [overlay, setOverlay] = useState<{
    visible: boolean;
    mode: OverlayMode;
    title?: string;
    subtitle?: string;
    coinsEarned?: number;
  }>({ visible: true, mode: 'intro' });

  const ballNodeRefs = useRef<Record<number, ViewNode | null>>({});

  const simRef = useRef({
    balls: createEightBallRack(360, 560),
    moving: false,
    turn: 1 as 1 | 2,
    p1Group: null as BallGroup | null,
    p2Group: null as BallGroup | null,
    pottedThisTurn: [] as number[],
    scratched: false,
    playing: false,
    lastTime: 0,
    lastClackAt: 0,
  });
  const rafRef = useRef<number | null>(null);
  const botTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncAllBallNodes = useCallback(() => {
    setRackSeed(simRef.current.balls.map((b) => ({ ...b })));
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (botTimerRef.current) clearTimeout(botTimerRef.current);
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  useAppStatePause(() => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    simRef.current.playing = false;
    setOverlay((prev) => (prev.visible ? prev : { visible: true, mode: 'paused' }));
  }, !overlay.visible);

  const resetTable = useCallback(
    (showIntro = false) => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      const { w, h } = sizeRef.current;
      const fresh = createEightBallRack(w, h);
      simRef.current = {
        balls: fresh,
        moving: false,
        turn: 1,
        p1Group: null,
        p2Group: null,
        pottedThisTurn: [],
        scratched: false,
        playing: !showIntro,
        lastTime: 0,
        lastClackAt: 0,
      };
      setRackSeed(fresh);
      setPottedCount(0);
      setTurn(1);
      setGroups({ p1: null, p2: null });
      setStatusMsg('Break Shot! Table is Open');
      setAim({ active: false, x: 0, y: 0 });
      setShowConfetti(false);
      setOverlay({ visible: showIntro, mode: 'intro' });
      requestAnimationFrame(syncAllBallNodes);
    },
    [syncAllBallNodes]
  );

  const triggerBotShot = useCallback(() => {
    const s = simRef.current;
    if (!s.playing || s.moving || s.turn !== 2) return;
    const cue = s.balls[0];
    const botGroup = s.p2Group;

    const candidates = s.balls.filter((b) => {
      if (b.num === 0 || b.pocketed) return false;
      if (b.num === 8) {
        if (!botGroup) return false;
        const leftInGroup = s.balls.filter(
          (x) =>
            !x.pocketed &&
            x.num !== 0 &&
            x.num !== 8 &&
            (botGroup === 'stripe' ? x.isStripe : !x.isStripe)
        );
        return leftInGroup.length === 0;
      }
      if (!botGroup) return true;
      return botGroup === 'stripe' ? b.isStripe : !b.isStripe;
    });

    const target =
      candidates[Math.floor(Math.random() * candidates.length)] ??
      s.balls.find((b) => b.num !== 0 && !b.pocketed);
    if (!target) return;

    const dx = target.x - cue.x;
    const dy = target.y - cue.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = 11.5 + Math.random() * 2.5;
    cue.vx = (dx / dist) * speed;
    cue.vy = (dy / dist) * speed;
    s.moving = true;
    s.pottedThisTurn = [];
    s.scratched = false;
    AudioService.playEffect('whoosh');
  }, []);

  useEffect(() => {
    const tick = (now: number) => {
      const s = simRef.current;
      const { w, h } = sizeRef.current;

      if (s.playing && s.moving) {
        if (s.lastTime === 0) s.lastTime = now;
        const dt = Math.min(0.033, (now - s.lastTime) / 1000);
        s.lastTime = now;
        const step = dt * 60;

        const pockets = [
          [RAIL + 4, RAIL + 4],
          [w - RAIL - 4, RAIL + 4],
          [RAIL + 2, h / 2],
          [w - RAIL - 2, h / 2],
          [RAIL + 4, h - RAIL - 4],
          [w - RAIL - 4, h - RAIL - 4],
        ];

        const SUBSTEPS = 4;
        const subStep = step / SUBSTEPS;
        let anyMoving = false;

        for (let sub = 0; sub < SUBSTEPS; sub++) {
          for (const b of s.balls) {
            if (b.pocketed) continue;
            b.x += b.vx * subStep;
            b.y += b.vy * subStep;

            const spd = Math.hypot(b.vx, b.vy);
            if (spd > 0) {
              const drag = Math.pow(0.988, subStep);
              const nextSpd = Math.max(0, spd * drag - 0.018 * subStep);
              if (nextSpd <= 0.08) {
                b.vx = 0;
                b.vy = 0;
              } else {
                const ratio = nextSpd / spd;
                b.vx *= ratio;
                b.vy *= ratio;
                if (sub === SUBSTEPS - 1) anyMoving = true;
              }
            }

            for (const [px, py] of pockets) {
              if (Math.hypot(b.x - px, b.y - py) < POCKET_R) {
                if (b.num === 0) {
                  s.scratched = true;
                  b.x = w / 2;
                  b.y = h * 0.76;
                  b.vx = 0;
                  b.vy = 0;
                  AudioService.playEffect('tap');
                } else {
                  b.pocketed = true;
                  b.vx = 0;
                  b.vy = 0;
                  s.pottedThisTurn.push(b.num);
                  AudioService.playEffect('coin');
                }
                break;
              }
            }
          }

          for (let pass = 0; pass < 2; pass++) {
            for (let i = 0; i < s.balls.length; i++) {
              const a = s.balls[i];
              if (a.pocketed) continue;
              for (let j = i + 1; j < s.balls.length; j++) {
                const b = s.balls[j];
                if (b.pocketed) continue;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dist = Math.hypot(dx, dy);
                if (dist < BALL_R * 2) {
                  const nx = dist > 0.0001 ? dx / dist : 1;
                  const ny = dist > 0.0001 ? dy / dist : 0;
                  const overlap = BALL_R * 2 - dist;
                  a.x -= nx * (overlap * 0.505);
                  a.y -= ny * (overlap * 0.505);
                  b.x += nx * (overlap * 0.505);
                  b.y += ny * (overlap * 0.505);

                  if (pass === 0) {
                    const dvx = a.vx - b.vx;
                    const dvy = a.vy - b.vy;
                    const dot = dvx * nx + dvy * ny;
                    if (dot > 0) {
                      a.vx -= dot * nx * 0.94;
                      a.vy -= dot * ny * 0.94;
                      b.vx += dot * nx * 0.94;
                      b.vy += dot * ny * 0.94;

                      if (dot > 0.45 && now - s.lastClackAt > 45) {
                        s.lastClackAt = now;
                        AudioService.playEffect('pop');
                      }
                    }
                  }
                }
              }
            }

            for (const b of s.balls) {
              if (b.pocketed) continue;
              if (b.x - BALL_R < RAIL) {
                b.x = RAIL + BALL_R;
                if (b.vx < 0) b.vx = Math.abs(b.vx) * 0.86;
              } else if (b.x + BALL_R > w - RAIL) {
                b.x = w - RAIL - BALL_R;
                if (b.vx > 0) b.vx = -Math.abs(b.vx) * 0.86;
              }
              if (b.y - BALL_R < RAIL) {
                b.y = RAIL + BALL_R;
                if (b.vy < 0) b.vy = Math.abs(b.vy) * 0.86;
              } else if (b.y + BALL_R > h - RAIL) {
                b.y = h - RAIL - BALL_R;
                if (b.vy > 0) b.vy = -Math.abs(b.vy) * 0.86;
              }
            }
          }
        }

        // Zero-re-render imperative 120fps ball position update!
        syncAllBallNodes();

        if (!anyMoving) {
          s.moving = false;
          setPottedCount(s.balls.filter((b) => b.num !== 0 && b.pocketed).length);

          const shooter = s.turn;
          const rival: 1 | 2 = shooter === 1 ? 2 : 1;
          const potted8 = s.pottedThisTurn.includes(8);
          const shooterGroup = shooter === 1 ? s.p1Group : s.p2Group;

          if (potted8) {
            const remainingOwn = shooterGroup
              ? s.balls.filter(
                  (b) =>
                    !b.pocketed &&
                    b.num !== 0 &&
                    b.num !== 8 &&
                    (shooterGroup === 'stripe' ? b.isStripe : !b.isStripe)
                ).length
              : 1;
            const shooterWon = !s.scratched && remainingOwn === 0;
            const winner = shooterWon ? shooter : rival;
            const winnerLabel =
              winner === 1 ? 'Player 1' : isBotMode ? 'Blinzo Bot' : 'Player 2';
            s.playing = false;
            if (winner === 1 || !isBotMode) {
              setShowConfetti(true);
              AudioService.playEffect('victory');
            } else {
              AudioService.playEffect('gameover');
            }
            recordGameResult({
              gameId: 'pool2p',
              score: winner === 1 ? 200 : 40,
              coinsEarned: winner === 1 ? 40 : 8,
              won: winner === 1 || !isBotMode,
            });
            setOverlay({
              visible: true,
              mode: winner === 1 || !isBotMode ? 'victory' : 'gameover',
              title: `${winnerLabel} Wins!`,
              subtitle: shooterWon
                ? `${winnerLabel} legally sank the 8-Ball!`
                : `Early 8-Ball / Scratch foul! ${winnerLabel} wins.`,
              coinsEarned: winner === 1 ? 40 : 8,
            });
            return;
          }

          const firstNonEight = s.pottedThisTurn.find((n) => n !== 8);
          if (firstNonEight !== undefined && s.p1Group === null) {
            const grp: BallGroup = firstNonEight >= 9 ? 'stripe' : 'solid';
            if (shooter === 1) {
              s.p1Group = grp;
              s.p2Group = grp === 'solid' ? 'stripe' : 'solid';
            } else {
              s.p2Group = grp;
              s.p1Group = grp === 'solid' ? 'stripe' : 'solid';
            }
            setGroups({ p1: s.p1Group, p2: s.p2Group });
          }

          const updatedGroup = shooter === 1 ? s.p1Group : s.p2Group;
          const pottedOwn = s.pottedThisTurn.some((n) =>
            updatedGroup === 'stripe' ? n >= 9 : n >= 1 && n <= 7
          );

          if (!s.scratched && pottedOwn) {
            setStatusMsg(
              `${shooter === 1 ? 'P1' : isBotMode ? 'Bot' : 'P2'} potted! Shoot again`
            );
            if (shooter === 2 && isBotMode) {
              botTimerRef.current = setTimeout(triggerBotShot, 520);
            }
          } else {
            s.turn = rival;
            setTurn(rival);
            setStatusMsg(
              s.scratched
                ? `Scratch! ${rival === 1 ? 'Player 1' : isBotMode ? 'Bot' : 'Player 2'}’s turn`
                : `${rival === 1 ? 'Player 1' : isBotMode ? 'Bot' : 'Player 2'}’s turn`
            );
            if (rival === 2 && isBotMode) {
              botTimerRef.current = setTimeout(triggerBotShot, 600);
            }
          }
        }
      } else {
        s.lastTime = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return stopLoop;
  }, [isBotMode, recordGameResult, stopLoop, syncAllBallNodes, triggerBotShot]);

  const shootCue = (tx: number, ty: number) => {
    const s = simRef.current;
    if (!s.playing || s.moving || (isBotMode && s.turn === 2)) return;
    const cue = s.balls[0];
    const dx = cue.x - tx;
    const dy = cue.y - ty;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) return;
    const power = Math.max(4.5, Math.min(18.5, dist * 0.18));
    cue.vx = (dx / dist) * power;
    cue.vy = (dy / dist) * power;
    s.moving = true;
    s.pottedThisTurn = [];
    s.scratched = false;
    AudioService.playEffect('whoosh');
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 120 && height > 240) {
      sizeRef.current = { w: width, h: height };
      setSize({ w: width, h: height });
      if (!simRef.current.playing && simRef.current.p1Group === null) {
        const fresh = createEightBallRack(width, height);
        simRef.current.balls = fresh;
        setRackSeed(fresh);
        requestAnimationFrame(syncAllBallNodes);
      }
    }
  };

  const cue = simRef.current.balls[0];
  let aimPreview: ReturnType<typeof computeAimPreview> | null = null;
  let powerPct = 0;
  let stickTip = { x: 0, y: 0 };
  let stickEnd = { x: 0, y: 0 };

  if (aim.active && cue && !simRef.current.moving) {
    const dx = cue.x - aim.x;
    const dy = cue.y - aim.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= 14) {
      const dirX = dx / dist;
      const dirY = dy / dist;
      powerPct = Math.min(100, Math.round((Math.min(18.5, dist * 0.18) / 18.5) * 100));
      aimPreview = computeAimPreview(cue, dirX, dirY, simRef.current.balls, size.w, size.h);
      const pullback = 16 + (powerPct / 100) * 32;
      stickTip = { x: cue.x - dirX * pullback, y: cue.y - dirY * pullback };
      stickEnd = { x: cue.x - dirX * (pullback + 115), y: cue.y - dirY * (pullback + 115) };
    }
  }

  const p1Left = simRef.current.balls.filter(
    (b) =>
      !b.pocketed &&
      b.num !== 0 &&
      b.num !== 8 &&
      (groups.p1 === 'stripe' ? b.isStripe : !b.isStripe)
  ).length;
  const p2Left = simRef.current.balls.filter(
    (b) =>
      !b.pocketed &&
      b.num !== 0 &&
      b.num !== 8 &&
      (groups.p2 === 'stripe' ? b.isStripe : !b.isStripe)
  ).length;

  return (
    <UniverseBackground>
      <SafeAreaView style={styles.safeArea}>
        <GameHUD
          title="8-Ball Pool"
          levelLabel={
            groups.p1
              ? `P1:${groups.p1.toUpperCase()} (${p1Left}) • ${isBotMode ? 'BOT' : 'P2'}:${groups.p2?.toUpperCase()} (${p2Left})`
              : isBotMode
                ? 'VS BOT • OPEN'
                : 'VS FRIEND • OPEN'
          }
          score={pottedCount}
          accentColor={turn === 1 ? Colors.electricBlue : Colors.coral}
          onPause={() => {
            simRef.current.playing = false;
            setOverlay({ visible: true, mode: 'paused' });
          }}
          onRestart={() => resetTable(false)}
        />

        <View
          style={styles.fullTable}
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e: GestureResponderEvent) => {
            if (!simRef.current.playing || simRef.current.moving || (isBotMode && simRef.current.turn === 2)) return;
            setAim({ active: true, x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
          }}
          onResponderMove={(e: GestureResponderEvent) => {
            if (!aim.active) return;
            setAim({ active: true, x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
          }}
          onResponderRelease={(e: GestureResponderEvent) => {
            if (!aim.active) return;
            setAim({ active: false, x: 0, y: 0 });
            shootCue(e.nativeEvent.locationX, e.nativeEvent.locationY);
          }}
          {...(Platform.OS === 'web'
            ? ({
                onPointerDown: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!simRef.current.playing || simRef.current.moving || (isBotMode && simRef.current.turn === 2)) return;
                  setAim({ active: true, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
                },
                onPointerMove: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!aim.active) return;
                  setAim({ active: true, x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY });
                },
                onPointerUp: (e: { nativeEvent: { offsetX: number; offsetY: number } }) => {
                  if (!aim.active) return;
                  setAim({ active: false, x: 0, y: 0 });
                  shootCue(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
                },
              } as Record<string, unknown>)
            : {})}
        >
          <ConfettiBurst active={showConfetti} />

          {/* Memoized Static Pool Table */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <StaticPoolTable w={size.w} h={size.h} />
          </View>

          {/* Fabric-Compatible Native View Pool Balls */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {rackSeed.map((b) => {
              if (b.pocketed) return null;
              return (
                <View
                  key={b.num}
                  style={[
                    styles.ballOuter,
                    {
                      backgroundColor: b.isStripe ? '#FFFFFF' : b.color,
                      transform: [{ translateX: b.x - BALL_R }, { translateY: b.y - BALL_R }],
                    },
                  ]}
                >
                  {b.isStripe ? (
                    <View style={[styles.stripeBand, { backgroundColor: b.color }]} />
                  ) : null}
                  {b.num !== 0 ? (
                    <View style={styles.numBadge}>
                      <Text style={styles.numText}>{b.num}</Text>
                    </View>
                  ) : null}
                  <View style={styles.ballGlint} />
                </View>
              );
            })}
          </View>

          {/* Aiming & Cue Stick Overlay (only rendered while aiming!) */}
          {aimPreview && cue ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={size.w} height={size.h}>
                <Line
                  x1={cue.x}
                  y1={cue.y}
                  x2={aimPreview.ghostX}
                  y2={aimPreview.ghostY}
                  stroke="rgba(255,255,255,0.85)"
                  strokeWidth={2.2}
                  strokeDasharray="6 5"
                />
                <Circle
                  cx={aimPreview.ghostX}
                  cy={aimPreview.ghostY}
                  r={BALL_R}
                  fill="rgba(255,255,255,0.18)"
                  stroke="#FFFFFF"
                  strokeWidth={1.8}
                  strokeDasharray="3 3"
                />
                {aimPreview.hitBall ? (
                  <Line
                    x1={aimPreview.hitBall.x}
                    y1={aimPreview.hitBall.y}
                    x2={aimPreview.targetLineEndX}
                    y2={aimPreview.targetLineEndY}
                    stroke="#FACC15"
                    strokeWidth={2.8}
                    strokeDasharray="6 4"
                  />
                ) : null}
                <Line
                  x1={stickTip.x}
                  y1={stickTip.y}
                  x2={stickEnd.x}
                  y2={stickEnd.y}
                  stroke="#FDE68A"
                  strokeWidth={6}
                  strokeLinecap="round"
                />
                <Line
                  x1={(stickTip.x + stickEnd.x) / 2}
                  y1={(stickTip.y + stickEnd.y) / 2}
                  x2={stickEnd.x}
                  y2={stickEnd.y}
                  stroke="#78350F"
                  strokeWidth={7.5}
                  strokeLinecap="round"
                />
                <Circle cx={stickTip.x} cy={stickTip.y} r={3.2} fill="#38BDF8" />
              </Svg>
            </View>
          ) : null}

          {aim.active && powerPct > 0 ? (
            <View pointerEvents="none" style={styles.powerPill}>
              <Text style={styles.powerText}>POWER {powerPct}%</Text>
            </View>
          ) : null}

          <View pointerEvents="none" style={styles.turnBanner}>
            <Text style={styles.turnText}>
              {simRef.current.moving ? 'Rolling...' : statusMsg}
            </Text>
          </View>
        </View>

        <GameOverlayModal
          visible={overlay.visible}
          mode={overlay.mode}
          title={overlay.title ?? (overlay.mode === 'intro' ? '8-Ball Pool' : 'Game Paused')}
          subtitle={
            overlay.subtitle ??
            (overlay.mode === 'intro'
              ? `Official 16-ball 8-Ball Pool (${isBotMode ? 'vs Bot' : 'vs Friend'})! Pull back the cue stick to preview the Ghost Ball & target trajectory line, then release to shoot!`
              : 'Ready to return to the 8-ball table?')
          }
          coinsEarned={overlay.coinsEarned}
          stars={overlay.mode === 'victory' ? 3 : undefined}
          primaryLabel={
            overlay.mode === 'intro'
              ? 'Break Rack'
              : overlay.mode === 'paused'
                ? 'Resume'
                : 'Play Again'
          }
          onPrimary={() => {
            if (overlay.mode === 'intro' || overlay.mode === 'paused') {
              setOverlay((o) => ({ ...o, visible: false }));
              simRef.current.playing = true;
              simRef.current.lastTime = 0;
              if (
                overlay.mode === 'paused' &&
                isBotMode &&
                simRef.current.turn === 2 &&
                !simRef.current.moving
              ) {
                if (botTimerRef.current) clearTimeout(botTimerRef.current);
                botTimerRef.current = setTimeout(triggerBotShot, 600);
              }
            } else {
              resetTable(false);
            }
          }}
          secondaryLabel={overlay.mode === 'paused' ? 'Reset Table' : undefined}
          onSecondary={overlay.mode === 'paused' ? () => resetTable(false) : undefined}
          tertiaryLabel={overlay.mode !== 'intro' ? 'Back to Hub' : undefined}
          onTertiary={overlay.mode !== 'intro' ? () => router.back() : undefined}
        />
      </SafeAreaView>
    </UniverseBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  fullTable: {
    flex: 1,
    width: '100%',
  },
  ballOuter: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: BALL_D,
    height: BALL_D,
    borderRadius: BALL_R,
    borderWidth: 0.8,
    borderColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 2,
    elevation: 4,
  },
  stripeBand: {
    position: 'absolute',
    width: BALL_D,
    height: 11,
  },
  numBadge: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: {
    fontSize: 7,
    fontWeight: '900',
    color: '#0F172A',
    lineHeight: 8,
  },
  ballGlint: {
    position: 'absolute',
    top: 3,
    left: 4,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255,255,255,0.62)',
  },
  powerPill: {
    position: 'absolute',
    top: 32,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  powerText: {
    ...Typography.badge,
    color: '#FACC15',
    fontSize: 12,
  },
  turnBanner: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.86)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  turnText: {
    ...Typography.caption,
    color: '#FFFFFF',
    fontSize: 12,
  },
});
