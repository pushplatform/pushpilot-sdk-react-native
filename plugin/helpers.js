const APPLICATION_ID_META_DATA = 'com.pushplatform.application_id';
const ANDROID_MAVEN_MARKER = '// PushPlatform bundled native SDK Maven repository';
const POD_MARKER = '# PushPlatform native iOS SDK';

function validateOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('PushPlatform Expo plugin options must be an object.');
  }

  if (options.applicationId !== undefined &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(options.applicationId)) {
    throw new TypeError('applicationId must be a valid PushPilot application UUID.');
  }

  if (options.ios !== undefined && (!options.ios || typeof options.ios !== 'object' || Array.isArray(options.ios))) {
    throw new TypeError('ios plugin options must be an object.');
  }
  if (options.android !== undefined && (!options.android || typeof options.android !== 'object' || Array.isArray(options.android))) {
    throw new TypeError('android plugin options must be an object.');
  }

  const apsEnvironment = options.ios && options.ios.apsEnvironment;
  if (apsEnvironment !== undefined && !['development', 'production'].includes(apsEnvironment)) {
    throw new TypeError('ios.apsEnvironment must be "development" or "production".');
  }

  if (options.ios && (options.ios.sdkGitUrl !== undefined || options.ios.sdkGitBranch !== undefined)) {
    throw new TypeError('ios.sdkGitUrl/sdkGitBranch are no longer used. Remove them: the native SDK is bundled in the npm package.');
  }

  const googleServicesVersion = options.android && options.android.googleServicesPluginVersion;
  if (googleServicesVersion !== undefined && !/^\d+\.\d+\.\d+$/.test(googleServicesVersion)) {
    throw new TypeError('android.googleServicesPluginVersion must be a semantic version such as "4.4.2".');
  }

  return options;
}

function ensureAndroidPermission(manifest) {
  const root = manifest.manifest || manifest;
  root['uses-permission'] = root['uses-permission'] || [];
  const found = root['uses-permission'].some((permission) =>
    permission.$ && permission.$['android:name'] === 'android.permission.POST_NOTIFICATIONS'
  );
  if (!found) {
    root['uses-permission'].push({ $: { 'android:name': 'android.permission.POST_NOTIFICATIONS' } });
  }
  return manifest;
}

function ensureAndroidApplicationId(manifest, applicationId) {
  if (!applicationId) return manifest;
  const root = manifest.manifest || manifest;
  root.application = root.application || [{ $: {} }];
  root.application[0].$ = root.application[0].$ || {};
  root.application[0]['meta-data'] = root.application[0]['meta-data'] || [];
  const metadata = root.application[0]['meta-data'];
  const existing = metadata.find((item) => item.$ && item.$['android:name'] === APPLICATION_ID_META_DATA);
  if (existing) {
    existing.$['android:value'] = existing.$['android:value'] || applicationId;
  } else {
    metadata.push({ $: { 'android:name': APPLICATION_ID_META_DATA, 'android:value': applicationId } });
  }
  return manifest;
}

function ensureIosApplicationId(infoPlist, applicationId) {
  if (applicationId && !infoPlist.PushPlatformApplicationID) {
    infoPlist.PushPlatformApplicationID = applicationId;
  }
  return infoPlist;
}

function ensureApsEntitlement(entitlements, apsEnvironment) {
  if (!entitlements['aps-environment']) {
    entitlements['aps-environment'] = apsEnvironment || 'development';
  }
  return entitlements;
}

function ensureRemoteNotificationMode(infoPlist, enabled = true) {
  if (!enabled) return infoPlist;
  const modes = Array.isArray(infoPlist.UIBackgroundModes) ? infoPlist.UIBackgroundModes : [];
  if (!modes.includes('remote-notification')) {
    infoPlist.UIBackgroundModes = [...modes, 'remote-notification'];
  }
  return infoPlist;
}

