import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

const home = homedir();

export interface AgentConfig {
  /** CLI flag value, e.g. "claude-code" */
  id: string;
  /** Human-readable label */
  displayName: string;
  /** Relative path from project root for project-scoped installs */
  projectSkillsDir: string;
  /** Absolute path for global installs */
  globalSkillsDir: string;
  /** Quick check if agent is installed */
  detectInstalled: () => boolean;
}

export type AgentId = (typeof AGENTS)[number]['id'];

/**
 * All supported coding agents.
 * Each has a project-skills dir (relative to CWD) and a global-skills dir (absolute).
 */
export const AGENTS: AgentConfig[] = [
  {
    id: 'pi',
    displayName: 'Pi',
    projectSkillsDir: '.pi/skills',
    globalSkillsDir: join(home, '.pi/agent/skills'),
    detectInstalled: () => existsSync(join(home, '.pi/agent')),
  },
  {
    id: 'claude-code',
    displayName: 'Claude Code',
    projectSkillsDir: '.claude/skills',
    globalSkillsDir: join(home, '.claude/skills'),
    detectInstalled: () => existsSync(join(home, '.claude')),
  },
  {
    id: 'codex',
    displayName: 'Codex',
    projectSkillsDir: '.agents/skills',
    globalSkillsDir: join(home, '.codex/skills'),
    detectInstalled: () => existsSync(join(home, '.codex')),
  },
  {
    id: 'github-copilot',
    displayName: 'GitHub Copilot',
    projectSkillsDir: '.agents/skills',
    globalSkillsDir: join(home, '.copilot/skills'),
    detectInstalled: () => existsSync(join(home, '.copilot')),
  },
  {
    id: 'hermes-agent',
    displayName: 'Hermes Agent',
    projectSkillsDir: '.hermes/skills',
    globalSkillsDir: join(home, '.hermes/skills'),
    detectInstalled: () => existsSync(join(home, '.hermes')),
  },
  {
    id: 'cursor',
    displayName: 'Cursor',
    projectSkillsDir: '.agents/skills',
    globalSkillsDir: join(home, '.cursor/skills'),
    detectInstalled: () => existsSync(join(home, '.cursor')),
  },
  {
    id: 'opencode',
    displayName: 'OpenCode',
    projectSkillsDir: '.agents/skills',
    globalSkillsDir: join(home, '.config/opencode/skills'),
    detectInstalled: () => existsSync(join(home, '.config/opencode')),
  },
];

/** Lookup agent config by id */
export function getAgent(id: string): AgentConfig | undefined {
  return AGENTS.find((a) => a.id === id);
}

/** Detect which agents are installed on this machine */
export function detectInstalledAgents(): AgentConfig[] {
  return AGENTS.filter((a) => a.detectInstalled());
}
