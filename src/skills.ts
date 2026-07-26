import { readFileSync, existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, basename, dirname } from 'node:path';

// In CJS, __dirname is a global pointing to the directory of the current file.
// After build, __dirname is dist/ and skills/ is at ../skills.
declare const __dirname: string;

export interface SkillMeta {
  /** Skill name from SKILL.md frontmatter */
  name: string;
  /** Description from SKILL.md frontmatter */
  description: string;
  /** Path to the skill directory on disk */
  dirPath: string;
  /** Which category/bucket the skill lives in, e.g. "engineering" */
  category: string;
}

/**
 * Parse YAML frontmatter from a SKILL.md file.
 * Minimal parser that handles `---` delimited frontmatter.
 */
function parseFrontmatter(content: string): { data: Record<string, string> } | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;

  const data: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    if (key && value) data[key] = value;
  }
  return { data };
}

/**
 * Find the skills/ directory.
 * When built: dist/ → ../skills
 * When running from source (tsx): src/ → ../skills
 * When installed globally: <package>/dist/ → ../skills
 */
function getSkillsRoot(): string {
  // dist/ → ../skills (bundled case)
  const bundledPath = join(__dirname, '..', 'skills');
  if (existsSync(bundledPath)) return bundledPath;

  // CWD fallback
  return join(process.cwd(), 'skills');
}

/**
 * Discover all skills under skills/.
 * Skills can be at skills/<name>/SKILL.md or skills/<category>/<name>/SKILL.md.
 */
export async function discoverSkills(): Promise<SkillMeta[]> {
  const skillsRoot = getSkillsRoot();
  const skills: SkillMeta[] = [];

  if (!existsSync(skillsRoot)) {
    return skills;
  }

  async function walk(dir: string, category: string = ''): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;

      const fullPath = join(dir, entry.name);
      const skillMdPath = join(fullPath, 'SKILL.md');

      if (existsSync(skillMdPath)) {
        // This is a skill directory (has SKILL.md)
        try {
          const content = readFileSync(skillMdPath, 'utf-8');
          const parsed = parseFrontmatter(content);
          if (parsed && parsed.data.name) {
            skills.push({
              name: parsed.data.name,
              description: parsed.data.description || '',
              dirPath: fullPath,
              category: category || (dir === skillsRoot ? 'general' : basename(dirname(fullPath))),
            });
          }
        } catch {
          // skip broken skills
        }
      } else {
        // Recurse into subdirectories (category level)
        const subCategory = category ? `${category}/${entry.name}` : entry.name;
        await walk(fullPath, category || entry.name);
      }
    }
  }

  await walk(skillsRoot);
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}
