import pc from 'picocolors';
import { AGENTS, getAgent } from './agents.js';
import { discoverSkills } from './skills.js';
import { installSkills } from './installer.js';

function showHelp(): void {
  console.log(`
${pc.bold(pc.cyan('@katipwork/skills'))} — Curated agent skills installer

${pc.bold('Usage:')}
  npx @katipwork/skills               Interactive TUI (default)
  npx @katipwork/skills --list        List available skills
  npx @katipwork/skills --install <skills...> [options]

${pc.bold('Options:')}
  --help, -h          Show this help
  --list, -l          List available skills and exit
  --install, -i       Install specific skills (followed by skill names)
  --agent, -a         Target agent(s): pi, claude-code, codex, github-copilot,
                      hermes-agent, cursor, opencode (can repeat)
  --all-agents        Install to all detected agents
  --global, -g        Install globally (~/<agent>/skills/)
  --copy              Copy files instead of symlinking
  --yes, -y           Skip confirmation prompt

${pc.bold('Examples:')}
  npx @katipwork/skills
  npx @katipwork/skills --list
  npx @katipwork/skills -i code-review tdd -a pi -a claude-code -y
  npx @katipwork/skills -i '*' --all-agents --global

${pc.bold('Agents:')}
  ${AGENTS.map((a) => `${a.id} (${a.displayName})`).join(', ')}

${pc.dim('Source: https://github.com/katipwork/skills')}
`);
}

interface ParsedArgs {
  help: boolean;
  list: boolean;
  install: string[];
  agents: string[];
  allAgents: boolean;
  global: boolean;
  copy: boolean;
  yes: boolean;
}

function parseArgs(args: string[]): ParsedArgs {
  const result: ParsedArgs = {
    help: false,
    list: false,
    install: [],
    agents: [],
    allAgents: false,
    global: false,
    copy: false,
    yes: false,
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    switch (arg) {
      case '--help':
      case '-h':
        result.help = true;
        break;
      case '--list':
      case '-l':
        result.list = true;
        break;
      case '--install':
      case '-i':
        i++;
        while (i < args.length && !args[i].startsWith('-')) {
          result.install.push(args[i]);
          i++;
        }
        i--; // compensate for loop increment
        break;
      case '--agent':
      case '-a':
        i++;
        while (i < args.length && !args[i].startsWith('-')) {
          result.agents.push(args[i]);
          i++;
        }
        i--;
        break;
      case '--all-agents':
        result.allAgents = true;
        break;
      case '--global':
      case '-g':
        result.global = true;
        break;
      case '--copy':
        result.copy = true;
        break;
      case '--yes':
      case '-y':
        result.yes = true;
        break;
      default:
        // Treat as skill name if not a flag
        if (!arg.startsWith('-')) {
          result.install.push(arg);
        }
    }
    i++;
  }

  return result;
}

export async function runCli(rawArgs: string[]): Promise<void> {
  const args = parseArgs(rawArgs);

  if (args.help) {
    showHelp();
    process.exit(0);
  }

  if (args.list) {
    const skills = await discoverSkills();
    if (skills.length === 0) {
      console.log(pc.yellow('No skills found.'));
    } else {
      console.log(pc.bold(`Available skills (${skills.length}):\n`));
      for (const s of skills) {
        console.log(`  ${pc.bold(pc.cyan(s.name))}`);
        console.log(`    ${pc.dim(s.description)}`);
        console.log(`    category: ${s.category}`);
        console.log('');
      }
    }
    process.exit(0);
  }

  // Install mode
  if (args.install.length > 0) {
    const allSkills = await discoverSkills();
    let skillsToInstall = allSkills;

    // Filter by requested names unless '*' is specified
    if (!args.install.includes('*')) {
      skillsToInstall = allSkills.filter((s) =>
        args.install.some((name) => s.name === name),
      );
      const notFound = args.install.filter(
        (name) => !allSkills.some((s) => s.name === name),
      );
      if (notFound.length > 0) {
        console.log(pc.yellow(`Warning: skills not found: ${notFound.join(', ')}`));
      }
    }

    if (skillsToInstall.length === 0) {
      console.log(pc.red('No matching skills found to install.'));
      process.exit(1);
    }

    // Resolve agents
    let agentsToUse = args.agents
      .map((id) => getAgent(id))
      .filter((a): a is NonNullable<typeof a> => !!a);

    if (args.allAgents) {
      // Use all agents
      agentsToUse = AGENTS;
    }

    if (agentsToUse.length === 0) {
      console.log(pc.red('No agents specified. Use --agent <id> or --all-agents.'));
      process.exit(1);
    }

    const mode = args.copy ? 'copy' : 'symlink';

    console.log(pc.cyan('\n─── Installing ───'));
    console.log(`  Skills: ${pc.bold(skillsToInstall.map((s) => s.name).join(', '))}`);
    console.log(`  Agents: ${pc.bold(agentsToUse.map((a) => a.displayName).join(', '))}`);
    console.log(`  Scope:  ${pc.bold(args.global ? 'Global' : 'Project')}`);
    console.log(`  Method: ${pc.bold(mode)}`);
    console.log('');

    const results = await installSkills(skillsToInstall, agentsToUse, {
      global: args.global,
      mode,
    });

    const succeeded = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (succeeded.length > 0) {
      console.log(pc.green(`✓ ${succeeded.length} installed successfully`));
    }
    if (failed.length > 0) {
      console.log(pc.red(`✗ ${failed.length} failed`));
      for (const r of failed) {
        console.log(pc.red(`  ${r.skill} → ${r.agent}: ${r.error}`));
      }
      process.exit(1);
    }
    process.exit(0);
  }

  // No recognized mode — show help
  showHelp();
}
