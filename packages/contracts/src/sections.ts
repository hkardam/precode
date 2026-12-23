import { z } from 'zod';

const base = {
  id: z.string().min(1).max(64),
  title: z.string().max(200),
};
const longText = z.string().max(50_000);

export const codeLanguages = ['ts', 'js', 'py', 'go', 'sql', 'json', 'bash', 'yaml'] as const;

export const sectionSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('text'), body: longText }),
  z.object({
    ...base,
    type: z.literal('checklist'),
    items: z
      .array(z.object({ id: z.string().min(1).max(64), text: z.string().max(1000), done: z.boolean() }))
      .max(200),
  }),
  z.object({ ...base, type: z.literal('callout'), tone: z.enum(['note', 'warning']), body: longText }),
  z.object({ ...base, type: z.literal('code'), language: z.enum(codeLanguages), body: longText }),
  z.object({ ...base, type: z.literal('diagram'), caption: z.string().max(300), body: longText }),
]);
export type Section = z.infer<typeof sectionSchema>;
export type SectionType = Section['type'];

export const sectionsSchema = z
  .array(sectionSchema)
  .max(100)
  .refine((sections) => new Set(sections.map((s) => s.id)).size === sections.length, {
    message: 'Section ids must be unique',
  });

export const sectionTypeLabels: Record<SectionType, string> = {
  text: 'Text',
  checklist: 'Checklist',
  callout: 'Callout',
  code: 'Code',
  diagram: 'Diagram',
};

const defaultTitles: Record<SectionType, string> = {
  text: 'Approach',
  checklist: 'Acceptance criteria',
  callout: 'Note',
  code: 'Reference code',
  diagram: 'Diagram',
};

export function newId(): string {
  return crypto.randomUUID();
}

export function createSection(type: SectionType): Section {
  const common = { id: newId(), title: defaultTitles[type] };
  switch (type) {
    case 'text':
      return { ...common, type, body: '' };
    case 'checklist':
      return { ...common, type, items: [{ id: newId(), text: '', done: false }] };
    case 'callout':
      return { ...common, type, tone: 'note', body: '' };
    case 'code':
      return { ...common, type, language: 'ts', body: '' };
    case 'diagram':
      return { ...common, type, caption: '', body: '' };
  }
}

/** The section's content as plain text. Checklists become one item per line. */
export function sectionText(section: Section): string {
  return section.type === 'checklist' ? section.items.map((i) => i.text).join('\n') : section.body;
}

/** Replaces a section's content with suggested text. Unchanged checklist items keep their tick. */
export function withSectionText(section: Section, text: string): Section {
  if (section.type !== 'checklist') return { ...section, body: text };
  const unused = [...section.items];
  const items = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = unused.findIndex((i) => i.text === line);
      const kept = match >= 0 ? unused.splice(match, 1)[0] : undefined;
      return kept ?? { id: newId(), text: line, done: false };
    });
  return { ...section, items };
}

export function isSectionEmpty(section: Section): boolean {
  return sectionText(section).trim() === '';
}
