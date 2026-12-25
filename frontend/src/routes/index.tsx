import { createBrowserRouter, RouterProvider, redirect } from 'react-router-dom'
import { Showcase } from '../pages/Showcase'
import { AppShell } from '../components/layout/AppShell'
import { NotificationsPage } from '../components/layout/NotificationPanel'
import {
  AccessDeniedPage,
  Dashboard,
  ModulePlaceholder,
  NotFoundPage,
  SettingsPage,
} from '../pages/WorkspacePages'
import { modules } from '../config/navigation'

const router = createBrowserRouter([
  { path: '/design-system', element: <Showcase /> },
  {
    element: <AppShell />,
    children: [
      { index: true, loader: () => redirect('/dashboard') },
      ...modules.map((module) => ({
        path: module.path,
        handle: { label: 'shell.' + module.id, module },
        element:
          module.id === 'dashboard' ? (
            <Dashboard />
          ) : module.id === 'settings' ? (
            <SettingsPage />
          ) : (
            <ModulePlaceholder module={module} />
          ),
      })),
      {
        path: '/notifications',
        element: <NotificationsPage />,
        handle: { label: 'shell.notifications' },
      },
      {
        path: '/access-denied',
        element: <AccessDeniedPage />,
        handle: { label: 'shell.accessDenied' },
      },
      {
        path: '*',
        element: <NotFoundPage />,
        handle: { label: 'shell.notFound' },
      },
    ],
  },
])

export function Routes() {
  return <RouterProvider router={router} />
}
