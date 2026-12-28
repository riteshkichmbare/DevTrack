import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useCreateTask } from '@/hooks/useTasks';
import { getErrorMessage } from '@/lib/errors';
import { STATUS_LABELS } from '@/lib/tasks';
import type { TaskStatus } from '@/types/task';

type Props = {
  orgId: string;
  projectId: string;
  status: TaskStatus;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** "+ Add task" at the bottom of a column: type a title, press Enter. Stays open for the next one. */
export function QuickAddTask({ orgId, projectId, status, open, onOpenChange }: Props) {
  const createTask = useCreateTask(orgId, projectId);
  const [title, setTitle] = useState('');

  if (!open) {
    return (
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start text-muted-foreground"
        onClick={() => onOpenChange(true)}
      >
        <Plus />
        Add task
      </Button>
    );
  }

  const submit = async () => {
    const value = title.trim();
    if (!value || createTask.isPending) return;
    try {
      await createTask.mutateAsync({ title: value, status });
      setTitle('');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const close = () => {
    setTitle('');
    onOpenChange(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        autoFocus
        rows={2}
        maxLength={200}
        value={title}
        placeholder="What needs doing?"
        aria-label={`New task title in ${STATUS_LABELS[status]}`}
        className="min-h-0 resize-none bg-background text-sm"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
          if (e.key === 'Escape') close();
        }}
      />
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => void submit()} disabled={!title.trim() || createTask.isPending}>
          {createTask.isPending && <Loader2 className="animate-spin" />}
          Add
        </Button>
        <Button size="sm" variant="ghost" onClick={close}>
          Cancel
        </Button>
        <span className="ml-auto text-[11px] text-muted-foreground">Enter to add</span>
      </div>
    </div>
  );
}
