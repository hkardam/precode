import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { Reference } from './Reference.ts';

/**
 * Everything a description can hold. Tables and images have no button, but imported issues contain them, and
 * whatever is missing here would be lost when someone edits the text.
 */
export const extensions = [
  StarterKit.configure({
    // Markdown has no underline.
    underline: false,
    link: { openOnClick: false, defaultProtocol: 'https', HTMLAttributes: { target: '_blank', rel: 'noreferrer' } },
  }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Image.configure({ inline: false, HTMLAttributes: { loading: 'lazy', referrerpolicy: 'no-referrer' } }),
  Reference,
];

/** Reads and writes what is saved. A single line break counts, as it did when descriptions were plain text. */
export const markdown = new MarkdownManager({ extensions, markedOptions: { gfm: true, breaks: true } });

// HTML is shown as it was typed. Interpreting it would drop tags such as <script>, also from the text once it is saved.
markdown.instance.use({ tokenizer: { html: () => undefined, tag: () => undefined } });
