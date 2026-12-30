import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { MCP_URL } from './mcpServer';

export type AgentId = 'claude-desktop' | 'claude-code' | 'antigravity' | 'opencode' | 'hermes';

export interface AgentIntegrationStatus {
  id: AgentId;
  name: string;
  installed: boolean;
  connected: boolean;
  configPath: string;
  mcpUrl: string;
  error?: string;
}

const SERVER_KEY = 'story-studio';

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function commandExists(cmd: string): Promise<boolean> {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(checker, [cmd], { timeout: 2000 }, (err) => resolve(!err));
  });
}

async function backupOnce(filePath: string): Promise<void> {
  const bak = `${filePath}.story-studio.bak`;
  if ((await exists(filePath)) && !(await exists(bak))) {
    await fs.copyFile(filePath, bak).catch(() => undefined);
  }
}

async function readJsonSafe(filePath: string): Promise<Record<string, unknown>> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function getClaudeDesktopConfigPath(): string {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  }
  return path.join(home, '.config', 'Claude', 'claude_desktop_config.json');
}

interface AgentSpec {
  id: AgentId;
  name: string;
  configPath: string;
  detectDir: string;
  cliBin?: string;
  format: 'mcpServers' | 'opencode' | 'hermes-yaml';
}

function getAgentSpecs(): AgentSpec[] {
  const home = os.homedir();
  const claudeDesktopPath = getClaudeDesktopConfigPath();

  return [
    {
      id: 'claude-desktop',
      name: 'Claude Desktop',
      configPath: claudeDesktopPath,
      detectDir: path.dirname(claudeDesktopPath),
      format: 'mcpServers',
    },
    {
      id: 'claude-code',
      name: 'Claude Code',
      configPath: path.join(home, '.claude.json'),
      detectDir: path.join(home, '.claude'),
      cliBin: 'claude',
      format: 'mcpServers',
    },
    {
      id: 'antigravity',
      name: 'Antigravity',
      configPath: path.join(home, '.gemini', 'config', 'mcp_config.json'),
      detectDir: path.join(home, '.gemini', 'antigravity'),
      format: 'mcpServers',
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      configPath: path.join(home, '.config', 'opencode', 'opencode.json'),
      detectDir: path.join(home, '.config', 'opencode'),
      cliBin: 'opencode',
      format: 'opencode',
    },
    {
      id: 'hermes',
      name: 'Hermes',
      configPath: path.join(home, '.hermes', 'config.yaml'),
      detectDir: path.join(home, '.hermes'),
      cliBin: 'hermes',
      format: 'hermes-yaml',
    },
  ];
}

async function isAgentInstalled(spec: AgentSpec): Promise<boolean> {
  if (await exists(spec.detectDir)) return true;
  if (await exists(spec.configPath)) return true;
  if (spec.cliBin && (await commandExists(spec.cliBin))) return true;
  return false;
}

async function isConnected(spec: AgentSpec): Promise<boolean> {
  if (!(await exists(spec.configPath))) return false;
  if (spec.format === 'hermes-yaml') {
    const raw = await fs.readFile(spec.configPath, 'utf-8').catch(() => '');
    return raw.includes(`${SERVER_KEY}:`) && raw.includes(MCP_URL);
  }
  const obj = await readJsonSafe(spec.configPath);
  if (spec.format === 'opencode') {
    const mcp = obj.mcp as Record<string, unknown> | undefined;
    return Boolean(mcp && mcp[SERVER_KEY]);
  }
  const servers = obj.mcpServers as Record<string, unknown> | undefined;
  return Boolean(servers && servers[SERVER_KEY]);
}

