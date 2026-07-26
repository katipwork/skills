# @katipwork/skills

Curated agent skills with an interactive TUI installer.

## Quickstart

```bash
npx @katipwork/skills
```

This launches an interactive TUI where you can:
1. **Select skills** from the available catalog
2. **Pick target agents** — Pi, Claude Code, Codex, GitHub Copilot, Hermes, Cursor, OpenCode
3. **Choose install scope** — project or global
4. **Choose install method** — symlink (recommended) or copy

## Non-interactive usage

```bash
# List available skills
npx @katipwork/skills --list

# Install specific skills to specific agents
npx @katipwork/skills -i code-review tdd -a pi -a claude-code -y

# Install all skills to all detected agents
npx @katipwork/skills -i '*' --all-agents -y

# Install globally with symlinks
npx @katipwork/skills -i code-review --all-agents --global -y

# Copy instead of symlink
npx @katipwork/skills -i code-review -a pi --copy -y
```

## Options

| Option | Description |
|--------|-------------|
| `--help, -h` | Show help |
| `--list, -l` | List available skills |
| `--install, -i <skills...>` | Install specific skills (use `'*'` for all) |
| `--agent, -a <id>` | Target agent (repeatable) |
| `--all-agents` | Install to all detected agents |
| `--global, -g` | Install globally (`~/<agent>/skills/`) |
| `--copy` | Copy files instead of symlinking |
| `--yes, -y` | Skip confirmation prompts |

## Supported agents

| ID | Agent | Project path | Global path |
|----|-------|-------------|-------------|
| `pi` | Pi | `.pi/skills/` | `~/.pi/agent/skills/` |
| `claude-code` | Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| `codex` | Codex | `.agents/skills/` | `~/.codex/skills/` |
| `github-copilot` | GitHub Copilot | `.agents/skills/` | `~/.copilot/skills/` |
| `hermes-agent` | Hermes Agent | `.hermes/skills/` | `~/.hermes/skills/` |
| `cursor` | Cursor | `.agents/skills/` | `~/.cursor/skills/` |
| `opencode` | OpenCode | `.agents/skills/` | `~/.config/opencode/skills/` |

## How it works

### Symlink mode (recommended)

```
skills/                    your curated skills
    ↓ copied
.agents/skills/<name>/     canonical source of truth
    ↓ symlinked
.pi/skills/<name>/         agent picks it up from here
.claude/skills/<name>/     ...
```

Single source of truth at `.agents/skills/`. Each agent gets a symlink. Update by re-running the installer.

### Copy mode

```
skills/                    your curated skills
    ↓ copied directly
.pi/skills/<name>/         independent copy
.claude/skills/<name>/     independent copy
```

Each agent gets its own independent copy. Use when symlinks aren't supported.

## Adding skills

Add skill directories under `skills/`:

```
skills/
├── engineering/
│   └── my-skill/
│       ├── SKILL.md        # required: YAML frontmatter + markdown
│       └── agents/
│           └── openai.yaml # optional: Codex metadata
└── productivity/
    └── another-skill/
        └── SKILL.md
```

Each `SKILL.md` must have YAML frontmatter:

```yaml
---
name: my-skill
description: What this skill does and when to use it
---

# My Skill

Instructions for the agent...
```

## License

MIT
