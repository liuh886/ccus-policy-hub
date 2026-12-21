/**
 * map-stories.test.mjs
 *
 * Evidence-grounded integrity audit for src/data/mapStories.ts:
 * - Every spotlight facility ID must exist with valid coordinates.
 * - Every referenced policy evidence link must be a genuine human-verified
 *   `link_type=evidence` record in public/data/relationships.json.
 * - Camera zoom never exceeds maxZoom, and country-precision chapters obey
 *   honest zoom ceilings.
 * - Every story step matches > 0 facilities identically across both zh & en.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAP_STORIES,
  getMapStoryById,
  getMapStoryStep,
} from '../src/data/mapStories.ts';
import { hasRenderableCoordinates } from '../src/lib/dataIndexCore.mjs';
import { filterFacilities } from '../src/lib/facilityListQuery.mjs';
import { isVerifiedProjectEvidence } from '../src/lib/relationshipTrust.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const facilitiesData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/data/facilities.json'), 'utf8')
);
const relationshipsData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/data/relationships.json'), 'utf8')
);

const facilityById = new Map(
  facilitiesData.records.map((r) => [String(r.id), r])
);

const verifiedEvidencePairs = new Set(
  relationshipsData.records
    .filter((row) => isVerifiedProjectEvidence(row))
    .map((row) => `${row.policy_id}::${row.facility_id}`)
);

const verifiedFacilityIds = new Set(
  relationshipsData.records
    .filter((row) => isVerifiedProjectEvidence(row))
    .map((row) => String(row.facility_id))
);

function buildSyntheticLocaleItems(lang) {
  return facilitiesData.records.map((rec) => {
    const loc = rec.i18n?.[lang] ?? {};
    const statusMap = {
      Operational: '运行中',
      'Under construction': '建设中',
      Planned: '计划中',
      Cancelled: '已取消',
      Suspended: '已中止',
      Decommissioned: '已退役',
    };
    const countryZhMap = {
      China: '中国',
      'United States': '美国',
      Canada: '加拿大',
      Norway: '挪威',
      'United Kingdom': '英国',
    };
    return {
      id: String(rec.id),
      name: loc.name || '',
      country:
        lang === 'zh' ? countryZhMap[rec.country] || rec.country : rec.country,
      region: loc.region || '',
      sector: loc.sector || '',
      type: loc.type || '',
      status: lang === 'zh' ? statusMap[rec.status] || rec.status : rec.status,
      estimatedCapacity: rec.estimated_capacity,
      announcedCapacityMax: rec.announced_capacity_max,
      announcement: loc.announcement || '',
      hub: loc.hub || '',
      partners: '',
      operator: loc.operator || '',
      phase: loc.phase || '',
      precision: rec.precision || 'country',
    };
  });
}

describe('MAP_STORIES evidence & spatial integrity', () => {
  it('resolves stories and clamps out-of-range step indices cleanly', () => {
    assert.ok(MAP_STORIES.length >= 3);
    assert.strictEqual(getMapStoryById('nonexistent'), null);
    const clamped = getMapStoryStep('verified-evidence', 999);
    assert.ok(clamped);
    assert.strictEqual(clamped.index, clamped.story.steps.length - 1);
  });

  it('every spotlight facility exists and has renderable coordinates', () => {
    for (const story of MAP_STORIES) {
      for (const step of story.steps) {
        for (const id of step.spotlightIds) {
          const rec = facilityById.get(String(id));
          assert.ok(
            rec,
            `Story ${story.id}/${step.id} references missing facility ${id}`
          );
          assert.ok(
            hasRenderableCoordinates([rec.lat, rec.lng]),
            `Story ${story.id}/${step.id} facility ${id} lacks renderable coordinates`
          );
        }
      }
    }
  });

  it('every story evidenceRef is a verified direct project evidence link in relationships.json', () => {
    let checked = 0;
    for (const story of MAP_STORIES) {
      for (const step of story.steps) {
        for (const ref of step.evidenceRefs ?? []) {
          const key = `${ref.policyId}::${ref.facilityId}`;
          assert.ok(
            verifiedEvidencePairs.has(key),
            `Story ${story.id}/${step.id} cites unverified or non-evidence pair ${key}`
          );
          checked += 1;
        }
      }
    }
    assert.ok(
      checked >= 10,
      `Expected at least 10 verified citations, got ${checked}`
    );
  });

  it('enforces honest camera zoom bounds for approximate precision tiers', () => {
    for (const story of MAP_STORIES) {
      for (const step of story.steps) {
        assert.ok(
          step.camera.zoom <= step.camera.maxZoom,
          `Story ${story.id}/${step.id} zoom (${step.camera.zoom}) exceeds maxZoom (${step.camera.maxZoom})`
        );
        if (step.precisionTier === 'mixed-country') {
          assert.ok(
            step.camera.maxZoom <= 6.0,
            `Story ${story.id}/${step.id} has mixed-country precision but maxZoom=${step.camera.maxZoom} > 6.0`
          );
        }
      }
    }
  });

  it('every story step matches non-empty identical facility counts across zh and en', () => {
    const enItems = buildSyntheticLocaleItems('en');
    const zhItems = buildSyntheticLocaleItems('zh');

    for (const story of MAP_STORIES) {
      for (const step of story.steps) {
        const filterObj = {
          ...step.filter,
          evidenceFacilityIds: verifiedFacilityIds,
        };
        const enMatched = filterFacilities(enItems, filterObj);
        const zhMatched = filterFacilities(zhItems, filterObj);
        assert.ok(
          enMatched.length > 0,
          `Story ${story.id}/${step.id} matched 0 facilities in en`
        );
        assert.strictEqual(
          zhMatched.length,
          enMatched.length,
          `Story ${story.id}/${step.id} zh (${zhMatched.length}) != en (${enMatched.length})`
        );
      }
    }
  });
});
