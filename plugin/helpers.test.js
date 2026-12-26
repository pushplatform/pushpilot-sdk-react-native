const test = require('node:test');
const assert = require('node:assert/strict');
const {
  addIosPodDependency,
  configureAppDelegate,
  ensureAndroidMavenRepository,
  ensureAndroidPermission,
  ensureApsEntitlement,
  validateOptions,
} = require('./helpers');

test('validates the application UUID and rejects invalid options', () => {
  assert.doesNotThrow(() => validateOptions({
    applicationId: '00000000-0000-4000-8000-000000000000',
  }));
  assert.throws(() => validateOptions({ applicationId: 'com.example.app' }), /applicationId/);
  assert.throws(() => validateOptions({ ios: { apsEnvironment: 'sandbox' } }), /apsEnvironment/);
});

test('adds the bundled Maven repository once, even if the app uses Maven Local', () => {
  const gradle = 'allprojects {\n    repositories {\n        google()\n        mavenCentral()\n    }\n}\n';
  const once = ensureAndroidMavenRepository(gradle, '../node_modules/@pushplatform/react-native/native/android/maven');
  const twice = ensureAndroidMavenRepository(once, '../node_modules/@pushplatform/react-native/native/android/maven');
  assert.equal(twice, once);
  assert.doesNotMatch(twice, /mavenLocal/);
  assert.match(twice, /includeModule\('ru.pushplatform', 'sdk-android'\)/);
  assert.match(ensureAndroidMavenRepository(gradle.replace('google()', 'mavenLocal()'), '../native'), /bundled native SDK/);
});

test('migrates previous generated private Git and Maven Local entries', () => {
  const oldGradle = 'allprojects { repositories {\n// PushPlatform native SDK local Maven repository\nmavenLocal()\n} }';
  const updated = ensureAndroidMavenRepository(oldGradle, '../native/android/maven');
  assert.doesNotMatch(updated, /mavenLocal/);
  assert.equal(ensureAndroidMavenRepository(updated, '../native/android/maven'), updated);
  const oldPod = "target 'App' do\n  # PushPlatform native iOS SDK\n  pod 'PushPlatformSDK', :git => 'git@github.com:pushplatform/pushpilot-sdk-ios.git', :branch => 'main'\nend";
  const updatedPod = addIosPodDependency(oldPod);
  assert.doesNotMatch(updatedPod, /:git|:branch/);
  assert.match(updatedPod, /require.resolve/);
  assert.match(updatedPod, /pod 'PushPlatformExtension'/);
  assert.match(updatedPod, /pod 'PushPlatformSDK'/);
  assert.equal(addIosPodDependency(updatedPod), updatedPod);
  assert.throws(() => validateOptions({ ios: { sdkGitBranch: 'main' } }), /no longer used/);
});

test('generates public notification delegate methods for Expo AppDelegate', () => {
  const appDelegate = `import Expo\n\npublic class AppDelegate: ExpoAppDelegate {\n    public override func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {\n        return true\n    }\n}`;
  const configured = configureAppDelegate(appDelegate);

  assert.match(configured, /public class AppDelegate: ExpoAppDelegate, UNUserNotificationCenterDelegate/);
  assert.match(configured, /public override func application\(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken/);
  assert.match(configured, /public override func application\(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError/);
  assert.match(configured, /public func userNotificationCenter\(_ center: UNUserNotificationCenter, willPresent/);
  assert.match(configured, /public func userNotificationCenter\(_ center: UNUserNotificationCenter, didReceive/);
});

test('native config mutations are idempotent and preserve existing values', () => {
  const manifest = { manifest: { 'uses-permission': [] } };
  ensureAndroidPermission(manifest);
  ensureAndroidPermission(manifest);
  assert.equal(manifest.manifest['uses-permission'].length, 1);

  const entitlements = { 'aps-environment': 'production' };
  ensureApsEntitlement(entitlements, 'development');
  assert.equal(entitlements['aps-environment'], 'production');

  const podfile = "target 'App' do\nend\n";
  const once = addIosPodDependency(podfile);
  const twice = addIosPodDependency(once);
  assert.equal(twice, once);
  assert.equal((twice.match(/pod 'PushPlatformSDK'/g) || []).length, 1);
  assert.equal((twice.match(/pod 'PushPlatformExtension'/g) || []).length, 1);
  assert.match(twice, /:path/);
});

test('upgrades the generated Maven coordinate without changing user-managed repositories', () => {
  const gradle = "allprojects {\n    repositories {\n        google()\n        mavenCentral()\n    }\n}\n";
  const generated = ensureAndroidMavenRepository(gradle, '../native/android/maven')
    .replace("includeModule('ru.pushplatform', 'sdk-android')", "includeModule('com.pushplatform', 'sdk-android')");
  const userRepository = "\nmaven { url 'https://example.org/maven'; content { includeModule('com.pushplatform', 'sdk-android') } }\n";
  const upgraded = ensureAndroidMavenRepository(generated + userRepository, '../native/android/maven');
  assert.match(upgraded, /includeModule\('ru.pushplatform', 'sdk-android'\)/);
  assert.ok(upgraded.endsWith(userRepository));
  assert.equal(ensureAndroidMavenRepository(upgraded, '../native/android/maven'), upgraded);
});

test('migrates quoted SDK versions and ignores commented-out pods', () => {
  for (const entry of [
    'pod "PushPlatformSDK", "2.0.3"',
    '# pod \'PushPlatformSDK\'',
    'pod "PushPlatformExtension", "2.0.3"\n  pod \'PushPlatformSDK\', \'2.0.3\'',
  ]) {
    const updated = addIosPodDependency(`target "App" do\n  ${entry}\n  pod "Other"\nend\n`);
    for (const pod of ['PushPlatformExtension', 'PushPlatformSDK']) {
      assert.equal(updated.split("pod '" + pod + "', :path =>").length, 2);
    }
    assert.doesNotMatch(updated, /2\.0\.3/);
    assert.match(updated, /pod "Other"/);
    if (entry.startsWith('#')) assert(updated.includes(entry));
    assert.equal(addIosPodDependency(updated), updated);
  }
});

test('scopes pods to the Expo target and preserves a separate notification extension', () => {
  const extension = "target 'NSE' do\n  pod 'PushPlatformExtension', :path => '../node_modules/@pushplatform/react-native/native/ios'\nend\n";
  const updated = addIosPodDependency(extension + "target 'App' do\n  use_expo_modules!\nend\n");
  assert(updated.startsWith(extension));
  assert.match(updated.slice(extension.length), /pod 'PushPlatformExtension'[\s\S]*pod 'PushPlatformSDK'/);
  assert.equal(addIosPodDependency(updated), updated);
});

test('refuses to rewrite custom Podfile sources silently', () => {
  assert.throws(() => addIosPodDependency("target 'App' do\n  pod 'PushPlatformSDK', :git => 'custom'\nend"), /custom native pod/);
});
