import { useEffect, useRef, useState } from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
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

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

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

/** Side panel for one task. Each field saves as soon as it changes. */
export function TaskDetailsSheet({ orgId, projectId, taskId, boardTask, people, readOnly, onClose }: Props) {
  return (
    <Sheet open={Boolean(taskId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full sm:max-w-xl"
        aria-describedby={undefined}
        // A control that uses Escape itself (the @mention list) keeps the panel open.
        onEscapeKeyDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-keeps-escape="true"]')) e.preventDefault();
        }}
        // Clicking a toast (such as Undo) must not close the panel.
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
      </SheetContent>
    </Sheet>
  );
}

function TaskDetails({ orgId, projectId, taskId, boardTask, people, readOnly, onClose }: Omit<Props, 'taskId'> & { taskId: string }) {
  const detail = useTask(orgId, taskId);
  const update = useUpdateTask(orgId, projectId);
  const deleteWithUndo = useDeleteTaskWithUndo(orgId, projectId);
  const task = detail.data?.task ?? boardTask;

  if (detail.error instanceof ApiRequestError && detail.error.status === 404) {
    return (
      <SheetHeader>
        <SheetTitle>Task not found</SheetTitle>
        <SheetDescription>It may have been deleted, or the link is wrong.</SheetDescription>
      </SheetHeader>
    );
  }

  if (!task) {
    return (
      <div className="flex flex-col gap-4 p-6" role="status" aria-label="Loading task">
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

  return (
    <>
      <SheetHeader className="gap-3 border-b pr-12">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="font-mono">{task.key}</span>
          {update.isPending && <Loader2 className="size-3.5 animate-spin" aria-label="Saving" />}
        </div>
        <SheetTitle className="sr-only">{task.title}</SheetTitle>
        <TitleField title={task.title} readOnly={readOnly} onSave={(title) => save({ title })} />
      </SheetHeader>

      <div className="flex flex-col gap-6 p-4">
        <div className="grid grid-cols-[7rem_1fr] items-center gap-x-4 gap-y-3 text-sm">
          <Label htmlFor="task-status" className="text-muted-foreground">Status</Label>
          <Select value={task.status} onValueChange={(status) => save({ status: status as Task['status'] })} disabled={readOnly}>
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

          <Label htmlFor="task-priority" className="text-muted-foreground">Priority</Label>
          <Select value={task.priority} onValueChange={(priority) => save({ priority: priority as Task['priority'] })} disabled={readOnly}>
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

          <Label htmlFor="task-points" className="text-muted-foreground">Estimate</Label>
          <Select
            value={task.points ? String(task.points) : NO_ESTIMATE}
            onValueChange={(value) => save({ points: value === NO_ESTIMATE ? null : (Number(value) as TaskPoints) })}
            disabled={readOnly}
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

          <Label htmlFor="task-assignee" className="text-muted-foreground">Assignee</Label>
          <AssigneePicker
            id="task-assignee"
            people={people}
            value={task.assignee}
            disabled={readOnly}
            onChange={(assigneeId) => save({ assigneeId })}
          />

          <Label htmlFor="task-due" className="text-muted-foreground">Due date</Label>
          <DueDateField
            dueDate={task.dueDate}
            overdue={isOverdue(task)}
            readOnly={readOnly}
            onSave={(dueDate) => save({ dueDate })}
          />
          {isOverdue(task) && (
            <p id="task-due-overdue" className="col-start-2 -mt-2 text-xs font-medium text-red-600 dark:text-red-400">
              Overdue
            </p>
          )}

          <span className="self-start pt-1.5 text-muted-foreground" id="task-labels-label">Labels</span>
          <LabelsField labels={task.labels} readOnly={readOnly} onSave={(labels) => save({ labels })} />
        </div>

        <DescriptionField description={task.description} readOnly={readOnly} onSave={(description) => save({ description })} />

        <TaskChecklist orgId={orgId} projectId={projectId} taskId={task.id} items={task.checklist ?? []} readOnly={readOnly} />

        <TaskGithubActivity orgId={orgId} taskId={task.id} taskKey={task.key} />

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

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
          <div className="flex flex-col gap-0.5">
            <span>
              Created {dateTime.format(new Date(task.createdAt))} by {task.createdBy.name}
            </span>
            <span>Updated {timeAgo(task.updatedAt)}</span>
          </div>
          {task.canDelete && !readOnly && (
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
      </div>

    </>
  );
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
          {comments?.length ? <span className="ml-1.5 font-normal text-muted-foreground">{comments.length} comments</span> : null}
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
