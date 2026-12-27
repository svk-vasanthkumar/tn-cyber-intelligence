import { createBrowserRouter, RouterProvider, redirect } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { NotificationsPage } from '../components/layout/NotificationPanel'
import {
  AccessDeniedPage,
  Dashboard,
  ModulePlaceholder,
  NotFoundPage,
  SettingsPage,
} from '../pages/WorkspacePages'
import {
  AuthBootstrap,
  GuestOnlyRoute,
  RequireAuth,
  RequirePermission,
} from './AuthGuards'
import { LoginPage, SessionExpiredPage } from '../features/auth/LoginPage'
import { modules } from '../config/navigation'

const router = createBrowserRouter([
  {
    path: '/design-system',
    lazy: async () => ({
      Component: (await import('../pages/Showcase')).Showcase,
    }),
  },
  {
    element: <AuthBootstrap />,
    children: [
      {
        path: '/login',
        element: (
          <GuestOnlyRoute>
            <LoginPage />
          </GuestOnlyRoute>
        ),
      },
      {
        path: '/session-expired',
        element: (
          <GuestOnlyRoute>
            <SessionExpiredPage />
          </GuestOnlyRoute>
        ),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, loader: () => redirect('/dashboard') },
              ...modules.map((module) => ({
                path: module.path,
                handle: { label: 'shell.' + module.id, module },
                element: (
                  <RequirePermission module={module}>
                    {module.id === 'dashboard' ? (
                      <Dashboard />
                    ) : module.id === 'settings' ? (
                      <SettingsPage />
                    ) : (
                      <ModulePlaceholder module={module} />
                    )}
                  </RequirePermission>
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
        ],
      },
    ],
  },
])

export function Routes() {
  return <RouterProvider router={router} />
}
