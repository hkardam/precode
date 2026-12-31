import { MergeView } from '@codemirror/merge';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { Button, EmptyState } from '@cadence/ui';
import { editorTheme } from '@cadence/ui/editor-theme';
import { useQuery } from '@tanstack/react-query';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';
import { openFile, type CompareTab } from '../files/tabs.ts';
import { call, refreshEvery } from '../lib/desktop.ts';
import { useWorkingTree } from './useWorkingTree.ts';

const setup = (label: string) => [
  basicSetup,
  EditorState.readOnly.of(true),
  EditorView.editable.of(false),
  editorTheme,
  EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
];

/** A changed file next to how it was. */
export function Comparison({ tab, isActive }: { tab: CompareTab; isActive: boolean }) {
  const { path, oldPath, isStaged } = tab;
  const { data: tree } = useWorkingTree();
  const { data, error } = useQuery({
    queryKey: ['git', 'compare', path, oldPath, isStaged],
    queryFn: () => call('git:compare', { path, isStaged, ...(oldPath && { oldPath }) }),
    enabled: isActive,
    refetchInterval: refreshEvery,
  });
  const labels = isStaged ? ['Last commit', 'Staged'] : ['Staged or last commit', 'On disk'];
  const pathInFolder = tree && path.startsWith(tree.prefix) ? path.slice(tree.prefix.length) : null;

  return (
    <>
      <div className="compare-head">
        <span className="pc-mono compare-head__path">{path}</span>
        <span className="pc-spacer" />
        {pathInFolder && data?.after && (
          <Button size="sm" onClick={() => void openFile(pathInFolder)}>
            Open file
          </Button>
        )}
      </div>
      {error ? (
        <EmptyState title="This can’t be compared">
          <p className="pc-muted">{error.message}</p>
        </EmptyState>
      ) : (
        data && (
          <>
            <div className="compare-labels">
              <span>{labels[0]}</span>
              <span>{labels[1]}</span>
            </div>
            {data.before === data.after ? (
              <EmptyState title="No differences in the text" />
            ) : (
              <Texts before={data.before} after={data.after} />
            )}
          </>
        )
      )}
    </>
  );
}

function Texts({ before, after }: { before: string; after: string }) {
  const root = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);

  useEffect(() => {
    const parent = root.current!;
    const view = new MergeView({
      parent,
      a: { doc: before, extensions: setup('Before') },
      b: { doc: after, extensions: setup('After') },
      collapseUnchanged: {},
    });
    // The view is made again whenever the file changes, which shouldn't move what is being read.
    parent.scrollTop = scrollTop.current;
    return () => {
      scrollTop.current = parent.scrollTop;
      view.destroy();
    };
  }, [before, after]);

  return <div ref={root} className="compare-texts" />;
}
