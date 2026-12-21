import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { buildProjectLandscape } from '../src/lib/projectLandscape.mjs';
import { isVerifiedProjectEvidence } from '../src/lib/relationshipTrust.mjs';
import { summaryFiles } from './lib/public-summary.mjs';
import { sha256 } from './lib/crypto-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DATA_DIR = path.join(__dirname, '../public/data');
const SUMMARY_DIR = path.join(PUBLIC_DATA_DIR, 'summary');
const SCHEMAS_DIR = path.join(PUBLIC_DATA_DIR, 'schemas');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function compileSchema(schemaName) {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv.compile(readJson(path.join(SCHEMAS_DIR, schemaName)));
}

describe('Compact Agent Summary Endpoints', () => {
  const manifest = readJson(path.join(PUBLIC_DATA_DIR, 'manifest.json'));
  const policies = readJson(path.join(PUBLIC_DATA_DIR, 'policies.json'));
  const facilities = readJson(path.join(PUBLIC_DATA_DIR, 'facilities.json'));
  const countries = readJson(path.join(PUBLIC_DATA_DIR, 'countries.json'));
  const relationships = readJson(
    path.join(PUBLIC_DATA_DIR, 'relationships.json')
  );
  const contextIndex = readJson(
    path.join(PUBLIC_DATA_DIR, 'context/index.json')
  );
  const evidenceIndex = readJson(
    path.join(PUBLIC_DATA_DIR, 'evidence/index.json')
  );
  const summaryIndex = readJson(path.join(SUMMARY_DIR, 'index.json'));
  const facilitiesDist = readJson(
    path.join(SUMMARY_DIR, 'facilities-distribution.json')
  );
  const policiesIdx = readJson(path.join(SUMMARY_DIR, 'policies-index.json'));
  const countriesBrief = readJson(
    path.join(SUMMARY_DIR, 'countries-brief.json')
  );

  it('manifest advertises summary index and schemas with matching digest', () => {
    assert.ok(manifest.datasets.summary);
    assert.equal(manifest.datasets.summary.count, summaryIndex.count);
    const indexBytes = fs.readFileSync(path.join(SUMMARY_DIR, 'index.json'));
    assert.equal(manifest.datasets.summary.sha256, sha256(indexBytes));
    for (const key of [
      'summary',
      'facilities-distribution',
      'policies-index',
      'countries-brief',
    ]) {
      assert.ok(manifest.schemas[key], `manifest.schemas.${key} must exist`);
    }
  });

  it('all summary files pass strict JSON Schema validation and byte budgets', () => {
    const validateIndex = compileSchema('summary-index.schema.json');
    assert.equal(
      validateIndex(summaryIndex),
      true,
      JSON.stringify(validateIndex.errors)
    );

    const schemaMap = {
      'facilities-distribution': [
        facilitiesDist,
        'facilities-distribution.schema.json',
      ],
      'policies-index': [policiesIdx, 'policies-index.schema.json'],
      'countries-brief': [countriesBrief, 'countries-brief.schema.json'],
    };

    for (const entry of summaryIndex.records) {
      const filePath = path.join(SUMMARY_DIR, entry.file);
      const raw = fs.readFileSync(filePath);
      assert.equal(raw.length, entry.bytes, `${entry.id} byte length mismatch`);
      assert.equal(sha256(raw), entry.sha256, `${entry.id} sha256 mismatch`);
      assert.ok(
        raw.length < 512 * 1024,
        `${entry.id} should stay compact (<512 KiB), got ${raw.length} bytes`
      );
      const [payload, schemaFile] = schemaMap[entry.id];
      const validate = compileSchema(schemaFile);
      assert.equal(
        validate(payload),
        true,
        `${entry.id} schema errors: ${JSON.stringify(validate.errors)}`
      );
    }
  });

  it('facilities-distribution matches buildProjectLandscape and totals across every breakdown', () => {
    const mapped = facilities.records.map((f) => ({
      id: f.id,
      country: f.country,
      status: f.status,
      estimatedCapacity: f.estimated_capacity,
      announcedCapacityMin: f.announced_capacity_min,
      announcedCapacityMax: f.announced_capacity_max,
      region: f.i18n?.en?.region || f.i18n?.zh?.region || '',
      type: f.i18n?.en?.type || f.i18n?.zh?.type || '',
      sector: f.i18n?.en?.sector || f.i18n?.zh?.sector || '',
    }));
    const landscape = buildProjectLandscape(mapped);

    assert.equal(facilitiesDist.global.total_records, facilities.count);
    assert.equal(facilitiesDist.global.pipeline_count, landscape.activeCount);
    assert.equal(
      facilitiesDist.global.committed_count,
      landscape.committedCount
    );
    assert.equal(facilitiesDist.global.inactive_count, landscape.excludedCount);
    assert.equal(
      facilitiesDist.global.pipeline_count +
        facilitiesDist.global.inactive_count,
      facilitiesDist.global.total_records
    );
    assert.ok(
      Math.abs(
        facilitiesDist.global.pipeline_capacity_mtpa - landscape.activeCapacity
      ) < 0.002
    );
    assert.ok(
      Math.abs(
        facilitiesDist.global.committed_capacity_mtpa -
          landscape.committedCapacity
      ) < 0.002
    );

    const sumStatus = Object.values(facilitiesDist.global.by_status).reduce(
      (sum, entry) => sum + entry.count,
      0
    );
    assert.equal(sumStatus, facilities.count);

    const sumPrecision = Object.values(
      facilitiesDist.global.coordinate_precision
    ).reduce((sum, count) => sum + count, 0);
    assert.equal(sumPrecision, facilities.count);

    for (const [label, rows] of [
      ['by_region', facilitiesDist.by_region],
      ['by_country', facilitiesDist.by_country],
      ['by_type', facilitiesDist.by_type],
      ['by_sector', facilitiesDist.by_sector],
    ]) {
      const total = rows.reduce((sum, row) => sum + row.total_records, 0);
      assert.equal(
        total,
        facilities.count,
        `${label} total_records sum should equal facility count`
      );
      const pipeline = rows.reduce((sum, row) => sum + row.pipeline_count, 0);
      assert.equal(
        pipeline,
        facilitiesDist.global.pipeline_count,
        `${label} pipeline_count sum should equal global pipeline_count`
      );
    }

    const verifiedDirectLinks = relationships.records.filter(
      isVerifiedProjectEvidence
    ).length;
    const countryVerifiedSum = facilitiesDist.by_country.reduce(
      (sum, row) => sum + row.policy_links.verified_project_evidence,
      0
    );
    assert.equal(countryVerifiedSum, verifiedDirectLinks);
  });

  it('policies-index aligns with policies.json, context bundles, and evidence packets', () => {
    assert.equal(policiesIdx.count, policies.count);
    assert.equal(policiesIdx.records.length, policies.count);
    assert.equal(policiesIdx.methodology.evidence_level, 'record_summary');
    assert.equal(policiesIdx.methodology.source_currentness_verified, false);

    const fullIds = new Set(policies.records.map((p) => p.id));
    const idxIds = new Set(policiesIdx.records.map((p) => p.id));
    assert.deepEqual(idxIds, fullIds);

    const statsCountrySum = policiesIdx.stats.by_country.reduce(
      (sum, row) => sum + row.total,
      0
    );
    assert.equal(statsCountrySum, policies.count);

    const us45q = policiesIdx.records.find((p) => p.id === 'us-45q-ira');
    assert.ok(us45q, 'us-45q-ira should be present');
    assert.ok(
      us45q.drilldown.context_bundles.length >= 2,
      'us-45q-ira should link to bilingual context bundles'
    );
    assert.ok(
      us45q.drilldown.evidence_documents.some(
        (doc) =>
          doc.document_id === 'us-45q-usc-2024' &&
          doc.review_status === 'verified'
      ),
      'us-45q-ira should link to reviewed us-45q-usc-2024 evidence packet'
    );
  });

  it('countries-brief aligns with countries.json, policies-index, and facilities-distribution', () => {
    assert.equal(countriesBrief.count, countries.count);
    assert.equal(countriesBrief.records.length, countries.count);

    const facByCountry = new Map(
      facilitiesDist.by_country.map((c) => [c.country, c])
    );
    const polByCountry = new Map(
      policiesIdx.stats.by_country.map((c) => [c.country, c])
    );

    for (const country of countriesBrief.records) {
      const expectedPol = polByCountry.get(country.id)?.total ?? 0;
      const expectedFac = facByCountry.get(country.id)?.total_records ?? 0;
      assert.equal(
        country.policies.total,
        expectedPol,
        `${country.id} policy count mismatch`
      );
      assert.equal(
        country.facilities.total_records,
        expectedFac,
        `${country.id} facility count mismatch`
      );
    }
  });

  it('summaryFiles output is byte-identical across repeated runs and matches published disk files', () => {
    const args = {
      baseUrl: manifest.base_url,
      dataAsOf: manifest.data_as_of,
      sourceDbSha256: manifest.source_db_sha256,
      policies: policies.records,
      facilities: facilities.records,
      countries: countries.records,
      relationships: relationships.records,
      contextIndex,
      evidenceIndex,
    };
    const first = summaryFiles(args);
    const second = summaryFiles(args);
    assert.deepEqual([...first.keys()], [...second.keys()]);
    for (const [file, content] of first) {
      assert.equal(content, second.get(file), `${file} is not deterministic`);
      const onDisk = fs.readFileSync(path.join(SUMMARY_DIR, file), 'utf8');
      assert.equal(
        content,
        onDisk,
        `published ${file} drifts from generator output`
      );
    }
  });

  it('rejects negative boundary cases in schemas and preserves missing translations as null', () => {
    const validatePoliciesIdx = compileSchema('policies-index.schema.json');
    assert.equal(
      validatePoliciesIdx({
        ...policiesIdx,
        methodology: {
          ...policiesIdx.methodology,
          source_currentness_verified: true,
        },
      }),
      false
    );

    const synthetic = summaryFiles({
      baseUrl: 'https://example.org/hub',
      dataAsOf: '2026-01-01T00:00:00.000Z',
      sourceDbSha256: 'a'.repeat(64),
      policies: [
        {
          id: 'test-policy',
          country: 'Testland',
          year: 2026,
          status: 'Active',
          category: 'Regulatory',
          review_status: 'draft',
          legal_weight: null,
          source: 'Ministry',
          url: 'https://example.org/law',
          pub_date: '2026-01-01',
          provenance_last_audit_date: '2026-01-01',
          i18n: {
            en: { title: 'Test Law', scope: 'Scope' },
            zh: { title: '' },
          },
          analysis: {},
        },
      ],
      facilities: [],
      countries: [],
      relationships: [],
      contextIndex: { records: [] },
      evidenceIndex: { records: [] },
    });
    const parsedPol = JSON.parse(synthetic.get('policies-index.json'));
    assert.equal(parsedPol.records[0].title.en, 'Test Law');
    assert.equal(parsedPol.records[0].title.zh, null);
    assert.equal(parsedPol.records[0].scope.zh, null);
  });
});
