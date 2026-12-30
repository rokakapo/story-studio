import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { startMcpHttpServer, MCP_URL } from './mcpServer';
import {
  AgentId,
  autoRegisterInstalledAgents,
  getMcpStatuses,
  toggleAgentConnection,
} from './mcpIntegrations';

const DATA_FILE = () => path.join(app.getPath('userData'), 'story-studio-data.json');

// Ubuntu 24.04+ restricts unprivileged user namespaces under AppArmor for mounted AppImages.
// .deb installs configure chrome-sandbox with root:4755 properly, so only apply to AppImage runs.
if (process.platform === 'linux' && process.env.APPIMAGE) {
  app.commandLine.appendSwitch('no-sandbox');
}

let mainWindow: BrowserWindow | null = null;
let stopMcpServer: (() => void) | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'ستوري ستوديو — Story Studio',
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Local-first project persistence inside OS userData folder
ipcMain.handle('studio:loadData', async () => {
  try {
    const raw = await fs.readFile(DATA_FILE(), 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

ipcMain.handle('studio:saveData', async (_event, payload: unknown) => {
  const filePath = DATA_FILE();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return { ok: true, path: filePath };
});

ipcMain.handle('studio:pickFiles', async () => {
  if (!mainWindow) return [];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'اختر ملفات المشروع',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'كل الملفات المدعومة', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'txt', 'md', 'mp3', 'wav', 'mp4', 'mov', 'fountain'] },
      { name: 'صور', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: 'مستندات ونصوص', extensions: ['pdf', 'txt', 'md', 'fountain'] },
      { name: 'صوت وفيديو', extensions: ['mp3', 'wav', 'mp4', 'mov'] },
    ],
  });

  if (result.canceled) return [];

  const items = await Promise.all(
    result.filePaths.map(async (filePath) => {
      const stat = await fs.stat(filePath);
      return {
        name: path.basename(filePath),
        localPath: filePath,
        size: stat.size,
        ext: path.extname(filePath).replace('.', '').toLowerCase(),
      };
    })
  );
  return items;
});

ipcMain.handle('studio:getAppInfo', async () => ({
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  userDataPath: app.getPath('userData'),
}));

app.whenReady().then(() => {
  createWindow();

  // Start local HTTP MCP server on 127.0.0.1:47821/mcp
  const mcp = startMcpHttpServer({
    dataFile: DATA_FILE,
    appVersion: () => app.getVersion(),
    onDataChanged: (nextDb) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('studio:mcpDataUpdated', nextDb);
      }
    },
  });
  stopMcpServer = mcp.stop;

  // Auto-register Story Studio HTTP MCP into any INSTALLED AI agents (skips non-installed silently)
  void autoRegisterInstalledAgents().catch(() => undefined);

  // Consent-based updater: NEVER downloads or installs without explicit user approval
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  const sendUpdateStatus = (payload: Record<string, unknown>) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('studio:updateStatus', payload);
    }
  };

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({ state: 'available', version: info.version });
  });

  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({
      state: 'downloading',
      percent: Math.round(progress.percent),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({ state: 'downloaded', version: info.version });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({
      state: 'error',
      message: err?.message ?? 'تعذر التحقق من التحديثات',
    });
  });

  if (app.isPackaged) {
    // Give the window a few seconds to render before checking GitHub Releases
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => undefined);
    }, 5000);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

ipcMain.handle('studio:checkForUpdates', async () => {
  if (!app.isPackaged) {
    return { ok: false, reason: 'dev', currentVersion: app.getVersion() };
  }
  try {
    const res = await autoUpdater.checkForUpdates();
    const latest = res?.updateInfo?.version ?? app.getVersion();
    const hasUpdate = latest !== app.getVersion();
    return { ok: true, hasUpdate, currentVersion: app.getVersion(), latestVersion: latest };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      message: err instanceof Error ? err.message : 'تعذر التحقق من التحديثات',
      currentVersion: app.getVersion(),
    };
  }
});

ipcMain.handle('studio:downloadUpdate', async () => {
  if (!app.isPackaged) return { ok: false };
  await autoUpdater.downloadUpdate();
  return { ok: true };
});

ipcMain.handle('studio:installUpdate', async () => {
  if (!app.isPackaged) return { ok: false };
  autoUpdater.quitAndInstall(false, true);
  return { ok: true };
});

ipcMain.handle('studio:getMcpInfo', async () => ({
  url: MCP_URL,
  agents: await getMcpStatuses(),
}));

ipcMain.handle('studio:autoRegisterMcp', async () => ({
  url: MCP_URL,
  agents: await autoRegisterInstalledAgents(),
}));

ipcMain.handle('studio:toggleMcpAgent', async (_event, agentId: AgentId, enable: boolean) => ({
  url: MCP_URL,
  agents: await toggleAgentConnection(agentId, enable),
}));

app.on('before-quit', () => {
  stopMcpServer?.();
  stopMcpServer = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
