# Blinzo — Future Google AdMob Integration Guide

Blinzo is architected so that advertising logic is **completely decoupled** from core gameplay and local persistence. Currently, `src/services/ads/adService.ts` exports `NoOpAdService`, which performs zero network calls and never interrupts offline gameplay.

## Prerequisites (Native Development Build Required)

`react-native-google-mobile-ads` contains native Android/iOS code and **does not run inside Expo Go**. When you are ready to enable live ads:

1. **Install the SDK-compatible package**:
   ```powershell
   npx expo install react-native-google-mobile-ads
   ```
2. **Configure `app.json`** with your AdMob Android App ID (`com.blinzo.raj`):
   ```json
   {
     "expo": {
       "plugins": [
         [
           "react-native-google-mobile-ads",
           {
             "androidAppId": "ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy"
           }
         ]
       ]
     }
   }
   ```
3. **Create a Native Development or Production Build**:
   - Cloud build via EAS (no local Android Studio required):
     ```powershell
     npx eas-cli@latest build --platform android --profile development
     ```
   - Or local native build (requires Android Studio + JDK):
     ```powershell
     npx expo run:android
     ```

## Swapping `NoOpAdService`

1. Implement `GoogleMobileAdsService implements AdService` in `src/services/ads/googleMobileAdsService.ts`.
2. Export it as `adService` in `src/services/ads/adService.ts`.
3. Keep these strict Blinzo rules:
   - Never interrupt active gameplay loops (only show interstitials on natural transitions, e.g., after Game Over).
   - Rewarded ads must remain strictly optional (bonus coins) and never block level progression.
   - Wrap all ad calls in `try/catch` so offline play continues seamlessly.
