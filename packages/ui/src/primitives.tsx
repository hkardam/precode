import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'danger';
  size?: 'sm';
  icon?: IconName;
}

export function Button({ variant, size, icon, className, children, type = 'button', ...props }: ButtonProps) {
  const isIconOnly = icon !== undefined && !children;
  return (
    <button
      type={type}
      className={join(
        'pc-btn',
        variant && `pc-btn--${variant}`,
        size && `pc-btn--${size}`,
        isIconOnly && 'icon-btn',
        className,
      )}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export type Tone = 'neutral' | 'pending' | 'review' | 'approved' | 'rejected';

export function Badge({ tone = 'neutral', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={join('pc-badge', tone !== 'neutral' && `pc-badge--${tone}`, className)}>{children}</span>;
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words;
  return letters.map((word) => Array.from(word ?? '')[0] ?? '').join('').toUpperCase();
}

export function Avatar({ name, title = name, size }: { name: string; title?: string; size?: 'sm' }) {
  return (
    <span className={join('pc-avatar', size && `pc-avatar--${size}`)} title={title} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}

export const Chip = ({ children }: { children: ReactNode }) => <span className="pc-chip">{children}</span>;

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export interface SwitchProps {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, hint, checked, disabled, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="switch">
      <label className="switch__text" htmlFor={id}>
        <span className="body-strong">{label}</span>
        {hint && (
          <span className="small pc-muted" id={`${id}-hint`}>
            {hint}
          </span>
        )}
      </label>
      <input
        id={id}
        className="switch__input"
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={hint && `${id}-hint`}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="heading">{title}</div>
      {children}
    </div>
  );
}

export interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
