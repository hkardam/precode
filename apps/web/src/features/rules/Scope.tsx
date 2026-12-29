import { missingRepos } from '@cadence/contracts';
import { Chip, Icon } from '@cadence/ui';

export interface ScopeProps {
  repos: readonly string[];
  paths: readonly string[];
  projectRepos: readonly string[];
}

/** The repos, then the files in them. Shows nothing for a part that is not limited. */
export function ScopeChips({ repos, paths, projectRepos }: ScopeProps) {
  const missing = missingRepos({ repos }, projectRepos);
  return (
    <>
      {repos.map((repo) => (
        <Chip key={`repo ${repo}`}>
          <Icon name={missing.includes(repo) ? 'warning' : 'branch'} width={12} height={12} />
          <span className="visually-hidden">Repo </span>
          {repo}
          {missing.includes(repo) && ' (removed)'}
        </Chip>
      ))}
      {paths.map((path, index) => (
        <Chip key={index}>
          <span className="visually-hidden">Files </span>
          {path}
        </Chip>
      ))}
    </>
  );
}
