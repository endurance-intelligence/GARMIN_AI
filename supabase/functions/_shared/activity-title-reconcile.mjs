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
// Garmin ingestion can store a technical fallback when the raw name is absent.
// Never treat that fallback, a locally edited projection or inconsistent
// source identity as proof of the Garmin-original title.
const hasOriginalName = row => usableName(row?.activity_name) &&
  row.raw_activity?.activityName === row.activity_name &&
  numericId(row.raw_activity?.activityId) !== null &&
  numericId(row.raw_activity?.activityId) === numericId(row.activity_id);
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
    if (!hasOriginalName(original) || typeof row.name !== 'string') {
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

/** Fresh full snapshots are required again before acting on an earlier proposal.
 * Any changed source name, target identity, link or previous title invalidates
 * that proposal. A subsequent reconciliation may produce a new one.
 */
export function checkTitleProposal(proposal, snapshot) {
  const plan = reconcileActivityTitles(snapshot);
  if (plan.state !== 'ready') return {state:plan.state};
  if (!proposal || !remoteId(proposal.intervalsId) ||
      !numericId(proposal.garminId) || !numericId(proposal.stravaId) ||
      !usableName(proposal.desiredName) || typeof proposal.expectedName !== 'string')
    return {state:'invalid'};
  const same = plan.changes.find(change => change.intervalsId === proposal.intervalsId);
  if (same && ['garminId','stravaId','expectedName','desiredName'].every(key => same[key] === proposal[key]))
    return {state:'current'};
  const g = snapshot.garmin.filter(row => numericId(row?.activity_id) === proposal.garminId);
  const remote = snapshot.intervals.filter(row => remoteId(row?.id) === proposal.intervalsId);
  const sourceMatches = snapshot.intervals.filter(row =>
    row?.source === 'GARMIN_CONNECT' && numericId(row.external_id) === proposal.garminId);
  const linkMatches = snapshot.intervals.filter(row => numericId(row?.strava_id) === proposal.stravaId);
  if (g.length === 1 && remote.length === 1 && sourceMatches.length === 1 && linkMatches.length === 1 &&
      remote[0] === sourceMatches[0] && remote[0] === linkMatches[0] &&
      hasOriginalName(g[0]) && g[0].activity_name === proposal.desiredName && remote[0].name === proposal.desiredName)
    return {state:'intervals-confirmed',stravaConfirmed:false};
  return {state:'stale'};
}

/** Evaluate evidence without initiating or retrying any request. A transport
 * success or an Intervals readback cannot establish the Strava title.
 */
export function activityTitleOutcome({proposal, snapshot, stravaEvidence} = {}) {
  const check = checkTitleProposal(proposal, snapshot);
  if (check.state !== 'intervals-confirmed') return check;
  const confirmed = stravaEvidence?.authorized === true &&
    numericId(stravaEvidence.id) === proposal.stravaId &&
    stravaEvidence.name === proposal.desiredName;
  return {state:confirmed ? 'confirmed' : 'intervals-confirmed',stravaConfirmed:confirmed};
}

/** Unknown write outcome, timeout or rate limit: do not replay from the old
 * snapshot. Retry scheduling is only advisory; authorization remains external.
 */
export function titleRetryDecision({status, attempt = 0, retryAfterSeconds, nowMs} = {}) {
  if (!Number.isSafeInteger(attempt) || attempt < 0 || !Number.isFinite(nowMs))
    return {state:'halt'};
  if ([401,403].includes(status)) return {state:'authorization-required'};
  if (status === 404 || status === 409 || status === 412) return {state:'refresh-required'};
  if (!(status === 429 || status === 0 || (Number.isInteger(status) && status >= 500 && status <= 599)))
    return {state:'halt'};
  if (attempt >= 5) return {state:'halt'};
  const backoff = Math.min(3600, 60 * 2 ** attempt);
  const supplied = Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0 ? retryAfterSeconds : 0;
  const retryAtMs = nowMs + Math.max(backoff, supplied) * 1000;
  if (!Number.isSafeInteger(retryAtMs)) return {state:'halt'};
  return {state:'readback-before-retry',retryAtMs};
}
