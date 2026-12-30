import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CreateOrganizationForm } from './CreateOrganizationForm';

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function CreateOrganizationDialog({ open, onOpenChange }: Props) {
  const navigate = useNavigate();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create organization</DialogTitle>
          <DialogDescription>An organization holds your team's projects, tasks and members.</DialogDescription>
        </DialogHeader>
        {open && (
          <CreateOrganizationForm
            autoFocus
            onCreated={(org) => {
              onOpenChange(false);
              toast.success(`Created ${org.name}`);
              navigate(`/app/${org.slug}`);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
