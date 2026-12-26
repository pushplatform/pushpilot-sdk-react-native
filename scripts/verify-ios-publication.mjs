import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The package carries both pods. Verify the upstream release and the packaged specs.
export function verifyPodspec(ios, pod, spec) {
  assert.equal(spec.match(/s\.name\s*=\s*['"]([^'"]+)['"]/)?.[1], pod, 'Unexpected native pod name');
  assert.equal(spec.match(/s\.version\s*=\s*['"]([^'"]+)['"]/)?.[1], ios.version, pod + ' version differs from native lock');
  assert(spec.includes('https://github.com/' + ios.repository + '.git'), 'Unexpected native source');
  assert(spec.includes(':tag => "v#{s.version}"'), 'Unexpected native tag');
  if (pod === ios.pod) {
    const dependency = spec.match(/s\.dependency\s+['"]PushPlatformExtension['"],\s*['"]([^'"]+)['"]/);
    assert.equal(dependency?.[1], ios.version, 'Native SDK and Extension versions differ');
  }
}

export async function verifyIosPublication(ios, fetcher = globalThis.fetch) {
  assert(!ios.workingTree, "Native sources are a working-tree candidate. Commit, tag and refresh native-lock.json before publishing.");
  const name = ios.pod;
  const version = ios.version;
  const tag = `v${version}`;
  const repo = ios.repository;
  assert(repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo), 'Unexpected iOS repository');
  assert(/^[a-f0-9]{40}$/.test(ios.commit), 'Expected full native iOS commit SHA');

  const refURL = `https://api.github.com/repos/${repo}/git/ref/tags/${tag}`;
  const refResponse = await fetcher(refURL, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'pushplatform-rn-verify' },
    signal: AbortSignal.timeout(30000),
  });
  assert(refResponse.ok, `GitHub tag ${tag} HTTP ${refResponse.status}`);
  const ref = await refResponse.json();
  let objectSha = ref.object?.sha;
  let objectType = ref.object?.type;
  if (objectType === 'tag') {
    const tagURL = `https://api.github.com/repos/${repo}/git/tags/${objectSha}`;
    const tagResponse = await fetcher(tagURL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'pushplatform-rn-verify' },
      signal: AbortSignal.timeout(30000),
    });
    assert(tagResponse.ok, `GitHub annotated tag ${tag} HTTP ${tagResponse.status}`);
    const tagObject = await tagResponse.json();
    objectSha = tagObject.object?.sha;
    objectType = tagObject.object?.type;
  }
  assert.equal(objectType, 'commit', `GitHub tag ${tag} does not point at a commit`);
  assert.equal(objectSha, ios.commit, `GitHub tag ${tag} points at ${objectSha}, lock expects ${ios.commit}`);

  for (const pod of ['PushPlatformExtension', name]) {
    const url = `https://raw.githubusercontent.com/${repo}/${ios.commit}/${pod}.podspec`;
    const response = await fetcher(url, { signal: AbortSignal.timeout(30000) });
    assert(response.ok, `${pod} at pinned commit HTTP ${response.status}`);
    verifyPodspec(ios, pod, await response.text());
  }
  return { name, version, tag, commit: ios.commit };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const root = new URL('../', import.meta.url);
    const lock = JSON.parse(readFileSync(new URL('release/native-lock.json', root)));
    const podspec = readFileSync(new URL('PushPlatform.podspec', root), 'utf8');
    assert(podspec.includes(`s.dependency "${lock.ios.pod}", "${lock.ios.version}"`), 'Bridge dependency differs from the native lock');
    const result = await verifyIosPublication(lock.ios);
    console.log(`Verified ${result.name} and PushPlatformExtension ${result.tag} @ ${result.commit}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
