import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import {
  FOCUS_SET_PATH,
  loadFocusSet,
  validateFocusSet,
  validateFocusSetAgainstDb,
  validateFocusSetAgainstRecords,
  computeNextReviewDue,
  buildTimeSemantics,
  parseStrictIsoDate,
} from './lib/focus-set.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(
  __dirname,
  '../agent/ccus-ai-agent/db/ccus_master.sqlite'
);

function cloneValidManifest() {
  return JSON.parse(fs.readFileSync(FOCUS_SET_PATH, 'utf8'));
}

describe('Focus Set Manifest & Live SQLite Validation', () => {
  it('loads and validates scripts/data/focus-set.json against live SQLite', async () => {
    const focusSet = loadFocusSet();
    assert.equal(focusSet.schema_version, '1.0.0');
    assert.deepEqual(focusSet.cadence_days, { policy: 90, facility: 180 });
    assert.equal(focusSet.policies.length, 20);
    assert.equal(focusSet.facilities.length, 7);
    assert.equal(focusSet.reserved_slots.length, 1);
    assert.equal(focusSet.reserved_slots[0].slot, 'aidc_ccs_seed');
    assert.equal(focusSet.reserved_slots[0].status, 'pending_ingestion');
    assert.ok(focusSet.facilities.every((f) => typeof f.id === 'string'));
    assert.deepEqual(
      focusSet.facilities.filter((f) => f.passport_wave === 1).map((f) => f.id),
      ['302', '295', '458']
    );
    assert.deepEqual(
      focusSet.facilities.filter((f) => f.passport_wave === 2).map((f) => f.id),
      ['1184', '303', '557', '370']
    );

    const SQL = await initSqlJs();
    const db = new SQL.Database(new Uint8Array(fs.readFileSync(DB_PATH)));
    try {
      assert.equal(validateFocusSetAgainstDb(focusSet, db), true);
    } finally {
      db.close();
    }
  });

  it('rejects unknown policy and facility IDs', () => {
    const focusSet = loadFocusSet();
    assert.throws(
      () =>
        validateFocusSetAgainstRecords(focusSet, {
          policyIds: focusSet.policies.slice(1).map((p) => p.id),
          facilityIds: focusSet.facilities.map((f) => f.id),
        }),
      /unknown policy ID/i
    );
    assert.throws(
      () =>
        validateFocusSetAgainstRecords(focusSet, {
          policyIds: focusSet.policies.map((p) => p.id),
          facilityIds: focusSet.facilities.slice(1).map((f) => f.id),
        }),
      /unknown facility ID/i
    );
  });

  it('rejects invalid schema_version, duplicate IDs, and bad cadence_days', () => {
    const badSchema = cloneValidManifest();
    badSchema.schema_version = '2.0.0';
    assert.throws(() => validateFocusSet(badSchema), /schema_version/i);

    const dupPolicy = cloneValidManifest();
    dupPolicy.policies.push({ ...dupPolicy.policies[0] });
    assert.throws(
      () => validateFocusSet(dupPolicy),
      /Duplicate Focus Set policy id/i
    );

    const dupFacility = cloneValidManifest();
    dupFacility.facilities.push({ ...dupFacility.facilities[0] });
    assert.throws(
      () => validateFocusSet(dupFacility),
      /Duplicate Focus Set facility id/i
    );

    const badWave = cloneValidManifest();
    badWave.facilities[0].passport_wave = 3;
    assert.throws(() => validateFocusSet(badWave), /passport_wave/i);

    for (const badInterval of [0, -90, 90.5, '90', null]) {
      const m = cloneValidManifest();
      m.cadence_days.policy = badInterval;
      assert.throws(() => validateFocusSet(m), /positive integer/i);
    }
  });
});

describe('Deterministic UTC Time Semantics', () => {
  it('computes exact UTC next_review_due matching maintenance-review formula', () => {
    assert.equal(computeNextReviewDue('2026-02-07', 90), '2026-05-08');
    assert.equal(computeNextReviewDue('2026-10-28', 90), '2027-01-26');
    assert.equal(computeNextReviewDue('2026-03-28', 180), '2026-09-24');
    // Leap-year vs non-leap-year boundaries
    assert.equal(computeNextReviewDue('2024-01-01', 90), '2024-03-31');
    assert.equal(computeNextReviewDue('2025-01-01', 90), '2025-04-01');
    assert.equal(computeNextReviewDue(null, 90), null);
    assert.equal(computeNextReviewDue('', 90), null);

    // Match scripts/maintenance-review.mjs UTC math exactly
    for (const d of ['2024-02-29', '2026-02-07', '2026-07-22', '2026-10-28']) {
      const expected = new Date(Date.parse(d) + 90 * 86400000)
        .toISOString()
        .slice(0, 10);
      assert.equal(computeNextReviewDue(d, 90), expected);
    }
  });

  it('rejects malformed calendar dates, bad intervals, and invalid tiers', () => {
    for (const badDate of [
      '2026-02-30',
      '2025-02-29',
      '2026-13-01',
      '2026-2-7',
      '2026-02-07T00:00:00Z',
      'not-a-date',
    ]) {
      assert.throws(() => parseStrictIsoDate(badDate), /Invalid/i);
      assert.throws(() => computeNextReviewDue(badDate, 90), /Invalid/i);
    }
    for (const badInterval of [0, -1, 1.5, '180']) {
      assert.throws(
        () => computeNextReviewDue('2026-03-28', badInterval),
        /positive integer/i
      );
    }
    assert.throws(
      () =>
        buildTimeSemantics({
          tier: 'archive',
          lastVerifiedAt: '2026-03-28',
          cadenceDays: 90,
        }),
      /Invalid curation_tier/i
    );
  });

  it('always emits next_review_due: null for baseline records', () => {
    const baseline = buildTimeSemantics({
      tier: 'baseline',
      publishedAt: '2022-08-16',
      lastVerifiedAt: '2026-07-22',
      cadenceDays: 90,
    });
    assert.deepEqual(baseline, {
      curation_tier: 'baseline',
      published_at: '2022-08-16',
      last_verified_at: '2026-07-22',
      next_review_due: null,
      valid_from: null,
      valid_to: null,
    });
  });

  it('is completely independent of wall-clock Date.now()', () => {
    const origDateNow = Date.now;
    try {
      Date.now = () => Date.UTC(2000, 0, 1);
      const a = buildTimeSemantics({
        tier: 'focus_set',
        publishedAt: '2022-08-16',
        lastVerifiedAt: '2026-07-22',
        cadenceDays: 90,
      });
      Date.now = () => Date.UTC(2099, 11, 31);
      const b = buildTimeSemantics({
        tier: 'focus_set',
        publishedAt: '2022-08-16',
        lastVerifiedAt: '2026-07-22',
        cadenceDays: 90,
      });
      assert.deepEqual(a, b);
      assert.equal(a.next_review_due, '2026-10-20');
    } finally {
      Date.now = origDateNow;
    }
  });
});
