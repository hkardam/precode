import { createBrowserRouter } from 'react-router';
import { SignInPage } from '../features/auth/SignInPage.tsx';
import { SignUpPage } from '../features/auth/SignUpPage.tsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
import { JoinPage } from '../features/projects/JoinPage.tsx';
import { ProjectPage } from '../features/projects/ProjectPage.tsx';
import { ProjectsPage } from '../features/projects/ProjectsPage.tsx';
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
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/tasks', element: <TasksPage /> },
          { path: '/tasks/:key', element: <TaskPage /> },
          { path: '/projects', element: <ProjectsPage /> },
          { path: '/projects/:id', element: <ProjectPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
