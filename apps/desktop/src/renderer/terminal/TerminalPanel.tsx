import { Button } from '@cadence/ui';
import { useEffect, useRef } from 'react';
import { arrange } from '../lib/layout.ts';
import { useStore } from '../lib/store.ts';
import { activateTerminal, closeTerminal, openTerminal, terminals, type OpenTerminal } from './terminals.ts';

export function TerminalPanel({ height }: { height: number }) {
  const { list, active } = useStore(terminals);

  useEffect(() => {
    if (terminals.get().list.length === 0) void openTerminal();
  }, []);

  return (
    <section className="terminal-panel" aria-label="Terminal" style={{ height }}>
      <div className="terminal-panel__head">
        <div className="terminal-tabs" role="tablist" aria-label="Terminals">
          {list.map(({ id }, index) => (
            <div key={id} className={id === active ? 'terminal-tab terminal-tab--active' : 'terminal-tab'}>
              <button type="button" role="tab" aria-selected={id === active} onClick={() => activateTerminal(id)}>
                Terminal {index + 1}
              </button>
              <Button
                variant="ghost"
                size="sm"
                icon="close"
                aria-label={`End terminal ${index + 1}`}
                title="End"
                onClick={() => closeTerminal(id)}
              />
            </div>
          ))}
        </div>
        <Button variant="ghost" size="sm" icon="plus" aria-label="New terminal" title="New terminal" onClick={() => void openTerminal()} />
        <span className="pc-spacer" />
        <Button
          variant="ghost"
          size="sm"
          icon="down"
          aria-label="Hide the terminal"
          title="Hide. Programs keep running"
          onClick={() => arrange({ isTerminalOpen: false })}
        />
      </div>
      {list.map((terminal) => (
        <Screen key={terminal.id} terminal={terminal} isActive={terminal.id === active} />
      ))}
    </section>
  );
}

function Screen({ terminal: { screen, fit }, isActive }: { terminal: OpenTerminal; isActive: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = root.current!;
    // The screen outlives this panel, so hiding the panel keeps what was printed.
    if (screen.element) parent.append(screen.element);
    else screen.open(parent);
    const observer = new ResizeObserver(() => {
      if (parent.clientWidth > 0 && parent.clientHeight > 0) fit.fit();
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, [screen, fit]);

  useEffect(() => {
    if (isActive) screen.focus();
  }, [screen, isActive]);

  return <div ref={root} className="terminal-screen" hidden={!isActive} />;
}
