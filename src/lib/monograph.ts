export interface MonographStats {
  chapters: number;
  sections: number;
  parts: number;
  ledger_entries: number;
  projects: number;
  policies: number;
}

export interface MonographQuickRoute {
  label_zh: string;
  label_en: string;
  href: string;
}

export interface MonographPart {
  code: string;
  name: string;
  range: [number, number];
}

export interface MonographChapter {
  number: number;
  id: string;
  deep_link: string;
  title: string;
  question: string;
  summary: string;
  section_count: number;
  tables: number[];
}

export interface MonographManifest {
  schema_version: string;
  id: string;
  title_zh: string;
  title_en: string;
  summary_zh: string;
  summary_en: string;
  version: string;
  updated_at: string;
  entry_url: string;
  source_html_sha256: string;
  stats: MonographStats;
  quick_routes: MonographQuickRoute[];
  parts: MonographPart[];
  chapters: MonographChapter[];
}

/**
 * Resolve a monograph-relative URL against Astro's `SITE_BASE` without
 * introducing hardcoded root paths or duplicated base segments.
 */
export function resolveMonographUrl(siteBase: string, target: string): string {
  const cleanTarget = String(target || '').trim();
  if (/^https?:\/\//i.test(cleanTarget)) {
    return cleanTarget;
  }
  const cleanBase = String(siteBase || '')
    .trim()
    .replace(/\/+$/, '');
  const relative = cleanTarget.replace(/^\/+/, '');
  if (!relative) {
    return cleanBase ? `${cleanBase}/` : '/';
  }
  if (
    cleanBase &&
    (relative === cleanBase.replace(/^\/+/, '') ||
      relative.startsWith(`${cleanBase.replace(/^\/+/, '')}/`))
  ) {
    return `/${relative}`;
  }
  return cleanBase ? `${cleanBase}/${relative}` : `/${relative}`;
}
