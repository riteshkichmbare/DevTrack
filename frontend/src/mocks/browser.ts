import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { mockDb } from './db';
import type { User } from '@/types/auth';

export const worker = setupWorker(...handlers);

/** Console helpers for testing: __devtrackMocks.reset(), __devtrackMocks.addOrg('Acme', 'developer') */
Object.assign(window, {
  __devtrackMocks: {
    reset: () => {
      mockDb.reset();
      location.reload();
    },
    /** Adds an organization for the logged-in user with the given role. */
    addOrg: async (name: string, role: 'owner' | 'admin' | 'project_manager' | 'developer' = 'developer') => {
      const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
      if (!res.ok) throw new Error('Log in first');
      const { data } = (await res.json()) as { data: { user: User } };
      return mockDb.create(data.user.id, name, role);
    },
  },
});
