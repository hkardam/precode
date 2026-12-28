import type { Member, TaskSummary } from '@cadence/contracts';
import { Avatar, Button, type IconName } from '@cadence/ui';
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { useQueryClient } from '@tanstack/react-query';
import { Extension } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { PluginKey } from '@tiptap/pm/state';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { messageOf, queries } from '../api.ts';
import { StatusBadge } from '../status.tsx';
import { showToast } from '../toast.ts';
import { extensions, markdown } from './extensions.ts';
import { botReference, type ReferenceAttributes } from './Reference.ts';

export interface MarkdownEditorProps {
  /** The form field that holds the Markdown. */
  name: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  /** Whose people and tasks can be mentioned. */
  projectId: string;
  /** Offers @Cadence too. It is a placeholder: nothing answers yet. */
  hasBot?: boolean;
  /** For screen readers only, where the place already says what to write. */
  isLabelHidden?: boolean;
  isSmall?: boolean;
  autoFocus?: boolean;
  onChange?: (markdown: string) => void;
}

/** Lets a button be pressed while the cursor stays in the text. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

type Choice = { key: string; bot: true } | { key: string; person: Member } | { key: string; task: TaskSummary };
type Open = SuggestionProps<Choice, Choice> & { char: string };

const longestMenu = 8;

/** Starts a change with the cursor back in the text. Tiptap's own focus() waits a frame, which loses fast typing. */
function edit(editor: Editor) {
  editor.view.focus();
  return editor.chain();
}

function attributesOf(choice: Choice): ReferenceAttributes {
  if ('bot' in choice) return botReference;
  if ('person' in choice) return { kind: 'person', id: choice.person.id, label: choice.person.name };
  return { kind: 'task', id: choice.task.key, label: choice.task.key };
}

export function MarkdownEditor({
  name,
  label,
  defaultValue = '',
  placeholder = '',
  projectId,
  hasBot = false,
  isLabelHidden = false,
  isSmall = false,
  autoFocus = false,
  onChange,
}: MarkdownEditorProps) {
  const id = useId();
  const client = useQueryClient();
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState<Open | null>(null);
  const [selected, setSelected] = useState(0);
  const [isLinking, setIsLinking] = useState(false);

  // The editor is created once, so what changes later is read through a ref.
  const latest = { open, selected, find, onChange };
  const current = useRef(latest);
  useLayoutEffect(() => {
    current.current = latest;
  });

  async function find(char: string, query: string): Promise<Choice[]> {
    const words = query.toLowerCase();
    try {
      if (char === '@') {
        const people = await client.ensureQueryData(queries.members(projectId));
        const found: Choice[] = people
          .filter((person) => person.name.toLowerCase().includes(words))
          .slice(0, longestMenu)
          .map((person) => ({ key: person.id, person }));
        return hasBot && 'cadence'.startsWith(words) ? [...found, { key: 'bot', bot: true }] : found;
      }
      const tasks = await client.ensureQueryData(queries.tasks({ projectId }));
      return tasks
        .filter((task) => `${task.key} ${task.title}`.toLowerCase().includes(words))
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, longestMenu)
        .map((task) => ({ key: task.key, task }));
    } catch (error) {
      showToast(messageOf(error), 'error');
      return [];
    }
  }

  function onMenuKey(event: globalThis.KeyboardEvent): boolean {
    const { open, selected } = current.current;
    if (!open) return false;
    // Otherwise a quick Enter would start a new line instead of choosing.
    if (open.loading) return event.key === 'Enter' || event.key === 'Tab';
    if (!open.items.length) return false;
    const { length } = open.items;
    if (event.key === 'ArrowDown') setSelected((selected + 1) % length);
    else if (event.key === 'ArrowUp') setSelected((selected - 1 + length) % length);
    else if (event.key === 'Enter' || event.key === 'Tab') open.command(open.items[selected] ?? open.items[0]!);
    else return false;
    return true;
  }

  const editor = useEditor({
    extensions: [
      ...extensions,
      Placeholder.configure({ placeholder }),
      Extension.create({
        name: 'referenceMenus',
        addProseMirrorPlugins() {
          return ['@', '#'].map((char) =>
            Suggestion<Choice, Choice>({
              editor: this.editor,
              char,
              pluginKey: new PluginKey(`reference${char}`),
              allowedPrefixes: [' ', '('],
              allow: ({ editor }) => !editor.isActive('codeBlock') && !editor.isActive('code'),
              items: ({ query }) => current.current.find(char, query),
              command: ({ editor, range, props }) =>
                edit(editor)
                  .insertContentAt(range, [
                    { type: 'reference', attrs: attributesOf(props) },
                    { type: 'text', text: ' ' },
                  ])
                  .run(),
              render: () => ({
                onStart: (props) => {
                  setSelected(0);
                  setOpen({ ...props, char });
                },
                onUpdate: (props) => {
                  setSelected(0);
                  setOpen({ ...props, char });
                },
                onExit: () => setOpen(null),
                onKeyDown: ({ event }) => onMenuKey(event),
              }),
            }),
          );
        },
      }),
    ],
    // Parsing nothing gives a document without a paragraph, which has nowhere to show the placeholder.
    content: defaultValue.trim() ? markdown.parse(defaultValue) : null,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { 'aria-labelledby': `${id}-label`, 'aria-multiline': 'true', role: 'textbox', class: 'md md-editor__text' },
    },
    // Only real edits reach the form, so opening and saving never rewrites what someone else typed.
    onUpdate: ({ editor }) => {
      const next = editor.isEmpty ? '' : markdown.serialize(editor.getJSON());
      setValue(next);
      current.current.onChange?.(next);
    },
  });

  return (
    <div className="field">
      <span id={`${id}-label`} className={isLabelHidden ? 'visually-hidden' : undefined} onClick={() => editor.commands.focus()}>
        {label}
      </span>
      <input type="hidden" name={name} value={value} />
      <div className={isSmall ? 'md-editor md-editor--small' : 'md-editor'}>
        <Toolbar editor={editor} isLinking={isLinking} onLink={() => setIsLinking(!isLinking)} />
        {isLinking && <LinkForm editor={editor} onClose={() => setIsLinking(false)} />}
        <EditorContent editor={editor} />
        {open && <ReferenceMenu open={open} selected={selected} onHover={setSelected} />}
      </div>
    </div>
  );
}

