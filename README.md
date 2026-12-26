# PushPilot React Native SDK

PushPilot подключает push-уведомления к приложениям React Native на iOS и Android:
регистрирует установку и токен устройства, запрашивает разрешения и передает
события получения и открытия уведомлений. В пакет входят native SDK и Expo plugin.

## Формы инициализации

Выполните один из вариантов один раз при запуске приложения.
`debugMode: true` включает диагностику; для обычной работы используйте `false`.

```tsx
import PushPilot from '@pushplatform/react-native';

await PushPilot.initialize({
  applicationId: 'YOUR_APPLICATION_UUID',
  debugMode: __DEV__,
});

// Можно передать только UUID
// await PushPilot.initialize('YOUR_APPLICATION_UUID');
```

## Установка

```sh
npm install https://github.com/pushplatform/pushpilot-sdk-react-native/releases/download/v2.0.6/pushplatform-react-native-2.0.6.tgz
```

Для Expo используйте development build или EAS build. Expo Go не содержит
необходимые native модули.

```sh
npx expo install expo-dev-client
```

## Bare React Native

Autolinking подключает мост React Native. Для iOS добавьте две строки внутрь основного `target` в `ios/Podfile` сразу после `config = use_native_modules!`. Замените прежние записи этих pod, если они уже есть.

```ruby
  pod 'PushPlatformExtension', :path => '../node_modules/@pushplatform/react-native/native/ios'
  pod 'PushPlatformSDK', :path => '../node_modules/@pushplatform/react-native/native/ios'
```

Пути указаны относительно каталога `ios`. Если в монорепозитории `node_modules` находится выше, поправьте оба пути. Для Expo эти строки добавляет плагин.

