export type StudioTab =
  | 'idea'
  | 'characters'
  | 'scenes'
  | 'storyboard'
  | 'prompts'
  | 'team'
  | 'files';

export type SettingType = 'داخلي' | 'خارجي' | 'داخلي/خارجي';
export type TimeOfDay = 'نهار' | 'ليل' | 'مغيب' | 'فجر';
export type SceneTag = 'هووك (Hook)' | 'مشهد عادي' | 'ذروة (Climax)' | 'خاتمة (Ending)';
export type ShotType =
  | 'لقطة عامة (Wide)'
  | 'لقطة متوسطة (Medium)'
  | 'لقطة قريبة (Close-Up)'
  | 'لقطة مقربة جداً (ECU)'
  | 'فوق الكتف (OTS)'
  | 'زاوية منخفضة (Low Angle)'
  | 'زاوية مرتفعة (High Angle)';

export type CameraMovement =
  | 'ثابتة (Static)'
  | 'حركة أفقية (Pan)'
  | 'حركة رأسية (Tilt)'
  | 'تقدم/تراجع (Dolly)'
  | 'تتبع (Tracking)'
  | 'كاميرا محمولة (Handheld)'
  | 'كرين/درون (Crane/Drone)';

export type TeamRole =
  | 'مخرج'
  | 'منتج'
  | 'مخرج إبداعي'
  | 'كاتب سيناريو'
  | 'مهندس أوامر (AI Prompts)'
  | 'مصمم شخصيات'
  | 'رسام ستوري بورد'
  | 'مصمم مفاهيم (Concept Artist)'
  | 'مدير تصوير'
  | 'فنان فيديو بالذكاء الاصطناعي'
  | 'موشن جرافيك'
  | 'مؤثرات بصرية (VFX)'
  | 'مصحح ألوان (Colorist)'
  | 'مونتير'
  | 'مصمم صوت ومؤثرات'
  | 'تعليق صوتي (Voice / AI)'
  | 'مشاهد';

export type AssetCategory = 'نصوص' | 'مراجع صور' | 'صوت وموسيقى' | 'مستندات وإنتاج' | 'فيديو';

export interface IdeaData {
  logline: string;
  hook?: string;
  genre: string;
  tone: string;
  synopsis: string;
  aspectRatio: '16:9' | '2.39:1' | '4:3' | '9:16';
  targetDuration: string;
  visualKeywords: string[];
}

export interface SheetSlot {
  id: string;
  label: string;
  imageDataUrl?: string;
}

export interface PaletteColor {
  id: string;
  name: string;
  hex: string;
}

export interface CharacterSheet {
  fullSheetImage?: string;
  heroImage?: string;
  fullBodyTurnaround: SheetSlot[];
  headDetails: SheetSlot[];
  expressions: SheetSlot[];
  poses: SheetSlot[];
  detailShots: SheetSlot[];
  colorPalette: PaletteColor[];
  materials: SheetSlot[];
}

export interface Character {
  id: string;
  name: string;
  role: string;
  age: string;
  color: string;
  appearance: string;
  motivation: string;
  arc: string;
  notes: string;
  sheet?: CharacterSheet;
}

export type ProjectType = 'film' | 'series';
export type EpisodeStatus = 'كتابة' | 'ستوري بورد' | 'قيد الإنتاج' | 'مكتمل';

export interface EpisodeItem {
  id: string;
  code: string; // e.g. EP01
  title: string;
  status: EpisodeStatus;
  summary?: string;
}

export interface SceneItem {
  id: string;
  episodeId?: string;
  title: string;
  tag?: SceneTag;
  setting: SettingType;
  timeOfDay: TimeOfDay;
  location: string;
  lighting: string;
  summary: string;
  action: string;
  dialogue: string;
  props: string[];
  characterIds: string[];
}

export type FolderItemKind = 'scene' | 'prompt' | 'audio' | 'file';

export interface FolderItem {
  id: string;
  kind: FolderItemKind;
  refId: string;
}

export interface ShotFolder {
  items?: FolderItem[];
  id: string;
  name: string;
  parentId?: string;
  color?: string;
  pinned?: boolean;
  // How many of the parent's items are listed above this folder; unset = below all of them
  at?: number;
}

