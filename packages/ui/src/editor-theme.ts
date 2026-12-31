import { EditorView } from '@codemirror/view';

// Cadence's own colours, so the editor follows the light and dark theme by itself.
export const editorTheme = EditorView.theme({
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
