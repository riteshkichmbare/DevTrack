import { toast } from 'sonner';

/** How long the Undo button stays available. */
export const UNDO_MS = 6000;

/** A toast with an Undo button, for changes that are easy to make by accident (moves, deletes). */
export function undoToast(message: string, onUndo: () => void, options: { onClose?: () => void } = {}) {
  let undone = false;
  toast(message, {
    duration: UNDO_MS,
    // Bottom centre, clear of the task panel on the right (where other toasts appear).
    position: 'bottom-center',
    action: {
      label: 'Undo',
      onClick: () => {
        undone = true;
        onUndo();
      },
    },
    onAutoClose: () => !undone && options.onClose?.(),
    onDismiss: () => !undone && options.onClose?.(),
  });
}
