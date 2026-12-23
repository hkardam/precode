import { describeActivity, type Activity, type Dashboard, type TaskSummary } from '@cadence/contracts';
import { Avatar, Button, EmptyState } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { queries } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { useMe } from '../auth/useMe.ts';
import { FirstProject } from '../projects/FirstProject.tsx';
import { NewTaskDialog } from '../tasks/NewTaskDialog.tsx';
import { byUrgency } from '../tasks/order.ts';
import { TaskRow } from '../tasks/TaskRow.tsx';

export function DashboardPage() {
  const me = useMe();
  const dashboard = useQuery(queries.dashboard());
  const projects = useQuery(queries.projects());
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <title>Dashboard · Cadence</title>
      <div className="pc-pagehead">
        <h1>Dashboard</h1>
        <span className="pc-spacer" />
        {projects.data?.some((project) => project.can.createTasks) && (
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New task
          </Button>
        )}
        <p className="sub">
          Good to see you, {me.name.split(' ')[0]}.{' '}
          {projects.data?.length === 0 ? 'Start here.' : 'This is everything waiting on you.'}
        </p>
      </div>
      <Loaded query={projects}>
        {(list) =>
          list.length ? (
            <Loaded query={dashboard}>{(data) => <DashboardContent data={data} />}</Loaded>
          ) : (
            <FirstProject />
          )
        }
      </Loaded>
      {isCreating && <NewTaskDialog onClose={() => setIsCreating(false)} />}
    </>
  );
}

function DashboardContent({ data }: { data: Dashboard }) {
  return (
    <>
      <div className="pc-stats">
        <Stat label="To write" value={data.toWrite.length} note="solutions you owe" />
        <Stat label="To review" value={data.toReview.length} note="people waiting on you" />
        <Stat label="Ready for agents" value={data.ready.length} note="approved, not started" />
        <Stat label="Your open tasks" value={data.mine.length} note="assigned to you" />
      </div>
      <div className="cols">
        <Queue data={data} />
        <div className="stack">
          <ReadyCard tasks={data.ready} />
          <ActivityCard activity={data.activity} />
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="pc-stat">
      <div className="pc-stat__label">{label}</div>
      <div className="pc-stat__value">{value}</div>
      <div className="pc-stat__note">{note}</div>
    </div>
  );
}

function Queue({ data }: { data: Dashboard }) {
  const tabs = [
    { id: 'write', label: 'To write', tasks: data.toWrite, empty: 'You have no solutions to write.' },
    { id: 'review', label: 'To review', tasks: data.toReview, empty: 'Nobody is waiting for your review.' },
    { id: 'mine', label: 'All my tasks', tasks: data.mine, empty: 'No open tasks are assigned to you.' },
  ];
  const [chosen, setChosen] = useState<string | null>(null);
  // Opens on whatever needs attention first.
  const active = tabs.find((tab) => tab.id === chosen) ?? tabs.find((tab) => tab.tasks.length) ?? tabs[0]!;
  return (
    <section className="pc-card" aria-labelledby="queue-title">
      <div className="pc-card__head queue__head">
        <h2 className="pc-card__title" id="queue-title">
          My queue
        </h2>
      </div>
      <div className="pc-tabs queue__tabs" role="tablist" aria-label="My queue">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab === active}
            aria-controls="queue-panel"
            className="pc-tab"
            onClick={() => setChosen(tab.id)}
          >
            {tab.label}
            {tab.tasks.length > 0 && <span className="pc-count">{tab.tasks.length}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="queue-panel" aria-labelledby={`tab-${active.id}`}>
        {active.tasks.length ? (
          <ul className="pc-list">
            {active.tasks.toSorted(byUrgency).map((task) => (
              <TaskRow key={task.key} task={task} />
            ))}
          </ul>
        ) : (
          <EmptyState title="All clear">{active.empty}</EmptyState>
        )}
      </div>
      <div className="pc-card__foot">
        <Link to="/tasks">View all tasks</Link>
      </div>
    </section>
  );
}

function ReadyCard({ tasks }: { tasks: TaskSummary[] }) {
  return (
    <section className="pc-card">
      <div className="pc-card__head">
        <span className="dot" />
        <h2 className="pc-card__title">Ready for agents</h2>
      </div>
      {tasks.length ? (
        <ul className="pc-list">
          {tasks.map((task) => (
            <li key={task.key} className="pc-list__row">
              <div className="pc-list__main">
                <Link className="pc-list__title cover-link" to={`/tasks/${task.key}`}>
                  {task.title}
                </Link>
                <div className="pc-list__meta">
                  <span className="pc-mono">{task.key}</span>
                  {task.approvedBy && task.approvedAt && (
                    <span>
                      approved by {task.approvedBy.name.split(' ')[0]} {timeAgo(task.approvedAt)}
                    </span>
                  )}
                </div>
              </div>
              <Avatar name={task.assignee.name} size="sm" />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing waiting">Approved solutions appear here until someone starts them.</EmptyState>
      )}
    </section>
  );
}

function ActivityCard({ activity }: { activity: Activity[] }) {
  return (
    <section className="pc-card">
      <div className="pc-card__head">
        <h2 className="pc-card__title">Activity</h2>
      </div>
      {activity.length ? (
        <ul className="timeline">
          {activity.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.createdAt}>{timeAgo(entry.createdAt)}</time>
              <span>
                <Link to={`/tasks/${entry.taskKey}`} className="pc-mono small">
                  {entry.taskKey}
                </Link>{' '}
                {entry.actor.name} {describeActivity(entry)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No activity yet">Changes to tasks appear here.</EmptyState>
      )}
    </section>
  );
}
