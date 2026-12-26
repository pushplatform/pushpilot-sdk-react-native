import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lockedIos = JSON.parse(fs.readFileSync(path.join(root, 'release/native-lock.json'))).ios;
const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index < 0 ? null : args[index + 1]; };
const archiveOption = option('--archive');
assert(!option('--fixture'), 'Autolinking is checked on the current test app, not a pinned application stack');
const linkage = option('--linkage') || 'default';
assert(['default', 'static'].includes(linkage), 'Unsupported framework linkage');
const upgradeFrom = option('--upgrade-from');
const resumeAfterBaseline = args.includes('--resume-after-baseline');
assert(!upgradeFrom || /^\d+\.\d+\.\d+$/.test(upgradeFrom), 'Invalid baseline release');
let candidateArchive = archiveOption && path.resolve(archiveOption);
const index = args.indexOf('--consumer');
const supplied = index >= 0 ? fs.realpathSync(args[index + 1]) : null;
assert(!resumeAfterBaseline || supplied && upgradeFrom, 'Resume requires the controlled baseline consumer and version');
if (supplied) {
  assert(supplied.startsWith(fs.realpathSync(os.tmpdir()) + path.sep), 'Existing probe must be inside the temporary directory');
  assert(path.basename(supplied).startsWith('pushpilot-rn-cocoapods-regression-'), 'Only a controlled regression probe can be reused');
}
const buildOnly = args.includes('--build-only');
assert(!buildOnly || supplied, '--build-only requires the prepared --consumer directory');
const consumer = supplied || fs.mkdtempSync(path.join(os.tmpdir(), 'pushpilot-rn-cocoapods-regression-'));
console.log(`Isolated iOS autolinking consumer: ${consumer}`);
const run = (program, params, cwd, env = process.env) => {
  console.log(`[${new Date().toISOString()}] ${program} ${params.join(' ')}`);
  execFileSync(program, params, { cwd, env, stdio: 'inherit' });
};
const ios = path.join(consumer, 'ios');
function buildApp() {
  const arch = os.arch() === 'x64' ? 'x86_64' : os.arch();
  assert(['x86_64', 'arm64'].includes(arch), 'Expected a macOS simulator host');
  const env = { ...process.env };
  if (linkage === 'static') env.USE_FRAMEWORKS = 'static';
  else delete env.USE_FRAMEWORKS;
  run('xcodebuild', [
    '-workspace', 'PushPlatformTestApp.xcworkspace', '-scheme', 'PushPlatformTestApp',
    '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator',
    '-derivedDataPath', path.join(consumer, 'DerivedData'), '-jobs', '2', '-quiet',
    `ARCHS=${arch}`, 'ONLY_ACTIVE_ARCH=YES', 'COMPILER_INDEX_STORE_ENABLE=NO', 'CODE_SIGNING_ALLOWED=NO', 'build',
  ], ios, env);
  console.log(`iOS app built successfully (linkage=${linkage}, simulator=${arch})`);
}
if (buildOnly) {
  buildApp();
  // Free the first app's Xcode outputs before installing the static app on the same runner.
  if (process.env.GITHUB_ACTIONS === 'true') {
    fs.rmSync(path.join(consumer, 'DerivedData'), { recursive: true, force: true });
  }
  process.exit(0);
}
const sourcePackage = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
if (!supplied) {
  const template = path.join(root, 'TestApp/PushPlatformTestApp');
  fs.cpSync(path.join(template, 'ios'), path.join(consumer, 'ios'), {
    recursive: true,
    filter: file => !['Pods', 'build', 'Podfile.lock', 'xcuserdata', '.xcode.env.local'].includes(path.basename(file)) && !file.endsWith('.xcworkspace'),
  });
  const templatePackage = JSON.parse(fs.readFileSync(path.join(template, 'package.json')));
  if (!candidateArchive) {
    const pack = JSON.parse(execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', consumer], { cwd: root, encoding: 'utf8' }))[0];
    candidateArchive = path.join(consumer, pack.filename);
  }
  const archive = candidateArchive;
  const packageJson = {
    name: templatePackage.name, private: true, version: '0.0.1',
    dependencies: { ...templatePackage.dependencies, '@pushplatform/react-native': upgradeFrom || `file:${archive}` },
    devDependencies: Object.fromEntries(Object.entries(templatePackage.devDependencies).filter(([name]) => name.startsWith('@react-native-community/cli'))),
  };
  fs.writeFileSync(path.join(consumer, 'package.json'), JSON.stringify(packageJson, null, 2));
  run('npm', ['install', '--no-audit', '--no-fund'], consumer);
}
const installed = path.join(consumer, 'node_modules/@pushplatform/react-native');
const podfilePath = path.join(ios, 'Podfile');
const podfile = fs.readFileSync(podfilePath, 'utf8');
const withoutNativePods = podfile.replace(/^  pod 'PushPlatform(?:SDK|Extension)', .*\n/gm, '');
assert(podfile.includes('use_native_modules!'), 'Probe must use actual RN autolinking');
if (!resumeAfterBaseline) assert(!fs.existsSync(path.join(ios, 'Podfile.lock')), 'Probe must start without an existing lockfile');
else {
  const baseline = fs.readFileSync(path.join(consumer, 'baseline-Podfile.lock'), 'utf8');
  assert(baseline.includes(`PushPlatform (${upgradeFrom})`), 'Wrong migration baseline');
  assert.equal(fs.readFileSync(path.join(ios, 'Podfile.lock'), 'utf8'), baseline, 'Baseline lockfile changed before migration');
}
const podEnv = { ...process.env,
  ...(args.includes('--use-pod-cache') ? {} : { CP_HOME_DIR: path.join(consumer, '.cocoapods'), CP_CACHE_DIR: path.join(consumer, '.pod-cache') }),
  COCOAPODS_DISABLE_STATS: 'true', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
};
if (linkage === 'static') podEnv.USE_FRAMEWORKS = 'static';
else delete podEnv.USE_FRAMEWORKS;
const installPods = (updating = false) => {
  if (!updating) {
    run('pod', ['install', '--no-repo-update'], ios, podEnv);
    return;
  }
  // Unlock only this package's native dependencies during an existing-app upgrade.
  // Keep unrelated locked dependency versions unchanged.
  const lockText = fs.existsSync(path.join(ios, 'Podfile.lock'))
    ? fs.readFileSync(path.join(ios, 'Podfile.lock'), 'utf8')
    : '';
  const names = ['PushPlatform', 'PushPlatformSDK'].filter((name) => lockText.includes(`${name} (`));
  if (lockText.includes('PushPlatformExtension (')) names.push('PushPlatformExtension');
  if (names.length) run('pod', ['update', ...names, '--no-repo-update'], ios, podEnv);
  run('pod', ['install', '--no-repo-update'], ios, podEnv);
};
if (upgradeFrom && !resumeAfterBaseline) {
  // Earlier versions used Trunk. Apply the documented Podfile migration only after the baseline.
  fs.writeFileSync(podfilePath, withoutNativePods);
  try {
    installPods();
  } finally {
    fs.writeFileSync(podfilePath, podfile);
  }
  const baseline = fs.readFileSync(path.join(ios, 'Podfile.lock'), 'utf8');
  assert(baseline.includes(`PushPlatform (${upgradeFrom})`), 'Baseline package was not installed');
  fs.copyFileSync(path.join(ios, 'Podfile.lock'), path.join(consumer, 'baseline-Podfile.lock'));
  run('npm', ['install', '--no-audit', '--no-fund', candidateArchive], consumer);
}
assert.equal(JSON.parse(fs.readFileSync(path.join(installed, 'package.json'))).version, sourcePackage.version);
assert(!fs.readFileSync(path.join(installed, 'PushPlatform.podspec'), 'utf8').includes('vendored_frameworks'), 'Installation contract changed to a binary framework');
const installedPackage = JSON.parse(fs.readFileSync(path.join(installed, 'package.json')));
const evaluatedSpec = JSON.parse(execFileSync('pod', ['ipc', 'spec', path.join(installed, 'PushPlatform.podspec')], { encoding: 'utf8' }));
assert.equal(evaluatedSpec.version, installedPackage.version, 'Pod/npm package versions differ');
assert.equal(evaluatedSpec.source.tag, `v${installedPackage.version}`, 'Podspec references the wrong source release tag');
const nativeRequirement = evaluatedSpec.dependencies[lockedIos.pod];
assert.equal(nativeRequirement?.length, 1, 'Expected a single exact native requirement');
assert.equal(nativeRequirement[0].replace(/^=\s*/, ''), lockedIos.version, 'Evaluated native dependency differs from the source lock');

if (args.includes('--expo-pods')) {
  const { addIosPodDependency } = createRequire(import.meta.url)(path.join(installed, 'plugin/helpers.js'));
  fs.writeFileSync(podfilePath, addIosPodDependency(withoutNativePods));
}
installPods(Boolean(upgradeFrom));
if (args.includes('--reinstall')) {
  run('npm', ['uninstall', '--no-audit', '--no-fund', '@pushplatform/react-native'], consumer);
  run('npm', ['install', '--no-audit', '--no-fund', candidateArchive], consumer);
  installPods();
}
const lock = JSON.parse(execFileSync('ruby', ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.load_file(ARGV[0]))', path.join(ios, 'Podfile.lock')], { encoding: 'utf8' }));
const native = lockedIos;
if (upgradeFrom) {
  const baseline = JSON.parse(execFileSync('ruby', ['-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.load_file(ARGV[0]))', path.join(consumer, 'baseline-Podfile.lock')], { encoding: 'utf8' }));
  const unrelated = values => values.map(pod => typeof pod === 'string' ? pod : Object.keys(pod)[0])
    .filter(pod => !pod.startsWith('PushPlatform (') && !pod.startsWith('PushPlatformSDK (') && !pod.startsWith('PushPlatformExtension ('))
    .sort();
  assert.deepEqual(unrelated(lock.PODS), unrelated(baseline.PODS), 'Targeted SDK upgrade changed unrelated native versions');
}

const podNames = lock.PODS.map(pod => (typeof pod === 'string' ? pod : Object.keys(pod)[0]));
assert(
  podNames.some(name => name === `${native.pod} (${native.version})`),
  'Locked native pod version differs from the release',
);
assert(
  podNames.some(name => name === `PushPlatformExtension (${native.version})`),
  'Locked PushPlatformExtension pod is missing from Podfile.lock',
);
for (const podName of [native.pod, 'PushPlatformExtension']) {
  const source = lock['EXTERNAL SOURCES']?.[podName]?.path;
  assert(source, podName + ' must use the bundled sources');
  assert.equal(fs.realpathSync(path.resolve(ios, source)), fs.realpathSync(path.join(installed, 'native/ios')));
}
console.log(`Bare RN autolinking passed: PushPlatform ${sourcePackage.version} → CocoaPods ${native.pod} + PushPlatformExtension ${native.version}; linkage=${linkage}.`);
if (args.includes('--build')) buildApp();
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `consumer=${consumer}\n`);
console.log(`Retained probe for inspection/build: ${consumer}`);
