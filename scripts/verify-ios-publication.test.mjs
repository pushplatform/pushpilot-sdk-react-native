import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyIosPublication } from './verify-ios-publication.mjs';

const ios = { pod: 'PushPlatformSDK', version: '2.0.4', repository: 'pushplatform/pushpilot-sdk-ios', commit: 'a'.repeat(40) };
function fixture({ commit = ios.commit, annotated = false, missing, change = spec => spec } = {}) {
  return async url => {
    if (url.endsWith('/git/ref/tags/v' + ios.version)) return Response.json({ object: { sha: annotated ? 'tagobject' : commit, type: annotated ? 'tag' : 'commit' } });
    if (url.endsWith('/git/tags/tagobject')) return Response.json({ object: { sha: commit, type: 'commit' } });
    assert(url.startsWith(`https://raw.githubusercontent.com/${ios.repository}/${ios.commit}/`));
    const name = url.split('/').pop().replace('.podspec', '');
    assert([ios.pod, 'PushPlatformExtension'].includes(name));
    if (missing === name) return new Response('', { status: 404 });
    const spec = `s.name = '${name}'
s.version = '${ios.version}'
s.source = { :git => 'https://github.com/${ios.repository}.git', :tag => "v#{s.version}" }
${name === ios.pod ? "s.dependency 'PushPlatformExtension', '" + ios.version + "'" : ''}`;
    return new Response(change(spec));
  };
}
for (const annotated of [true, false]) {
  test('verifies the pinned tag without Trunk, annotated=' + annotated, async () => {
    const result = await verifyIosPublication(ios, fixture({ annotated }));
    assert.equal(result.commit, ios.commit);
  });
}
for (const missing of [ios.pod, 'PushPlatformExtension']) {
  test('rejects missing ' + missing, async () => {
    await assert.rejects(verifyIosPublication(ios, fixture({ missing })), /HTTP 404/);
  });
}
for (const [field, text, reason] of [
  ['name', 's.name', /pod name/],
  ['version', 's.version =', /native lock/],
  ['repository', ios.repository, /native source/],
  ['tag', 'v#{s.version}', /native tag/],
  ['dependency', 's.dependency', /versions differ/],
]) test('rejects wrong ' + field, async () => {
  await assert.rejects(verifyIosPublication(ios, fixture({ change: spec => spec.replace(text, 'invalid') })), reason);
});
test('rejects a moved tag or missing release', async () => {
  await assert.rejects(verifyIosPublication(ios, fixture({ commit: '0'.repeat(40) })), /points at/);
  await assert.rejects(verifyIosPublication(ios, async () => new Response('', { status: 404 })), /GitHub tag.*HTTP 404/);
});
