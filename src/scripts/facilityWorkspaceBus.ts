/**
 * facilityWorkspaceBus.ts
 *
 * Lightweight typed bridge connecting the Facilities Directory controller
 * (src/scripts/facilitiesIndex.ts) and the MapLibre Workspace
 * (src/scripts/facilityMap.ts) with zero framework overhead.
 */

export type WorkspaceViewMode = 'combined' | 'split' | 'list';
export type MobileSurfaceMode = 'list' | 'map';
export type StatusCategoryKey =
  | 'operational'
  | 'construction'
  | 'planned'
  | 'inactive';

export interface WorkspaceSnapshot {
  q: string;
  country: string;
  status: string;
  sector: string;
  type: string;
  hub: string;
  hubOnly: boolean;
  evidenceOnly: boolean;
  exactOnly: boolean;
  statusCategories: StatusCategoryKey[] | null;
  bounds: [number, number, number, number] | null;
  sort: string;
  view: WorkspaceViewMode;
  mobileSurface: MobileSurfaceMode;
  storyId: string | null;
  storyStep: number;
  selectedFacilityId: string | null;
  /** Full list of currently matching facility IDs (post-filter, pre-pagination) */
  matchedIds: string[];
  /** Total matched count */
  matchedCount: number;
  /** Whether any filter or story constraint is active */
  isFiltered: boolean;
  /** Whether the map should fit/fly to the new filtered set */
  cameraIntent: 'none' | 'fit' | 'story' | 'focus';
}

export interface WorkspaceCommandDetail {
  type:
    | 'patch-filters'
    | 'toggle-status-category'
    | 'focus-hub'
    | 'apply-bounds'
    | 'clear-bounds'
    | 'select-facility'
    | 'locate-facility'
    | 'hover-facility'
    | 'start-story'
    | 'set-story-step'
    | 'exit-story'
    | 'set-view'
    | 'reset-all'
    | 'scroll-to-list';
  payload?: Record<string, unknown>;
}

export const WORKSPACE_STATE_EVENT = 'ccus:facility-workspace-state';
export const WORKSPACE_COMMAND_EVENT = 'ccus:facility-workspace-command';
export const WORKSPACE_COORDS_EVENT = 'ccus:facility-coords-ready';

interface GlobalWorkspaceBusState {
  __ccusLatestWorkspaceSnapshot?: WorkspaceSnapshot | null;
  __ccusFacilityCoordsById?: Map<string, [number, number]> | null;
}

export function publishWorkspaceSnapshot(snapshot: WorkspaceSnapshot): void {
  if (typeof window === 'undefined') return;
  const g = window as unknown as GlobalWorkspaceBusState;
  g.__ccusLatestWorkspaceSnapshot = snapshot;
  window.dispatchEvent(
    new CustomEvent<WorkspaceSnapshot>(WORKSPACE_STATE_EVENT, {
      detail: snapshot,
    })
  );
}

export function getLatestWorkspaceSnapshot(): WorkspaceSnapshot | null {
  if (typeof window === 'undefined') return null;
  const g = window as unknown as GlobalWorkspaceBusState;
  return g.__ccusLatestWorkspaceSnapshot ?? null;
}

export function dispatchWorkspaceCommand(detail: WorkspaceCommandDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<WorkspaceCommandDetail>(WORKSPACE_COMMAND_EVENT, {
      detail,
    })
  );
}

export function publishFacilityCoords(
  coordsById: Map<string, [number, number]>
): void {
  if (typeof window === 'undefined') return;
  const g = window as unknown as GlobalWorkspaceBusState;
  g.__ccusFacilityCoordsById = coordsById;
  window.dispatchEvent(
    new CustomEvent(WORKSPACE_COORDS_EVENT, {
      detail: { size: coordsById.size },
    })
  );
}

export function getPublishedFacilityCoords(): Map<
  string,
  [number, number]
> | null {
  if (typeof window === 'undefined') return null;
  const g = window as unknown as GlobalWorkspaceBusState;
  return g.__ccusFacilityCoordsById ?? null;
}
