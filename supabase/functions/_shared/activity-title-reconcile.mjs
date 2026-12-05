/**
 * Pure reconciliation of completed activity titles; no credentials, I/O,
 * publishing, or side effects. Caller must establish instance ownership and
 * authoritative, complete snapshots before using a proposed change.
 */
const numericId = value => {
  const id = typeof value === 'string' ? value :
    Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  return /^[1-9][0-9]*$/.test(id) ? id : null;
};
const remoteId = value => typeof value === 'string' && /^i[1-9][0-9]*$/.test(value) ? value : null;
const usableName = value => typeof value === 'string' && value.trim().length > 0;
const index = (rows, getId) => {
  const byId = new Map(), duplicates = new Set();
  for (const row of rows) {
    const id = getId(row);
    if (!id) continue;
    if (byId.has(id)) duplicates.add(id);
    else byId.set(id, row);
  }
  return {byId, duplicates};
};
/**
 * Output is a private proposal, not proof of an Intervals or Strava update.
 * Exact Garmin source and external ID are required. No fuzzy matching.
 * A missing Strava link is deferred so the caller can retry after linking.
 * Never overwrite an unchanged name, or any unrelated activity field.
 */
export function reconcileActivityTitles({garmin, intervals, enabled = false, complete = false} = {}) {
  const result = {state:'disabled', changes:[], unchanged:0, deferred:0, ambiguous:0, unmatched:0};
  if (enabled !== true) return result;
  if (complete !== true || !Array.isArray(garmin) || !Array.isArray(intervals))
    return {...result, state:'incomplete'};
  result.state = 'ready';
  const g = index(garmin, row => numericId(row?.activity_id));
  const remote = index(intervals, row => remoteId(row?.id));
  const ownRows = intervals.filter(row => row?.source === 'GARMIN_CONNECT');
  const ext = index(ownRows, row => numericId(row?.external_id));
  const strava = index(intervals, row => numericId(row?.strava_id));
  for (const row of ownRows) {
    const external = numericId(row.external_id), id = remoteId(row.id);
    const link = numericId(row.strava_id);
    if (!external || !id || !g.byId.has(external)) { result.unmatched++; continue; }
    if (g.duplicates.has(external) || ext.duplicates.has(external) ||
        remote.duplicates.has(id) || (link && strava.duplicates.has(link))) {
      result.ambiguous++; continue;
    }
    const original = g.byId.get(external);
    if (!usableName(original.activity_name) || typeof row.name !== 'string') {
      result.deferred++; continue;
    }
    if (!link) { result.deferred++; continue; }
    if (row.name === original.activity_name) { result.unchanged++; continue; }
    result.changes.push({
      intervalsId:id, garminId:external, stravaId:link,
      expectedName:row.name, desiredName:original.activity_name
    });
  }
  return result;
}
