export interface Env {
  DB: D1Database;
  ASSETS: R2Bucket;
  PROJECT_ROOM: DurableObjectNamespace;
  JWT_SECRET: string;
}

export type ProjectRole =
  | 'owner'
  | 'director'
  | 'writer'
  | 'producer'
  | 'cinematographer'
  | 'storyboard_artist'
  | 'editor'
  | 'viewer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  systemRole: 'owner' | 'member';
}

export interface AppVariables {
  user: AuthUser;
}
