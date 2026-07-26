import { existsSync } from 'node:fs';
import {
  mkdir,
  cp,
  symlink,
  rm,
  readlink,
  lstat,
  realpath,
  stat,
} from 'node:fs/promises';
import { join, relative, dirname, resolve, basename } from 'node:path';
import { homedir } from 'node:os';
import type { AgentConfig } from './agents.js';
import type { SkillMeta } from './skills.js';

const home = homedir();

export type InstallMode = 'symlink' | 'copy';

export interface InstallResult {
  skill: string;
  agent: string;
  success: boolean;
  path: string;
  mode: InstallMode;
  error?: string;
}

/** Canonical skills directory: .agents/skills/ */
export function getCanonicalDir(global: boolean, cwd?: string): string {
  const base = global ? home : cwd || process.cwd();
  return join(base, '.agents', 'skills');
}

function getAgentSkillsDir(agent: AgentConfig, global: boolean, cwd?: string): string {
  const base = global ? home : cwd || process.cwd();
  return global ? agent.globalSkillsDir : join(base, agent.projectSkillsDir);
}

/**
 * Resolve a symlink's parent directory to its real path.
 * Handles the case where e.g. ~/.claude/skills is a symlink to ~/.agents/skills.
 */
async function resolveParentSymlinks(p: string): Promise<string> {
  const d = dirname(p);
  const b = basename(p);
  try {
    return join(await realpath(d), b);
  } catch {
    return p;
  }
}

/**
 * Create a symlink at `linkPath` pointing to `target`.
 * Returns true on success, false if fallback to copy is needed.
 */
async function createSymlink(target: string, linkPath: string): Promise<boolean> {
  try {
    const resolvedTarget = resolve(target);
    const resolvedLinkPath = resolve(linkPath);

    // If they resolve to the same physical path, skip
    try {
      const [realTrg, realLnk] = await Promise.all([
        realpath(resolvedTarget),
        realpath(resolvedLinkPath),
      ]);
      if (realTrg === realLnk) return true;
    } catch {
      // paths may not exist yet — continue
    }

    // Check parent symlinks
    const realTgtWithParent = await resolveParentSymlinks(target);
    const realLnkWithParent = await resolveParentSymlinks(linkPath);
    if (realTgtWithParent === realLnkWithParent) return true;

    // Remove existing link/dir at target
    try {
      const stats = await lstat(linkPath);
      if (stats.isSymbolicLink()) {
        const existing = await readlink(linkPath);
        if (resolve(dirname(linkPath), existing) === resolvedTarget) return true;
        await rm(linkPath);
      } else {
        await rm(linkPath, { recursive: true });
      }
    } catch {
      // Doesn't exist — fine
    }

    const linkDir = dirname(linkPath);
    await mkdir(linkDir, { recursive: true });

    const realLinkDir = await resolveParentSymlinks(linkDir);
    const relPath = relative(realLinkDir, target);

    await symlink(relPath, linkPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Recursively copy a directory, skipping .git and node_modules.
 */
async function copyDir(src: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });

  // Use cp with recursive
  await cp(src, dest, {
    recursive: true,
    dereference: true,
    filter: (srcPath) => {
      const name = basename(srcPath);
      return name !== '.git' && name !== 'node_modules';
    },
  });
}

/**
 * Install a single skill for a single agent.
 */
export async function installSkill(
  skill: SkillMeta,
  agent: AgentConfig,
  options: {
    global?: boolean;
    cwd?: string;
    mode?: InstallMode;
  } = {},
): Promise<InstallResult> {
  const isGlobal = options.global ?? false;
  const cwd = options.cwd ?? process.cwd();
  const mode = options.mode ?? 'symlink';

  const skillName = skill.name;
  const canonicalDir = join(getCanonicalDir(isGlobal, cwd), skillName);
  const agentDir = join(getAgentSkillsDir(agent, isGlobal, cwd), skillName);

  try {
    if (mode === 'copy') {
      // Copy directly to agent directory
      await rm(agentDir, { recursive: true, force: true });
      await copyDir(skill.dirPath, agentDir);
      return { skill: skillName, agent: agent.id, success: true, path: agentDir, mode: 'copy' };
    }

    // Symlink mode: copy to canonical, then symlink from agent dir
    await rm(canonicalDir, { recursive: true, force: true });
    await copyDir(skill.dirPath, canonicalDir);

    // For agents that share the universal .agents/skills dir, canonical is already correct
    if (agent.projectSkillsDir === '.agents/skills' && !isGlobal) {
      // Already installed at canonical location, nothing to symlink
      return {
        skill: skillName,
        agent: agent.id,
        success: true,
        path: canonicalDir,
        mode: 'symlink',
      };
    }

    const ok = await createSymlink(canonicalDir, agentDir);
    if (!ok) {
      // Fallback to copy
      await rm(agentDir, { recursive: true, force: true });
      await copyDir(skill.dirPath, agentDir);
    }

    return {
      skill: skillName,
      agent: agent.id,
      success: true,
      path: ok ? agentDir : agentDir,
      mode: 'symlink',
    };
  } catch (err) {
    return {
      skill: skillName,
      agent: agent.id,
      success: false,
      path: agentDir,
      mode,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

/**
 * Install multiple skills for multiple agents.
 */
export async function installSkills(
  skills: SkillMeta[],
  agents: AgentConfig[],
  options: {
    global?: boolean;
    cwd?: string;
    mode?: InstallMode;
  } = {},
): Promise<InstallResult[]> {
  const results: InstallResult[] = [];
  for (const skill of skills) {
    for (const agent of agents) {
      results.push(await installSkill(skill, agent, options));
    }
  }
  return results;
}
