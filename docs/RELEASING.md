# Выпуск React Native SDK

1. Обновите версию в `package.json`, `package-lock.json`, документации и `CHANGELOG.md`. В заголовке выпуска используйте формат `# X.Y.Z — ГГГГ-ММ-ДД`.
2. При изменении зависимостей обновите версии в `PushPlatform.podspec` и `android/build.gradle`. Загрузите теги в соседних репозиториях Android и iOS. Выполните `node scripts/pin-native.mjs` и добавьте обновленный `release/native-lock.json` в коммит. Скрипт читает теги версий независимо от текущей ветки.
3. Отправьте изменения в `main`. CI собирает один архив с опубликованными Maven-артефактами и исходниками iOS. Он проверяет контрольные суммы, пример из README, установку Android SDK через Gradle, обновление iOS с 2.0.5, повторную установку и сборки с обычной и статической компоновкой. Оба pod текущей версии должны разрешаться из `native/ios`.
4. После успешных проверок CI создает тег и GitHub Release с архивом, SHA256SUMS и идентификатором коммита. Существующие релизы остаются без изменений. Для нового архива поднимите версию.
5. Для публикации в npm откройте Actions → Publish React Native SDK to npm → Run workflow. Выберите тег версии в разделе Tags и канал `latest` или `next`. Запуск с ветки пропускает публикацию. Нужен настроенный npm Trusted Publisher для `release.yml` и окружения `npm-release`. Workflow сверяет архив с коммитом и контрольной суммой из GitHub Release.

Для ручной публикации с компьютера скачайте архив и SHA256SUMS из одного GitHub Release. Проверьте их командой `shasum -a 256 -c SHA256SUMS` и выполните `npm publish ./pushplatform-react-native-X.Y.Z.tgz --access public --ignore-scripts`, указав номер версии. Используйте один способ публикации.
