import { search, checkbox, select, confirm } from '@inquirer/prompts';
import pc from 'picocolors';
import { AGENTS, detectInstalledAgents, type AgentConfig } from './agents.js';
import { discoverSkills, type SkillMeta } from './skills.js';
import { installSkills, type InstallMode, type InstallResult } from './installer.js';

// ─── simple spinner ────────────────────────────────────────────

function spinner(message: string) {
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let i = 0;
  let running = true;
  const timer = setInterval(() => {
    process.stderr.write(`\r${frames[i++ % frames.length]} ${message}`);
  }, 80);
  return {
    succeed(text: string) {
      clearInterval(timer);
      process.stderr.write(`\r${pc.green('✓')} ${text}\n`);
      running = false;
    },
    fail(text: string) {
      clearInterval(timer);
      process.stderr.write(`\r${pc.red('✗')} ${text}\n`);
      running = false;
    },
    stop() {
      clearInterval(timer);
      process.stderr.write('\r' + ' '.repeat(message.length + 4) + '\r');
      running = false;
    },
  };
}

// ─── theme helpers ──────────────────────────────────────────────

const theme = {
  style: {
    highlight: (text: string) => pc.cyan(text),
  },
};

// ─── steps ──────────────────────────────────────────────────────

async function selectSkills(skills: SkillMeta[]): Promise<SkillMeta[]> {
  if (skills.length === 0) {
    console.log(pc.yellow('No skills found in skills/ directory.'));
    return [];
  }

  const choices = skills.map((s) => ({
    name: `${pc.bold(s.name)} ${pc.dim(`— ${s.description}`)}`,
    value: s,
  }));

  // Add a "select all" option
  choices.unshift({
    name: pc.italic('Select all skills'),
    value: '__all__' as unknown as SkillMeta,
  });

  const selected = await checkbox({
    message: 'Select skills to install:',
    choices,
    pageSize: 15,
    loop: false,
    theme: {
      ...theme,
      helpMode: 'auto',
    },
  });

  // Handle "select all"
  if (selected.some((s: SkillMeta | string) => (s as unknown as string) === '__all__')) {
    return skills;
  }

  return selected as SkillMeta[];
}

async function selectAgents(): Promise<AgentConfig[]> {
  const detected = detectInstalledAgents();
  const detectedIds = new Set(detected.map((a) => a.id));

  const choices = AGENTS.map((a) => ({
    name: detectedIds.has(a.id)
      ? `${a.displayName} ${pc.green('(detected)')}`
      : a.displayName,
    value: a,
    checked: detectedIds.has(a.id),
  }));

  return checkbox({
    message: 'Select target agents:',
    choices,
    pageSize: 12,
    loop: false,
    theme: {
      ...theme,
      helpMode: 'auto',
    },
    validate: (answer) => {
      if (answer.length === 0) return 'Select at least one agent.';
      return true;
    },
  });
}

async function selectScope(): Promise<boolean> {
  return select({
    message: 'Install scope:',
    choices: [
      {
        name: `${pc.bold('Project')} — install to ./<agent>/skills/ (shared with your team)`,
        value: false,
      },
      {
        name: `${pc.bold('Global')} — install to ~/<agent>/skills/ (available everywhere)`,
        value: true,
      },
    ],
    default: false,
  });
}

async function selectMode(): Promise<InstallMode> {
  return select({
    message: 'Install method:',
    choices: [
      {
        name: `${pc.bold('Symlink')} ${pc.green('(recommended)')} — single source of truth at .agents/skills/, symlinked to agent dirs. Easy updates.`,
        value: 'symlink',
      },
      {
        name: `${pc.bold('Copy')} — independent copies for each agent. Use when symlinks aren't supported.`,
        value: 'copy',
      },
    ],
    default: 'symlink',
  });
}

async function confirmInstallation(
  skills: SkillMeta[],
  agents: AgentConfig[],
  global: boolean,
  mode: InstallMode,
): Promise<boolean> {
  console.log('\n' + pc.cyan('─── Installation summary ───'));
  console.log(pc.white(`  Skills:  ${pc.bold(skills.map((s) => s.name).join(', '))}`));
  console.log(pc.white(`  Agents:  ${pc.bold(agents.map((a) => a.displayName).join(', '))}`));
  console.log(pc.white(`  Scope:   ${pc.bold(global ? 'Global' : 'Project')}`));
  console.log(pc.white(`  Method:  ${pc.bold(mode === 'symlink' ? 'Symlink (canonical at .agents/skills/)' : 'Copy')}`));
  console.log('');

  return confirm({
    message: 'Proceed with installation?',
    default: true,
  });
}

function printResults(results: InstallResult[]): void {
  const succeeded = results.filter((r) => r.success);
  const failed = results.filter((r) => !r.success);

  console.log('');
  if (succeeded.length > 0) {
    console.log(pc.green(`✓ ${succeeded.length} skill(s) installed successfully:`));
    for (const r of succeeded) {
      console.log(pc.dim(`  ${r.skill} → ${r.agent} (${r.mode}) → ${r.path}`));
    }
  }
  if (failed.length > 0) {
    console.log(pc.red(`✗ ${failed.length} skill(s) failed:`));
    for (const r of failed) {
      console.log(pc.red(`  ${r.skill} → ${r.agent}: ${r.error}`));
    }
  }

  // Post-install hints
  if (succeeded.length > 0) {
    console.log('');
    console.log(pc.cyan('Tip:'));
    console.log(pc.dim('  Skills are installed. Restart your agent for changes to take effect.'));
    console.log(pc.dim('  To update, re-run this installer or git pull + re-link.'));
  }
}

// ─── main ───────────────────────────────────────────────────────

export async function runTui(): Promise<void> {
  console.log('');
  console.log(pc.bold(pc.cyan('@katipwork/skills')));
  console.log(pc.dim('Curated agent skills installer'));
  console.log('');

  // 1. Discover skills
  const discoverSpinner = spinner('Discovering skills...');
  let skills: SkillMeta[];
  try {
    skills = await discoverSkills();
    discoverSpinner.succeed(`Found ${skills.length} skill(s).`);
  } catch (err) {
    discoverSpinner.fail('Failed to discover skills.');
    console.error(err);
    process.exit(1);
  }

  if (skills.length === 0) {
    console.log(pc.yellow('No skills found. Add SKILL.md files under skills/ and try again.'));
    process.exit(0);
  }

  // 2. Select skills
  const selectedSkills = await selectSkills(skills);
  if (selectedSkills.length === 0) {
    console.log(pc.yellow('No skills selected. Exiting.'));
    process.exit(0);
  }

  // 3. Select agents
  const selectedAgents = await selectAgents();

  // 4. Scope
  const global = await selectScope();

  // 5. Mode
  const mode = await selectMode();

  // 6. Confirm
  const confirmed = await confirmInstallation(selectedSkills, selectedAgents, global, mode);
  if (!confirmed) {
    console.log(pc.yellow('Installation cancelled.'));
    process.exit(0);
  }

  // 7. Install
  const installSpinner = spinner('Installing skills...');
  let results: InstallResult[];
  try {
    results = await installSkills(selectedSkills, selectedAgents, { global, mode });
    installSpinner.stop();
  } catch (err) {
    installSpinner.fail('Installation failed.');
    console.error(err);
    process.exit(1);
  }

  printResults(results);

  if (results.some((r) => !r.success)) {
    process.exit(1);
  }
}
