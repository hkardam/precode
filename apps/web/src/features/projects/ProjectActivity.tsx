import { describeActivity, type ActivityPage } from '@cadence/contracts';
import { Button, EmptyState, Icon } from '@cadence/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { queries } from '../../lib/api.ts';
import { clockTime, dayLabel, isoDay } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { activityLooks } from '../tasks/Timeline.tsx';
import { useProject } from './useProject.ts';

type Entry = ActivityPage['entries'][number];

export function ProjectActivity() {
  const project = useProject();
  const [actorId, setActorId] = useState('');
  const members = useQuery(queries.members(project.id));
  const activity = useInfiniteQuery(queries.projectActivity(project.id, actorId || undefined));
  return (
    <>
      <title>{`Activity · ${project.name} · Cadence`}</title>
      <div className="toolbar">
        <select
          className="pc-select pc-select--md"
          aria-label="Person"
          value={actorId}
          onChange={(event) => setActorId(event.target.value)}
        >
          <option value="">Everyone</option>
          {members.data?.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </div>
      <Loaded query={activity}>
        {({ pages }) => {
          const entries = pages.flatMap((page) => page.entries);
          return (
            <section className="pc-card activity" aria-label="Activity">
              {entries.length ? (
                [...Map.groupBy(entries, (entry) => isoDay(new Date(entry.createdAt)))].map(([day, ofDay]) => (
                  <div key={day}>
                    <h2 className="day-head">{dayLabel(day)}</h2>
                    <ul className="pc-list">
                      {ofDay.map((entry) => (
                        <ActivityRow key={entry.id} entry={entry} />
                      ))}
                    </ul>
                  </div>
                ))
              ) : (
                <EmptyState title="No activity yet">
                  {actorId ? 'This person has not changed any issue here.' : 'Changes to issues appear here.'}
                </EmptyState>
              )}
              {activity.hasNextPage && (
                <div className="pc-card__foot">
                  <Button disabled={activity.isFetchingNextPage} onClick={() => void activity.fetchNextPage()}>
                    {activity.isFetchingNextPage ? 'Loading…' : 'Show older'}
                  </Button>
                </div>
              )}
            </section>
          );
        }}
      </Loaded>
    </>
  );
}

function ActivityRow({ entry }: { entry: Entry }) {
  const [icon, tone] = activityLooks[entry.kind];
  return (
    <li className="pc-list__row">
      <span className={tone === 'neutral' ? 'tl-ico' : `tl-ico tl-ico--${tone}`}>
        <Icon name={icon} />
      </span>
      <div className="pc-list__main">
        <div>
          <b>{entry.actor.name}</b> {describeActivity(entry)}
        </div>
        <div className="pc-list__meta">
          <span className="pc-mono">{entry.taskKey}</span>
          <Link className="cover-link activity__title" to={`/tasks/${entry.taskKey}`}>
            {entry.taskTitle}
          </Link>
        </div>
      </div>
      <time className="small pc-muted nw" dateTime={entry.createdAt}>
        {clockTime(entry.createdAt)}
      </time>
    </li>
  );
}
