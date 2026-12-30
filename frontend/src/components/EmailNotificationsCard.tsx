import { useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FormError } from '@/components/FormError';
import { useEmailPreferences, useUpdateEmailPreferences } from '@/hooks/useNotifications';
import { getErrorMessage } from '@/lib/errors';
import type { EmailPreferences } from '@/types/notification';

const OPTIONS: { key: keyof EmailPreferences; label: string; hint: string }[] = [
  { key: 'assigned', label: 'Assigned to me', hint: 'Someone assigns you a task.' },
  { key: 'comments', label: 'Comments', hint: 'Someone comments on a task you are assigned to or created.' },
  { key: 'statusChanges', label: 'Status changes', hint: 'Someone moves a task you are assigned to.' },
  { key: 'pullRequests', label: 'Pull requests', hint: 'A pull request for your task is merged or gets changes requested.' },
  { key: 'projectAdded', label: 'Added to a project', hint: 'Someone adds you to a project.' },
  { key: 'announcements', label: 'Announcements', hint: 'An owner, admin or project lead sends an announcement to your organization or project.' },
];

/** Profile settings: which notifications also come by email. Saved as soon as a box changes. */
export function EmailNotificationsCard() {
  const { data, isLoading, error } = useEmailPreferences();
  const update = useUpdateEmailPreferences();
  // Changes still being saved: shown at once, dropped when the save finishes (saved or rolled back).
  const [pending, setPending] = useState<Partial<EmailPreferences>>({});
  const shown = data ? { ...data, ...pending } : undefined;

  const toggle = (key: keyof EmailPreferences, value: boolean) => {
    setPending((current) => ({ ...current, [key]: value }));
    update.mutate(
      { [key]: value },
      {
        onSuccess: () => toast.success('Email notifications saved', { id: 'email-preferences' }),
        onError: (err) => toast.error(getErrorMessage(err), { id: 'email-preferences' }),
        onSettled: () =>
          setPending((current) => {
            const next = { ...current };
            delete next[key];
            return next;
          }),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email notifications</CardTitle>
        <CardDescription>You always see notifications under the bell. Choose which ones also come by email.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : error ? (
          <FormError message={getErrorMessage(error)} />
        ) : (
          <fieldset className="flex flex-col gap-4">
            <legend className="sr-only">Send me an email when</legend>
            {OPTIONS.map((option) => (
              <label key={option.key} className="flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={Boolean(shown?.[option.key])}
                  onChange={(e) => toggle(option.key, e.target.checked)}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{option.label}</span>
                  <span className="text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}
