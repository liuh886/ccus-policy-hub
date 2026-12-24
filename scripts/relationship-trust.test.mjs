import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {
  RELATION_SUBTYPES,
  summarizeRelationships,
  isVerifiedProjectEvidence,
  relationshipLabel,
  relationSubtypeLabel,
} from '../src/lib/relationshipTrust.mjs';

test('a verified geographic match never becomes direct project evidence', () => {
  const geographic = {
    link_type: 'subnational_region',
    confidence: 0.75,
    review_status: 'verified',
    evidence: 'Subnational jurisdiction match',
    source_url: null,
  };
  assert.equal(isVerifiedProjectEvidence(geographic), false);
  const summary = summarizeRelationships([
    geographic,
    { link_type: 'country' },
    { link_type: 'future_type' },
  ]);
  assert.equal(summary.subnational_level, 1);
  assert.equal(summary.evidence_level, 0);
  assert.equal(summary.unclassified, 1);
  assert.equal(summary.total, 3);
  assert.equal(relationshipLabel(geographic, 'zh'), '地方行政区匹配');
});

test('direct evidence needs an explicit type, review, explanation and source', () => {
  const direct = {
    link_type: 'evidence',
    review_status: 'verified',
    evidence: 'Award identifies this project',
    source_url: 'https://example.org/award',
  };
  assert.equal(isVerifiedProjectEvidence(direct), true);
  assert.equal(
    isVerifiedProjectEvidence({
      ...direct,
      relation_subtype: 'funded_awarded',
    }),
    true
  );
  assert.equal(
    isVerifiedProjectEvidence({ ...direct, review_status: 'draft' }),
    false
  );
  assert.equal(isVerifiedProjectEvidence({ ...direct, source_url: '' }), false);
  assert.equal(
    isVerifiedProjectEvidence({ ...direct, source_url: 'https://' }),
    false
  );
  assert.equal(summarizeRelationships([direct]).verified_project_evidence, 1);
});

test('relation_subtype enum and labels only apply to evidence links', () => {
  assert.deepEqual(RELATION_SUBTYPES, [
    'funded_awarded',
    'shortlisted',
    'contracted',
    'permitted',
    'disclosed_use',
  ]);
  assert.equal(
    relationSubtypeLabel(
      { link_type: 'evidence', relation_subtype: 'funded_awarded' },
      'en'
    ),
    'Funded / awarded'
  );
  assert.equal(
    relationSubtypeLabel(
      { link_type: 'evidence', relation_subtype: 'shortlisted' },
      'zh'
    ),
    '入围/备选名单'
  );
  assert.equal(
    relationSubtypeLabel(
      { link_type: 'evidence', relation_subtype: null },
      'en'
    ),
    null
  );
  assert.equal(
    relationSubtypeLabel(
      { link_type: 'evidence', relation_subtype: 'unknown_subtype' },
      'en'
    ),
    null
  );
  for (const nonEvidence of ['country', 'subnational_region', 'sector']) {
    assert.equal(
      relationSubtypeLabel(
        { link_type: nonEvidence, relation_subtype: 'funded_awarded' },
        'en'
      ),
      null
    );
  }
});

test('relationship.schema.json enforces nullable relation_subtype restricted to evidence links', () => {
  const schema = JSON.parse(
    fs.readFileSync(
      new URL(
        '../public/data/schemas/relationship.schema.json',
        import.meta.url
      ),
      'utf8'
    )
  );
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const validate = ajv.compile(schema);

  const base = {
    policy_id: 'norway-longship',
    facility_id: '302',
    confidence: 0.95,
    review_status: 'verified',
  };

  assert.equal(
    validate({ ...base, link_type: 'evidence', relation_subtype: null }),
    true
  );
  for (const subtype of RELATION_SUBTYPES) {
    assert.equal(
      validate({ ...base, link_type: 'evidence', relation_subtype: subtype }),
      true
    );
  }
  assert.equal(
    validate({
      ...base,
      link_type: 'evidence',
      relation_subtype: 'bogus_subtype',
    }),
    false
  );
  for (const nonEvidence of ['country', 'subnational_region', 'sector']) {
    assert.equal(
      validate({ ...base, link_type: nonEvidence, relation_subtype: null }),
      true
    );
    assert.equal(
      validate({
        ...base,
        link_type: nonEvidence,
        relation_subtype: 'funded_awarded',
      }),
      false
    );
  }
});
