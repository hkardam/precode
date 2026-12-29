import type { Project, SavedView, ViewConfig } from '@cadence/contracts';
import { Button, Field, Icon, Menu } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, messageOf, queries } from '../../lib/api.ts';
import { FormDialog } from '../../lib/FormDialog.tsx';
import { showToast } from '../../lib/toast.ts';
import { defaultConfig, isSameConfig } from './view-config.ts';

interface SavedViewsProps {
  project: Project;
  config: ViewConfig;
  openId: string | null;
  onOpen: (view: SavedView | null) => void;
}

/** The project's views: everyone's shared ones, and those only this person sees. */
export function SavedViews({ project, config, openId, onOpen }: SavedViewsProps) {
  const client = useQueryClient();
  const views = useQuery(queries.views(project.id));
  const refresh = () => client.invalidateQueries({ queryKey: queries.views(project.id).queryKey });
  const [asking, setAsking] = useState<'create' | 'edit' | 'delete' | null>(null);
  const close = () => setAsking(null);

  const open = views.data?.find(({ id }) => id === openId);
  const isChanged = !isSameConfig(config, open?.config ?? defaultConfig);
  const save = useMutation({
    mutationFn: (view: SavedView) => api.updateView(project.id, view.id, { config }),
    onSuccess: (view) => showToast(`Saved “${view.name}”.`),
    onError: (error) => showToast(messageOf(error), 'error'),
    onSettled: refresh,
  });

  return (
    <div className="views" role="group" aria-label="Views">
      <Button variant="ghost" size="sm" className="views__tab" aria-pressed={!open} onClick={() => onOpen(null)}>
        All issues
      </Button>
      {views.data?.map((view) => (
        <Button
          key={view.id}
          variant="ghost"
          size="sm"
          className="views__tab"
          icon={view.isShared ? 'people' : 'view'}
          title={view.isShared ? `Shared by ${view.owner.name}` : 'Only you see this view'}
          aria-pressed={view === open}
          onClick={() => onOpen(view)}
        >
          {view.name}
        </Button>
      ))}
      {open?.can.edit && (
        <Menu
          label={`Options for ${open.name}`}
          triggerClassName="pc-btn pc-btn--ghost pc-btn--sm icon-btn"
          trigger={<Icon name="more" />}
          items={[
            { label: 'Rename or share', icon: 'edit', onSelect: () => setAsking('edit') },
            { label: 'Delete view', icon: 'trash', danger: true, onSelect: () => setAsking('delete') },
          ]}
        />
      )}
      {views.isError && <span className="form-error small">Couldn’t load the saved views.</span>}
      <span className="pc-spacer" />
      {isChanged && open?.can.edit && (
        <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(open)}>
          Save changes
        </Button>
      )}
      {isChanged && (
        <Button size="sm" icon="plus" onClick={() => setAsking('create')}>
          Save as view
        </Button>
      )}

      {asking === 'create' && (
        <ViewDialog
          title="Save as view"
          action="Save view"
          canShare={project.can.createTasks}
          onSave={async (input) => {
            const view = await api.createView(project.id, { ...input, config });
            await refresh();
            onOpen(view);
          }}
          onClose={close}
        />
      )}
      {asking === 'edit' && open && (
        <ViewDialog
          title={`Edit “${open.name}”`}
          action="Save"
          initial={open}
          canShare={project.can.createTasks}
          onSave={async (input) => {
            await api.updateView(project.id, open.id, input);
            await refresh();
          }}
          onClose={close}
        />
      )}
      {asking === 'delete' && open && (
        <FormDialog
          title={`Delete “${open.name}”?`}
          action="Delete view"
          isDangerous
          onSubmit={async () => {
            await api.deleteView(project.id, open.id);
            await refresh();
            onOpen(null);
          }}
          onClose={close}
        >
          <p>{open.isShared ? 'It disappears for everyone in the project.' : 'Only you had it.'} The issues stay.</p>
        </FormDialog>
      )}
    </div>
  );
}

interface ViewDialogProps {
  title: string;
  action: string;
  initial?: SavedView;
  canShare: boolean;
  onSave: (input: { name: string; isShared: boolean }) => Promise<void>;
  onClose: () => void;
}

function ViewDialog({ title, action, initial, canShare, onSave, onClose }: ViewDialogProps) {
  return (
    <FormDialog
      title={title}
      action={action}
      onSubmit={(form) => onSave({ name: String(form.get('name')), isShared: form.get('visibility') === 'team' })}
      onClose={onClose}
    >
      <Field label="Name">
        <input
          className="pc-input"
          name="name"
          required
          maxLength={60}
          pattern=".*\S.*"
          placeholder="Overdue bugs"
          defaultValue={initial?.name}
          autoFocus
        />
      </Field>
      <Field label="Who sees it" hint={canShare ? undefined : 'Guests can only save views for themselves.'}>
        <select className="pc-select pc-select--md" name="visibility" defaultValue={initial?.isShared ? 'team' : 'me'}>
          <option value="me">Only me</option>
          {canShare && <option value="team">Everyone in the project</option>}
        </select>
      </Field>
    </FormDialog>
  );
}
