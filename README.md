# Blinzo 🎮

**Blinzo** is a cross-platform mobile and web arcade hub built with **Expo**, **React Native**, and **TypeScript**, featuring **36 handcrafted mini-games** across Arcade, Reflex, Puzzle, 3D Action, 2-Player, and Kids & Brain categories.

---

## ✨ Features

- **36 Built-In Mini-Games** — Instant-play collection with custom SVG, Reanimated, and 3D WebGL (`three` + `expo-gl`) graphics.
- **Single-Player, Bot AI & 2-Player Modes** — Play solo, challenge adaptive AI (`Easy`, `Medium`, `Hard`), or pass-and-play / split-screen with a friend.
- **Progression & Rewards** — Earn coins, track high scores per game, complete daily challenges, unlock achievements, and customize cosmetics.
- **Responsive Controls & Feedback** — Multi-touch thumb controls, swipe gestures, web keyboard shortcuts, haptic feedback (`expo-haptics`), and synthesized/native sound effects (`expo-audio`).
- **Offline-Ready Local Persistence** — Progress, high scores, and settings are stored locally via `AsyncStorage`.

---

## 🕹️ Featured Games

| Category | Highlights |
| :--- | :--- |
| **3D & Action** | Ball Rush 3D, Chess 3D |
| **Arcade & Reflex** | Perfect Stack, Color Switch, Two Hands Challenge, Brick Breaker, Fruit Slice, Gravity Flip, Orbit Hop, Pulse Lock |
| **Puzzle & Brain** | Draw & Solve, Laser Bounce, Candy 2048, Arrow Escape, Hexa Chain, Memory Match, Math Sprint, Word Scramble |
| **2-Player / Bot** | Champions Penalty Shootout, Tennis 2P, Pool 2P, Tic-Tac-Toe, Uno Classic, Tug of War, Red Hands, Rock Paper Scissors, Spin War |

---

## 🛠️ Tech Stack

- **Framework:** [Expo](https://expo.dev/) (`~58.1.3`) & [Expo Router](https://docs.expo.dev/router/introduction/) (`~58.1.0`)
- **UI & Graphics:** React Native (`0.88.2`), `react-native-reanimated`, `react-native-svg`, `expo-linear-gradient`, `@expo/vector-icons`
- **3D Rendering:** `three` + `expo-gl`
- **Audio & Haptics:** `expo-audio`, `expo-haptics`
- **Storage:** `@react-native-async-storage/async-storage`
- **Language:** TypeScript (`~6.0.3`)

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS recommended)
- [Expo Go](https://expo.dev/go) on iOS or Android (for mobile testing)

### Installation

```bash
git clone <your-repo-url>
cd Blinzo
npm install
```

### Running the App

```bash
# Start Metro bundler for Expo Go
npx expo start --go --clear

# Or launch directly on a platform
npm run android
npm run ios
npm run web
```

### Type Checking

```bash
npx tsc --noEmit
```

---

## 📁 Project Structure

```text
src/
├── app/            # Expo Router screens & dynamic /game/[id] route
├── components/     # Shared UI (GameHUD, GameOverlayModal, GameCard, GameArtwork, etc.)
├── context/        # BlinzoContext (global state, coins, high scores, challenges)
├── games/          # 36 self-contained mini-games + registry.ts
├── hooks/          # App state pause & scroll position hooks
├── screens/        # Home, Games, Challenges, Rewards, Settings screens
├── services/       # AudioService, RewardEngine, StorageService
├── theme/          # Colors, gradients, spacing, typography, shadows
└── types/          # Shared TypeScript interfaces
```

---

## 📄 License

See [LICENSE](LICENSE) for details.
