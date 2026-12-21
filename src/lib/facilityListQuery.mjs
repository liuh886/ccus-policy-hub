/**
 * facilityListQuery.mjs
 *
 * Pure filter / sort / paginate / stats helpers for the facilities
 * directory and synchronized facility map. Kept dependency-free so both the
 * browser bundle and Node unit tests can use them, and so the "full dataset"
 * contract is regression guarded (see facility-list-query.test.mjs).
 */

export function classifyFacilityStatusCategory(status) {
  if (status === '运行中' || status === 'Operational') {
    return 'operational';
  }
  if (status === '建设中' || status === 'Under construction') {
    return 'construction';
  }
  if (status === '计划中' || status === 'Planned') {
    return 'planned';
  }
  return 'inactive';
}

export function facilityCapacity(item) {
  return (
    Number(item?.estimatedCapacity) || Number(item?.announcedCapacityMax) || 0
  );
}

export function facilityYear(item) {
  const year = parseInt(String(item?.announcement ?? ''), 10);
  return Number.isFinite(year) ? year : 9999;
}

function searchHaystack(item) {
  return [
    item?.name,
    item?.hub,
    item?.partners,
    item?.operator,
    item?.country,
    item?.region,
  ].map((value) => String(value ?? '').toLowerCase());
}

function isPointInBounds(coords, bounds) {
  if (!Array.isArray(coords) || coords.length < 2) return false;
  if (!Array.isArray(bounds) || bounds.length < 4) return true;
  const lat = Number(coords[0]);
  const lng = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;

  const [west, south, east, north] = bounds.map(Number);
  if (
    !Number.isFinite(west) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(north)
  ) {
    return true;
  }

  const inLat = lat >= south && lat <= north;
  const inLng =
    west <= east ? lng >= west && lng <= east : lng >= west || lng <= east;
  return inLat && inLng;
}

export function filterFacilities(items, filters = {}) {
  const query = String(filters.q ?? '')
    .trim()
    .toLowerCase();
  const country = filters.country || '';
  const countries =
    Array.isArray(filters.countries) && filters.countries.length > 0
      ? new Set(filters.countries)
      : null;
  const status = filters.status || '';
  const statusGroup = filters.statusGroup || '';
  const statusCategories =
    filters.statusCategories instanceof Set
      ? filters.statusCategories
      : Array.isArray(filters.statusCategories)
        ? new Set(filters.statusCategories)
        : null;
  const sector = filters.sector || '';
  const type = filters.type || '';
  const hub = String(filters.hub ?? '').trim();
  const hubLower = hub.toLowerCase();
  const hubs =
    Array.isArray(filters.hubs) && filters.hubs.length > 0
      ? new Set(filters.hubs.map((h) => String(h).trim().toLowerCase()))
      : null;
  const hubOnly = Boolean(filters.hubOnly);
  const evidenceOnly = Boolean(filters.evidenceOnly);
  const evidenceIds =
    filters.evidenceFacilityIds instanceof Set
      ? filters.evidenceFacilityIds
      : Array.isArray(filters.evidenceFacilityIds)
        ? new Set(filters.evidenceFacilityIds.map(String))
        : null;
  const exactOnly = Boolean(filters.exactOnly);
  const idSet =
    filters.ids instanceof Set
      ? filters.ids
      : Array.isArray(filters.ids) && filters.ids.length > 0
        ? new Set(filters.ids.map(String))
        : null;
  const bounds =
    Array.isArray(filters.bounds) && filters.bounds.length === 4
      ? filters.bounds
      : null;
  const coordsById =
    filters.coordsById instanceof Map ? filters.coordsById : null;

  return (items ?? []).filter((item) => {
    const id = String(item?.id ?? '');

    if (idSet && !idSet.has(id)) return false;

    const matchesSearch =
      !query || searchHaystack(item).some((value) => value.includes(query));
    if (!matchesSearch) return false;

    if (country && item?.country !== country) return false;
    if (countries && !countries.has(item?.country)) return false;

    if (status && item?.status !== status) return false;
    const category = classifyFacilityStatusCategory(item?.status);
    if (
      statusGroup === 'committed' &&
      category !== 'operational' &&
      category !== 'construction'
    ) {
      return false;
    }
    if (statusCategories && !statusCategories.has(category)) return false;

    if (sector && item?.sector !== sector) return false;
    if (type && item?.type !== type) return false;

    const itemHub = String(item?.hub ?? '').trim();
    const itemHubLower = itemHub.toLowerCase();
    if (hubOnly && !itemHub) return false;
    if (hub) {
      if (hub === '__any__') {
        if (!itemHub) return false;
      } else if (itemHubLower !== hubLower) {
        return false;
      }
    }
    if (hubs && !hubs.has(itemHubLower)) return false;

    if (exactOnly && item?.precision !== 'exact') return false;

    if (evidenceOnly) {
      if (!evidenceIds || !evidenceIds.has(id)) return false;
    }

    if (bounds && coordsById) {
      const coords = coordsById.get(id);
      if (!isPointInBounds(coords, bounds)) return false;
    }

    return true;
  });
}

export function sortFacilityItems(items, sortValue = 'default') {
  if (sortValue === 'capacity-desc') {
    return [...items].sort((a, b) => facilityCapacity(b) - facilityCapacity(a));
  }
  if (sortValue === 'year-asc') {
    return [...items].sort((a, b) => facilityYear(a) - facilityYear(b));
  }
  return items;
}

export function paginateFacilities(items, page, pageSize) {
  const size = Math.max(1, Number(pageSize) || 1);
  const total = Math.max(1, Math.ceil((items?.length ?? 0) / size));
  const safePage = Math.min(Math.max(1, Number(page) || 1), total);
  const start = (safePage - 1) * size;
  return {
    page: safePage,
    total,
    items: (items ?? []).slice(start, start + size),
  };
}

export function computeFacilityStats(items) {
  let count = 0;
  let capacity = 0;
  let operational = 0;
  let operationalCap = 0;
  let constructionCap = 0;

  for (const item of items ?? []) {
    const itemCapacity = facilityCapacity(item);
    count += 1;
    capacity += itemCapacity;

    if (item?.status === '运行中' || item?.status === 'Operational') {
      operational += 1;
      operationalCap += itemCapacity;
    }
    if (item?.status === '建设中' || item?.status === 'Under construction') {
      constructionCap += itemCapacity;
    }
  }

  return { count, capacity, operational, operationalCap, constructionCap };
}