Выполните `pod install` в каталоге `ios`. Для Android подключите [локальный Maven-репозиторий пакета](docs/INSTALLATION.md#bare-react-native).

## Настройка Expo

В `app.json` укажите UUID приложения PushPilot и Firebase config:

```json
{
  "expo": {
    "ios": { "bundleIdentifier": "com.example.app" },
    "android": { "package": "com.example.app" },
    "plugins": [["@pushplatform/react-native", {
      "applicationId": "YOUR_APPLICATION_UUID",
      "ios": { "apsEnvironment": "production" },
      "android": { "googleServicesFile": "./google-services.json" }
    }]]
  }
}
```

`applicationId` — UUID приложения PushPilot, а не bundle ID или Android package
name. `google-services.json` должен соответствовать вашему Android-приложению.
Для iOS настройте Push Notifications capability и provisioning с соответствующим
APNs environment; для production используйте `apsEnvironment: "production"`.

```sh
npx expo prebuild
npx expo run:android
npx expo run:ios
```

Plugin подключает native SDK из установленного npm-пакета, разрешения уведомлений
и callbacks стандартного Swift AppDelegate. Для EAS настройте профиль build и app
credentials. [Установка Expo и bare React Native](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/docs/INSTALLATION.md).

## iOS: подтверждение доставки при закрытом приложении

Для подтверждения received добавьте Notification Service Extension и одну App Group у приложения и extension. Основные нативные зависимости подключает npm-пакет; отдельный target extension настраивается ниже.


1. **File → New → Target → Notification Service Extension**. **Don't Activate**. Deployment Target как у приложения, не ниже iOS 13.
2. Bundle ID extension — bundle ID приложения плюс `.PushPlatformNotificationService`. Для `com.example.app` это `com.example.app.PushPlatformNotificationService`.
3. **App Groups** на обоих target: `group.com.example.app.pushplatform`.
4. Проверьте подключение обоих pod в основном target по инструкции выше.
5. Добавьте target extension и замените `NotificationService.swift` кодом ниже. В extension — `import PushPlatformExtension`, не `import PushPlatformSDK` (иначе `No such module 'PushPlatformSDK'`). Образец: [NotificationService.swift](https://github.com/pushplatform/pushpilot-sdk-ios/blob/main/Sources/PushPlatformNotificationService/NotificationService.swift).

```ruby
target 'PushPlatformNotificationServiceExtension' do
	pod 'PushPlatformExtension', :path => '../node_modules/@pushplatform/react-native/native/ios'
end
```

```swift
import UserNotifications
import PushPlatformExtension

class NotificationService: UNNotificationServiceExtension {
    var contentHandler: ((UNNotificationContent) -> Void)?
    var receivedRequest: UNNotificationRequest!
    var bestAttemptContent: UNMutableNotificationContent?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        self.receivedRequest = request
        self.contentHandler = contentHandler
        bestAttemptContent = request.content.mutableCopy() as? UNMutableNotificationContent
        if let bestAttemptContent {
            PushPlatformExtension.didReceive(receivedRequest, with: bestAttemptContent, withContentHandler: contentHandler)
        } else {
            contentHandler(request.content)
        }
    }

    override func serviceExtensionTimeWillExpire() {
        if let contentHandler, let bestAttemptContent,
           PushPlatformExtension.serviceExtensionTimeWillExpireRequest(receivedRequest, with: bestAttemptContent) {
            contentHandler(bestAttemptContent)
        }
    }
}
```

Extension не меняет баннер. При инициализации SDK сохраняет идентификаторы приложения и подписки в App Group.

## Минимальный пример

Вызывайте `initializePushPilot()` один раз при запуске приложения. Запрос
разрешения привяжите к кнопке интерфейса:

```tsx
import PushPilot from '@pushplatform/react-native';

export async function initializePushPilot() {
  // Подпишитесь до инициализации, чтобы обработать ранние события.
  const registration = PushPilot.onRegistrationUpdated((update) => {
    if (!update.success) console.warn('Ошибка регистрации', update.error.code);
  });

  const opened = PushPilot.onNotificationOpened(context => {
    // Откройте нужный экран через навигацию вашего приложения.
    console.info('Открыто уведомление', context.notification.notificationId ?? context.notification.id);
  });

  try {
    await PushPilot.initialize({
      applicationId: 'YOUR_APPLICATION_UUID',
      debugMode: __DEV__,
    });
  } catch (error) {
    registration.remove();
    opened.remove();
    throw error;
  }

  return () => {
    registration.remove();
    opened.remove();
  };
}

// Используйте в onPress вашей кнопки; обработайте ошибку в интерфейсе приложения.
export function requestPushPermission() {
  return PushPilot.requestPermissions();
}
```

`applicationId` — UUID приложения. `apiKey` не отправляется. Приватные APNs/FCM/VAPID credentials остаются на сервере.

`initialize` возвращает Promise — дождитесь `await`, иначе `onNotificationOpened` / `onNotificationReceived` / `onNotificationWillDisplay` бросят `SDK not initialized`. `getInstallationId()` возвращает ID установки. `getDeviceToken()` возвращает последний APNs или FCM токен. При успешной регистрации `onRegistrationUpdated` содержит `token`. `onNotificationReceived` — доставка, `onNotificationOpened` — клик, `onNotificationWillDisplay` — показ в foreground. `preventDefault()` до возврата обработчика скрывает баннер, звук и бейдж. Удаляйте listeners, когда они больше не нужны.

## Поддержка и ограничения

- React Native 0.77+ с New Architecture, React 18+, iOS 13+, Android API 26+,
  CocoaPods и Node.js 18+. Для Expo используйте SDK 54 / React Native 0.81.4.
- Для Android нужен Firebase config приложения, для iOS — signing и APNs
  credentials. APNs private key и серверные ключи провайдеров хранятся на сервере.
- Любая credential внутри мобильного приложения доступна при анализе приложения.
  Ключ серверной отправки храните на сервере. Не встраивайте платформенные административные credentials или секреты APNs/FCM.
- Запрос разрешения и регистрация токена не подтверждают доставку уведомления.
  Показ и background/silent поведение зависят от ОС, payload, Doze и ограничений
  производителя устройства. JavaScript callback не является гарантией доставки.
- В существующем Objective-C AppDelegate требуется ручная передача APNs callbacks.
  VoIP/PushKit/CallKit требует отдельной native интеграции; Expo plugin ее не настраивает.
- Development APNs и production APNs требуют соответствующего
  окружения приложения и сервера.

## Совместимость

Default import можно назвать `PushPilot`, как в примере. Именованный экспорт
`PushPlatform` и native имена `PushPlatformSDK` сохраняются в API интеграции.
RN SDK использует native Device Registry; опция `browserAuth` Web SDK здесь
не применяется.

При обновлении прежней Expo-конфигурации удалите `ios.sdkGitUrl` и `ios.sdkGitBranch`
и запустите prebuild. Plugin использует native SDK из npm-пакета.
[Миграция установки](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/docs/INSTALLATION.md#обновление-предыдущей-expo-интеграции).

## Документация

- [Установка Expo и bare React Native](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/docs/INSTALLATION.md).
- [API](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/docs/API.md).
- [Устранение проблем](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/docs/TROUBLESHOOTING.md).
- [Совместимость платформ](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/COMPATIBILITY.md).
- [Пример Expo-приложения](https://github.com/pushplatform/pushpilot-sdk-react-native/tree/main/example/expo-app).

Лицензия: [MIT](https://github.com/pushplatform/pushpilot-sdk-react-native/blob/main/LICENSE).

### Текущая поставка · 2.0.6

Установите архив из раздела «Установка». В bare React Native укажите оба пути в `Podfile`, затем выполните в `ios` команду `pod update PushPlatform PushPlatformSDK PushPlatformExtension`. Сохраните `Podfile.lock`. Если CocoaPods управляется Bundler, добавьте `bundle exec` перед командой. Для Expo повторите prebuild и нативную сборку.

`initialize` принимает UUID приложения или options с `applicationId` и `debugMode`; секретный ключ не требуется. Для Notification Service Extension используйте отдельный target из инструкции выше.


Открытие уведомления нативный SDK сообщает сам: при клике, в том числе при холодном старте, он отправляет `PUT /notifications/{id}`; до `initialize` открытие ждет в очереди. В `onNotificationOpened` и `onNotificationWillDisplay` у уведомления есть необязательный `notificationId` — id из ответа `POST /notifications`. Экспорты пакета не изменились: только `PushPlatform`, `SDKError`, `ErrorCode` и типы.

### Unified applications

One PushPilot application contains iOS, Android and Web providers. Use the same application ID in SDKs. Device registration does not require a secret key. Keep the permanent application key in server code for sending notifications; rotate or revoke it in the console.
Omit `environment` during initialization. iOS derives APNs transport from the simulator/build entitlement; Android uses the unified registration scope. The optional legacy argument remains compatible.
Native SDKs report actual model, OS/SDK/app version, language, time zone, permission and physical/simulator/emulator kind (unknown where unavailable). Test subscription is an independent console marker. Metadata refreshes on foreground and permission changes.

Подробности перехода 2.0 и нативных звонков: [MIGRATION_2.md](docs/MIGRATION_2.md).

## Диагностика

Откройте «Разработка → Диагностика → SDK» в кабинете PushPilot. Отчет включает ID приложения, платформу, код ошибки и версии SDK, приложения и ОС при наличии. В отчет не включаются токены, содержимое уведомлений, текст исключения и ID устройства. Одинаковый код отправляется не чаще раза в 15 минут в рамках одного процесса. Повторы при сбое сети хранятся в памяти.

```ts
const subscription = PushPlatform.onRegistrationUpdated(update => {
  if (!update.success) console.warn(update.error.code);
});
// При завершении работы с обработчиком
subscription.remove();
```