function Toolbar({ editor, isLinking, onLink }: { editor: Editor; isLinking: boolean; onLink: () => void }) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      code: editor.isActive('code'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      taskList: editor.isActive('taskList'),
      codeBlock: editor.isActive('codeBlock'),
    }),
  });
  const run = () => edit(editor);
  /** Types the character that opens a menu, after a space if there is a word before it. */
  const type = (char: string) => {
    const before = editor.state.selection.$from.nodeBefore;
    const needsSpace = before !== null && !/\s$/.test(before.text ?? 'x');
    run().insertContent(`${needsSpace ? ' ' : ''}${char}`).run();
  };

  const formats: [keyof typeof active, IconName, string, () => void][] = [
    ['bold', 'bold', 'Bold', () => run().toggleBold().run()],
    ['italic', 'italic', 'Italic', () => run().toggleItalic().run()],
    ['code', 'code', 'Code', () => run().toggleCode().run()],
    ['bulletList', 'bullets', 'Bulleted list', () => run().toggleBulletList().run()],
    ['orderedList', 'numbers', 'Numbered list', () => run().toggleOrderedList().run()],
    ['taskList', 'checklist', 'Checklist', () => run().toggleTaskList().run()],
  ];
  const isCode = active.code || active.codeBlock;

  return (
    <div className="md-editor__bar" role="group" aria-label="Formatting" onMouseDown={keepFocus}>
      {formats.map(([key, icon, title, onClick]) => (
        <Button
          key={key}
          variant="ghost"
          size="sm"
          icon={icon}
          title={title}
          aria-label={title}
          aria-pressed={active[key]}
          onClick={onClick}
        />
      ))}
      <span className="pc-spacer" />
      <Button variant="ghost" size="sm" icon="mention" title="Mention someone (@)" disabled={isCode} onClick={() => type('@')}>
        Person
      </Button>
      <Button variant="ghost" size="sm" icon="hash" title="Refer to a task (#)" disabled={isCode} onClick={() => type('#')}>
        Task
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon="link"
        title="Link a document"
        aria-expanded={isLinking}
        disabled={isCode}
        onClick={onLink}
      >
        Document
      </Button>
    </div>
  );
}

/** The full address of a web page, or null. People often leave out the https. */
function webAddress(text: string): string | null {
  const address = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : null;
}

