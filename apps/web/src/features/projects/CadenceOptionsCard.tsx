import type { Project } from '@cadence/contracts';
import { Switch } from '@cadence/ui';
import { messageOf } from '../../lib/api.ts';
import { useProjectUpdate } from './useProjectUpdate.ts';

const options = [
  {
    name: 'isCadenceOn',
    label: 'Enable Cadence',
    hint: 'The main switch for Cadence in this project. While it is on, each issue has a rhythm that decides when work may start. While it is off, every solution needs approval first.',
  },
  {
    name: 'checksPlanChanges',
    label: 'Run a diff check after each plan change',
    hint: 'Compares the code with the plan every time the plan changes. Needs Cadence to be on. Only saved for now: no check runs yet.',
  },
] as const;

/** Everyone in the project sees the switches, and maintainers can change them. */
export function CadenceOptionsCard({ project }: { project: Project }) {
  const update = useProjectUpdate(project);
  // Shows the choice right away, while it is being saved.
  const current = { ...project, ...(update.isPending && update.variables) };
  return (
    <section className="pc-card" aria-labelledby="options-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="options-title">
          Cadence
        </h2>
      </div>
      <div className="pc-card__body stack-sm">
        {options.map(({ name, label, hint }) => (
          <Switch
            key={name}
            label={label}
            hint={hint}
            checked={current[name]}
            disabled={!project.can.manage || (name !== 'isCadenceOn' && !current.isCadenceOn)}
            onChange={(isOn) => {
              if (!update.isPending) update.mutate({ [name]: isOn });
            }}
          />
        ))}
        {update.isError && (
          <p className="form-error" role="alert">
            {messageOf(update.error)}
          </p>
        )}
      </div>
    </section>
  );
}
