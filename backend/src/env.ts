export interface Env {
  DB: D1Database;
  ASSETS: R2Bucket;
  PROJECT_ROOM: DurableObjectNamespace;
  JWT_SECRET: string;
}

export type ProjectRole =
  | 'owner'
  | 'director'
  | 'producer'
  | 'creative_director'
  | 'writer'
  | 'prompt_engineer'
  | 'character_designer'
  | 'storyboard_artist'
  | 'concept_artist'
  | 'cinematographer'
  | 'ai_video_artist'
  | 'motion_graphics'
  | 'vfx_artist'
  | 'colorist'
  | 'editor'
  | 'sound_designer'
  | 'voice_artist'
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
