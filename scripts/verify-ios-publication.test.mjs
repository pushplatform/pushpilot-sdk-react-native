import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyIosPublication, verifyPodspec } from './verify-ios-publication.mjs';

const ios = { pod: 'PushPlatformSDK', version: '2.0.4', repository: 'pushplatform/pushpilot-sdk-ios', commit: 'a'.repeat(40) };
const ref = 'refs/tags/v' + ios.version;
const other = 'b'.repeat(40);
const entry = (sha, name = ref) => sha + '\t' + name + '\n';

test('accepts a lightweight tag at the pinned commit', () => {
  const result = verifyIosPublication(ios, () => entry(ios.commit));
  assert.equal(result.commit, ios.commit);
});

test('checks the peeled commit of an annotated tag', () => {
  const result = verifyIosPublication(ios, () => entry(other) + entry(ios.commit, ref + '^{}'));
  assert.equal(result.commit, ios.commit);
  assert.throws(() => verifyIosPublication(ios, () => entry(ios.commit) + entry(other, ref + '^{}')), /points at/);
});

test('rejects a missing tag or a tag with a similar name', () => {
  for (const refs of ['', entry(ios.commit, ref + '0')]) {
    assert.throws(() => verifyIosPublication(ios, () => refs), /Missing iOS tag/);
  }
});

test('rejects a moved release tag', () => {
  assert.throws(() => verifyIosPublication(ios, () => entry(other)), /points at/);
});

const spec = `s.name = '${ios.pod}'
s.version = '${ios.version}'
s.source = { :git => 'https://github.com/${ios.repository}.git', :tag => "v#{s.version}" }
s.dependency 'PushPlatformExtension', '${ios.version}'`;

test('requires a separate spec for the extension', () => {
  assert.throws(() => verifyPodspec(ios, 'PushPlatformExtension', spec), /pod name/);
});
for (const [field, text, reason] of [
  ['name', 's.name', /pod name/],
  ['version', 's.version =', /native lock/],
  ['repository', ios.repository, /native source/],
  ['tag', 'v#{s.version}', /native tag/],
  ['dependency', 's.dependency', /versions differ/],
]) test('rejects wrong ' + field, () => {
  assert.throws(() => verifyPodspec(ios, ios.pod, spec.replace(text, 'invalid')), reason);
});
