import { createBrowserRouter } from 'react-router';
import { SignInPage } from '../features/auth/SignInPage.tsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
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
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/tasks', element: <TasksPage /> },
          { path: '/tasks/:key', element: <TaskPage /> },
          { path: '/projects', element: <ProjectsPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
