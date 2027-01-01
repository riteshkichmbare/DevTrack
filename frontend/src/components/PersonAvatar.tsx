import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { labelTone } from '@/lib/colors';
import { cn } from '@/lib/utils';

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

type Props = {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
};

/** A user's picture, or their initials on a soft tint of their own when they have none. */
export function PersonAvatar({ name, avatarUrl, size = 'default', className }: Props) {
  return (
    <Avatar size={size} className={cn('bg-card', className)} title={name}>
      {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
      <AvatarFallback className={cn('font-semibold group-data-[size=sm]/avatar:text-[0.62rem]', labelTone(name))}>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
