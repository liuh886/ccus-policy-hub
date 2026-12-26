import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import {
  DEFAULT_OUTPUT_DIR,
  DEFAULT_SCHEMA_PATH,
  DEFAULT_SUPPLEMENTS_DIR,
  generateProjectPassports,
  validatePassportSupplement,
} from './generate-project-passports.mjs';
import { hash } from './consume-agent-data.mjs';

function makeValidator() {
  const schema = JSON.parse(fs.readFileSync(DEFAULT_SCHEMA_PATH, 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv.compile(schema);
}

function validSupplement() {
  return {
    schema_version: '1.0.0',
    facility_id: '295',
    value_chain: {
      demand_source: { value: null, state: 'not_applicable', source_ref: null },
      power_or_feedstock: {
        value: null,
        state: 'not_applicable',
        source_ref: null,
      },
      capture: { value: null, state: 'not_applicable', source_ref: null },
      transport: {
        value: { en: 'CO2 carrier', zh: '液态二氧化碳运输船' },
        state: 'unverified',
        source_ref: 'src-1',
      },
      storage_or_use: {
        value: { en: 'EL001 storage', zh: 'EL001 封存' },
        state: 'unverified',
        source_ref: 'src-1',
      },
      cross_border: {
        value: { en: 'Cross-border T&S', zh: '跨境运输与封存' },
        state: 'unverified',
        source_ref: 'src-1',
      },
    },
    unverified_direct_candidates: [
      {
        policy_id: 'norway-longship',
        proposed_relation_subtype: 'funded_awarded',
        alternative_relation_subtype: 'contracted',
        action: 'propose_new_evidence',
        rationale: { en: 'Candidate rationale', zh: '候选说明' },
        source_ref: 'src-1',
        review_status: 'unverified',
        reviewer: null,
        reviewed_at: null,
      },
    ],
    timeline: [
      {
        stage: 'operation',
        label: { en: 'First CO2 stored', zh: '首次封存' },
        date: '2025-08-25',
        date_precision: 'day',
        summary: null,
        source_ref: 'src-1',
        locator: 'p. 1',
        quote_excerpt: null,
        review_status: 'unverified',
        reviewer: null,
        reviewed_at: null,
      },
    ],
    sources: [
      {
        id: 'src-1',
        url: 'https://example.org/source',
        tier: 'official',
        publisher: 'Example',
        title: 'Example source',
        published_at: '2025-08-25',
        evidence_level: 'primary_source',
        review_status: 'unverified',
        locator: null,
      },
    ],
    missing_fields: [],
    conflicts: [],
    unverified_notes: [],
    known_limitations: [],
  };
}

test('generated Wave 1 passports match schema, SHA-256 index, anti-leakage rules, and key caveats', async () => {
  const { outputs, index } = await generateProjectPassports({ check: false });
  assert.equal(index.project_count, 3);
  assert.equal(index.count, 6);

  const validate = makeValidator();
  const byKey = new Map();
  for (const entry of index.records) {
    const raw = fs.readFileSync(path.join(DEFAULT_OUTPUT_DIR, entry.file));
    assert.equal(raw.length, entry.bytes);
    assert.equal(hash(raw), entry.sha256);
    const parsed = JSON.parse(raw.toString('utf8'));
    assert.equal(
      validate(parsed),
      true,
      `Schema failed for ${entry.file}: ${JSON.stringify(validate.errors)}`
    );
    byKey.set(`${entry.facility_id}.${entry.lang}`, parsed);
  }

  // Promoted direct_evidence[] from SQLite (2026-12-26 Wave 1 signoff)
  const nlDirect = byKey.get('295.en').typed_policy_links.direct_evidence;
  assert.deepEqual(
    nlDirect.map((d) => [d.policy_id, d.relation_subtype]),
    [
      ['no-storage-framework', 'permitted'],
      ['norway-longship', 'funded_awarded'],
    ]
  );
  assert.equal(
    byKey.get('295.zh').typed_policy_links.direct_evidence.length,
    2
  );

  const cfDirect = byKey.get('458.en').typed_policy_links.direct_evidence;
  assert.deepEqual(
    cfDirect.map((d) => [d.policy_id, d.relation_subtype]),
    [['us-45q-ira', 'disclosed_use']]
  );
  assert.equal(
    byKey.get('458.zh').typed_policy_links.direct_evidence.length,
    1
  );
  // us-obbba-45q-2025 remains note-only (never promoted to direct_evidence)
  assert.equal(
    cfDirect.some((d) => d.policy_id === 'us-obbba-45q-2025'),
    false
  );

  // 302 carries upgraded Hafslund 2025-01-27 source and funded_awarded subtype
  const celsioDirect = byKey.get('302.en').typed_policy_links.direct_evidence;
  assert.equal(celsioDirect.length, 1);
  assert.equal(celsioDirect[0].policy_id, 'norway-longship');
  assert.equal(celsioDirect[0].relation_subtype, 'funded_awarded');
  assert.equal(
    celsioDirect[0].source_url,
    'https://www.hafslund.no/no/om-oss/presse/karbonfangst-i-oslo-realiseres'
  );

  // All promoted candidates cleared; dated milestones verified by Zhihao Liu (2026-12-26); unknown dates stay unverified
  for (const fid of ['295', '302', '458']) {
    for (const lang of ['en', 'zh']) {
      const p = byKey.get(`${fid}.${lang}`);
      assert.equal(p.typed_policy_links.unverified_direct_candidates.length, 0);
      for (const m of p.timeline) {
        if (m.date_precision === 'unknown') {
          assert.equal(m.review_status, 'unverified');
          assert.equal(m.reviewer, null);
          assert.equal(m.reviewed_at, null);
        } else {
          assert.equal(m.review_status, 'verified');
          assert.equal(m.reviewer, 'Zhihao Liu');
          assert.equal(m.reviewed_at, '2026-12-26');
        }
      }
      for (const g of p.typed_policy_links.geographic_context) {
        assert.equal(g.context_disclaimer, 'jurisdictional_context_only');
      }
    }
  }

  // Critical domain caveats preserved
  assert.ok(
    byKey
      .get('295.en')
      .uncertainty.known_limitations.some((line) => line.includes('CEF €131m'))
  );
  assert.ok(
    byKey
      .get('295.en')
      .uncertainty.known_limitations.some((line) =>
        line.includes('FOR-2025-05-27-870')
      )
  );
  assert.ok(
    byKey
      .get('458.en')
      .uncertainty.known_limitations.some((line) => line.includes('state'))
  );
  assert.ok(
    byKey
      .get('458.en')
      .uncertainty.known_limitations.some((line) =>
        line.includes('us-obbba-45q-2025')
      )
  );
  assert.ok(
    byKey
      .get('458.en')
      .uncertainty.conflicts.some((c) => c.topic === 'transport_operator')
  );
  assert.equal(byKey.get('458.en').value_chain.transport.state, 'conflict');

  // Check mode confirms byte-identical regeneration
  const checked = await generateProjectPassports({ check: true });
  assert.deepEqual([...checked.outputs.keys()], [...outputs.keys()]);
  for (const [k, v] of outputs) {
    assert.equal(checked.outputs.get(k), v);
  }
});

test('supplement validator fails closed on direct_evidence injection, bad URLs, unreviewed verified claims, bad enums, bad source_ref, and unknown IDs', () => {
  const ctx = {
    knownFacilityIds: new Set(['295']),
    knownPolicyIds: new Set(['norway-longship']),
  };

  assert.doesNotThrow(() => validatePassportSupplement(validSupplement(), ctx));

  // Direct evidence injection rejected
  assert.throws(() => {
    const s = validSupplement();
    s.direct_evidence = [
      { policy_id: 'norway-longship', link_type: 'country' },
    ];
    validatePassportSupplement(s, ctx);
  }, /direct_evidence/);

  // Geographic link_type inside candidate rejected
  assert.throws(() => {
    const s = validSupplement();
    s.unverified_direct_candidates[0].link_type = 'country';
    validatePassportSupplement(s, ctx);
  }, /non-evidence/);

  // Candidate marked verified rejected
  assert.throws(() => {
    const s = validSupplement();
    s.unverified_direct_candidates[0].review_status = 'verified';
    s.unverified_direct_candidates[0].reviewer = 'human';
    s.unverified_direct_candidates[0].reviewed_at = '2026-12-24';
    validatePassportSupplement(s, ctx);
  }, /verified/);

  // Milestone marked verified missing reviewer/reviewed_at rejected
  assert.throws(() => {
    const s = validSupplement();
    s.timeline[0].review_status = 'verified';
    validatePassportSupplement(s, ctx);
  }, /without non-empty reviewer/);

  // Unverified milestone carrying fake reviewer rejected
  assert.throws(() => {
    const s = validSupplement();
    s.timeline[0].reviewer = 'Fake Reviewer';
    validatePassportSupplement(s, ctx);
  }, /must have reviewer=null/);

  // Invalid missing-value enum rejected
  assert.throws(() => {
    const s = validSupplement();
    s.value_chain.capture.state = 'maybe_later';
    validatePassportSupplement(s, ctx);
  }, /INVALID|invalid/);

  // Bad source_ref rejected
  assert.throws(() => {
    const s = validSupplement();
    s.timeline[0].source_ref = 'does-not-exist';
    validatePassportSupplement(s, ctx);
  }, /not found in sources/);

  // Non-http(s) URL rejected
  assert.throws(() => {
    const s = validSupplement();
    s.sources[0].url = 'javascript:alert(1)';
    validatePassportSupplement(s, ctx);
  }, /http/);

  // Unknown facility ID rejected
  assert.throws(() => {
    const s = validSupplement();
    s.facility_id = '999999';
    validatePassportSupplement(s, ctx);
  }, /unknown facility_id/);

  // Unknown policy ID rejected
  assert.throws(() => {
    const s = validSupplement();
    s.unverified_direct_candidates[0].policy_id = 'missing-policy';
    validatePassportSupplement(s, ctx);
  }, /unknown policy_id/);
});

test('project-passport.schema.json rejects geographic match inside direct_evidence[] and unreviewed verified timeline', () => {
  const validate = makeValidator();
  const sample = JSON.parse(
    fs.readFileSync(
      path.join(DEFAULT_OUTPUT_DIR, 'projects/295.en.json'),
      'utf8'
    )
  );
  assert.equal(validate(sample), true);

  const geoLeak = structuredClone(sample);
  geoLeak.typed_policy_links.direct_evidence.push({
    policy_id: 'norway-longship',
    policy_title: 'Longship',
    link_type: 'country',
    relation_subtype: null,
    confidence: 0.3,
    evidence: 'Same country',
    source_url: 'https://example.org',
    review_status: 'verified',
  });
  assert.equal(validate(geoLeak), false);

  const fakeMilestone = structuredClone(sample);
  fakeMilestone.timeline[0].review_status = 'verified';
  fakeMilestone.timeline[0].reviewer = null;
  fakeMilestone.timeline[0].reviewed_at = null;
  assert.equal(validate(fakeMilestone), false);
});

test('generateProjectPassports detects drift in --check mode', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'passport-drift-'));
  try {
    await generateProjectPassports({
      supplementsDir: DEFAULT_SUPPLEMENTS_DIR,
      outDir: tmpDir,
    });
    fs.appendFileSync(path.join(tmpDir, 'projects/295.en.json'), ' ');
    await assert.rejects(
      generateProjectPassports({
        supplementsDir: DEFAULT_SUPPLEMENTS_DIR,
        outDir: tmpDir,
        check: true,
      }),
      /drift/i
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
