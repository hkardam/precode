import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';

export interface MenuItem {
  label: string;
  description?: string;
  icon?: IconName;
  /** Makes the item a switch. The menu then stays open, so several can be changed at once. */
  isChecked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  items: MenuItem[];
}

export function Menu({ label, trigger, triggerClassName, items }: MenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const entries = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]:enabled') ?? [])];

  useEffect(() => {
    if (!isOpen) return;
    entries()[0]?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isOpen]);

  function onKeyDown(event: KeyboardEvent) {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      setIsOpen(false);
      button.current?.focus();
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const all = entries();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const current = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(current + step + all.length) % all.length]?.focus();
    }
  }

  return (
    <div className="menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {trigger}
      </button>
      {isOpen && (
        <div className="menu__list" role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role={item.isChecked === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={item.isChecked}
              className={item.danger ? 'danger' : undefined}
              disabled={item.disabled}
              onClick={() => {
                if (item.isChecked === undefined) setIsOpen(false);
                item.onSelect();
              }}
            >
              {item.isChecked !== undefined ? (
                <Icon name="check" className={item.isChecked ? undefined : 'menu__unchecked'} />
              ) : (
                item.icon && <Icon name={item.icon} />
              )}
              <span className="menu__text">
                {item.label}
                {item.description && <span className="hint">{item.description}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
