import { contextBridge, ipcRenderer } from 'electron';

export interface PickedFile {
  name: string;
  localPath: string;
  size: number;
  ext: string;
}

export interface StudioAppInfo {
  version: string;
  platform: string;
  arch: string;
  userDataPath: string;
}

export interface UpdateStatusPayload {
  state: 'available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  percent?: number;
  message?: string;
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

contextBridge.exposeInMainWorld('studioAPI', {
  loadData: () => ipcRenderer.invoke('studio:loadData'),
  saveData: (payload: unknown) => ipcRenderer.invoke('studio:saveData', payload),
  pickFiles: (): Promise<PickedFile[]> => ipcRenderer.invoke('studio:pickFiles'),
  getAppInfo: (): Promise<StudioAppInfo> => ipcRenderer.invoke('studio:getAppInfo'),
  checkForUpdates: () => ipcRenderer.invoke('studio:checkForUpdates'),
  downloadUpdate: () => ipcRenderer.invoke('studio:downloadUpdate'),
  installUpdate: () => ipcRenderer.invoke('studio:installUpdate'),
  onUpdateStatus: (cb: (status: UpdateStatusPayload) => void) => {
    const listener = (_event: unknown, payload: UpdateStatusPayload) => cb(payload);
    ipcRenderer.on('studio:updateStatus', listener);
    return () => ipcRenderer.removeListener('studio:updateStatus', listener);
  },
  getMcpInfo: (): Promise<{ url: string; agents: AgentIntegrationStatus[] }> =>
    ipcRenderer.invoke('studio:getMcpInfo'),
  autoRegisterMcp: (): Promise<{ url: string; agents: AgentIntegrationStatus[] }> =>
    ipcRenderer.invoke('studio:autoRegisterMcp'),
  toggleMcpAgent: (
    agentId: AgentIntegrationStatus['id'],
    enable: boolean
  ): Promise<{ url: string; agents: AgentIntegrationStatus[] }> =>
    ipcRenderer.invoke('studio:toggleMcpAgent', agentId, enable),
  onMcpDataUpdated: (cb: (nextDb: unknown) => void) => {
    const listener = (_event: unknown, payload: unknown) => cb(payload);
    ipcRenderer.on('studio:mcpDataUpdated', listener);
    return () => ipcRenderer.removeListener('studio:mcpDataUpdated', listener);
  },
});
