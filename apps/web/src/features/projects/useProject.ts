import type { Project } from '@cadence/contracts';
import { useOutletContext } from 'react-router';

/** The project whose tab is open. Only for pages inside ProjectPage. */
export const useProject = () => useOutletContext<Project>();
