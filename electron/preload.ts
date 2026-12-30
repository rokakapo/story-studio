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
});
