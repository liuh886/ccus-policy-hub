import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  consumeAgentData,
  consumeSummaryData,
  validatePolicies,
  validatePassports,
  CORPUS_MAX_BYTES,
  httpReader,
  publicClient,
  verifyRelease,
  parseConsumerArgs,
  hash,
} from './consume-agent-data.mjs';
import { releaseMetadata } from './generate-release-metadata.mjs';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const diskManifest = fs.readFileSync(
  path.join(root, 'data/manifest.json'),
  'utf8'
);
const oldBase = JSON.parse(diskManifest).base_url;
const commit = 'a'.repeat(40);
const releaseResourcePaths = () => [
  'context/index.json',
  'schemas/context-bundle.schema.json',
  'schemas/manifest.schema.json',
  ...(JSON.parse(diskManifest).datasets.policies
    ? ['policies.json', 'schemas/policy.schema.json']
    : []),
  ...(JSON.parse(diskManifest).datasets.source_evidence
    ? ['evidence/index.json', 'schemas/source-evidence.schema.json']
    : []),
  ...(JSON.parse(diskManifest).datasets.discovery_catalog
    ? ['discovery/catalog.json', 'discovery/catalog.schema.json']
    : []),
  ...(JSON.parse(diskManifest).datasets.summary
    ? [
        'summary/index.json',
        'schemas/summary-index.schema.json',
        'schemas/facilities-distribution.schema.json',
        'schemas/policies-index.schema.json',
        'schemas/countries-brief.schema.json',
      ]
    : []),
  ...(JSON.parse(diskManifest).datasets.passports
    ? ['passports/index.json', 'schemas/project-passport.schema.json']
    : []),
];
const defaultResources = () =>
  Object.fromEntries(
    releaseResourcePaths().map((relative) => [
      relative,
      hash(fs.readFileSync(path.join(root, 'data', relative))),
    ])
  );
