# Dependencies between repositories

`@pushplatform/react-native` exposes the TypeScript API and bridges to the native SDKs pinned in `release/native-lock.json`:

- iOS: Both pods are bundled under `native/ios`. Expo sets their paths automatically. Bare React Native requires both paths in the app target. The separate Notification Service Extension target uses `PushPlatformExtension`; see [installation](docs/INSTALLATION.md).
- Android: `ru.pushplatform:sdk-android`. The AAR and Maven metadata are shipped under `native/android/maven`. Maven Local is not required.
- Both native SDKs call `pushpilot-server` for installation, token, and user registration with an application id. A secret key is not required.

The release uses public SDK tags and public Maven artifacts. See [installation](docs/INSTALLATION.md).
