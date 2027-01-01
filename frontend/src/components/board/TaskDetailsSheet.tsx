import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Check, Gauge, Loader2, Pencil, Trash2, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { TaskGithubActivity } from '@/components/board/TaskGithubActivity';
import { FormError } from '@/components/FormError';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useAddComment, useDeleteTaskWithUndo, useTask, useUpdateTask } from '@/hooks/useTasks';
import { undoToast } from '@/lib/undo';
import { getErrorMessage } from '@/lib/errors';
import { isOverdue, pointsLabel, PRIORITY_LABELS, STATUS_DOT, STATUS_LABELS, timeAgo } from '@/lib/tasks';
import { cn } from '@/lib/utils';
import { ApiRequestError } from '@/services/api';
import type { ProjectPerson } from '@/types/project';
import { TASK_POINTS, TASK_PRIORITIES, TASK_STATUSES, type Task, type TaskActivity, type TaskPoints, type UpdateTaskInput } from '@/types/task';

/** The Select's value for "not estimated" (a Select item can't have an empty value). */
const NO_ESTIMATE = 'none';
import { AssigneePicker } from './AssigneePicker';
import { ActivityLine } from './ActivityLine';
import { TaskChecklist } from './TaskChecklist';
import { CommentBody } from './CommentBody';
import { MentionTextarea } from './MentionTextarea';
import { toStored, type Pick } from '@/lib/mentions';
import { PriorityIcon } from './PriorityIcon';
import { solidTone } from '@/lib/colors';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

type Props = {
  orgId: string;
  projectId: string;
  /** From ?task= in the URL; null closes the panel. */
  taskId: string | null;
  /** The board's copy, shown at once while the full task and comments load. */
  boardTask: Task | undefined;
  people: ProjectPerson[];
  readOnly: boolean;
  onClose: () => void;
};

/**
 * Pop-up for one task over a blurred board: the title, the task's properties as chips, and
 * Overview / Comments tabs. Edit turns the chips and description into fields, and each field
 * saves as soon as it changes.
 */