async function withPublication(callback) {
  const changes = new Map();
  let base;
  const manifestBytes = () =>
    Buffer.from(diskManifest.replaceAll(oldBase, base));
  const server = http.createServer((req, res) => {
    if (!req.url.startsWith('/ccus-policy-hub/')) {
      res.writeHead(404).end();
      return;
    }
    const relative = new URL(req.url, 'http://localhost').pathname.slice(
      '/ccus-policy-hub/'.length
    );
    const altered = changes.get(relative);
    if (altered) {
      res
        .writeHead(altered.status || 200, {
          'content-type': altered.type || 'application/json',
        })
        .end(altered.bytes);
      return;
    }
    let bytes;
    try {
      if (relative === 'data/manifest.json') bytes = manifestBytes();
      else if (relative === 'data/release.json')
        bytes = Buffer.from(
          JSON.stringify(
            releaseMetadata(commit, manifestBytes(), defaultResources())
          )
        );
      else bytes = fs.readFileSync(path.join(root, relative));
    } catch {
      res.writeHead(404).end('Missing');
      return;
    }
    res
      .writeHead(200, {
        'content-type': relative.endsWith('.json')
          ? 'application/json'
          : 'text/plain',
      })
      .end(bytes);
  });
  // Keep test ports outside Fetch's forbidden-port range on Windows.
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await new Promise((resolve, reject) => {
        const fail = (error) => reject(error);
        server.once('error', fail);
        server.listen(
          30000 + Math.floor(Math.random() * 20000),
          '127.0.0.1',
          () => {
            server.off('error', fail);
            resolve();
          }
        );
      });
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt === 9) throw error;
    }
  }
  base = `http://127.0.0.1:${server.address().port}/ccus-policy-hub`;
  const url = `${base}/data/manifest.json`;
  try {
    await callback({
      url,
      read: httpReader(url, { timeoutMs: 2000 }),
      changes,
      base,
    });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
const contextTargets = JSON.parse(
  fs.readFileSync(
    new URL('./data/context-targets.json', import.meta.url),
    'utf8'
  )
).targets;
const expectedBundles = contextTargets.length * 2;
const expectedPolicyIds = [
  ...new Set(contextTargets.flatMap((t) => t.policy_ids)),
].sort();

test('HTTP consumer validates all registered public contexts under a Pages base path without evidence data', async () => {
  await withPublication(async ({ url, read }) => {
    const result = await consumeAgentData(url, read);
    assert.ok(expectedBundles >= 2);
    assert.equal(result.context_bundles, expectedBundles);
    assert.ok(result.resolved_references > 0);
    assert.deepEqual(result.policy_ids, expectedPolicyIds);
    assert.equal(
      result.policy_records,
      JSON.parse(fs.readFileSync(path.join(root, 'data/policies.json'), 'utf8'))
        .count
    );
    assert.equal(result.source_documents, undefined);
    assert.deepEqual(await validatePolicies(url, read), {
      policy_records: result.policy_records,
    });
    assert.deepEqual(await validatePassports(url, read), {
      passport_records: 6,
      passport_projects: 3,
    });
    assert.equal(result.passport_records, 6);
    assert.equal(result.passport_projects, 3);
    const summaryResult = await consumeSummaryData(url, read);
    assert.equal(summaryResult.summary_slices, 3);
    assert.ok(summaryResult.slices['facilities-distribution'].bytes > 0);
    assert.ok(summaryResult.slices['policies-index'].bytes > 0);
    assert.ok(summaryResult.slices['countries-brief'].bytes > 0);
    assert.deepEqual(await verifyRelease(url, read, commit), {
      verified: true,
      commit,
    });
  });
});

test('HTTP summary consumer rejects tampered slice bytes and schema violations', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    const index = JSON.parse(await read(`${base}/data/summary/index.json`));
    const facEntry = index.records.find(
      (entry) => entry.id === 'facilities-distribution'
    );
    const original = JSON.parse(
      await read(`${base}/data/summary/${facEntry.file}`)
    );

    // Tamper slice without updating index hash -> integrity failure
    changes.set(`data/summary/${facEntry.file}`, {
      bytes: Buffer.from(
        JSON.stringify({
          ...original,
          global: { ...original.global, total_records: 999999 },
        })
      ),
    });
    await assert.rejects(
      consumeSummaryData(url, read),
      /Summary slice integrity mismatch/
    );

    // Recompute hash on schema-violating payload -> schema rejection
    const invalidPayload = Buffer.from(
      JSON.stringify({
        ...original,
        methodology: { ...original.methodology, snapshot_only: false },
      })
    );
    facEntry.sha256 = hash(invalidPayload);
    facEntry.bytes = invalidPayload.length;
    const updatedIndex = Buffer.from(JSON.stringify(index));
    const manifestObj = JSON.parse(diskManifest.replaceAll(oldBase, base));
    manifestObj.datasets.summary.sha256 = hash(updatedIndex);
    changes.set(`data/summary/${facEntry.file}`, { bytes: invalidPayload });
    changes.set('data/summary/index.json', { bytes: updatedIndex });
    changes.set('data/manifest.json', {
      bytes: Buffer.from(JSON.stringify(manifestObj)),
    });
    await assert.rejects(
      consumeSummaryData(url, read),
      /Public schema rejected/
    );
  });
});
test('HTTP missing resources, wrong JSON types, redirects and cross-base resources fail explicitly', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    await assert.rejects(read(`${base}/missing.json`), { code: 'HTTP_STATUS' });
    changes.set('data/manifest.json', {
      type: 'text/html',
      bytes: Buffer.from('error'),
    });
    await assert.rejects(read(url), { code: 'CONTENT_TYPE' });
    changes.set('data/redirect.json', {
      status: 302,
      bytes: Buffer.from('redirect'),
    });
    await assert.rejects(read(`${base}/data/redirect.json`));
    await assert.rejects(read(new URL('/outside.json', base).href), {
      code: 'PUBLICATION_BOUNDARY',
    });
    await assert.rejects(
      httpReader(url, { maxBytes: 10 })(
        `${base}/data/schemas/context-bundle.schema.json`
      ),
      { code: 'RESOURCE_TOO_LARGE' }
    );
  });
});
test('release verification catches wrong commit and changed manifest bytes', async () => {
  await withPublication(async ({ url, read, changes }) => {
    await assert.rejects(verifyRelease(url, read, 'b'.repeat(40)), {
      code: 'RELEASE_MISMATCH',
    });
    changes.set('data/context/index.json', { bytes: Buffer.from('{}') });
    await assert.rejects(verifyRelease(url, read, commit), {
      code: 'RELEASE_MISMATCH',
    });
    changes.delete('data/context/index.json');
    changes.set('data/release.json', {
      bytes: Buffer.from(
        JSON.stringify({ commit, manifest_sha256: '0'.repeat(64) })
      ),
    });
    await assert.rejects(verifyRelease(url, read, commit), {
      code: 'RELEASE_MISMATCH',
    });
  });
});
test('schema and citation validation reject invalid context even with recomputed hashes', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    const index = JSON.parse(await read(`${base}/data/context/index.json`));
    const entry = index.records[0];
    const bundle = JSON.parse(
      await read(new URL(entry.json, `${base}/data/context/index.json`).href)
    );
    const update = () => {
      const bytes = Buffer.from(JSON.stringify(bundle));
      entry.sha256_json = hash(bytes);
      changes.set(`data/context/${entry.json}`, { bytes });
      changes.set('data/context/index.json', {
        bytes: Buffer.from(JSON.stringify(index)),
      });
    };
    bundle.capabilities.project_eligibility = true;
    update();
    await assert.rejects(consumeAgentData(url, read), /Public schema rejected/);
    bundle.capabilities.project_eligibility = false;
    bundle.legal_context.records[0].source_refs.push('missing-source');
    update();
    await assert.rejects(
      consumeAgentData(url, read),
      /Unresolved source reference/
    );
  });
});
test('transport selection is explicit and release fingerprints are deterministic', () => {
  for (const args of [
    [],
    ['--root', 'x', '--manifest-url', 'https://example.org/data/manifest.json'],
    ['--root', 'x', '--expect-commit', 'main'],
    ['--write'],
  ])
    assert.throws(() => parseConsumerArgs(args), { code: 'INVALID_ARGUMENT' });
  assert.deepEqual(
    releaseMetadata(commit, Buffer.from('same')),
    releaseMetadata(commit, Buffer.from('same'))
  );
  assert.notEqual(
    releaseMetadata(commit, Buffer.from('same')).manifest_sha256,
    releaseMetadata(commit, Buffer.from('different')).manifest_sha256
  );
});

