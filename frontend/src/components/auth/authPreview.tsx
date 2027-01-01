import { createContext, useContext, useState, type ReactNode } from 'react';

/** What the sign-up form has typed so far, shown live on the brand panel's board. */
export type AuthPreview = { firstName: string; lastName: string; organizationName: string };

const EMPTY: AuthPreview = { firstName: '', lastName: '', organizationName: '' };

const PreviewContext = createContext<{ preview: AuthPreview; setPreview: (p: AuthPreview) => void }>({
  preview: EMPTY,
  setPreview: () => undefined,
});

export function AuthPreviewProvider({ children }: { children: ReactNode }) {
  const [preview, setPreview] = useState<AuthPreview>(EMPTY);
  return <PreviewContext.Provider value={{ preview, setPreview }}>{children}</PreviewContext.Provider>;
}

export const useAuthPreview = () => useContext(PreviewContext);
export const EMPTY_PREVIEW = EMPTY;