export function TaskDetailsSheet({ orgId, projectId, taskId, boardTask, people, readOnly, onClose }: Props) {
  return (
    <Dialog open={Boolean(taskId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/40 backdrop-blur-md supports-backdrop-filter:backdrop-blur-md"
        className="flex max-h-[min(90svh,52rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        aria-describedby={undefined}
        // Focus the pop-up itself, so no button shows a focus ring the moment it opens.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        // A control that uses Escape itself (the @mention list) keeps the pop-up open.
        onEscapeKeyDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-keeps-escape="true"]')) e.preventDefault();
        }}
        // Clicking a toast (such as Undo) must not close the pop-up.
        onPointerDownOutside={(e) => {
          if ((e.target as HTMLElement | null)?.closest('[data-sonner-toaster]')) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if ((e.target as HTMLElement | null)?.closest('[data-sonner-toaster]')) e.preventDefault();
        }}
      >
        {taskId && (
          <TaskDetails
            key={taskId}
            orgId={orgId}
            projectId={projectId}
            taskId={taskId}
            boardTask={boardTask}
            people={people}
            readOnly={readOnly}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TaskDetails({ orgId, projectId, taskId, boardTask, people, readOnly, onClose }: Omit<Props, 'taskId'> & { taskId: string }) {
  const detail = useTask(orgId, taskId);
  const update = useUpdateTask(orgId, projectId);
  const deleteWithUndo = useDeleteTaskWithUndo(orgId, projectId);
  const task = detail.data?.task ?? boardTask;
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'overview' | 'comments'>('overview');
  const canEdit = !readOnly;

  if (detail.error instanceof ApiRequestError && detail.error.status === 404) {
    return (
      <DialogHeader className="p-6">
        <DialogTitle>Task not found</DialogTitle>
        <DialogDescription>It may have been deleted, or the link is wrong.</DialogDescription>
      </DialogHeader>
    );
  }

  if (!task) {
    return (
      <div className="flex flex-col gap-4 p-6" role="status" aria-label="Loading task">
        <DialogTitle className="sr-only">Loading task</DialogTitle>
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const save = (changes: UpdateTaskInput) => {
    // A status change can be undone: put the task back in its old column and spot.
    const undo = changes.status !== undefined && changes.status !== task.status ? { status: task.status, position: task.position } : null;
    update.mutate(
      { taskId: task.id, changes },
      {
        onError: (err) => toast.error(getErrorMessage(err)),
        onSuccess: () => {
          if (undo && changes.status) {
            undoToast(`${task.key} moved to ${STATUS_LABELS[changes.status]}`, () =>
              update.mutate({ taskId: task.id, changes: undo }, { onError: (err) => toast.error(getErrorMessage(err)) }),
            );
          }
        },
      },
    );
  };

  const overdue = isOverdue(task);

  const commentCount = detail.data?.comments?.length;
  return (
    <>
      {/* Header band in the status colour, with the key, Edit / Done and close. */}
      <header className="relative border-b px-6 pt-5 pb-4">
        <div aria-hidden className={cn('absolute inset-x-0 top-0 h-1', STATUS_DOT[task.status])} />
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-md border bg-muted px-2 py-0.5 font-mono">{task.key}</span>
            <span>Updated {timeAgo(task.updatedAt)}</span>
            {update.isPending && <Loader2 className="size-3.5 animate-spin" aria-label="Saving" />}
          </div>
          <div className="flex items-center gap-1.5">
            {canEdit &&
              (editing ? (
                <Button size="sm" onClick={() => setEditing(false)}>
                  <Check />
                  Done
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                  <Pencil />
                  Edit
                </Button>
              ))}
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
              <X />
            </Button>
          </div>
        </div>

        <DialogTitle className={cn(editing && 'sr-only', 'mt-3 text-2xl leading-snug font-semibold break-words')}>{task.title}</DialogTitle>
        {editing && (
          <div className="mt-3">
            <TitleField title={task.title} readOnly={false} onSave={(title) => save({ title })} />
          </div>
        )}

        {/* Properties: chips to read, or a grid of fields while editing. */}
        {editing ? (
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-status" className="text-xs text-muted-foreground">Status</Label>
              <Select value={task.status} onValueChange={(status) => save({ status: status as Task['status'] })}>
                <SelectTrigger id="task-status" size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TASK_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      <span className={cn('size-2 rounded-full', STATUS_DOT[s])} aria-hidden />
                      {STATUS_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-priority" className="text-xs text-muted-foreground">Priority</Label>
              <Select value={task.priority} onValueChange={(priority) => save({ priority: priority as Task['priority'] })}>
                <SelectTrigger id="task-priority" size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TASK_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-points" className="text-xs text-muted-foreground">Estimate</Label>
              <Select
                value={task.points ? String(task.points) : NO_ESTIMATE}
                onValueChange={(value) => save({ points: value === NO_ESTIMATE ? null : (Number(value) as TaskPoints) })}
              >
                <SelectTrigger id="task-points" size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_ESTIMATE}>No estimate</SelectItem>
                  {TASK_POINTS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {pointsLabel(n)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-assignee" className="text-xs text-muted-foreground">Assignee</Label>
              <AssigneePicker id="task-assignee" people={people} value={task.assignee} onChange={(assigneeId) => save({ assigneeId })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="task-due" className="text-xs text-muted-foreground">Due date</Label>
              <DueDateField dueDate={task.dueDate} overdue={overdue} readOnly={false} onSave={(dueDate) => save({ dueDate })} />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-xs text-muted-foreground" id="task-labels-label">Labels</span>
              <LabelsField labels={task.labels} readOnly={false} onSave={(labels) => save({ labels })} />
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <Chip>
              <span className={cn('size-2 rounded-full', STATUS_DOT[task.status])} aria-hidden />
              {STATUS_LABELS[task.status]}
            </Chip>
            <Chip>
              <PriorityIcon priority={task.priority} />
              {PRIORITY_LABELS[task.priority]}
            </Chip>
            {task.points != null && (
              <Chip>
                <Gauge className="size-3.5 text-muted-foreground" aria-hidden />
                {pointsLabel(task.points)}
              </Chip>
            )}
            <Chip>
              {task.assignee ? (
                <>
                  <PersonAvatar name={task.assignee.name} avatarUrl={task.assignee.avatarUrl} size="sm" className="-ml-1" />
                  {task.assignee.name}
                </>
              ) : (
                <>
                  <UserRound className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="text-muted-foreground">Unassigned</span>
                </>
              )}
            </Chip>
            <Chip className={cn(overdue && 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400')}>
              <CalendarDays className="size-3.5" aria-hidden />
              {task.dueDate ? `${dateOnly.format(new Date(task.dueDate))}${overdue ? ' · Overdue' : ''}` : 'No due date'}
            </Chip>
            {task.labels.map((label) => (
              <Chip key={label}>
                <span className={cn('size-1.5 rounded-full', solidTone(label))} aria-hidden />
                {label}
              </Chip>
            ))}
          </div>
        )}
      </header>

      {/* Tabs */}
      <div className="flex gap-1 border-b px-6" role="tablist" aria-label="Task sections">
        {(
          [
            ['overview', 'Overview'],
            ['comments', `Activity${commentCount ? ` (${commentCount} ${commentCount === 1 ? 'comment' : 'comments'})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
        {tab === 'overview' ? (
          <>
            {editing ? (
              <DescriptionField description={task.description} readOnly={false} onSave={(description) => save({ description })} />
            ) : (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Description</h3>
                {task.description ? (
                  <p className="text-sm leading-relaxed whitespace-pre-line break-words text-muted-foreground">{task.description}</p>
                ) : (
                  <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                    No description yet.{canEdit && ' Click Edit to add one.'}
                  </p>
                )}
              </section>
            )}
            <TaskChecklist orgId={orgId} projectId={projectId} taskId={task.id} items={task.checklist ?? []} readOnly={readOnly} />
            <TaskGithubActivity orgId={orgId} taskId={task.id} taskKey={task.key} />
          </>
        ) : (
          <Comments
            orgId={orgId}
            projectId={projectId}
            taskId={task.id}
            readOnly={readOnly}
            loading={detail.isLoading}
            error={detail.error}
            comments={detail.data?.comments}
            people={people}
            activity={detail.data?.activity}
            activityTotal={detail.data?.activityTotal}
          />
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-6 py-3 text-xs text-muted-foreground">
        <span>
          Created {dateTime.format(new Date(task.createdAt))} by {task.createdBy.name}
        </span>
        {task.canDelete && canEdit && (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              onClose();
              deleteWithUndo(task);
            }}
          >
            <Trash2 />
            Delete task
          </Button>
        )}
      </footer>
    </>
  );
}

function Chip({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn('flex h-7 items-center gap-1.5 rounded-full border bg-card px-2.5 text-xs font-medium', className)}>{children}</span>;
}

/**
 * Native date input (works with keyboard, mouse and phones). Typing a year passes through values
 * like 0002 and 0020, so only complete, sensible dates are saved, or whatever is there on leaving.
 */
function DueDateField({ dueDate, overdue, readOnly, onSave }: { dueDate: string | null; overdue: boolean; readOnly: boolean; onSave: (d: string | null) => void }) {
  const [value, setValue] = useState(dueDate ?? '');
  useEffect(() => setValue(dueDate ?? ''), [dueDate]);

  const commit = (next: string) => {
    const normalized = next || null;
    if (normalized !== dueDate) onSave(normalized);
  };
  const plausible = (v: string) => {
    const year = Number(v.slice(0, 4));
    return year >= 2000 && year <= 2100; // same range the server accepts
  };

  return (
    <div className="flex items-center gap-1">
      <Input
        id="task-due"
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        className={cn('h-8', overdue && 'text-red-600 dark:text-red-400')}
        value={value}
        disabled={readOnly}
        onChange={(e) => {
          setValue(e.target.value);
          if (!e.target.value || plausible(e.target.value)) commit(e.target.value);
        }}
        onBlur={() => (value === '' || plausible(value) ? commit(value) : setValue(dueDate ?? ''))}
        aria-describedby={overdue ? 'task-due-overdue' : undefined}
      />
      {dueDate && !readOnly && (
        <Button variant="ghost" size="icon-sm" aria-label="Clear due date" onClick={() => onSave(null)}>
          <X />
        </Button>
      )}
    </div>
  );
}

/**
 * A text box's draft that follows the saved value (a teammate's live edit, or our own save)
 * only while we haven't typed anything different: unsaved typing is never overwritten.
 */
function useSyncedDraft(saved: string) {
  const [value, setValue] = useState(saved);
  const lastSaved = useRef(saved);
  useEffect(() => {
    setValue((draft) => (draft === lastSaved.current ? saved : draft));
    lastSaved.current = saved;
  }, [saved]);
  return [value, setValue] as const;
}

/** Title: edit in place, save on Enter or when leaving the field. */
function TitleField({ title, readOnly, onSave }: { title: string; readOnly: boolean; onSave: (title: string) => void }) {
  const [value, setValue] = useSyncedDraft(title);

  const commit = () => {
    const next = value.trim();
    if (!next) return setValue(title); // a task needs a title: put the old one back
    if (next !== title) onSave(next);
  };

  if (readOnly) return <p className="text-lg font-semibold break-words">{title}</p>;

  return (
    <Textarea
      aria-label="Task title"
      rows={1}
      maxLength={200}
      value={value}
      onChange={(e) => setValue(e.target.value.replace(/\n/g, ' '))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') setValue(title);
      }}
      className="min-h-0 resize-none border-transparent px-2 text-lg font-semibold shadow-none hover:border-input focus-visible:border-ring"
    />
  );
}

function DescriptionField({ description, readOnly, onSave }: { description: string; readOnly: boolean; onSave: (d: string) => void }) {
  const [value, setValue] = useSyncedDraft(description);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="task-description">Description</Label>
      {readOnly ? (
        <p className="text-sm whitespace-pre-line text-muted-foreground">{description || 'No description.'}</p>
      ) : (
        <Textarea
          id="task-description"
          rows={5}
          maxLength={10_000}
          value={value}
          placeholder="Add more detail…"
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => value !== description && onSave(value)}
        />
      )}
    </div>
  );
}

/** Labels as chips: type and press Enter (or comma) to add, × to remove. */
function LabelsField({ labels, readOnly, onSave }: { labels: string[]; readOnly: boolean; onSave: (labels: string[]) => void }) {
  const [draft, setDraft] = useState('');

  const add = () => {
    const label = draft.trim().slice(0, 30);
    setDraft('');
    if (!label || labels.some((l) => l.toLowerCase() === label.toLowerCase())) return;
    if (labels.length >= 10) return toast.error('A task can have at most 10 labels');
    onSave([...labels, label]);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-labelledby="task-labels-label">
      {labels.map((label) => (
        <span key={label} className="flex items-center gap-1 rounded bg-muted py-0.5 pr-1 pl-2 text-xs">
          {label}
          {!readOnly && (
            <button
              type="button"
              className="rounded p-0.5 hover:bg-background"
              aria-label={`Remove label ${label}`}
              onClick={() => onSave(labels.filter((l) => l !== label))}
            >
              <X className="size-3" />
            </button>
          )}
        </span>
      ))}
      {readOnly ? (
        labels.length === 0 && <span className="text-muted-foreground">None</span>
      ) : (
        <Input
          value={draft}
          maxLength={30}
          onChange={(e) => setDraft(e.target.value.replace(',', ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
            if (e.key === 'Backspace' && !draft && labels.length) onSave(labels.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add()}
          placeholder={labels.length ? 'Add…' : 'Add a label'}
          aria-label="Add a label"
          className="h-7 w-28 text-xs"
        />
      )}
    </div>
  );
}

type CommentsProps = {
  orgId: string;
  projectId: string;
  taskId: string;
  readOnly: boolean;
  loading: boolean;
  error: unknown;
  comments: { id: string; author: ProjectPerson; body: string; createdAt: string }[] | undefined;
  /** Project members, for @mentions. */
  people: ProjectPerson[];
  activity: TaskActivity[] | undefined;
  activityTotal: number | undefined;
};

const COMMENTS_ONLY_KEY = 'devtrack-activity-comments-only';

type TimelineItem =
  | { kind: 'comment'; at: number; comment: NonNullable<CommentsProps['comments']>[number] }
  | { kind: 'activity'; at: number; entry: TaskActivity };

/** Comments and history in one timeline, oldest first; optionally comments only. */
function Comments({ orgId, projectId, taskId, readOnly, loading, error, comments, people, activity, activityTotal }: CommentsProps) {
  const addComment = useAddComment(orgId, projectId, taskId);
  const [body, setBody] = useState('');
  /** Who the @Names in the box point to, in the order they were picked from the list. */
  const picked = useRef<Pick[]>([]);
  const [commentsOnly, setCommentsOnly] = useState(() => localStorage.getItem(COMMENTS_ONLY_KEY) === '1');
  const toggleCommentsOnly = () => {
    setCommentsOnly((on) => {
      localStorage.setItem(COMMENTS_ONLY_KEY, on ? '0' : '1');
      return !on;
    });
  };

  const history = activity ?? [];
  const items: TimelineItem[] = [
    ...(comments ?? []).map((c) => ({ kind: 'comment' as const, at: new Date(c.createdAt).getTime(), comment: c })),
    ...(commentsOnly ? [] : history.map((a) => ({ kind: 'activity' as const, at: new Date(a.createdAt).getTime(), entry: a }))),
  ].sort((a, b) => a.at - b.at);
  const hiddenHistory = !commentsOnly && activityTotal !== undefined && activityTotal > history.length;

  const submit = async () => {
    const text = body.trim();
    if (!text) return;
    try {
      await addComment.mutateAsync(toStored(text, picked.current));
      setBody('');
      picked.current = [];
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <section aria-labelledby="task-comments-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="task-comments-heading" className="text-sm font-medium">
          Activity
          {comments?.length ? <span className="ml-1.5 font-normal text-muted-foreground">{comments.length} {comments.length === 1 ? "comment" : "comments"}</span> : null}
        </h3>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
          <input type="checkbox" checked={commentsOnly} onChange={toggleCommentsOnly} className="size-3.5 accent-[var(--primary)]" />
          Comments only
        </label>
      </div>

      {loading ? (
        <Skeleton className="h-14 w-full" />
      ) : error ? (
        <FormError message={getErrorMessage(error)} />
      ) : items.length ? (
        <ol className="flex flex-col gap-4">
          {hiddenHistory && (
            <li className="text-xs text-muted-foreground">Showing the latest {history.length} changes.</li>
          )}
          {items.map((item) => {
            if (item.kind === 'activity') return <ActivityLine key={`a-${item.entry.id}`} entry={item.entry} />;
            const c = item.comment;
            return (
            <li key={c.id} className="flex gap-3">
              <PersonAvatar name={c.author.name} avatarUrl={c.author.avatarUrl} size="sm" className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <span className="font-medium">{c.author.name}</span>{' '}
                  <time dateTime={c.createdAt} title={dateTime.format(new Date(c.createdAt))} className="text-muted-foreground">
                    {timeAgo(c.createdAt)}
                  </time>
                </p>
                <CommentBody body={c.body} />
              </div>
            </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">{commentsOnly ? 'No comments yet.' : 'Nothing here yet.'}</p>
      )}

      {!readOnly && (
        <div className="flex flex-col gap-2">
          <MentionTextarea
            rows={3}
            maxLength={5000}
            value={body}
            placeholder="Write a comment… Type @ to mention someone"
            aria-label="Write a comment"
            people={people}
            onChange={setBody}
            onPick={(person) => picked.current.push({ name: person.name, userId: person.userId })}
            onSubmit={() => void submit()}
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">Ctrl + Enter to send</span>
            <Button size="sm" onClick={() => void submit()} disabled={!body.trim() || addComment.isPending}>
              {addComment.isPending && <Loader2 className="animate-spin" />}
              Comment
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
