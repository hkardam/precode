import type { PointerEvent } from 'react';

export interface DividerProps {
  label: string;
  direction: 'horizontal' | 'vertical';
  value: number;
  min: number;
  max: () => number;
  /** 1 when dragging right or down makes the panel larger, otherwise -1. */
  sign: 1 | -1;
  onChange: (value: number) => void;
}

/** The line between two panels. It can be dragged, or moved with the arrow keys. */
export function Divider({ label, direction, value, min, max, sign, onChange }: DividerProps) {
  const isVertical = direction === 'vertical';
  const change = (next: number) => onChange(Math.round(Math.max(min, Math.min(max(), next))));

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const line = event.currentTarget;
    const start = isVertical ? event.clientX : event.clientY;
    line.setPointerCapture(event.pointerId);
    line.onpointermove = (move) => change(value + sign * ((isVertical ? move.clientX : move.clientY) - start));
    line.onlostpointercapture = () => {
      line.onpointermove = null;
    };
  }

  return (
    <div
      className={`divider divider--${direction}`}
      role="separator"
      aria-label={label}
      aria-orientation={direction}
      aria-valuenow={value}
      aria-valuemin={min}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        change(value + sign * step * 16);
      }}
    />
  );
}
