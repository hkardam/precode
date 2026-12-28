import './asset-path.ts';
import '@excalidraw/excalidraw/index.css';
import type { Board, BoardPerson } from '@cadence/contracts';
import { Excalidraw, MainMenu } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { joinBoard, type BoardStatus, type LiveBoard } from './live.ts';

export interface CanvasHandle {
  exportImage: () => void;
}

interface CanvasProps {
  ref: Ref<CanvasHandle>;
  board: Board;
  canDraw: boolean;
  onStatus: (status: BoardStatus) => void;
  onPeople: (people: BoardPerson[]) => void;
  onAccess: (canDraw: boolean) => void;
  onGone: () => void;
}

const themeStore = {
  get: () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),
  subscribe(listener: () => void) {
    const observer = new MutationObserver(listener);
    observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  },
} as const;

export default function Canvas({ ref, board, canDraw, ...events }: CanvasProps) {
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI | null>(null);
  const live = useRef<LiveBoard | null>(null);
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.get);
  const onStatus = useEffectEvent(events.onStatus);
  const onPeople = useEffectEvent(events.onPeople);
  const onAccess = useEffectEvent(events.onAccess);
  const onGone = useEffectEvent(events.onGone);

  useEffect(() => {
    if (!excalidraw) return;
    const joined = joinBoard(board.id, excalidraw, { onStatus, onPeople, onAccess, onGone });
    live.current = joined;
    return () => {
      live.current = null;
      joined.leave();
    };
  }, [excalidraw, board.id]);

  // Excalidraw's export dialog loses the focus after a download, and then no longer hears Escape.
  useEffect(() => {
    if (!excalidraw) return;
    const closeExport = (event: KeyboardEvent) => {
      const isOutside = document.activeElement === document.body;
      if (event.key === 'Escape' && isOutside && excalidraw.getAppState().openDialog?.name === 'imageExport') {
        excalidraw.updateScene({ appState: { openDialog: null } });
      }
    };
    document.addEventListener('keydown', closeExport);
    return () => document.removeEventListener('keydown', closeExport);
  }, [excalidraw]);

  useImperativeHandle(
    ref,
    () => ({ exportImage: () => excalidraw?.updateScene({ appState: { openDialog: { name: 'imageExport' } } }) }),
    [excalidraw],
  );

  return (
    <Excalidraw
      excalidrawAPI={setExcalidraw}
      name={board.name}
      theme={theme}
      viewModeEnabled={!canDraw}
      isCollaborating
      autoFocus
      handleKeyboardGlobally
      aiEnabled={false}
      // Opening or saving a file would replace what everyone else is drawing.
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
      onChange={() => live.current?.changed()}
      onPointerUpdate={(update) => live.current?.pointed(update)}
    >
      <MainMenu>
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.SearchMenu />
        <MainMenu.DefaultItems.Help />
        {canDraw && <MainMenu.DefaultItems.ClearCanvas />}
      </MainMenu>
    </Excalidraw>
  );
}
