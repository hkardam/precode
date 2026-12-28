import { botMention, personLink, personLinkPattern } from '@cadence/contracts';
import { mergeAttributes, Node } from '@tiptap/core';

/** What an @ or # turns into: a person, a task of the same project, or our own agent. */
export interface ReferenceAttributes {
  kind: 'person' | 'task' | 'bot';
  id: string;
  label: string;
}

export const botReference: ReferenceAttributes = { kind: 'bot', id: 'cadence', label: 'Cadence' };

const taskLinkPattern = String.raw`\[([A-Z]+-\d{1,9})\]\(/tasks/\1\)`;
const person = new RegExp(`^${personLinkPattern}`);
const task = new RegExp(`^${taskLinkPattern}`);

/** Saved as ordinary Markdown links, so a description still makes sense wherever else it is read. */
export const Reference = Node.create({
  name: 'reference',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return { kind: { default: 'person' }, id: { default: '' }, label: { default: '' } };
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-reference], span[data-reference]',
        // Before links, which would otherwise claim the tag.
        priority: 2000,
        getAttrs: (element) => ({
          kind: ['task', 'bot'].includes(element.dataset.reference ?? '') ? element.dataset.reference : 'person',
          id: element.dataset.id ?? '',
          label: element.textContent?.replace(/^@/, '') ?? '',
        }),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes: _ }) {
    const { kind, id, label } = node.attrs as ReferenceAttributes;
    const shared = { 'data-reference': kind, 'data-id': id };
    return kind === 'task'
      ? ['a', mergeAttributes(shared, { class: 'reference', href: `/tasks/${encodeURIComponent(id)}` }), label]
      : ['span', mergeAttributes(shared, { class: 'mention' }), `@${label}`];
  },

  renderText({ node }) {
    return node.attrs.kind === 'task' ? node.attrs.label : `@${node.attrs.label}`;
  },

  markdownTokenizer: {
    name: 'reference',
    level: 'inline',
    start: (source) => source.search(new RegExp(`${personLinkPattern}|${taskLinkPattern.replace('\\1', String.raw`[A-Z]+-\d+`)}|\\[@Cadence\\]\\(bot:`)),
    tokenize(source) {
      const picked = person.exec(source);
      if (picked) {
        const label = picked[1]!.replace(/\\(.)/g, '$1');
        return { type: 'reference', raw: picked[0], attributes: { kind: 'person', id: picked[2], label } };
      }
      if (source.startsWith(botMention)) return { type: 'reference', raw: botMention, attributes: botReference };
      const linked = task.exec(source);
      if (!linked) return undefined;
      return { type: 'reference', raw: linked[0], attributes: { kind: 'task', id: linked[1], label: linked[1] } };
    },
  },
  parseMarkdown: (token) => ({ type: 'reference', attrs: token.attributes }),
  renderMarkdown: (node) => {
    const { kind, id, label } = node.attrs as ReferenceAttributes;
    if (kind === 'bot') return botMention;
    return kind === 'task' ? `[${id}](/tasks/${id})` : personLink({ id, name: label });
  },
});