test('release verification catches policies.json and policy.schema.json drift or omission', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    const manifestBytes = Buffer.from(diskManifest.replaceAll(oldBase, base));
    const setRelease = (resources) =>
      changes.set('data/release.json', {
        bytes: Buffer.from(
          JSON.stringify(releaseMetadata(commit, manifestBytes, resources))
        ),
      });

    // 1. Stale/wrong policies.json SHA in release.json
    setRelease({ ...defaultResources(), 'policies.json': '0'.repeat(64) });
    await assert.rejects(verifyRelease(url, read, commit), {
      code: 'RELEASE_MISMATCH',
    });

    // 2. Stale/wrong schemas/policy.schema.json SHA in release.json
    setRelease({
      ...defaultResources(),
      'schemas/policy.schema.json': '0'.repeat(64),
    });
    await assert.rejects(verifyRelease(url, read, commit), {
      code: 'RELEASE_MISMATCH',
    });

    // 3. Missing policies.json or schemas/policy.schema.json in release.resources
    for (const omitted of ['policies.json', 'schemas/policy.schema.json']) {
      const resources = defaultResources();
      delete resources[omitted];
      setRelease(resources);
      await assert.rejects(verifyRelease(url, read, commit), {
        code: 'RELEASE_MISMATCH',
      });
    }

    // 4. Missing manifest pointers fail cleanly with RELEASE_MISMATCH (no TypeError)
    changes.delete('data/release.json');
    for (const mutateManifest of [
      (m) => delete m.datasets.policies,
      (m) => delete m.schemas.policy,
    ]) {
      const m = JSON.parse(diskManifest.replaceAll(oldBase, base));
      mutateManifest(m);
      const mutatedBytes = Buffer.from(JSON.stringify(m));
      changes.set('data/manifest.json', { bytes: mutatedBytes });
      changes.set('data/release.json', {
        bytes: Buffer.from(
          JSON.stringify(
            releaseMetadata(commit, mutatedBytes, defaultResources())
          )
        ),
      });
      await assert.rejects(verifyRelease(url, read, commit), {
        code: 'RELEASE_MISMATCH',
      });
    }
    changes.delete('data/manifest.json');
    changes.delete('data/release.json');

    // 5. Unrecorded field mutation in policies.json without updating release.json
    const policies = JSON.parse(
      fs.readFileSync(path.join(root, 'data/policies.json'), 'utf8')
    );
    policies.records[0].unexpected = true;
    changes.set('data/policies.json', {
      bytes: Buffer.from(JSON.stringify(policies)),
    });
    await assert.rejects(verifyRelease(url, read, commit), {
      code: 'RELEASE_MISMATCH',
    });
  });
});

