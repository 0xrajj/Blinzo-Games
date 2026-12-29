import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GameErrorBoundary } from '@/components/GameErrorBoundary';
import { ArrowEscapeGame } from '@/games/arrowEscape/ArrowEscapeGame';
import { ArrowOutGame } from '@/games/arrowOut/ArrowOutGame';
import { BlockFitGame } from '@/games/blockFit/BlockFitGame';
import { BoltOutGame } from '@/games/boltOut/BoltOutGame';
import { HelixDropGame } from '@/games/helixDrop/HelixDropGame';
import { ZooDokuGame } from '@/games/zooDoku/ZooDokuGame';
import { ArrowChainGame } from '@/games/arrowChain/ArrowChainGame';
import { TargetHitGame } from '@/games/targetHit/TargetHitGame';
import { ShadowStitchGame } from '@/games/shadowStitch/ShadowStitchGame';
import { MagnetSplitGame } from '@/games/magnetSplit/MagnetSplitGame';
import { GemCannonGame } from '@/games/gemCannon/GemCannonGame';
import { FlowConnectGame } from '@/games/flowConnect/FlowConnectGame';
import { OneLineGame } from '@/games/oneLine/OneLineGame';
import { TrafficJamGame } from '@/games/trafficJam/TrafficJamGame';
import { WaterSortGame } from '@/games/waterSort/WaterSortGame';
import { BallRushGame } from '@/games/ballRush/BallRushGame';
import { BarrierDashGame } from '@/games/barrierDash/BarrierDashGame';
import { BrickBreakerGame } from '@/games/brickBreaker/BrickBreakerGame';
import { BubblePopGame } from '@/games/bubblePop/BubblePopGame';
import { Candy2048Game } from '@/games/candy2048/Candy2048Game';
import { ChessGame } from '@/games/chess/ChessGame';
import { ColorSwitchGame } from '@/games/colorSwitch/ColorSwitchGame';
import { DrawSolveGame } from '@/games/drawSolve/DrawSolveGame';
import { FruitMergeGame } from '@/games/fruitMerge/FruitMergeGame';
import { FruitSliceGame } from '@/games/fruitSlice/FruitSliceGame';
import { GravityFlipGame } from '@/games/gravityFlip/GravityFlipGame';
import { HexaChainGame } from '@/games/hexaChain/HexaChainGame';
import { LaserBounceGame } from '@/games/laserBounce/LaserBounceGame';
import { MathSprintGame } from '@/games/mathSprint/MathSprintGame';
import { MemoryMatchGame } from '@/games/memoryMatch/MemoryMatchGame';
import { NumberOrderGame } from '@/games/numberOrder/NumberOrderGame';
import { OddOneOutGame } from '@/games/oddOneOut/OddOneOutGame';
import { OrbitHopGame } from '@/games/orbitHop/OrbitHopGame';
import { PatternSeqGame } from '@/games/patternSeq/PatternSeqGame';
import { Penalty2PGame } from '@/games/penalty2p/Penalty2PGame';
import { PerfectStackGame } from '@/games/perfectStack/PerfectStackGame';
import { Pool2PGame } from '@/games/pool2p/Pool2PGame';
import { PulseLockGame } from '@/games/pulseLock/PulseLockGame';
import { RedHands2PGame } from '@/games/redHands2p/RedHands2PGame';
import { Rps2PGame } from '@/games/rps2p/Rps2PGame';
import { SnakeArenaGame } from '@/games/snakeArena/SnakeArenaGame';
import { SpinWar2PGame } from '@/games/spinWar2p/SpinWar2PGame';
import { Tennis2PGame } from '@/games/tennis2p/Tennis2PGame';
import { TicTacToeGame } from '@/games/ticTacToe/TicTacToeGame';
import { TileFlipBlitzGame } from '@/games/tileFlip/TileFlipGame';
import { TugOfWar2PGame } from '@/games/tugOfWar2p/TugOfWar2PGame';
import { TwoHandsChallengeGame } from '@/games/twoHands/TwoHandsChallengeGame';
import { UnoClassicGame } from '@/games/unoClassic/UnoClassicGame';
import { WhackSparkyGame } from '@/games/whackSparky/WhackSparkyGame';
import { WordScrambleGame } from '@/games/wordScramble/WordScrambleGame';
import { GAMES_BY_ID } from '@/games/registry';
import { GameId } from '@/types';

