// The skills this server publishes. Each skill is a folder of Markdown
// files; the same files are served through the MCP Skills extension
// (skill://<name>/SKILL.md) and through the get-guide tool, for clients that
// do not support the extension.

import {
  memorySkillFiles,
  SkillsExtension
} from '@modelcontextprotocol/server/ext/skills';
import { runbookDescription, runbookSkill } from './runbook';
import { runWorkflowDescription, runWorkflowSkill } from './run-workflow';
import {
  createWorkflowDescription,
  createWorkflowSkill,
  inputFieldsReference
} from './create-workflow';

type WithPrefix = (str: string) => string;

interface SkillDefinition {
  description: string;
  /** SKILL.md body, without frontmatter */
  body: (withPrefix: WithPrefix) => string;
  /** Supporting files, keyed by their path under the skill folder */
  references?: Record<string, (withPrefix: WithPrefix) => string>;
}

const SKILLS: Record<string, SkillDefinition> = {
  runbook: {
    description: runbookDescription,
    body: runbookSkill
  },
  'run-workflow': {
    description: runWorkflowDescription,
    body: runWorkflowSkill
  },
  'create-workflow': {
    description: createWorkflowDescription,
    body: createWorkflowSkill,
    references: {
      'references/input-fields.md': inputFieldsReference
    }
  }
};

export const SKILL_NAMES = Object.keys(SKILLS);

function skillMarkdown(name: string, withPrefix: WithPrefix): string {
  const skill = SKILLS[name];
  // JSON strings are valid YAML double-quoted scalars
  return `---
name: ${name}
description: ${JSON.stringify(skill.description)}
---

${skill.body(withPrefix)}
`;
}

/**
 * Every file of every skill, keyed by `<skill>/<path>` (`runbook/SKILL.md`,
 * `create-workflow/references/input-fields.md`).
 */
export function skillFiles(withPrefix: WithPrefix): Record<string, string> {
  const files: Record<string, string> = {};
  for (const [name, skill] of Object.entries(SKILLS)) {
    files[`${name}/SKILL.md`] = skillMarkdown(name, withPrefix);
    for (const [path, content] of Object.entries(skill.references ?? {})) {
      files[`${name}/${path}`] = content(withPrefix);
    }
  }
  return files;
}

/** Paths of a skill's files, relative to its folder, SKILL.md first. */
export function skillFilePaths(name: string): string[] {
  return ['SKILL.md', ...Object.keys(SKILLS[name]?.references ?? {})];
}

/** The skills extension serving `skillFiles()` as skill:// resources. */
export function loadSkillCatalog(withPrefix: WithPrefix) {
  return SkillsExtension.load(memorySkillFiles(skillFiles(withPrefix)), {
    strict: true
  });
}