async function connectSpec(spec: AgentSpec): Promise<void> {
  await fs.mkdir(path.dirname(spec.configPath), { recursive: true });
  await backupOnce(spec.configPath);

  if (spec.format === 'hermes-yaml') {
    const raw = (await exists(spec.configPath))
      ? await fs.readFile(spec.configPath, 'utf-8')
      : '';
    if (raw.includes(`${SERVER_KEY}:`) && raw.includes(MCP_URL)) return;
    const block = `\nmcp_servers:\n  ${SERVER_KEY}:\n    url: "${MCP_URL}"\n    transport: http\n`;
    const next = raw.includes('mcp_servers:')
      ? raw.replace(
          /mcp_servers:\s*\n/,
          `mcp_servers:\n  ${SERVER_KEY}:\n    url: "${MCP_URL}"\n    transport: http\n`
        )
      : `${raw.trimEnd()}\n${block}`;
    await fs.writeFile(spec.configPath, next.trimStart(), 'utf-8');
    return;
  }

  const obj = await readJsonSafe(spec.configPath);
  if (spec.format === 'opencode') {
    const mcp = (obj.mcp as Record<string, unknown>) ?? {};
    mcp[SERVER_KEY] = {
      type: 'remote',
      url: MCP_URL,
      enabled: true,
    };
    obj.mcp = mcp;
  } else {
    const servers = (obj.mcpServers as Record<string, unknown>) ?? {};
    servers[SERVER_KEY] = {
      type: 'http',
      url: MCP_URL,
      serverUrl: MCP_URL,
    };
    obj.mcpServers = servers;
  }
  await fs.writeFile(spec.configPath, JSON.stringify(obj, null, 2) + '\n', 'utf-8');
}

async function disconnectSpec(spec: AgentSpec): Promise<void> {
  if (!(await exists(spec.configPath))) return;
  await backupOnce(spec.configPath);

  if (spec.format === 'hermes-yaml') {
    const raw = await fs.readFile(spec.configPath, 'utf-8');
    const cleaned = raw.replace(
      new RegExp(`\\s*${SERVER_KEY}:\\n\\s*url:[^\\n]*\\n\\s*transport:[^\\n]*\\n?`, 'g'),
      '\n'
    );
    await fs.writeFile(spec.configPath, cleaned, 'utf-8');
    return;
  }

  const obj = await readJsonSafe(spec.configPath);
  if (spec.format === 'opencode') {
    const mcp = (obj.mcp as Record<string, unknown>) ?? {};
    delete mcp[SERVER_KEY];
    obj.mcp = mcp;
  } else {
    const servers = (obj.mcpServers as Record<string, unknown>) ?? {};
    delete servers[SERVER_KEY];
    obj.mcpServers = servers;
  }
  await fs.writeFile(spec.configPath, JSON.stringify(obj, null, 2) + '\n', 'utf-8');
}

/**
 * Inspects all 5 AI agents on the machine without creating files for non-installed ones.
 */
export async function getMcpStatuses(): Promise<AgentIntegrationStatus[]> {
  const specs = getAgentSpecs();
  const out: AgentIntegrationStatus[] = [];
  for (const spec of specs) {
    const installed = await isAgentInstalled(spec);
    const connected = installed ? await isConnected(spec) : false;
    out.push({
      id: spec.id,
      name: spec.name,
      installed,
      connected,
      configPath: spec.configPath,
      mcpUrl: MCP_URL,
    });
  }
  return out;
}

/**
 * Auto-registers Story Studio HTTP MCP into every INSTALLED agent.
 * Never creates folders or files for agents that are NOT installed (e.g. Hermes).
 */
export async function autoRegisterInstalledAgents(): Promise<AgentIntegrationStatus[]> {
  const specs = getAgentSpecs();
  const out: AgentIntegrationStatus[] = [];
  for (const spec of specs) {
    const installed = await isAgentInstalled(spec);
    if (!installed) {
      out.push({
        id: spec.id,
        name: spec.name,
        installed: false,
        connected: false,
        configPath: spec.configPath,
        mcpUrl: MCP_URL,
      });
      continue;
    }
    try {
      await connectSpec(spec);
      out.push({
        id: spec.id,
        name: spec.name,
        installed: true,
        connected: true,
        configPath: spec.configPath,
        mcpUrl: MCP_URL,
      });
    } catch (err) {
      out.push({
        id: spec.id,
        name: spec.name,
        installed: true,
        connected: false,
        configPath: spec.configPath,
        mcpUrl: MCP_URL,
        error: err instanceof Error ? err.message : 'تعذر تحديث ملف الإعدادات',
      });
    }
  }
  return out;
}

export async function toggleAgentConnection(
  agentId: AgentId,
  enable: boolean
): Promise<AgentIntegrationStatus[]> {
  const spec = getAgentSpecs().find((s) => s.id === agentId);
  if (spec) {
    const installed = await isAgentInstalled(spec);
    if (installed) {
      if (enable) await connectSpec(spec);
      else await disconnectSpec(spec);
    }
  }
  return getMcpStatuses();
}
