import fs from 'node:fs';
import path from 'node:path';
import {
  facilityCapacity,
  normalizeFacilityStatus,
  normalizeFacilityType,
} from '../../src/lib/capacityMetrics.mjs';
import {
  buildProjectLandscape,
  COMMITTED_STATUSES,
  PIPELINE_STATUSES,
} from '../../src/lib/projectLandscape.mjs';
import { summarizeRelationships } from '../../src/lib/relationshipTrust.mjs';
import { sha256 } from './crypto-utils.mjs';
import { pruneStaleFiles } from './publish-clean.mjs';

const SCORE_DIMENSIONS = [
  'incentive',
  'statutory',
  'market',
  'strategic',
  'mrv',
];
const PILLAR_KEYS = [
  'pore_space_rights',
  'liability_transfer',
  'liability_period',
  'financial_assurance',
  'permitting_lead_time',
  'co2_definition',
  'cross_border_rules',
];
const ALL_STATUS_KEYS = [
  'operational',
  'under-construction',
  'planned',
  'cancelled',
  'suspended',
  'decommissioned',
];

const round3 = (value) => Math.round((Number(value) || 0) * 1000) / 1000;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const nonEmpty = (value) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
};

function toLandscapeRecord(facility) {
  return {
    id: facility.id,
    country: facility.country,
    status: facility.status,
    estimatedCapacity: facility.estimated_capacity,
    announcedCapacityMin: facility.announced_capacity_min,
    announcedCapacityMax: facility.announced_capacity_max,
    region: facility.i18n?.en?.region || facility.i18n?.zh?.region || '',
    type: facility.i18n?.en?.type || facility.i18n?.zh?.type || '',
    sector: facility.i18n?.en?.sector || facility.i18n?.zh?.sector || '',
  };
}

function emptyBucket() {
  return {
    total_records: 0,
    pipeline_count: 0,
    committed_count: 0,
    inactive_count: 0,
    pipeline_capacity: 0,
    committed_capacity: 0,
    capacity_records: 0,
    operational: 0,
    under_construction: 0,
    planned: 0,
  };
}

function addToBucket(bucket, status, capacity) {
  bucket.total_records += 1;
  if (PIPELINE_STATUSES.has(status)) {
    bucket.pipeline_count += 1;
    bucket.pipeline_capacity += capacity;
    if (capacity > 0) bucket.capacity_records += 1;
    if (status === 'operational') bucket.operational += 1;
    else if (status === 'under-construction') bucket.under_construction += 1;
    else if (status === 'planned') bucket.planned += 1;
    if (COMMITTED_STATUSES.has(status)) {
      bucket.committed_count += 1;
      bucket.committed_capacity += capacity;
    }
  } else {
    bucket.inactive_count += 1;
  }
}

function sortByDeploymentThenName(keyField) {
  return (a, b) =>
    b.pipeline_capacity_mtpa - a.pipeline_capacity_mtpa ||
    b.pipeline_count - a.pipeline_count ||
    b.total_records - a.total_records ||
    a[keyField].localeCompare(b[keyField]);
}

function primaryRegionForCounts(regionCountMap) {
  if (!regionCountMap || regionCountMap.size === 0) return null;
  return [...regionCountMap.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  )[0][0];
}

