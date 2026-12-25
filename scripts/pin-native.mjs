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
  const commit = git('rev-parse', 'HEAD');
  const atHead = name => git('show', commit + ':' + name);
  const version = platform === 'android' ? atHead('VERSION')
    : atHead('PushPlatformSDK.podspec').match(/s\.version\s*=\s*["']([\d.]+)/)?.[1];
  if (!expected || version !== expected || git('status', '--porcelain', '--', 'Sources', 'sdk/src', 'VERSION', '*.podspec')) {
    throw new Error('Commit ' + platform + ' SDK ' + expected + ' before updating native-lock.json');
  }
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