/** Not a <form>, because it sits inside one. Its inputs have no name, so they are never submitted. */
function LinkForm({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [address, setAddress] = useState('');
  const [title, setTitle] = useState(() => {
    const { from, to } = editor.state.selection;
    return editor.state.doc.textBetween(from, to, ' ');
  });
  const [isWrong, setIsWrong] = useState(false);

  function insert() {
    const href = webAddress(address.trim());
    if (!href) {
      setIsWrong(true);
      return;
    }
    const text = title.trim() || new URL(href).hostname;
    edit(editor)
      .insertContent([
        { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] },
        { type: 'text', text: ' ' },
      ])
      .run();
    onClose();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      insert();
    } else if (event.key === 'Escape') {
      // Escape would otherwise close the whole dialog.
      event.preventDefault();
      event.stopPropagation();
      onClose();
      editor.view.focus();
    }
  }

  return (
    <div className="md-editor__link" role="group" aria-label="Link a document" onKeyDown={onKeyDown}>
      <input
        className="pc-input"
        aria-label="Address"
        aria-invalid={isWrong}
        placeholder="docs.example.com/spec"
        inputMode="url"
        autoFocus
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          setIsWrong(false);
        }}
      />
      <input
        className="pc-input"
        aria-label="Name"
        placeholder="Name, such as Payments spec"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <Button size="sm" onClick={insert}>
        Add
      </Button>
      {isWrong && (
        <p className="form-error" role="alert">
          Enter a web address, such as https://docs.example.com/spec
        </p>
      )}
    </div>
  );
}

interface ReferenceMenuProps {
  open: Open;
  selected: number;
  onHover: (index: number) => void;
}

function ReferenceMenu({ open, selected, onHover }: ReferenceMenuProps) {
  const list = useRef<HTMLDivElement>(null);
  useAnchored(list, open);

  // Focus stays in the text, so screen readers are told what is selected through the text field.
  const id = useId();
  const { editor } = open;
  const activeId = open.items.length ? `${id}-${selected}` : null;
  useEffect(() => {
    const text = editor.view.dom;
    if (activeId) text.setAttribute('aria-activedescendant', activeId);
    text.setAttribute('aria-controls', id);
    return () => {
      text.removeAttribute('aria-activedescendant');
      text.removeAttribute('aria-controls');
    };
  }, [editor, id, activeId]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const what = open.char === '@' ? 'people' : 'tasks';
  return (
    <div
      ref={list}
      id={id}
      className="menu__list md-menu"
      popover="manual"
      role="listbox"
      aria-label={`Matching ${what}`}
      onMouseDown={keepFocus}
    >
      {open.items.map((item, index) => (
        <button
          key={item.key}
          id={`${id}-${index}`}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={index === selected}
          onPointerMove={() => index !== selected && onHover(index)}
          onClick={() => open.command(item)}
        >
          {'bot' in item ? (
            <>
              <Avatar name="Cadence" size="sm" />
              <span className="md-menu__title">Cadence</span>
              <span className="small pc-muted nw">Can’t answer yet</span>
            </>
          ) : 'person' in item ? (
            <>
              <Avatar name={item.person.name} size="sm" />
              <span className="md-menu__title">{item.person.name}</span>
            </>
          ) : (
            <>
              <span className="pc-mono small pc-muted nw">{item.task.key}</span>
              <span className="md-menu__title">{item.task.title}</span>
              <StatusBadge status={item.task.status} />
            </>
          )}
        </button>
      ))}
      {!open.items.length && <p className="md-menu__none">{open.loading ? 'Loading…' : `No matching ${what}`}</p>}
    </div>
  );
}

/** Keeps the menu next to the cursor. As a popover it is drawn above the dialog and is never cut off by it. */
function useAnchored(ref: RefObject<HTMLDivElement | null>, { clientRect, editor }: Open) {
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    if (!menu.matches(':popover-open')) menu.showPopover();
    const cursor = {
      getBoundingClientRect: () => clientRect?.() ?? editor.view.dom.getBoundingClientRect(),
      contextElement: editor.view.dom,
    };
    return autoUpdate(cursor, menu, () => {
      void computePosition(cursor, menu, {
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply: ({ availableHeight }) => {
              menu.style.maxHeight = `${Math.min(320, availableHeight)}px`;
            },
          }),
        ],
      }).then(({ x, y }) => {
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
      });
    });
  }, [ref, clientRect, editor]);
}