test('policy validation rejects schema violations, extra fields, duplicate IDs, and count mismatches even with recomputed hashes', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    const basePolicies = JSON.parse(
      fs.readFileSync(path.join(root, 'data/policies.json'), 'utf8')
    );
    const publishPolicies = (policiesObj) => {
      const policyBytes = Buffer.from(JSON.stringify(policiesObj));
      const m = JSON.parse(diskManifest.replaceAll(oldBase, base));
      m.datasets.policies.count = policiesObj.count;
      m.datasets.policies.sha256 = hash(policyBytes);
      const manifestBytes = Buffer.from(JSON.stringify(m));
      const resources = defaultResources();
      resources['policies.json'] = hash(policyBytes);
      changes.set('data/policies.json', { bytes: policyBytes });
      changes.set('data/manifest.json', { bytes: manifestBytes });
      changes.set('data/release.json', {
        bytes: Buffer.from(
          JSON.stringify(releaseMetadata(commit, manifestBytes, resources))
        ),
      });
    };

    // Missing required country field -> Public schema rejected
    const missingCountry = structuredClone(basePolicies);
    delete missingCountry.records[0].country;
    publishPolicies(missingCountry);
    await assert.rejects(validatePolicies(url, read), /Public schema rejected/);

    // Out-of-range analysis score (101) -> Public schema rejected
    const badScore = structuredClone(basePolicies);
    const analyzed = badScore.records.find(
      (r) => r.analysis && Object.keys(r.analysis).length > 0
    );
    assert.ok(analyzed, 'Expected at least one policy with analysis scores');
    const dim = Object.keys(analyzed.analysis)[0];
    analyzed.analysis[dim].score = 101;
    publishPolicies(badScore);
    await assert.rejects(validatePolicies(url, read), /Public schema rejected/);

    // Extra property mutation -> rejected by additionalProperties: false
    const extraField = structuredClone(basePolicies);
    extraField.records[0].unexpected = true;
    publishPolicies(extraField);
    await assert.rejects(validatePolicies(url, read), /Public schema rejected/);

    // Duplicate policy id -> rejected
    const duplicate = structuredClone(basePolicies);
    duplicate.records.push(structuredClone(duplicate.records[0]));
    duplicate.count = duplicate.records.length;
    publishPolicies(duplicate);
    await assert.rejects(validatePolicies(url, read), /Duplicate policy id/);

    // count !== records.length -> rejected
    const badCount = structuredClone(basePolicies);
    badCount.count = badCount.records.length + 1;
    publishPolicies(badCount);
    await assert.rejects(
      validatePolicies(url, read),
      /Policy inventory count mismatch/
    );
  });
});

test('layered byte budgets reject >1 MiB manifests/bundles by default while allowing opted-in large dataset fetches', async () => {
  await withPublication(async ({ url, read, changes, base }) => {
    const oversizedCorpus = Buffer.from(
      JSON.stringify({
        data_as_of: '2026-10-28T00:00:00.000Z',
        count: 1,
        records: [
          {
            id: 'padded-policy',
            country: 'Testland',
            i18n: {
              en: {
                title: 'Synthetic oversized policy',
                description: 'x'.repeat(1100 * 1024),
                scope: null,
                tags: null,
              },
            },
          },
        ],
      })
    );
    const m = JSON.parse(diskManifest.replaceAll(oldBase, base));
    m.datasets.policies.count = 1;
    m.datasets.policies.sha256 = hash(oversizedCorpus);
    const updatedManifestBytes = Buffer.from(JSON.stringify(m));
    const resources = defaultResources();
    resources['policies.json'] = hash(oversizedCorpus);
    changes.set('data/policies.json', { bytes: oversizedCorpus });
    changes.set('data/manifest.json', { bytes: updatedManifestBytes });
    changes.set('data/release.json', {
      bytes: Buffer.from(
        JSON.stringify(releaseMetadata(commit, updatedManifestBytes, resources))
      ),
    });

    const client = publicClient(read);
    await assert.rejects(client.json(`${base}/data/policies.json`), {
      code: 'RESOURCE_TOO_LARGE',
    });
    const parsed = await client.json(`${base}/data/policies.json`, {
      maxBytes: CORPUS_MAX_BYTES,
    });
    assert.equal(parsed.count, 1);
    assert.deepEqual(await verifyRelease(url, read, commit), {
      verified: true,
      commit,
    });
    assert.deepEqual(await validatePolicies(url, read), {
      policy_records: 1,
    });

    // Oversized manifest or bundle still fails default 1 MiB budget
    changes.set('data/manifest.json', {
      bytes: Buffer.from(
        JSON.stringify({
          ...JSON.parse(diskManifest),
          padding: 'x'.repeat(1100 * 1024),
        })
      ),
    });
    await assert.rejects(consumeAgentData(url, read), {
      code: 'RESOURCE_TOO_LARGE',
    });
  });
});
