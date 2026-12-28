const KEY = 'devtrack:lastOrgId';

/** Remembers the last organization opened, so login can reopen it. */
export function getLastOrgId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setLastOrgId(orgId: string) {
  try {
    localStorage.setItem(KEY, orgId);
  } catch {
    /* storage unavailable (private mode): not critical */
  }
}

export function clearLastOrgId() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
