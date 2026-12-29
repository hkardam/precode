import { createBrowserRouter } from 'react-router';
import { AssistantPage } from '../features/assistant/AssistantPage.tsx';
import { SignInPage } from '../features/auth/SignInPage.tsx';
import { SignUpPage } from '../features/auth/SignUpPage.tsx';
import { BoardPage } from '../features/boards/BoardPage.tsx';
import { BoardsPage, ProjectBoards } from '../features/boards/BoardsPage.tsx';
import { JoinBoardPage } from '../features/boards/JoinBoardPage.tsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
import { DocumentPage } from '../features/documents/DocumentPage.tsx';
import { DocumentsPage } from '../features/documents/DocumentsPage.tsx';
import { JoinPage } from '../features/projects/JoinPage.tsx';
import { ProjectActivity } from '../features/projects/ProjectActivity.tsx';
import { ProjectCadence } from '../features/projects/ProjectCadence.tsx';
import { ProjectIntegrations } from '../features/projects/ProjectIntegrations.tsx';
import { ProjectIssues } from '../features/projects/ProjectIssues.tsx';
import { ProjectOverview } from '../features/projects/ProjectOverview.tsx';
import { ProjectPage } from '../features/projects/ProjectPage.tsx';
import { ProjectSettings } from '../features/projects/ProjectSettings.tsx';
import { ProjectsPage } from '../features/projects/ProjectsPage.tsx';
import { RulePage } from '../features/rules/RulePage.tsx';
import { RulesPage } from '../features/rules/RulesPage.tsx';
import { TaskPage } from '../features/tasks/TaskPage.tsx';
import { TasksPage } from '../features/tasks/TasksPage.tsx';
import { AppShell } from './AppShell.tsx';
import { ErrorPage, NotFoundPage } from './ErrorPage.tsx';

export const router = createBrowserRouter([
  {
    errorElement: <ErrorPage />,
    children: [
      { path: '/sign-in', element: <SignInPage /> },
      { path: '/sign-up', element: <SignUpPage /> },
      { path: '/join/:secret', element: <JoinPage /> },
      { path: '/boards/join/:secret', element: <JoinBoardPage /> },
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/tasks', element: <TasksPage /> },
          { path: '/tasks/:key', element: <TaskPage /> },
          { path: '/boards', element: <BoardsPage /> },
          { path: '/boards/:id', element: <BoardPage /> },
          { path: '/assistant/:id?', element: <AssistantPage /> },
          { path: '/projects', element: <ProjectsPage /> },
          {
            path: '/projects/:id',
            element: <ProjectPage />,
            children: [
              { index: true, element: <ProjectOverview /> },
              { path: 'issues', element: <ProjectIssues /> },
              { path: 'boards', element: <ProjectBoards /> },
              { path: 'activity', element: <ProjectActivity /> },
              { path: 'cadence', element: <ProjectCadence /> },
              { path: 'cadence/documents', element: <DocumentsPage /> },
              { path: 'cadence/documents/:documentId', element: <DocumentPage /> },
              { path: 'cadence/rules', element: <RulesPage /> },
              { path: 'cadence/rules/:ruleId', element: <RulePage /> },
              { path: 'integrations', element: <ProjectIntegrations /> },
              { path: 'settings', element: <ProjectSettings /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
