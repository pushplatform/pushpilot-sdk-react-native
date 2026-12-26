import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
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

// CI reads the tag fetched by actions/checkout. Standalone checks use the public Git remote.
function readTag(ios, ref) {
  const checkout = process.env.PUSHPILOT_IOS_CHECKOUT;
  const source = checkout ? resolve(checkout) : `https://github.com/${ios.repository}.git`;
  return execFileSync('git', ['ls-remote', '--tags', source, ref, ref + '^{}'], {
    encoding: 'utf8', timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

export function verifyIosPublication(ios, listRefs = readTag) {
  assert(!ios.workingTree, 'Native dependency must reference committed sources');
  assert(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(ios.repository), 'Unexpected iOS repository');
  assert(/^[a-f0-9]{40}$/.test(ios.commit), 'Expected full native iOS commit SHA');
  assert(/^\d+\.\d+\.\d+$/.test(ios.version), 'Expected stable native version');
  const tag = 'v' + ios.version;
  const ref = 'refs/tags/' + tag;
  const refs = new Map(listRefs(ios, ref).trim().split(/\r?\n/).map(line => {
    const [sha, name] = line.split('\t');
    return [name, sha];
  }));
  assert(refs.has(ref), `Missing iOS tag ${tag}`);
  // Annotated tags resolve to the commit on the peeled ^{} line.
  const commit = refs.get(ref + '^{}') ?? refs.get(ref);
  assert.equal(commit, ios.commit, `iOS tag ${tag} points at ${commit}, lock expects ${ios.commit}`);
  return { name: ios.pod, version: ios.version, tag, commit };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const root = new URL('../', import.meta.url);
    const lock = JSON.parse(readFileSync(new URL('release/native-lock.json', root)));
    const podspec = readFileSync(new URL('PushPlatform.podspec', root), 'utf8');
    assert(podspec.includes(`s.dependency "${lock.ios.pod}", "${lock.ios.version}"`), 'Bridge dependency differs from the native lock');
    const result = verifyIosPublication(lock.ios);
    console.log(`Verified iOS tag ${result.tag} @ ${result.commit}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
