/**
 * Kanban order inside a column. Each task has a `position` number; the board shows small numbers
 * first. New tasks go to the bottom with a gap (last + 1000), so a drag can drop a task between two
 * others by giving it the number halfway between them: only the moved task changes.
 *
 * After many drops into the same spot the gap gets too small; then the column is renumbered
 * 1000, 2000, 3000... (see renumberColumn in the task controller). That is rare.
 */
export const POSITION_GAP = 1000;

/** Below this gap a midpoint is no longer reliable (floating point), so renumber first. */
export const MIN_GAP = 0.001;

/** Position for the bottom of a column whose last task is at `last` (or an empty column). */
export function positionAtEnd(last: number | null | undefined): number {
  return (last ?? 0) + POSITION_GAP;
}

/**
 * Position between the task above (`above`) and the task below (`below`); either may be missing
 * (top or bottom of the column). Returns null when there is no room left: renumber, then retry.
 */
export function positionBetween(above: number | null, below: number | null): number | null {
  if (below === null) return positionAtEnd(above);
  const low = above ?? 0;
  if (below - low < MIN_GAP) return null;
  return (low + below) / 2;
}
