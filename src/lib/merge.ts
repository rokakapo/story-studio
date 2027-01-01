// Three-way merge of project snapshots. Shared by the Cloudflare Worker and the app.
// Rule: a change made on one side wins; if both changed the same value, "theirs"
// (already saved) is kept and the other value is reported as a conflict.

export interface MergeConflict {
  path: string;
  label: string;
  mine: unknown;
  theirs: unknown;
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameValue(a[k], b[k]));
  }
  return false;
}

const hasIds = (v: unknown): v is Obj[] =>
  Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');

const nameOf = (v: unknown) =>
  isObj(v) ? String(v.title ?? v.name ?? v.label ?? v.id ?? '') : '';

function mergeValue(
  base: unknown,
  mine: unknown,
  theirs: unknown,
  path: string,
  label: string,
  conflicts: MergeConflict[]
): unknown {
  if (sameValue(mine, theirs)) return theirs;
  if (sameValue(mine, base)) return theirs;
  if (sameValue(theirs, base)) return mine;

  if (hasIds(mine) && hasIds(theirs)) {
    return mergeById(hasIds(base) ? base : [], mine, theirs, path, label, conflicts);
  }

  // Lists of plain values (tags, character ids): apply both sides' additions and removals
  if (Array.isArray(mine) && Array.isArray(theirs) && [...mine, ...theirs].every((x) => !isObj(x))) {
    const old = Array.isArray(base) ? base : [];
    const kept = theirs.filter((x) => mine.includes(x) || !old.includes(x));
    const added = mine.filter((x) => !old.includes(x) && !kept.includes(x));
    return [...kept, ...added];
  }

  if (isObj(mine) && isObj(theirs)) {
    const old = isObj(base) ? base : {};
    const out: Obj = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value =
        key === 'updatedAt'
          ? [mine[key], theirs[key]].map(String).sort()[1]
          : mergeValue(old[key], mine[key], theirs[key], `${path}.${key}`, label, conflicts);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }

  conflicts.push({ path, label, mine, theirs });
  return theirs;
}

function mergeById(
  base: Obj[],
  mine: Obj[],
  theirs: Obj[],
  path: string,
  label: string,
  conflicts: MergeConflict[]
): Obj[] {
  const byId = (list: Obj[]) => new Map(list.map((x) => [String(x.id), x]));
  const b = byId(base);
  const m = byId(mine);
  const t = byId(theirs);

  const result = new Map<string, Obj>();
  for (const id of new Set([...t.keys(), ...m.keys()])) {
    const old = b.get(id);
    const local = m.get(id);
    const remote = t.get(id);
    if (local && remote) {
      const merged = mergeValue(old, local, remote, `${path}.${id}`, nameOf(remote) || label, conflicts);
      result.set(id, merged as Obj);
    } else {
      const survivor = (local ?? remote)!;
      // Deleted on one side: drop it only if the other side did not edit it
      if (!old || !sameValue(survivor, old)) result.set(id, survivor);
    }
  }

  // Keep my ordering only when the other side did not reorder
  const common = (list: Obj[], other: Map<string, Obj>) =>
    list.map((x) => String(x.id)).filter((id) => other.has(id));
  const theirsReordered = !sameValue(common(theirs, b), common(base, t));
  const primary = theirsReordered ? theirs : mine;
  const secondary = theirsReordered ? mine : theirs;
  const order = primary.map((x) => String(x.id));
  secondary.forEach((x, i) => {
    const id = String(x.id);
    if (order.includes(id)) return;
    const previous = i > 0 ? order.indexOf(String(secondary[i - 1].id)) : -1;
    order.splice(i === 0 ? 0 : previous === -1 ? order.length : previous + 1, 0, id);
  });
  return order.filter((id) => result.has(id)).map((id) => result.get(id)!);
}

export function mergeProjects<T>(base: T, mine: T, theirs: T): { data: T; conflicts: MergeConflict[] } {
  const conflicts: MergeConflict[] = [];
  const data = mergeValue(base, mine, theirs, 'project', '', conflicts) as T;
  return { data, conflicts };
}

export interface ActivityChange {
  action: 'add' | 'edit' | 'delete';
  kind: string;
  id: string;
  name: string;
  fields: string[];
}

const COLLECTIONS: Record<string, string> = {
  episodes: 'episode',
  characters: 'character',
  scenes: 'scene',
  shots: 'shot',
  files: 'file',
  prompts: 'prompt',
  team: 'member',
};

export function diffProjects(before: Obj, after: Obj): ActivityChange[] {
  const changes: ActivityChange[] = [];
  const changedKeys = (a: Obj, b: Obj) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
      (k) => k !== 'updatedAt' && !sameValue(a[k], b[k])
    );

  for (const [key, kind] of Object.entries(COLLECTIONS)) {
    const a = new Map(((before[key] as Obj[]) ?? []).map((x) => [String(x.id), x]));
    const b = new Map(((after[key] as Obj[]) ?? []).map((x) => [String(x.id), x]));
    for (const [id, item] of b) {
      const old = a.get(id);
      if (!old) changes.push({ action: 'add', kind, id, name: nameOf(item), fields: [] });
      else {
        const fields = changedKeys(old, item);
        if (fields.length) changes.push({ action: 'edit', kind, id, name: nameOf(item), fields });
      }
    }
    for (const [id, item] of a) {
      if (!b.has(id)) changes.push({ action: 'delete', kind, id, name: nameOf(item), fields: [] });
    }
  }

  const general = ['title', 'subtitle', 'archived'].filter((k) => !sameValue(before[k], after[k]));
  const idea = changedKeys((before.idea as Obj) ?? {}, (after.idea as Obj) ?? {});
  if (general.length) {
    changes.push({ action: 'edit', kind: 'project', id: 'project', name: String(after.title ?? ''), fields: general });
  }
  if (idea.length) changes.push({ action: 'edit', kind: 'idea', id: 'idea', name: '', fields: idea });
  return changes;
}
