import { nextTagColor, tagPalette, type Project, type Tag } from '@cadence/contracts';
import { Button, EmptyState, Field } from '@cadence/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { FormDialog } from '../../lib/FormDialog.tsx';
import { TagChip, tagStyle } from '../../lib/TagChip.tsx';

/** Issues can only be tagged with what is listed here. */
export function TagsCard({ project }: { project: Project }) {
  const client = useQueryClient();
  // Issues and views show their tags too.
  const refresh = () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  const [asking, setAsking] = useState<{ action: 'add' } | { action: 'edit' | 'remove'; tag: Tag } | null>(null);
  const close = () => setAsking(null);

  return (
    <section className="pc-card" aria-labelledby="tags-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="tags-title">
          Tags
        </h2>
        <span className="pc-spacer" />
        <Button size="sm" icon="plus" onClick={() => setAsking({ action: 'add' })}>
          New tag
        </Button>
      </div>
      {project.tags.length ? (
        <ul className="pc-list">
          {project.tags.map((tag) => (
            <li key={tag.name} className="pc-list__row person">
              <span className="pc-list__main">
                <TagChip tag={tag} />
              </span>
              <Button variant="ghost" size="sm" aria-label={`Edit ${tag.name}`} onClick={() => setAsking({ action: 'edit', tag })}>
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${tag.name}`}
                onClick={() => setAsking({ action: 'remove', tag })}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No tags">Add the tags people can put on this project’s issues.</EmptyState>
      )}
      {asking?.action === 'add' && (
        <TagDialog
          title="New tag"
          action="Add tag"
          initial={{ name: '', color: nextTagColor(project.tags.length) }}
          onSave={(tag) => api.addTag(project.id, tag)}
          onSettled={refresh}
          onClose={close}
        />
      )}
      {asking?.action === 'edit' && (
        <TagDialog
          title={`Edit “${asking.tag.name}”`}
          action="Save"
          hint="Issues and views with this tag get the new name too."
          initial={asking.tag}
          onSave={({ name, color }) => api.updateTag(project.id, { name: asking.tag.name, newName: name, color })}
          onSettled={refresh}
          onClose={close}
        />
      )}
      {asking?.action === 'remove' && (
        <FormDialog
          title={`Remove “${asking.tag.name}”?`}
          action="Remove tag"
          isDangerous
          onSubmit={() => api.removeTag(project.id, { name: asking.tag.name })}
          onSettled={refresh}
          onClose={close}
        >
          <p>It is also taken off every issue and view that has it. The issues themselves stay.</p>
        </FormDialog>
      )}
    </section>
  );
}

interface TagDialogProps {
  title: string;
  action: string;
  hint?: string;
  initial: Tag;
  onSave: (tag: Tag) => Promise<void>;
  onSettled: () => unknown;
  onClose: () => void;
}

function TagDialog({ initial, hint, onSave, ...dialog }: TagDialogProps) {
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  return (
    <FormDialog {...dialog} onSubmit={() => onSave({ name: name.trim(), color })}>
      <Field label="Name" hint={hint}>
        <input
          className="pc-input"
          name="name"
          required
          maxLength={40}
          pattern=".*\S.*"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <fieldset className="field checks-field">
        <legend>Colour</legend>
        <div className="swatches">
          {tagPalette.map((option) => (
            <input
              key={option.color}
              type="radio"
              name="color"
              aria-label={option.name}
              title={option.name}
              style={tagStyle(option.color)}
              checked={color === option.color}
              onChange={() => setColor(option.color)}
            />
          ))}
          <label className="swatches__custom small">
            Custom
            <input type="color" value={color} onChange={(event) => setColor(event.target.value)} />
          </label>
        </div>
      </fieldset>
      <div>
        <TagChip tag={{ name: name.trim() || 'Preview', color }} />
      </div>
    </FormDialog>
  );
}
