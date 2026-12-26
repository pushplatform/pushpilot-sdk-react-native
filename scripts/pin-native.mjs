import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = path.join(root, 'release/native-lock.json');
const lock = JSON.parse(fs.readFileSync(file, 'utf8'));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const targets = {
  android: read('android/build.gradle').match(/ru\.pushplatform:sdk-android:([\d.]+)/)?.[1],
  ios: read('PushPlatform.podspec').match(/dependency ["']PushPlatformSDK["'],\s*["']([\d.]+)/)?.[1],
};
for (const [platform, expected] of Object.entries(targets)) {
  const repo = path.resolve(root, '..', 'pushpilot-sdk-' + platform);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], {encoding: 'utf8'}).trim();
  if (!expected) throw new Error('Missing native version for ' + platform);
  const commit = git('rev-parse', '--verify', 'refs/tags/v' + expected + '^{commit}');
  const atTag = name => git('show', commit + ':' + name);
  const version = platform === 'android' ? atTag('VERSION')
    : atTag('PushPlatformSDK.podspec').match(/s\.version\s*=\s*["']([\d.]+)/)?.[1];
  if (version !== expected) throw new Error(platform + ' SDK version differs from tag v' + expected);
  const reporter = platform === 'android'
    ? 'sdk/src/main/kotlin/com/pushplatform/sdk/core/DiagnosticReporter.kt'
    : 'Sources/PushPlatformSDK/Core/DiagnosticReporter.swift';
  git('cat-file', '-e', commit + ':' + reporter);
  Object.assign(lock[platform], {commit, version});
}
if (!process.argv.includes('--dry-run')) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(lock, null, 2) + '\n', {flag: 'wx'});
  fs.renameSync(file + '.tmp', file);
}
console.log(lock);
