import type { Project, Tag } from '@cadence/contracts';
import { Icon, Picker } from '@cadence/ui';
import { Link } from 'react-router';
import { TagChip, TagDot } from '../../lib/TagChip.tsx';

interface TagPickerProps {
  project: Project;
  value: Tag[];
  onChange: (tags: Tag[]) => void;
}

/** People choose from the project's tags and can't make up new ones. */
export function TagPicker({ project, value, onChange }: TagPickerProps) {
  // A tag that is already on the task stays a choice, even if the project no longer has it.
  const all = [...project.tags, ...value.filter((tag) => !project.tags.some(({ name }) => name === tag.name))];
  if (!all.length) {
    return (
      <span className="hint">
        {project.name} has no tags yet.{' '}
        {project.can.manage ? (
          <Link to={`/projects/${project.id}/settings`}>Add them in its settings</Link>
        ) : (
          'A maintainer can add them.'
        )}
      </span>
    );
  }
  return (
    <div className="tag-picker">
      {value.map((tag) => (
        <TagChip key={tag.name} tag={tag} onRemove={() => onChange(value.filter((other) => other !== tag))} />
      ))}
      <Picker
        label="Add tags"
        triggerClassName="pc-btn pc-btn--sm"
        trigger={
          <>
            <Icon name="tag" />
            Add tags
          </>
        }
        options={all.map(({ name, color }) => ({ value: name, label: name, mark: <TagDot color={color} /> }))}
        selected={value.map(({ name }) => name)}
        onChange={(names) => onChange(names.flatMap((name) => all.find((tag) => tag.name === name) ?? []))}
      />
    </div>
  );
}
