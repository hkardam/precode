import { indentWithTab } from '@codemirror/commands';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { xml } from '@codemirror/lang-xml';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { DocumentType } from '@cadence/contracts';
import { tags } from '@lezer/highlight';
import { basicSetup } from 'codemirror';

// The app's own colours, so the editor follows the light and dark theme by itself.
const theme = EditorView.theme({
  '&': { color: 'var(--ink)', backgroundColor: 'var(--surface-000)', fontSize: '13px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', fontVariantLigatures: 'none', lineHeight: '20px' },
  '.cm-content': { caretColor: 'var(--ink)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ink)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--surface-300)',
  },
  '.cm-gutters': { backgroundColor: 'var(--surface-100)', color: 'var(--ink-muted)', borderColor: 'var(--border)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--surface-200) 45%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--surface-200)' },
  '.cm-panels, .cm-tooltip': { backgroundColor: 'var(--surface-100)', color: 'var(--ink)', borderColor: 'var(--border)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--brand)', color: 'var(--on-brand)' },
  '.cm-textfield, .cm-button': {
    background: 'var(--surface-000)',
    color: 'var(--ink)',
    borderColor: 'var(--border-strong)',
  },
  '.cm-collapsedLines': { background: 'var(--surface-200)', color: 'var(--ink-muted)' },
});

const colours = HighlightStyle.define([
  { tag: [tags.keyword, tags.tagName, tags.heading], color: 'var(--brand)' },
  { tag: [tags.string, tags.attributeValue, tags.monospace], color: 'var(--approved)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.color], color: 'var(--pending)' },
  { tag: [tags.propertyName, tags.attributeName, tags.typeName, tags.className, tags.link, tags.url], color: 'var(--review)' },
  { tag: [tags.comment, tags.meta, tags.processingInstruction], color: 'var(--ink-muted)' },
  { tag: [tags.heading, tags.strong], fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.invalid, color: 'var(--rejected)' },
]);

/** The browser reads the XML. Each one words its message differently, but all of them name the line. */
function xmlProblems({ state }: EditorView): Diagnostic[] {
  const text = state.doc.toString();
  if (!text.trim()) return [];
  const problem = new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror');
  if (!problem) return [];
  const message = problem.querySelector('div')?.textContent ?? problem.textContent ?? '';
  const place = /line(?: number)? (\d+)(?: at column |, column )(\d+)/i.exec(message);
  const line = state.doc.line(Math.min(Math.max(Number(place?.[1] ?? 1), 1), state.doc.lines));
  return [{ from: line.from, to: line.to, severity: 'error', message: message.split('\n')[0]!.trim() || 'Not valid XML' }];
}

const parseJson = jsonParseLinter();

const languages: Record<DocumentType, () => Extension> = {
  txt: () => [],
  md: () => markdown(),
  json: () => [json(), linter((view) => (view.state.doc.toString().trim() ? parseJson(view) : [])), lintGutter()],
  xml: () => [xml(), linter(xmlProblems), lintGutter()],
  html: () => html(),
  css: () => css(),
  js: () => javascript(),
};

export interface SetupOptions {
  type: DocumentType;
  /** Read by screen readers. */
  label: string;
  isReadOnly: boolean;
  text: string;
}

export function setup({ type, label, isReadOnly, text }: SetupOptions): Extension {
  return [
    basicSetup,
    // Escape and then Tab still leaves the editor.
    isReadOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : keymap.of([indentWithTab]),
    languages[type](),
    theme,
    syntaxHighlighting(colours),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ 'aria-label': label, ...(isReadOnly && { tabindex: '0' }) }),
    // Keeps the line ends of files from Windows. Files that mix both get the usual ones once they are edited.
    /\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? EditorState.lineSeparator.of('\r\n') : [],
  ];
}
