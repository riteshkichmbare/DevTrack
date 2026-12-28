import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { mockDb } from './db';

export const worker = setupWorker(...handlers);

/** Console helper for testing: __devtrackMocks.reset() deletes every fake task and comment. */
Object.assign(window, {
  __devtrackMocks: {
    reset: () => {
      mockDb.reset();
      location.reload();
    },
  },
});
