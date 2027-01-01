// Which parts of a project each role may edit. Everyone can view everything.
// Shared by the Cloudflare Worker (enforcement) and the app (read-only UI).
import { sameValue } from './merge';

export type Section = 'idea' | 'characters' | 'scenes' | 'storyboard' | 'prompts' | 'files' | 'team';

const ALL: Section[] = ['idea', 'characters', 'scenes', 'storyboard', 'prompts', 'files', 'team'];

const ROLE_SECTIONS: Record<string, Section[]> = {
  owner: ALL,
  director: ALL,
  producer: ALL,
  creative_director: ALL,
  writer: ['idea', 'characters', 'scenes'],
  prompt_engineer: ['prompts', 'files'],
  character_designer: ['characters', 'prompts', 'files'],
  storyboard_artist: ['storyboard', 'files'],
  concept_artist: ['characters', 'prompts', 'files'],
  cinematographer: ['scenes', 'storyboard', 'files'],
  ai_video_artist: ['storyboard', 'prompts', 'files'],
  motion_graphics: ['storyboard', 'files'],
  vfx_artist: ['storyboard', 'files'],
  colorist: ['files'],
  editor: ['storyboard', 'files'],
  sound_designer: ['files'],
  voice_artist: ['files'],
  viewer: [],
};

// "team" also covers manager-only settings such as archiving
const KEY_SECTION: Record<string, Section> = {
  title: 'idea',
  subtitle: 'idea',
  projectType: 'idea',
  idea: 'idea',
  characters: 'characters',
  scenes: 'scenes',
  episodes: 'scenes',
  shots: 'storyboard',
  shotFolders: 'storyboard',
  rootItems: 'storyboard',
  episodeFolders: 'storyboard',
  prompts: 'prompts',
  files: 'files',
  team: 'team',
  archived: 'team',
};

export const canEdit = (role: string | undefined, section: Section) =>
  (ROLE_SECTIONS[role ?? 'owner'] ?? []).includes(section);

export const canEditKey = (role: string | undefined, key: string) =>
  !KEY_SECTION[key] || canEdit(role, KEY_SECTION[key]);

// Restore every part the role may not change; returns the names of the rejected keys
export function enforcePermissions(
  role: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>
): string[] {
  const rejected: string[] = [];
  for (const key of Object.keys(KEY_SECTION)) {
    if (canEditKey(role, key) || sameValue(before[key], after[key])) continue;
    rejected.push(key);
    if (before[key] === undefined) delete after[key];
    else after[key] = before[key];
  }
  return rejected;
}
