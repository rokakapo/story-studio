import { StudioDatabase } from '../types';
import { createSeedDatabase } from '../data/seed';

const STORAGE_KEY = 'story-studio-desktop-v1';
const LEGACY_WORKER_URL = 'https://api.your-studio.workers.dev';
export const DEFAULT_WORKER_URL = 'https://story-studio-api.t-adelsolimann.workers.dev';

function migrateDatabase(db: StudioDatabase): StudioDatabase {
  let changed = false;
  let next = db;

  if (!db.cloudflare?.workerUrl || db.cloudflare.workerUrl.trim() === LEGACY_WORKER_URL) {
    next = {
      ...next,
      cloudflare: {
        bucketName: db.cloudflare?.bucketName || 'story-studio-assets',
        autoSync: db.cloudflare?.autoSync ?? true,
        workerUrl: DEFAULT_WORKER_URL,
      },
    };
    changed = true;
  }

  // Strip the old demo seed project if still cached locally
  const cleanedProjects = (next.projects ?? []).filter((p) => p.id !== 'proj-rakan');
  if (cleanedProjects.length !== (next.projects ?? []).length) {
    next = {
      ...next,
      projects: cleanedProjects,
      activeProjectId:
        next.activeProjectId === 'proj-rakan'
          ? cleanedProjects[0]?.id ?? ''
          : next.activeProjectId,
    };
    changed = true;
  }

  return changed ? next : db;
}

export async function loadDatabase(): Promise<StudioDatabase> {
  if (window.studioAPI) {
    const saved = await window.studioAPI.loadData();
    if (saved && Array.isArray(saved.projects)) {
      const migrated = migrateDatabase(saved);
      if (migrated !== saved) await window.studioAPI.saveData(migrated);
      return migrated;
    }
    const seed = createSeedDatabase();
    await window.studioAPI.saveData(seed);
    return seed;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioDatabase;
      if (parsed && Array.isArray(parsed.projects)) {
        return migrateDatabase(parsed);
      }
    }
  } catch {
    // Fallback to empty database
  }
  return createSeedDatabase();
}

export async function saveDatabase(db: StudioDatabase): Promise<void> {
  if (window.studioAPI) {
    await window.studioAPI.saveData(db);
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors in browser preview
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
