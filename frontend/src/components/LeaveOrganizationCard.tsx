import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useLeaveOrganization } from '@/hooks/useMembers';
import type { Organization } from '@/types/organization';

/** Organization settings: leave the organization. The backend refuses if you are the last owner. */
export function LeaveOrganizationCard({ org, userId, className }: { org: Organization; userId: string; className?: string }) {
  const navigate = useNavigate();
  const leaveMutation = useLeaveOrganization(org.id, userId);
  const [open, setOpen] = useState(false);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Leave organization</CardTitle>
        <CardDescription>
          {org.role === 'owner'
            ? 'You lose access to its projects. If you are the only owner, make someone else an owner first.'
            : 'You lose access to its projects until someone invites you again.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          Leave {org.name}
        </Button>
      </CardContent>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Leave ${org.name}?`}
        description="You will lose access to this organization and its projects. To come back, someone has to invite you again."
        confirmLabel="Leave organization"
        pendingLabel="Leaving…"
        destructive
        onConfirm={async () => {
          await leaveMutation.mutateAsync();
          toast.success(`You left ${org.name}`);
          navigate('/app', { replace: true });
        }}
      />
    </Card>
  );
}