export default function GameLaunchRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const validId: GameId =
    id && id in GAMES_BY_ID ? (id as GameId) : 'arrowEscape';

  const renderGame = () => {
    switch (validId) {
    case 'arrowEscape':
      return <ArrowEscapeGame />;
    case 'arrowOut':
      return <ArrowOutGame />;
    case 'waterSort':
      return <WaterSortGame />;
    case 'oneLine':
      return <OneLineGame />;
    case 'flowConnect':
      return <FlowConnectGame />;
    case 'trafficJam':
      return <TrafficJamGame />;
    case 'blockFit':
      return <BlockFitGame />;
    case 'boltOut':
      return <BoltOutGame />;
    case 'helixDrop':
      return <HelixDropGame />;
    case 'zooDoku':
      return <ZooDokuGame />;
    case 'arrowChain':
      return <ArrowChainGame />;
    case 'targetHit':
      return <TargetHitGame />;
    case 'shadowStitch':
      return <ShadowStitchGame />;
    case 'magnetSplit':
      return <MagnetSplitGame />;
    case 'gemCannon':
      return <GemCannonGame />;
    case 'perfectStack':
      return <PerfectStackGame />;
    case 'colorSwitch':
      return <ColorSwitchGame />;
    case 'twoHands':
      return <TwoHandsChallengeGame />;
    case 'drawSolve':
      return <DrawSolveGame />;
    case 'ballRush':
      return <BallRushGame />;
    case 'fruitMerge':
      return <FruitMergeGame />;
    case 'orbitHop':
      return <OrbitHopGame />;
    case 'fruitSlice':
      return <FruitSliceGame />;
    case 'bubblePop':
      return <BubblePopGame />;
    case 'tileFlip':
      return <TileFlipBlitzGame />;
    case 'laserBounce':
      return <LaserBounceGame />;
    case 'chess':
      return <ChessGame />;
    case 'mathSprint':
      return <MathSprintGame />;
    case 'memoryMatch':
      return <MemoryMatchGame />;
    case 'patternSeq':
      return <PatternSeqGame />;
    case 'numberOrder':
      return <NumberOrderGame />;
    case 'wordScramble':
      return <WordScrambleGame />;
    case 'oddOneOut':
      return <OddOneOutGame />;
    case 'candy2048':
      return <Candy2048Game />;
    case 'brickBreaker':
      return <BrickBreakerGame />;
    case 'whackSparky':
      return <WhackSparkyGame />;
    case 'ticTacToe':
      return <TicTacToeGame />;
    case 'gravityFlip':
      return <GravityFlipGame />;
    case 'pulseLock':
      return <PulseLockGame />;
    case 'hexaChain':
      return <HexaChainGame />;
    case 'tennis2p':
      return <Tennis2PGame />;
    case 'pool2p':
      return <Pool2PGame />;
    case 'penalty2p':
      return <Penalty2PGame />;
    case 'redHands2p':
      return <RedHands2PGame />;
    case 'tugOfWar2p':
      return <TugOfWar2PGame />;
    case 'rps2p':
      return <Rps2PGame />;
    case 'spinWar2p':
      return <SpinWar2PGame />;
    case 'barrierDash':
      return <BarrierDashGame />;
    case 'unoClassic':
      return <UnoClassicGame />;
    case 'snakeArena':
      return <SnakeArenaGame />;
    }
  };

  return (
    <GameErrorBoundary
      resetKey={validId}
      onExit={() => router.back()}
      title="Game Paused Safely"
    >
      {renderGame()}
    </GameErrorBoundary>
  );
}
