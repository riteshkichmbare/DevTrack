import type { ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Logo } from '@/components/Logo';

type Props = { title: string; description: string; children: ReactNode; footer: ReactNode };

/** The card inside the auth pop-up (AuthModalLayout); its title and description label the dialog. */
export function AuthCard({ title, description, children, footer }: Props) {
  return (
    <Card className="w-full shadow-2xl">
      <CardHeader className="items-center text-center">
        <Logo size={64} motion="calm" intro className="mx-auto mb-2" />
        <DialogPrimitive.Title asChild>
          <CardTitle className="text-2xl">{title}</CardTitle>
        </DialogPrimitive.Title>
        <DialogPrimitive.Description asChild>
          <CardDescription>{description}</CardDescription>
        </DialogPrimitive.Description>
      </CardHeader>
      <CardContent>{children}</CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">{footer}</CardFooter>
    </Card>
  );
}
