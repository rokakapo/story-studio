import { StudioDatabase } from '../types';

export function createSeedDatabase(): StudioDatabase {
  return {
    activeProjectId: '',
    darkMode: true,
    cloudflare: {
      workerUrl: 'https://story-studio-api.t-adelsolimann.workers.dev',
      bucketName: 'story-studio-assets',
      autoSync: true,
    },
    projects: [],
    auth: null,
  };
}
