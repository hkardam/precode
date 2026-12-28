import { Icon, Menu } from '@cadence/ui';
import type { useTaskView } from './task-view.ts';

export function ViewMenu({ view, toggle }: ReturnType<typeof useTaskView>) {
  return (
    <div className="view-menu">
      <Menu
        label="View"
        triggerClassName="pc-btn pc-btn--sm"
        trigger={
          <>
            <Icon name="view" />
            View
          </>
        }
        items={[
          {
            label: 'Pin status to the top',
            description: 'Otherwise it comes after the activity.',
            isChecked: view.isPinned,
            onSelect: () => toggle('isPinned'),
          },
          {
            label: 'Split view',
            description: 'Questions and change requests next to the solution.',
            isChecked: view.isSplit,
            onSelect: () => toggle('isSplit'),
          },
          {
            label: 'Notes inside the solution',
            description: view.isSplit ? 'Show them in both places.' : 'Always shown without the split view.',
            isChecked: !view.isSplit || view.repeatsNotes,
            disabled: !view.isSplit,
            onSelect: () => toggle('repeatsNotes'),
          },
          {
            label: 'Change log',
            description: 'Events between the comments.',
            isChecked: view.hasLog,
            onSelect: () => toggle('hasLog'),
          },
        ]}
      />
    </div>
  );
}
