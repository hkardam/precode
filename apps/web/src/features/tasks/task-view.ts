import { useState } from 'react';

/** How someone likes to see tasks. Kept in the browser, like the theme. */
export interface TaskViewOptions {
  /** The status and its buttons stay at the top. Otherwise they come after the activity. */
  isPinned: boolean;
  /** Questions, suggestions and change requests next to the solution. */
  isSplit: boolean;
  /** Only matters in the split view. Without it, the solution is the only place that shows notes. */
  repeatsNotes: boolean;
  /** Comments are always shown. This is about the events between them. */
  hasLog: boolean;
}

const defaults: TaskViewOptions = { isPinned: true, isSplit: false, repeatsNotes: false, hasLog: true };
const storageKey = 'cadence-task-view';

/** Reads what was stored, and falls back to the default for anything missing or unusable. */
export function parseTaskView(stored: string | null): TaskViewOptions {
  let given: unknown = null;
  try {
    given = JSON.parse(stored ?? 'null');
  } catch {
    // Not ours, or damaged.
  }
  const options = { ...defaults };
  if (typeof given !== 'object' || given === null) return options;
  for (const name of Object.keys(defaults) as (keyof TaskViewOptions)[]) {
    const value = (given as Record<string, unknown>)[name];
    if (typeof value === 'boolean') options[name] = value;
  }
  return options;
}

export function useTaskView() {
  const [view, setView] = useState(() => parseTaskView(localStorage.getItem(storageKey)));
  const toggle = (name: keyof TaskViewOptions) => {
    const next = { ...view, [name]: !view[name] };
    localStorage.setItem(storageKey, JSON.stringify(next));
    setView(next);
  };
  return { view, toggle };
}