export interface StoryboardShot {
  id: string;
  folderId?: string;
  sceneId: string;
  title: string;
  shotType: ShotType;
  cameraMovement: CameraMovement;
  lens: string;
  durationSec: number;
  description: string;
  audioNote: string;
  imageDataUrl?: string;
  status: 'مسودة' | 'قيد المراجعة' | 'معتمد';
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  status: 'نشط' | 'مدعو';
  color: string;
  permissions: string;
  inviteUrl?: string;
}

export interface ProjectFile {
  id: string;
  assetId?: string;
  name: string;
  category: AssetCategory;
  mimeType?: string;
  sizeBytes: number;
  ext: string;
  sceneId?: string;
  localPath?: string;
  syncState: 'محلي فقط' | 'جاهز للمزامنة' | 'متزامن مع R2';
  addedAt: string;
}

export interface PromptRef {
  id: string;
  kind: 'shot' | 'character' | 'file';
  sourceId: string;
  slotId?: string;
}

export interface PromptItem {
  id: string;
  title: string;
  shotId?: string;
  text: string;
  target: string;
  aspectRatio: string;
  refs: PromptRef[];
  updatedAt: string;
}

export interface FilmProject {
  id: string;
  title: string;
  subtitle: string;
  projectType?: ProjectType;
  archived: boolean;
  updatedAt: string;
  myRole?: string;
  idea: IdeaData;
  episodes?: EpisodeItem[];
  characters: Character[];
  scenes: SceneItem[];
  shots: StoryboardShot[];
  shotFolders?: ShotFolder[];
  rootItems?: FolderItem[];
  // Episodes that already got their folder (so a deleted folder is not recreated)
  episodeFolders?: string[];
  team: TeamMember[];
  files: ProjectFile[];
  prompts?: PromptItem[];
}

export interface CloudflareConfig {
  workerUrl: string;
  bucketName: string;
  autoSync: boolean;
}

export interface CloudUser {
  id: string;
  name: string;
  email: string;
  systemRole: 'owner' | 'member';
}

export interface AuthSession {
  user: CloudUser;
  accessToken: string;
  refreshToken: string;
}

export interface SyncConflict {
  id: string;
  at: string;
  projectId: string;
  label: string;
  field: string;
  mine: string;
}

export interface StudioDatabase {
  // Last server snapshot per project (merge base) and whether it has unsaved edits
  sync?: Record<string, { base?: FilmProject; dirty?: boolean }>;
  conflicts?: SyncConflict[];
  projects: FilmProject[];
  activeProjectId: string;
  darkMode: boolean;
  cloudflare: CloudflareConfig;
  auth?: AuthSession | null;
}

export interface AgentIntegrationStatus {
  id: 'claude-desktop' | 'claude-code' | 'antigravity' | 'opencode' | 'hermes';
  name: string;
  installed: boolean;
  connected: boolean;
  configPath: string;
  mcpUrl: string;
  error?: string;
}

export interface UpdateStatusPayload {
  state: 'available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

declare global {
  interface Window {
    studioAPI?: {
      loadData: () => Promise<StudioDatabase | null>;
      saveData: (payload: StudioDatabase) => Promise<{ ok: boolean; path: string }>;
      pickFiles: () => Promise<Array<{ name: string; localPath: string; size: number; ext: string }>>;
      getAppInfo: () => Promise<{ version: string; platform: string; arch: string; userDataPath: string }>;
      checkForUpdates?: () => Promise<{
        ok: boolean;
        reason?: string;
        hasUpdate?: boolean;
        currentVersion?: string;
        latestVersion?: string;
        message?: string;
      }>;
      downloadUpdate?: () => Promise<{ ok: boolean }>;
      installUpdate?: () => Promise<{ ok: boolean }>;
      onUpdateStatus?: (cb: (status: UpdateStatusPayload) => void) => () => void;
      getMcpInfo?: () => Promise<{ url: string; agents: AgentIntegrationStatus[] }>;
      autoRegisterMcp?: () => Promise<{ url: string; agents: AgentIntegrationStatus[] }>;
      toggleMcpAgent?: (
        agentId: AgentIntegrationStatus['id'],
        enable: boolean
      ) => Promise<{ url: string; agents: AgentIntegrationStatus[] }>;
      onMcpDataUpdated?: (cb: (nextDb: StudioDatabase) => void) => () => void;
    };
  }
}