function addGoogleServicesPlugin(projectGradle, version = '4.4.2') {
  if (projectGradle.includes('com.google.gms:google-services') ||
      projectGradle.includes('com.google.gms.google-services')) return projectGradle;

  const pluginsBlock = /plugins\s*\{/.exec(projectGradle);
  if (pluginsBlock) {
    const openingBrace = pluginsBlock.index + pluginsBlock[0].lastIndexOf('{');
    return `${projectGradle.slice(0, openingBrace + 1)}\n    id("com.google.gms.google-services") version "${version}" apply false${projectGradle.slice(openingBrace + 1)}`;
  }

  const buildscript = /buildscript\s*\{/.exec(projectGradle);
  if (buildscript) {
    const openingBrace = buildscript.index + buildscript[0].lastIndexOf('{');
    return `${projectGradle.slice(0, openingBrace + 1)}\n    repositories { google(); mavenCentral() }\n    dependencies { classpath("com.google.gms:google-services:${version}") }${projectGradle.slice(openingBrace + 1)}`;
  }

  return `buildscript {\n    repositories { google(); mavenCentral() }\n    dependencies { classpath("com.google.gms:google-services:${version}") }\n}\n${projectGradle}`;
}

function applyGoogleServicesPlugin(appGradle) {
  if (appGradle.includes('com.google.gms.google-services')) return appGradle;
  const pluginsBlock = /plugins\s*\{/.exec(appGradle);
  if (pluginsBlock) {
    const openingBrace = pluginsBlock.index + pluginsBlock[0].lastIndexOf('{');
    return `${appGradle.slice(0, openingBrace + 1)}\n    id("com.google.gms.google-services")${appGradle.slice(openingBrace + 1)}`;
  }
  return `${appGradle.trimEnd()}\n\napply plugin: "com.google.gms.google-services"\n`;
}

function ensureAndroidMavenRepository(projectGradle, relativePath) {
  // Upgrade our own old generated entry; preserve user-managed Maven Local.
  projectGradle = projectGradle.replace(/\s*\/\/ PushPlatform native SDK local Maven repository\s*\n\s*mavenLocal\(\)/g, '');
  const escapedPath = relativePath.replace(/\\/g, '/').replace(/'/g, "\\'").replace(/\r|\n/g, '');
  const repository = `${ANDROID_MAVEN_MARKER}\n        maven {\n            url = uri(new File(rootDir, '${escapedPath}'))\n            content { includeModule('ru.pushplatform', 'sdk-android') }\n        }`;
  if (projectGradle.includes(ANDROID_MAVEN_MARKER)) {
    // Replace only our generated block when upgrading the native Maven coordinate.
    // Leave user-managed repositories and their content filters untouched.
    return projectGradle.replace(
      /\/\/ PushPlatform bundled native SDK Maven repository[ \t]*\n[ \t]*maven[ \t]*\{[ \t]*\n[ \t]*url[^\n]*\n[ \t]*content[ \t]*\{[^\n]*\}[ \t]*\n[ \t]*\}/,
      repository,
    );
  }
  const allProjects = /allprojects\s*\{/;
  const match = allProjects.exec(projectGradle);
  if (match) {
    const openingBrace = match.index + match[0].lastIndexOf('{');
    const repositories = /repositories\s*\{/g;
    repositories.lastIndex = openingBrace + 1;
    const repositoryMatch = repositories.exec(projectGradle);
    if (repositoryMatch) {
      const repoOpeningBrace = repositoryMatch.index + repositoryMatch[0].lastIndexOf('{');
      return `${projectGradle.slice(0, repoOpeningBrace + 1)}\n        ${repository}${projectGradle.slice(repoOpeningBrace + 1)}`;
    }
    return `${projectGradle.slice(0, openingBrace + 1)}\n    repositories {\n        ${repository}\n    }${projectGradle.slice(openingBrace + 1)}`;
  }
  return `${projectGradle.trimEnd()}\n\nallprojects {\n    repositories {\n        ${repository}\n    }\n}\n`;
}

function addIosPodDependency(podfile) {
  const resolvedPath = "File.join(File.dirname(`node --print \"require.resolve('@pushplatform/react-native/package.json')\"`.strip), 'native/ios')";
  // CocoaPods compares source strings across targets, including the notification extension.
  const relativePath = "'../node_modules/@pushplatform/react-native/native/ios'";
  const nativeIosPath = `(File.directory?(File.expand_path(${relativePath}, __dir__)) ? ${relativePath} : ${resolvedPath})`;
  const extensionDependency = `pod 'PushPlatformExtension', :path => ${nativeIosPath}`;
  const sdkDependency = `pod 'PushPlatformSDK', :path => ${nativeIosPath}`;
  const targets = [...podfile.matchAll(/^([ \t]*)target\s+['"][^'"]+['"]\s+do\b[^\n]*/gm)];
  // Prefer the application target when an NSE is declared before it.
  const target = targets.find((item, index) => {
    const body = podfile.slice(item.index, targets[index + 1]?.index);
    return /^[ \t]*(?:use_expo_modules!|use_react_native!|(?:config\s*=\s*)?use_native_modules!)/m.test(body);
  }) || targets.find(item => !/Extension|NotificationService/i.test(item[0])) || targets[0];
  if (!target) {
    throw new Error('PushPilot could not find an iOS target block in the generated Podfile. Keep an application target in the Podfile and run prebuild again.');
  }
  const start = target.index + target[0].length;
  const rest = podfile.slice(start);
  const boundary = rest.search(new RegExp('^' + target[1] + 'end\\b|^[ \\t]*target\\s+', 'm'));
  const end = boundary < 0 ? podfile.length : start + boundary;
  const indent = target[1] + '  ';
  const newline = podfile.includes('\r\n') ? '\r\n' : '\n';
  const lines = podfile.slice(start, end).split(/\r?\n/);
  const kept = [];
  let generated = false;
  for (const line of lines) {
    if (line.trim() === POD_MARKER) {
      generated = true;
      continue;
    }
    const match = line.match(/^[ \t]*pod\s+(['"])PushPlatform(?:SDK|Extension)\1(.*)$/);
    if (match) {
      // Do not silently overwrite custom Git sources, build options or multi-line Ruby.
      const options = match[2].trim();
      const versionOnly = /^(?:,\s*['"][^'"]+['"]\s*)*(?:#.*)?$/.test(options);
      if (options.endsWith(',') || (!generated && !versionOnly && !options.includes(resolvedPath) && !options.includes('@pushplatform/react-native/native/ios'))) {
        throw new Error('PushPilot found a custom native pod. Remove the manual PushPlatformSDK and PushPlatformExtension entries in the app target before running Expo prebuild.');
      }
      continue;
    }
    generated = false;
    kept.push(line);
  }
  const block = [POD_MARKER, extensionDependency, sdkDependency].map(line => newline + indent + line).join('');
  return podfile.slice(0, start) + block + kept.join(newline) + podfile.slice(end);
}

function matchingBrace(contents, openingIndex) {
  let depth = 0;
  for (let index = openingIndex; index < contents.length; index += 1) {
    if (contents[index] === '{') depth += 1;
    if (contents[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function addForwardingToMethod(contents, methodNeedle, call, methodDeclaration) {
  const methodIndex = contents.indexOf(methodNeedle);
  if (methodIndex >= 0) {
    if (contents.slice(methodIndex).includes(call)) return contents;
    const openingBrace = contents.indexOf('{', methodIndex);
    const closingBrace = matchingBrace(contents, openingBrace);
    if (openingBrace < 0 || closingBrace < 0) {
      throw new Error(`PushPilot found ${methodNeedle} in AppDelegate.swift but could not safely update its method body.`);
    }
    return `${contents.slice(0, openingBrace + 1)}\n        ${call}${contents.slice(openingBrace + 1)}`;
  }

  const classIndex = contents.indexOf('class AppDelegate');
  const classOpeningBrace = contents.indexOf('{', classIndex);
  const classClosingBrace = matchingBrace(contents, classOpeningBrace);
  if (classIndex < 0 || classOpeningBrace < 0 || classClosingBrace < 0) {
    throw new Error('PushPilot could not find the AppDelegate class in AppDelegate.swift. Add APNs forwarding methods manually or use the standard Expo Swift AppDelegate.');
  }
  return `${contents.slice(0, classClosingBrace)}\n    ${methodDeclaration}\n${contents.slice(classClosingBrace)}`;
}

function configureAppDelegate(contents) {
  if (!contents.includes('import PushPlatformSDK')) {
    const lines = contents.split('\n');
    let lastImport = -1;
    lines.forEach((line, index) => {
      if (/^\s*import\s+/.test(line)) lastImport = index;
    });
    lines.splice(lastImport + 1, 0, 'import PushPlatformSDK');
    lines.splice(lastImport + 2, 0, 'import UserNotifications');
    contents = lines.join('\n');
  }

  contents = addForwardingToMethod(
    contents,
    'didRegisterForRemoteNotificationsWithDeviceToken',
    'PushPlatform.shared.didRegisterAPNsToken(deviceToken)',
    'public override func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {\n        PushPlatform.shared.didRegisterAPNsToken(deviceToken)\n    }'
  );
  contents = addForwardingToMethod(
    contents,
    'didFinishLaunchingWithOptions',
    'UNUserNotificationCenter.current().delegate = self',
    'public override func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {\n        UNUserNotificationCenter.current().delegate = self\n        return true\n    }'
  );
  contents = contents.replace(
    /class AppDelegate\s*:\s*([^\{\n]+)/,
    (match, inheritance) => inheritance.includes('UNUserNotificationCenterDelegate')
      ? match
      : `class AppDelegate: ${inheritance.trim()}, UNUserNotificationCenterDelegate`
  );
  contents = addForwardingToMethod(
    contents,
    'userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification',
    'PushPlatform.shared.handleForegroundNotification(notification, completionHandler: completionHandler)',
    'public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {\n        PushPlatform.shared.handleForegroundNotification(notification, completionHandler: completionHandler)\n    }'
  );
  contents = addForwardingToMethod(
    contents,
    'userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse',
    'PushPlatform.shared.handleNotificationResponse(response, completionHandler: completionHandler)',
    'public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {\n        PushPlatform.shared.handleNotificationResponse(response, completionHandler: completionHandler)\n    }'
  );
  contents = addForwardingToMethod(
    contents,
    'didFailToRegisterForRemoteNotificationsWithError',
    'PushPlatform.shared.didFailToRegisterAPNs(error)',
    'public override func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {\n        PushPlatform.shared.didFailToRegisterAPNs(error)\n    }'
  );
  return contents;
}

module.exports = {
  APPLICATION_ID_META_DATA,
  addGoogleServicesPlugin,
  addIosPodDependency,
  applyGoogleServicesPlugin,
  configureAppDelegate,
  ensureAndroidApplicationId,
  ensureAndroidMavenRepository,
  ensureAndroidPermission,
  ensureApsEntitlement,
  ensureIosApplicationId,
  ensureRemoteNotificationMode,
  validateOptions,
};
