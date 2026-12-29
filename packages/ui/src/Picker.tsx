import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

export interface PickerOption {
  value: string;
  label: string;
  /** Shown before the label, such as a tag's colour. */
  mark?: ReactNode;
}

export interface PickerProps {
  /** Names the button and the list for screen readers. */
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  options: PickerOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

const width = 260;
const roomNeeded = 320;

/** A button that opens a searchable list, where several options can be chosen. It stays open until the person leaves it. */
export function Picker({ label, trigger, triggerClassName, options, selected, onChange }: PickerProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  /** The browser keeps popovers above everything, also dialogs, so they are placed by hand. */
  function place() {
    const rect = button.current?.getBoundingClientRect();
    const style = popover.current?.style;
    if (!rect || !style) return;
    const below = window.innerHeight - rect.bottom;
    const opensUp = below < roomNeeded && rect.top > below;
    style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    style.top = opensUp ? 'auto' : `${rect.bottom + 4}px`;
    style.bottom = opensUp ? `${window.innerHeight - rect.top + 4}px` : 'auto';
  }

  useEffect(() => {
    if (!isOpen) return;
    const closeWhenMoved = (event: Event) => {
      if (!popover.current?.contains(event.target as Node)) popover.current?.hidePopover();
    };
    window.addEventListener('scroll', closeWhenMoved, true);
    window.addEventListener('resize', closeWhenMoved);
    return () => {
      window.removeEventListener('scroll', closeWhenMoved, true);
      window.removeEventListener('resize', closeWhenMoved);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        popoverTarget={id}
      >
        {trigger}
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        className="picker"
        style={{ width }}
        onBeforeToggle={(event) => event.newState === 'open' && place()}
        onToggle={(event) => setIsOpen(event.newState === 'open')}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          // Left to the browser, Escape may close a dialog around the list as well.
          event.preventDefault();
          event.stopPropagation();
          popover.current?.hidePopover();
          button.current?.focus();
        }}
      >
        {isOpen && <PickerList label={label} options={options} selected={selected} onChange={onChange} />}
      </div>
    </>
  );
}

function PickerList({ label, options, selected, onChange }: Pick<PickerProps, 'label' | 'options' | 'selected' | 'onChange'>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const found = searchOptions(options, search);
  const activeIndex = Math.min(active, found.length - 1);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  // With braces: newer browsers return a promise here, and React would take that for a cleanup function.
  useEffect(() => {
    list.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((other) => other !== value) : [...selected, value]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (found.length) setActive((activeIndex + step + found.length) % found.length);
    } else if (event.key === 'Enter') {
      // Otherwise it would submit the form around it.
      event.preventDefault();
      const option = found[activeIndex];
      if (option) toggle(option.value);
    }
  }

  return (
    <>
      <input
        ref={input}
        className="pc-input picker__search"
        role="combobox"
        aria-label={`Search: ${label}`}
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={found.length ? `${id}-${activeIndex}` : undefined}
        placeholder="Search"
        autoComplete="off"
        value={search}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(0);
        }}
      />
      <ul ref={list} id={`${id}-list`} className="picker__list" role="listbox" aria-label={label} aria-multiselectable="true">
        {found.map((option, index) => (
          <li
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={selected.includes(option.value)}
            className={index === activeIndex ? 'picker__option picker__option--active' : 'picker__option'}
            onPointerMove={() => setActive(index)}
            // Keeps the cursor in the search field.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => toggle(option.value)}
          >
            {option.mark}
            <span className="picker__label">{option.label}</span>
            {selected.includes(option.value) && <Icon name="check" />}
          </li>
        ))}
      </ul>
      {!found.length && <p className="picker__none small">Nothing matches</p>}
    </>
  );
}

/** What starts with the search comes before what only contains it. */
export function searchOptions<T extends { label: string }>(options: T[], search: string): T[] {
  const wanted = search.trim().toLowerCase();
  const matching = options.filter(({ label }) => label.toLowerCase().includes(wanted));
  const starts = ({ label }: T) => label.toLowerCase().startsWith(wanted);
  return [...matching.filter(starts), ...matching.filter((option) => !starts(option))];
}
