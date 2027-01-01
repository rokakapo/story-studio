import { FilmProject, StudioDatabase, SyncConflict } from '../types';
import { MergeConflict, mergeProjects, sameValue } from './merge';

// myRole/version/updatedAt are server metadata, not content
const content = (p: FilmProject) => {
  const { myRole: _role, version: _version, updatedAt: _at, ...rest } = p as FilmProject & { version?: number };
  return rest;
};

const merged = (base: FilmProject, mine: FilmProject, theirs: FilmProject) => {
  const result = mergeProjects(content(base), content(mine), content(theirs));
  const data: FilmProject = {
    ...result.data,
    myRole: theirs.myRole ?? mine.myRole,
    updatedAt: theirs.updatedAt ?? mine.updatedAt,
  };
  return { data, conflicts: result.conflicts };
};

export function markDirty(db: StudioDatabase, id: string): StudioDatabase {
  return { ...db, sync: { ...db.sync, [id]: { ...db.sync?.[id], dirty: true } } };
}

const addConflicts = (db: StudioDatabase, projectId: string, list: MergeConflict[]): SyncConflict[] => {
  const at = new Date().toISOString();
  const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v) ?? '');
  const next = list.map((c, i) => ({
    id: `${at}-${i}`,
    at,
    projectId,
    label: c.label,
    field: c.path.split('.').pop() ?? '',
    mine: text(c.mine).slice(0, 2000),
  }));
  return [...next, ...(db.conflicts ?? [])].slice(0, 20);
};

// Apply a fresh cloud snapshot without dropping edits that are still unsaved
export function applyPull(db: StudioDatabase, cloud: FilmProject[]): StudioDatabase {
  const sync: NonNullable<StudioDatabase['sync']> = {};
  const found: Array<{ id: string; list: MergeConflict[] }> = [];
  const projects = cloud.map((remote) => {
    const state = db.sync?.[remote.id];
    const local = db.projects.find((p) => p.id === remote.id);
    if (local && state?.dirty && state.base) {
      sync[remote.id] = { base: remote, dirty: true };
      return merged(state.base, local, remote).data;
    }
    // First run after upgrading: a newer local copy holds edits that never reached the cloud.
    // Merging with an empty base keeps everything from both sides and deletes nothing.
    if (local && !state && local.updatedAt > remote.updatedAt) {
      sync[remote.id] = { base: remote, dirty: true };
      const rescued = merged({} as FilmProject, local, remote);
      found.push({ id: remote.id, list: rescued.conflicts });
      return rescued.data;
    }
    sync[remote.id] = { base: remote };
    return remote;
  });
  // New projects that never reached the server yet
  for (const local of db.projects) {
    const state = db.sync?.[local.id];
    if (state?.dirty && !state.base && !cloud.some((p) => p.id === local.id)) {
      sync[local.id] = state;
      projects.unshift(local);
    }
  }
  const activeProjectId = projects.some((p) => p.id === db.activeProjectId)
    ? db.activeProjectId
    : projects[0]?.id ?? '';
  const conflicts = found.reduce(
    (all, f) => addConflicts({ ...db, conflicts: all }, f.id, f.list),
    db.conflicts ?? []
  );
  return { ...db, projects, sync, activeProjectId, conflicts };
}

export function applyPushResult(
  db: StudioDatabase,
  sent: FilmProject,
  data: FilmProject,
  conflicts: MergeConflict[]
): StudioDatabase {
  const current = db.projects.find((p) => p.id === sent.id);
  if (!current) return db;
  const remote: FilmProject = { ...data, myRole: sent.myRole };
  // Rebase anything typed while the request was in flight
  const next = merged(sent, current, remote).data;
  return {
    ...db,
    projects: db.projects.map((p) => (p.id === sent.id ? next : p)),
    sync: { ...db.sync, [sent.id]: { base: remote, dirty: !sameValue(content(next), content(remote)) } },
    conflicts: addConflicts(db, sent.id, conflicts),
  };
}

// The local MCP server rewrote the data file: keep the UI's unsaved edits on top of it
export function applyExternal(prev: StudioDatabase, next: StudioDatabase): StudioDatabase {
  const sync = { ...next.sync };
  const projects = next.projects.map((incoming) => {
    const state = prev.sync?.[incoming.id];
    const local = prev.projects.find((p) => p.id === incoming.id);
    if (!local || !state?.dirty || !state.base) return incoming;
    sync[incoming.id] = { base: sync[incoming.id]?.base ?? state.base, dirty: true };
    return merged(state.base, local, incoming).data;
  });
  return { ...next, projects, sync };
}