export function buildFacilitiesDistribution({
  dataAsOf,
  sourceDbSha256,
  facilities,
  countries,
  relationships,
}) {
  const landscapeRecords = facilities.map(toLandscapeRecord);
  const landscape = buildProjectLandscape(landscapeRecords);

  const zhNameByCountry = new Map(
    countries.map((c) => [c.id, nonEmpty(c.i18n?.zh?.name)])
  );

  const facilityCountryById = new Map(
    facilities.map((f) => [String(f.id), f.country])
  );
  const relationshipsByCountry = new Map();
  const linkedFacilityIdsByCountry = new Map();
  for (const rel of relationships) {
    const country = facilityCountryById.get(String(rel.facility_id));
    if (!country) continue;
    let relList = relationshipsByCountry.get(country);
    if (!relList) {
      relList = [];
      relationshipsByCountry.set(country, relList);
    }
    relList.push(rel);
    let facSet = linkedFacilityIdsByCountry.get(country);
    if (!facSet) {
      facSet = new Set();
      linkedFacilityIdsByCountry.set(country, facSet);
    }
    facSet.add(String(rel.facility_id));
  }

  const globalByStatus = Object.fromEntries(
    ALL_STATUS_KEYS.map((key) => [key, { count: 0, capacity: 0 }])
  );
  const precisionCounts = new Map();
  const regionBuckets = new Map();
  const countryBuckets = new Map();
  const countryRegionCounts = new Map();
  const typeBuckets = new Map();
  const sectorBuckets = new Map();

  for (let i = 0; i < facilities.length; i++) {
    const facility = facilities[i];
    const mapped = landscapeRecords[i];
    const status = normalizeFacilityStatus(mapped.status) || 'other';
    const capacity = facilityCapacity(mapped);

    const statusKey = Object.prototype.hasOwnProperty.call(
      globalByStatus,
      status
    )
      ? status
      : 'other';
    if (!globalByStatus[statusKey]) {
      globalByStatus[statusKey] = { count: 0, capacity: 0 };
    }
    globalByStatus[statusKey].count += 1;
    globalByStatus[statusKey].capacity += capacity;

    const precision = nonEmpty(facility.precision) ?? 'unknown';
    precisionCounts.set(precision, (precisionCounts.get(precision) ?? 0) + 1);

    const regionName =
      nonEmpty(mapped.region) ?? nonEmpty(mapped.country) ?? 'Unspecified';
    if (!regionBuckets.has(regionName)) {
      regionBuckets.set(regionName, emptyBucket());
    }
    addToBucket(regionBuckets.get(regionName), status, capacity);

    const countryName = nonEmpty(mapped.country) ?? 'Unspecified';
    if (!countryBuckets.has(countryName)) {
      countryBuckets.set(countryName, emptyBucket());
    }
    addToBucket(countryBuckets.get(countryName), status, capacity);

    if (nonEmpty(mapped.region)) {
      let counts = countryRegionCounts.get(countryName);
      if (!counts) {
        counts = new Map();
        countryRegionCounts.set(countryName, counts);
      }
      counts.set(mapped.region, (counts.get(mapped.region) ?? 0) + 1);
    }

    const typeKey = normalizeFacilityType(mapped.type) ?? 'other';
    if (!typeBuckets.has(typeKey)) {
      typeBuckets.set(typeKey, emptyBucket());
    }
    addToBucket(typeBuckets.get(typeKey), status, capacity);

    const sectorName = nonEmpty(mapped.sector) ?? 'Unspecified';
    if (!sectorBuckets.has(sectorName)) {
      sectorBuckets.set(sectorName, emptyBucket());
    }
    addToBucket(sectorBuckets.get(sectorName), status, capacity);
  }

  const byRegion = [...regionBuckets.entries()]
    .map(([region, bucket]) => ({
      region,
      total_records: bucket.total_records,
      pipeline_count: bucket.pipeline_count,
      committed_count: bucket.committed_count,
      inactive_count: bucket.inactive_count,
      pipeline_capacity_mtpa: round3(bucket.pipeline_capacity),
      committed_capacity_mtpa: round3(bucket.committed_capacity),
      capacity_records: bucket.capacity_records,
      by_status: {
        operational: bucket.operational,
        under_construction: bucket.under_construction,
        planned: bucket.planned,
      },
    }))
    .sort(sortByDeploymentThenName('region'));

  const byCountry = [...countryBuckets.entries()]
    .map(([country, bucket]) => {
      const relSummary = summarizeRelationships(
        relationshipsByCountry.get(country) ?? []
      );
      return {
        country,
        name_zh: zhNameByCountry.get(country) ?? null,
        primary_region: primaryRegionForCounts(
          countryRegionCounts.get(country)
        ),
        total_records: bucket.total_records,
        pipeline_count: bucket.pipeline_count,
        committed_count: bucket.committed_count,
        inactive_count: bucket.inactive_count,
        pipeline_capacity_mtpa: round3(bucket.pipeline_capacity),
        committed_capacity_mtpa: round3(bucket.committed_capacity),
        capacity_records: bucket.capacity_records,
        by_status: {
          operational: bucket.operational,
          under_construction: bucket.under_construction,
          planned: bucket.planned,
        },
        policy_links: {
          linked_facilities: linkedFacilityIdsByCountry.get(country)?.size ?? 0,
          country_level: relSummary.country_level,
          subnational_level: relSummary.subnational_level,
          verified_project_evidence: relSummary.verified_project_evidence,
        },
      };
    })
    .sort(sortByDeploymentThenName('country'));

  const byType = [...typeBuckets.entries()]
    .map(([type, bucket]) => ({
      type,
      total_records: bucket.total_records,
      pipeline_count: bucket.pipeline_count,
      committed_count: bucket.committed_count,
      inactive_count: bucket.inactive_count,
      pipeline_capacity_mtpa: round3(bucket.pipeline_capacity),
      committed_capacity_mtpa: round3(bucket.committed_capacity),
    }))
    .sort(sortByDeploymentThenName('type'));

  const bySector = [...sectorBuckets.entries()]
    .map(([sector, bucket]) => ({
      sector,
      total_records: bucket.total_records,
      pipeline_count: bucket.pipeline_count,
      committed_count: bucket.committed_count,
      inactive_count: bucket.inactive_count,
      pipeline_capacity_mtpa: round3(bucket.pipeline_capacity),
      committed_capacity_mtpa: round3(bucket.committed_capacity),
    }))
    .sort(sortByDeploymentThenName('sector'));

  const sortedPrecision = Object.fromEntries(
    [...precisionCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  );
  const formattedStatus = Object.fromEntries(
    Object.entries(globalByStatus).map(([status, entry]) => [
      status,
      {
        count: entry.count,
        capacity_mtpa: round3(entry.capacity),
      },
    ])
  );

  return {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    methodology: {
      capacity_unit: 'Mtpa',
      pipeline_statuses: ['operational', 'under-construction', 'planned'],
      committed_statuses: ['operational', 'under-construction'],
      inactive_statuses: ['cancelled', 'suspended', 'decommissioned'],
      capacity_rule:
        'estimated_capacity when > 0, else midpoint of announced_capacity_min/max, else single announced bound, else 0',
      snapshot_only: true,
      caveats: [
        'Project-record capacity aggregates published component records (capture, transport, T&S, storage, full-chain, CCU) and must not be interpreted as net deliverable capture or geological storage capacity.',
        'Current status counts reflect the published snapshot, not a historical status reconstruction.',
        'Country and subnational policy links indicate geographic context rather than verified project-specific legal applicability.',
        'Coordinate precision varies across exact, state, and country-level anchors; consult /data/facilities.json for record-level precision.',
      ],
    },
    global: {
      total_records: facilities.length,
      pipeline_count: landscape.activeCount,
      committed_count: landscape.committedCount,
      inactive_count: landscape.excludedCount,
      pipeline_capacity_mtpa: round3(landscape.activeCapacity),
      committed_capacity_mtpa: round3(landscape.committedCapacity),
      committed_count_share_pct: round2(landscape.committedCountShare),
      committed_capacity_share_pct: round2(landscape.committedCapacityShare),
      capacity_coverage: {
        records_with_capacity: landscape.capacityCoverage.count,
        active_records: landscape.capacityCoverage.total,
        share_pct: round2(landscape.capacityCoverage.share),
      },
      by_status: formattedStatus,
      coordinate_precision: sortedPrecision,
    },
    by_region: byRegion,
    by_country: byCountry,
    by_type: byType,
    by_sector: bySector,
  };
}

export function buildPoliciesIndex({
  baseUrl,
  dataAsOf,
  sourceDbSha256,
  policies,
  relationships,
  contextIndex,
  evidenceIndex,
}) {
  const relsByPolicy = new Map();
  for (const rel of relationships) {
    let list = relsByPolicy.get(rel.policy_id);
    if (!list) {
      list = [];
      relsByPolicy.set(rel.policy_id, list);
    }
    list.push(rel);
  }

  const contextsByPolicy = new Map();
  for (const entry of contextIndex.records ?? []) {
    for (const policyId of entry.policy_ids ?? []) {
      let list = contextsByPolicy.get(policyId);
      if (!list) {
        list = [];
        contextsByPolicy.set(policyId, list);
      }
      list.push({
        id: entry.id,
        kind: entry.kind,
        lang: entry.lang,
        json: `${baseUrl}/data/context/${entry.json}`,
        markdown: `${baseUrl}/data/context/${entry.markdown}`,
      });
    }
  }
  for (const list of contextsByPolicy.values()) {
    list.sort(
      (a, b) => a.id.localeCompare(b.id) || a.lang.localeCompare(b.lang)
    );
  }

  const evidenceByPolicy = new Map();
  for (const entry of evidenceIndex.records ?? []) {
    let list = evidenceByPolicy.get(entry.policy_id);
    if (!list) {
      list = [];
      evidenceByPolicy.set(entry.policy_id, list);
    }
    list.push({
      document_id: entry.document_id,
      file: `${baseUrl}/data/evidence/${entry.file}`,
      review_status: entry.review_status,
      coverage: entry.coverage,
      source_language: entry.source_language,
    });
  }
  for (const list of evidenceByPolicy.values()) {
    list.sort((a, b) => a.document_id.localeCompare(b.document_id));
  }

  const byCountryMap = new Map();
  const byCategoryMap = new Map();
  const byStatusMap = new Map();
  const byReviewStatus = { verified: 0, draft: 0, other: 0 };
  let withContextBundle = 0;
  let withFrozenEvidenceVerified = 0;
  let withFrozenEvidenceDraft = 0;

  const sortedPolicies = [...policies].sort(
    (a, b) =>
      String(a.country || '').localeCompare(String(b.country || '')) ||
      (Number(b.year) || 0) - (Number(a.year) || 0) ||
      String(a.id).localeCompare(String(b.id))
  );

  const records = sortedPolicies.map((policy) => {
    const country = nonEmpty(policy.country) ?? 'Unspecified';
    const category = nonEmpty(policy.category) ?? 'Unspecified';
    const status = nonEmpty(policy.status) ?? 'Unspecified';
    const reviewStatus = nonEmpty(policy.review_status);

    let countryStats = byCountryMap.get(country);
    if (!countryStats) {
      countryStats = { country, total: 0, verified: 0, draft: 0 };
      byCountryMap.set(country, countryStats);
    }
    countryStats.total += 1;
    if (reviewStatus === 'verified') {
      countryStats.verified += 1;
      byReviewStatus.verified += 1;
    } else if (reviewStatus === 'draft') {
      countryStats.draft += 1;
      byReviewStatus.draft += 1;
    } else {
      byReviewStatus.other += 1;
    }

    byCategoryMap.set(category, (byCategoryMap.get(category) ?? 0) + 1);
    byStatusMap.set(status, (byStatusMap.get(status) ?? 0) + 1);

    const scores = Object.fromEntries(
      SCORE_DIMENSIONS.map((dim) => {
        const val = policy.analysis?.[dim]?.score;
        return [dim, typeof val === 'number' ? val : null];
      })
    );

    const relSummary = summarizeRelationships(
      relsByPolicy.get(policy.id) ?? []
    );
    const contextBundles = contextsByPolicy.get(policy.id) ?? [];
    const evidenceDocuments = evidenceByPolicy.get(policy.id) ?? [];

    if (contextBundles.length > 0) withContextBundle += 1;
    if (evidenceDocuments.some((doc) => doc.review_status === 'verified')) {
      withFrozenEvidenceVerified += 1;
    } else if (evidenceDocuments.some((doc) => doc.review_status === 'draft')) {
      withFrozenEvidenceDraft += 1;
    }

    return {
      id: policy.id,
      country,
      year: typeof policy.year === 'number' ? policy.year : null,
      status: nonEmpty(policy.status),
      category: nonEmpty(policy.category),
      review_status: reviewStatus,
      legal_weight: nonEmpty(policy.legal_weight),
      pub_date: nonEmpty(policy.pub_date),
      last_audit_date: nonEmpty(policy.provenance_last_audit_date),
      title: {
        en: nonEmpty(policy.i18n?.en?.title),
        zh: nonEmpty(policy.i18n?.zh?.title),
      },
      scope: {
        en: nonEmpty(policy.i18n?.en?.scope),
        zh: nonEmpty(policy.i18n?.zh?.scope),
      },
      scores,
      source: {
        name: nonEmpty(policy.source),
        url: nonEmpty(policy.url),
      },
      facility_links: {
        total: relSummary.total,
        country_level: relSummary.country_level,
        subnational_level: relSummary.subnational_level,
        verified_project_evidence: relSummary.verified_project_evidence,
      },
      drilldown: {
        detail_url_en: `${baseUrl}/en/policy/${policy.id}/`,
        detail_url_zh: `${baseUrl}/policy/${policy.id}/`,
        context_bundles: contextBundles,
        evidence_documents: evidenceDocuments,
      },
    };
  });

  const byCountry = [...byCountryMap.values()].sort(
    (a, b) => b.total - a.total || a.country.localeCompare(b.country)
  );
  const byCategory = [...byCategoryMap.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  const byStatus = [...byStatusMap.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));

  return {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    methodology: {
      evidence_level: 'record_summary',
      source_currentness_verified: false,
      caveats: [
        'Records in this index are maintained summaries, not verified current legal text or project eligibility determinations.',
        'Analytical scores are structured research judgements; inspect /data/policies.json, context bundles, or frozen source evidence before citing clauses.',
        'Missing translations remain null rather than synthesized text.',
        'Country and subnational facility links provide geographic context; only verified_project_evidence reflects directly evidenced project links.',
      ],
    },
    count: records.length,
    stats: {
      by_country: byCountry,
      by_category: byCategory,
      by_status: byStatus,
      by_review_status: byReviewStatus,
      with_context_bundle: withContextBundle,
      with_frozen_evidence_verified: withFrozenEvidenceVerified,
      with_frozen_evidence_draft: withFrozenEvidenceDraft,
    },
    records,
  };
}

export function buildCountriesBrief({
  baseUrl,
  dataAsOf,
  sourceDbSha256,
  countries,
  policiesIndex,
  facilitiesDistribution,
}) {
  const facilityByCountry = new Map(
    facilitiesDistribution.by_country.map((entry) => [entry.country, entry])
  );
  const policiesByCountry = new Map();
  for (const policy of policiesIndex.records) {
    let list = policiesByCountry.get(policy.country);
    if (!list) {
      list = [];
      policiesByCountry.set(policy.country, list);
    }
    list.push(policy);
  }

  const sortedCountries = [...countries].sort((a, b) =>
    String(a.id).localeCompare(String(b.id))
  );

  const records = sortedCountries.map((country) => {
    const countryPolicies = policiesByCountry.get(country.id) ?? [];
    const verifiedCount = countryPolicies.filter(
      (p) => p.review_status === 'verified'
    ).length;
    const draftCount = countryPolicies.filter(
      (p) => p.review_status === 'draft'
    ).length;
    const categories = [
      ...new Set(countryPolicies.map((p) => p.category).filter(Boolean)),
    ].sort();
    const policyIds = countryPolicies.map((p) => p.id);

    const fac = facilityByCountry.get(country.id);
    const enPillars = country.i18n?.en?.regulatory_pillars ?? {};
    const zhPillars = country.i18n?.zh?.regulatory_pillars ?? {};
    const documentedPillars = PILLAR_KEYS.filter(
      (key) => nonEmpty(enPillars[key]) || nonEmpty(zhPillars[key])
    );

    return {
      id: country.id,
      name: {
        en: nonEmpty(country.i18n?.en?.name) ?? country.id,
        zh: nonEmpty(country.i18n?.zh?.name),
      },
      profile_region: nonEmpty(country.region),
      primary_facility_region: fac?.primary_region ?? null,
      targets: {
        net_zero_year: country.net_zero_year ?? null,
        capture_2030: country.capture_2030 ?? null,
        storage_2050: country.storage_2050 ?? null,
      },
      documented_pillars: documentedPillars,
      policies: {
        total: countryPolicies.length,
        verified: verifiedCount,
        draft: draftCount,
        categories,
        policy_ids: policyIds,
      },
      facilities: {
        total_records: fac?.total_records ?? 0,
        pipeline_count: fac?.pipeline_count ?? 0,
        committed_count: fac?.committed_count ?? 0,
        inactive_count: fac?.inactive_count ?? 0,
        pipeline_capacity_mtpa: fac?.pipeline_capacity_mtpa ?? 0,
        committed_capacity_mtpa: fac?.committed_capacity_mtpa ?? 0,
        by_status: fac?.by_status ?? {
          operational: 0,
          under_construction: 0,
          planned: 0,
        },
      },
      verified_project_evidence_links:
        fac?.policy_links?.verified_project_evidence ?? 0,
      last_audit_date: nonEmpty(country.provenance_last_audit_date),
    };
  });

  return {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    methodology: {
      capacity_unit: 'Mtpa',
      snapshot_only: true,
      full_profiles_file: `${baseUrl}/data/countries.json`,
      caveats: [
        'Covers maintained country governance profiles; consult /data/summary/facilities-distribution.json for jurisdictions with facilities outside the 65 country profiles.',
        'Full bilingual regulatory pillar descriptions are published in /data/countries.json.',
        'Project-record capacity aggregates component records and is not net capture or storage capacity.',
      ],
    },
    count: records.length,
    records,
  };
}

export function summaryFiles({
  baseUrl,
  dataAsOf,
  sourceDbSha256,
  policies,
  facilities,
  countries,
  relationships,
  contextIndex,
  evidenceIndex,
}) {
  const facilitiesDistribution = buildFacilitiesDistribution({
    dataAsOf,
    sourceDbSha256,
    facilities,
    countries,
    relationships,
  });
  const policiesIndex = buildPoliciesIndex({
    baseUrl,
    dataAsOf,
    sourceDbSha256,
    policies,
    relationships,
    contextIndex,
    evidenceIndex,
  });
  const countriesBrief = buildCountriesBrief({
    baseUrl,
    dataAsOf,
    sourceDbSha256,
    countries,
    policiesIndex,
    facilitiesDistribution,
  });

  const slices = [
    {
      id: 'countries-brief',
      file: 'countries-brief.json',
      schema: '../schemas/countries-brief.schema.json',
      record_count: countriesBrief.count,
      description:
        'Compact per-country rollup joining governance targets, pillar coverage, policy inventory, and facility deployment',
      payload: countriesBrief,
    },
    {
      id: 'facilities-distribution',
      file: 'facilities-distribution.json',
      schema: '../schemas/facilities-distribution.schema.json',
      record_count: facilitiesDistribution.global.total_records,
      description:
        'Global CCUS project-record distribution by status, region, country, facility type, and sector',
      payload: facilitiesDistribution,
    },
    {
      id: 'policies-index',
      file: 'policies-index.json',
      schema: '../schemas/policies-index.schema.json',
      record_count: policiesIndex.count,
      description:
        'Compact bilingual CCUS policy directory with scores, review status, relationship counts, and evidence drilldown links',
      payload: policiesIndex,
    },
  ];

  const outputs = new Map();
  const indexRecords = [];
  for (const slice of slices) {
    const content = JSON.stringify(slice.payload, null, 2) + '\n';
    const bytes = Buffer.from(content, 'utf8');
    outputs.set(slice.file, content);
    indexRecords.push({
      id: slice.id,
      file: slice.file,
      schema: slice.schema,
      sha256: sha256(bytes),
      bytes: bytes.length,
      record_count: slice.record_count,
      description: slice.description,
    });
  }

  const indexPayload = {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    count: indexRecords.length,
    records: indexRecords,
  };
  outputs.set('index.json', JSON.stringify(indexPayload, null, 2) + '\n');

  return outputs;
}

export function publishSummaryFiles(outputs, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [relative, content] of outputs) {
    const target = path.join(outDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }
  pruneStaleFiles(outDir, outputs);
}
