import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FieldError } from '@/components/FieldError';
import { FormError } from '@/components/FormError';
import { getErrorMessage } from '@/lib/errors';
import { applyServerFieldErrors } from '@/lib/serverErrors';
import { sendAnnouncement } from '@/services/announcements';

const SUBJECT_MAX = 150;
const BODY_MAX = 5000;

const announcementSchema = z.object({
  subject: z.string().trim().min(1, 'Write a subject').max(SUBJECT_MAX, `Keep the subject under ${SUBJECT_MAX} characters`),
  body: z.string().trim().min(1, 'Write a message').max(BODY_MAX, 'Keep the message under 5,000 characters'),
});
type AnnouncementValues = z.infer<typeof announcementSchema>;

type Props = {
  orgId: string;
  /** Send to this project's team; without it, to the whole organization. */
  projectId?: string;
  /** "Acme Labs" or "the Website team", shown in the title. */
  audience: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Write an announcement: everyone in the audience gets it under the bell and by email. */
export function SendAnnouncementDialog({ orgId, projectId, audience, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Announce to {audience}</DialogTitle>
          <DialogDescription>
            Everyone gets it under the bell and by email (unless they turned announcement emails off). Replies to the email come to you.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so the form starts empty every time. */}
        {open && <AnnouncementForm orgId={orgId} projectId={projectId} onSent={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AnnouncementForm({ orgId, projectId, onSent }: { orgId: string; projectId?: string; onSent: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: (values: AnnouncementValues) => sendAnnouncement(orgId, values, projectId) });

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<AnnouncementValues>({ resolver: zodResolver(announcementSchema), defaultValues: { subject: '', body: '' } });

  const bodyLength = watch('body').length;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const sent = await mutation.mutateAsync(values);
      toast.success(
        sent.recipientCount === 0
          ? 'Announcement saved, but there is nobody else to send it to yet'
          : `Announcement sent to ${sent.recipientCount} ${sent.recipientCount === 1 ? 'person' : 'people'}`,
      );
      onSent();
    } catch (err) {
      if (!applyServerFieldErrors(err, setError, ['subject', 'body'])) setFormError(getErrorMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="announcement-subject">Subject</Label>
        <Input
          id="announcement-subject"
          maxLength={SUBJECT_MAX}
          placeholder="Release moved to Friday"
          aria-invalid={Boolean(errors.subject)}
          aria-describedby={errors.subject ? 'announcement-subject-error' : undefined}
          {...register('subject')}
        />
        <FieldError id="announcement-subject-error" message={errors.subject?.message} />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="announcement-body">Message</Label>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {bodyLength.toLocaleString()} / {BODY_MAX.toLocaleString()}
          </span>
        </div>
        <Textarea
          id="announcement-body"
          rows={7}
          maxLength={BODY_MAX}
          aria-invalid={Boolean(errors.body)}
          aria-describedby={errors.body ? 'announcement-body-error' : undefined}
          {...register('body')}
        />
        <FieldError id="announcement-body-error" message={errors.body?.message} />
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="animate-spin" /> : <Send />}
          {mutation.isPending ? 'Sending…' : 'Send announcement'}
        </Button>
      </div>
    </form>
  );
}
