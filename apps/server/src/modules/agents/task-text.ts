import { sectionTypeLabels, type Section, type TaskDetail } from '@cadence/contracts';

/** A solution can hold far more than a model can read. */
const maxCharacters = 200_000;

/** A task and its solution as Markdown, for a model to read. */
export function taskText(task: Pick<TaskDetail, 'key' | 'title' | 'description' | 'repos' | 'tags' | 'sections'>): string {
  const facts = [
    task.repos.length && `Repos: ${task.repos.join(', ')}`,
    task.tags.length && `Tags: ${task.tags.map(({ name }) => name).join(', ')}`,
  ].filter(Boolean);
  const text = [
    `<task>\n# ${task.key} ${task.title}\n\n${[...facts, task.description || '[No description]'].join('\n\n')}\n</task>`,
    `<plan>\n${task.sections.map(sectionMarkdown).join('\n\n')}\n</plan>`,
  ].join('\n\n');
  return text.length > maxCharacters ? `${text.slice(0, maxCharacters)}\n[The rest of the plan was left out]` : text;
}

function sectionMarkdown(section: Section): string {
  return `## ${section.title || sectionTypeLabels[section.type]}\n\n${contentOf(section)}`;
}

function contentOf(section: Section): string {
  switch (section.type) {
    case 'text':
      return section.body;
    case 'checklist':
      return section.items.map(({ text, done }) => `- [${done ? 'x' : ' '}] ${text}`).join('\n');
    case 'callout':
      return `${section.tone === 'warning' ? 'Warning' : 'Note'}: ${section.body}`;
    case 'code':
      return fenced(section.language, section.body);
    case 'diagram':
      return [fenced('diagram', section.body), section.caption].filter(Boolean).join('\n\n');
  }
}

/** With a fence longer than any inside. */
function fenced(language: string, body: string): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((ticks) => ticks.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${language}\n${body}\n${fence}`;
}
