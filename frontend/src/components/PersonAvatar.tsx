import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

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

/** A user's picture, or their initials when they have none. */
export function PersonAvatar({ name, avatarUrl, size = 'default', className }: Props) {
  return (
    <Avatar size={size} className={className} title={name}>
      {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
