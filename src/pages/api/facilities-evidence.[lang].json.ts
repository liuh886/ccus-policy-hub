import type { APIRoute } from 'astro';
import relationships from '../../../public/data/relationships.json';
import i18nDict from '../../data/i18n_dictionary.json';
import {
  getLocaleDataIndex,
  normalizeCountryName,
  normalizePolicySlug,
  type RelationshipRecord,
} from '../../lib/dataIndex';
import { isVerifiedProjectEvidence } from '../../lib/relationshipTrust.mjs';

export function getStaticPaths() {
  return [{ params: { lang: 'zh' } }, { params: { lang: 'en' } }];
}

export interface VerifiedFacilityEvidenceEntry {
  policyId: string;
  policyTitle: string;
  evidence: string;
  sourceUrl: string;
  updatedAt: string;
}

export interface FacilityInspectorExtras {
  fid?: string;
  operation?: string;
  suspensionDate?: string;
  fateOfCarbon?: string;
  storageType?: string;
}

export interface FacilitiesEvidencePayload {
  verifiedByFacility: Record<string, VerifiedFacilityEvidenceEntry[]>;
  jurisdictionalCountByCountry: Record<string, number>;
  extrasByFacility: Record<string, FacilityInspectorExtras>;
}

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang === 'en' ? 'en' : 'zh';
  const { facilities, policyById, policiesByCountry } =
    await getLocaleDataIndex(lang);
  const countryDict = i18nDict.countries as Record<string, string>;

  const verifiedByFacility: Record<string, VerifiedFacilityEvidenceEntry[]> =
    {};

  for (const row of relationships.records as Array<
    RelationshipRecord & { updated_at?: string | null }
  >) {
    if (!isVerifiedProjectEvidence(row)) continue;
    const facilityId = String(row.facility_id);
    const slug = normalizePolicySlug(row.policy_id);
    const policy = policyById.get(slug);
    const entry: VerifiedFacilityEvidenceEntry = {
      policyId: slug,
      policyTitle: policy?.data.title ?? slug,
      evidence: String(row.evidence ?? '').trim(),
      sourceUrl: String(row.source_url ?? '').trim(),
      updatedAt: String(row.updated_at ?? ''),
    };
    if (!verifiedByFacility[facilityId]) {
      verifiedByFacility[facilityId] = [];
    }
    verifiedByFacility[facilityId].push(entry);
  }

  for (const list of Object.values(verifiedByFacility)) {
    list.sort((a, b) => a.policyId.localeCompare(b.policyId));
  }

  const jurisdictionalCountByCountry: Record<string, number> = {};
  for (const [country, policies] of policiesByCountry.entries()) {
    jurisdictionalCountByCountry[country] = policies.length;
  }

  const extrasByFacility: Record<string, FacilityInspectorExtras> = {};
  for (const facility of facilities) {
    const d = facility.data;
    const extras: FacilityInspectorExtras = {};
    if (d.fid) extras.fid = d.fid;
    if (d.operation) extras.operation = d.operation;
    if (d.suspensionDate) extras.suspensionDate = d.suspensionDate;
    if (d.fateOfCarbon) extras.fateOfCarbon = d.fateOfCarbon;
    if (d.storageType) extras.storageType = d.storageType;
    if (Object.keys(extras).length > 0) {
      extrasByFacility[String(facility.id)] = extras;
    }

    // Map both canonical and localized country labels so client lookup always hits
    const canon = normalizeCountryName(d.country, countryDict);
    const count = policiesByCountry.get(canon)?.length ?? 0;
    if (canon && !(canon in jurisdictionalCountByCountry)) {
      jurisdictionalCountByCountry[canon] = count;
    }
    if (d.country && !(d.country in jurisdictionalCountByCountry)) {
      jurisdictionalCountByCountry[d.country] = count;
    }
  }

  const payload: FacilitiesEvidencePayload = {
    verifiedByFacility,
    jurisdictionalCountByCountry,
    extrasByFacility,
  };

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
