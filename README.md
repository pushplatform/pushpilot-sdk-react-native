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

## Ключи и сертификаты

В кабинете PushPilot выберите приложение и откройте «Интеграция» → «Push-провайдеры». Настройте только нужные каналы. Если в команде уже есть действующие ключи, используйте их с разрешения владельца.

> Закрытые ключи, пароли и сервисные токены храните в защищенном месте. Не добавляйте их в приложение, примеры кода или Git.

### Apple · APNs

#### Регистрация приложения

1. Войдите с Apple Account и [вступите в Apple Developer Program](https://developer.apple.com/programs/enroll/) как физическое лицо или организация. Если компания уже участвует в программе, попросите приглашение в ее команду. Для выпуска ключа или сертификата нужна роль Account Holder или Admin.
2. В Certificates, Identifiers & Profiles откройте Identifiers. Выберите существующий или [зарегистрируйте новый App ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) с точным Bundle ID из Xcode. Включите Push Notifications для App ID и в Xcode → Signing & Capabilities у приложения.
3. Выберите один способ авторизации. Для нового подключения рекомендуем ключ `.p8`. Если уже используете сертификат APNs, подойдет `.p12`.

#### Ключ .p8

1. В Apple Developer откройте Keys → «+». Задайте имя, включите Apple Push Notification service и нажмите Configure. Выберите окружение, соответствующее подписи сборки. Для ключа Topic Specific укажите нужные темы приложения.
2. [Зарегистрируйте ключ](https://developer.apple.com/help/account/keys/create-a-private-key) и нажмите Download. Сохраните файл `.p8` в защищенном месте. Повторно скачать его нельзя.
3. Скопируйте Key ID из карточки ключа и [Team ID](https://developer.apple.com/help/glossary/team-id/) из Membership details. В PushPilot выберите APNs → «Ключ .p8», укажите Bundle ID, Team ID и Key ID, загрузите файл и сохраните настройки.

#### Сертификат .p12

1. На Mac откройте «Связку ключей». Через Ассистент сертификации [создайте запрос CSR](https://developer.apple.com/help/account/certificates/create-a-certificate-signing-request/) и сохраните его на диск.
2. В Apple Developer откройте Certificates → «+», выберите Apple Push Notification service SSL для нужного App ID и загрузите CSR. [Скачайте сертификат](https://developer.apple.com/help/account/capabilities/communicate-with-apns-using-a-tls-certificate) и откройте файл `.cer` на том же Mac.
3. В разделе «Мои сертификаты» выберите сертификат APNs вместе с его закрытым ключом. Экспортируйте их в `.p12` и задайте пароль. Если ключа под сертификатом нет, откройте связку ключей, в которой создавали CSR.
4. В PushPilot выберите APNs → «Сертификат .p12», укажите Bundle ID, загрузите файл и введите пароль экспорта. Обновите сертификат до истечения срока действия.

### Google · FCM

1. Войдите в [Firebase Console](https://console.firebase.google.com/) с аккаунтом Google. Создайте проект или откройте существующий. Выберите Android и [зарегистрируйте приложение](https://firebase.google.com/docs/android/setup) с точным `applicationId` из Gradle.
2. Скачайте `google-services.json` и положите его в модуль приложения рядом с `build.gradle` или `build.gradle.kts`. В нативном проекте это обычно `app/`, во Flutter и React Native — `android/app/`.
3. В Project settings → Cloud Messaging проверьте, что включен Firebase Cloud Messaging API (V1). Если он отключен, откройте управление API в Google Cloud и включите его для этого проекта.
4. В Project settings → Service accounts выберите [Generate new private key](https://firebase.google.com/docs/admin/setup) → Generate key. Загрузите полученный **Service Account JSON** в PushPilot → FCM. Этот файл содержит закрытый ключ и остается на сервере.

> Оба JSON-файла должны относиться к одному проекту Firebase. В приложение попадает только `google-services.json`.

### RuStore Push

**Подпись для RuStore и Huawei.** В каталоге Android-проекта выполните `./gradlew :app:signingReport` и найдите SHA-256 нужной сборки. Если магазин переподписывает приложение, возьмите отпечаток из его консоли. Нужен [сертификат установленной версии](https://developer.android.com/studio/publish/app-signing).

1. [Зарегистрируйтесь в RuStore Консоли](https://www.rustore.ru/help/developers/developer-account/registration-developer) как физическое лицо или от имени компании. Пройдите подтверждение для выбранного типа аккаунта.
2. В [RuStore Консоли](https://console.rustore.ru/) откройте Инструменты → Push-уведомления → Проекты → [Создать проект](https://www.rustore.ru/help/sdk/push-notifications/test-push-notifications). Укажите название, имя пакета и отпечаток SHA-256 сертификата подписи приложения.
3. Сохраните проект и скопируйте [ID проекта и сервисный токен](https://www.rustore.ru/help/sdk/push-notifications/send-push-notifications) в PushPilot → RuStore Push. Для приложения понадобится только ID проекта. Укажите его в `AndroidManifest.xml` в поле `com.pushplatform.rustore.project_id`.

### Huawei Push Kit

1. Создайте HUAWEI ID или войдите с существующим. [Зарегистрируйтесь как разработчик](https://developer.huawei.com/consumer/en/doc/start/registration-and-verification-0000001053628148/) и пройдите проверку личности или организации.
2. В [AppGallery Connect](https://developer.huawei.com/consumer/en/service/josp/agc/index.html) откройте My projects, выберите или создайте проект и добавьте Android-приложение. Укажите имя пакета из Gradle и SHA-256 сертификата подписи.
3. В Project settings → Manage APIs включите Push Kit. В General information найдите App ID и данные OAuth 2.0 для отправки с сервера. В PushPilot → Huawei Push Kit сохраните **App ID**, **Client ID** и **Client Secret**.
4. Скачайте актуальный [agconnect-services.json](https://developer.huawei.com/consumer/en/doc/appgallery-connect-Guides/agc-remoteconfig-obtain-files-0000001332958069/) для Android, по возможности выбрав Do not include key. Поместите файл в модуль приложения и [подключите плагин AppGallery Connect](https://developer.huawei.com/consumer/en/doc/tools-guides/push-integration-0000001070929216/). Не публикуйте файл с секретами в Git.

### Проверка подключения

После подключения SDK разрешите уведомления на своем устройстве. Проверьте активную подписку в «Аудитория» → «Пользователи и устройства» → «Подписки». Отправьте одно уведомление на эту установку и проверьте результат в «Отправках». При сохранении PushPilot проверяет формат данных. Успешная отправка подтверждает доступ к провайдеру.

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

## RuStore Push и Huawei Push Kit

Дополнительные каналы доступны для Android API 23+. Обычная установка с FCM остается прежней.
[Настройка провайдеров и проверка доставки](https://pushpilot.ru/docs/quick-start/react-native/android-channels).

Включите нужные модули в `android/gradle.properties` и пересоберите приложение.
Для этого режима Gradle выберет общее ядро 2.0.6 через зависимости адаптеров.

```properties
pushpilot.rustore=true
pushpilot.huawei=true
```

Подключите GitHub Maven и репозитории выбранных провайдеров там же, где объявлены Google и Maven Central. Для сборок с централизованными репозиториями это `dependencyResolutionManagement.repositories` в settings.gradle. Если приложение использует `allprojects.repositories` в android/build.gradle, добавьте их туда. Для Groovy используйте блоки `maven { url = uri("…") }`.

```kotlin
maven("https://raw.githubusercontent.com/pushplatform/pushpilot-sdk-android/maven/") {
    content { includeGroup("ru.pushplatform") }
}
maven("https://nexus-external.rustore.ru/repository/maven-rustore-exposed/")
maven("https://developer.huawei.com/repo/")
```

- RuStore — в `<application>` добавьте `<meta-data android:name="com.pushplatform.rustore.project_id" android:value="YOUR_PROJECT_ID" />`. Сверьте package name и подпись с проектом RuStore.
- Huawei — включите Push Kit в AppGallery Connect, настройте SHA-256, подключите плагин `com.huawei.agconnect` и добавьте `agconnect-services.json` в модуль приложения.
- Сервисный токен RuStore и Client Secret Huawei задаются в кабинете PushPilot. Не добавляйте их в приложение.
- По умолчанию для одной установки выбирается один канал в порядке FCM, Huawei, RuStore. Меняйте приоритет в настройках приложения. Android-вызовы VoIP используют FCM.
