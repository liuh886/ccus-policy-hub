import fs from 'node:fs';
import path from 'node:path';

export interface EvidenceAnchor {
  id: string;
  locator: string;
  exact_quote: string;
  state?: string;
  usable_as_reviewed_reference?: boolean;
  review?: {
    status?: string;
    reviewer?: string | null;
    method?: string;
    reviewed_at?: string | null;
  };
}

export interface EvidenceDocumentProjection {
  document_id: string;
  policy_id: string;
  file: string;
  storage?: string;
  title?: { en?: string; zh?: string };
  source_url?: string;
  external_uri?: string;
  source_language?: string;
  edition?: string | null;
  published_at?: string | null;
  source_current_through?: string | null;
  fetched_at?: string;
  coverage?: string;
  source_currentness_verified?: boolean;
  review?: {
    status?: string;
    reviewer?: string | null;
    method?: string;
    reviewed_at?: string | null;
  };
  anchors?: EvidenceAnchor[];
  gaps?: string[];
}

let cachedByPolicyId: Map<string, EvidenceDocumentProjection[]> | null = null;

function loadEvidenceByPolicyId(): Map<string, EvidenceDocumentProjection[]> {
  if (cachedByPolicyId) return cachedByPolicyId;

  const map = new Map<string, EvidenceDocumentProjection[]>();
  const evidenceDir = path.resolve(process.cwd(), 'public/data/evidence');
  const indexPath = path.join(evidenceDir, 'index.json');

  if (!fs.existsSync(indexPath)) {
    cachedByPolicyId = map;
    return map;
  }

  try {
    const indexData = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const records: Array<{ policy_id?: string; file?: string }> = Array.isArray(
      indexData?.records
    )
      ? indexData.records
      : [];

    for (const rec of records) {
      if (!rec.policy_id || !rec.file) continue;
      const docPath = path.join(evidenceDir, rec.file);
      if (!fs.existsSync(docPath)) continue;
      const doc = JSON.parse(
        fs.readFileSync(docPath, 'utf8')
      ) as EvidenceDocumentProjection;
      doc.file = rec.file;

      const list = map.get(rec.policy_id) ?? [];
      list.push(doc);
      map.set(rec.policy_id, list);
    }
  } catch {
    // Keep empty map if evidence projection is unavailable during isolated unit runs.
  }

  cachedByPolicyId = map;
  return map;
}

export function getEvidenceDocumentsForPolicy(
  policyId: string
): EvidenceDocumentProjection[] {
  return loadEvidenceByPolicyId().get(policyId) ?? [];
}
