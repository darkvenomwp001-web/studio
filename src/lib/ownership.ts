export const OWNER_UIDS = ['rpTmIq5pnKc91aSSgMJiF26zIYy2', 'system_admin_id'] as const;
export const OWNER_HANDLES = ['arnv'] as const;

export interface OwnershipCandidate {
  id?: string | null;
  username?: string | null;
  role?: string | null;
  xp?: number | null;
  isBanned?: boolean | null;
}

export function isOwnerHandleOrId(id?: string | null, username?: string | null): boolean {
  if (id && (OWNER_UIDS as readonly string[]).includes(id)) {
    return true;
  }
  const normalizedHandle = username?.trim().toLowerCase();
  return Boolean(normalizedHandle && (OWNER_HANDLES as readonly string[]).includes(normalizedHandle));
}

export function isAppOwner(user: OwnershipCandidate | null | undefined): boolean {
  if (!user) return false;
  return isOwnerHandleOrId(user.id, user.username);
}

export function isBannedUser(user: OwnershipCandidate | null | undefined): boolean {
  if (!user || isAppOwner(user)) return false;
  return Boolean(user.isBanned);
}

export function canWriteStories(user: OwnershipCandidate | null | undefined): boolean {
  if (!user || isBannedUser(user)) return false;
  if (isAppOwner(user)) return true;
  return user.role === 'writer' || user.role === 'moderator';
}

export function getAccountRoleLabel(user: OwnershipCandidate | null | undefined): 'Owner' | 'Moderator' | 'Writer' | 'Reader' {
  if (!user) return 'Reader';
  if (isAppOwner(user)) return 'Owner';
  if (user.role === 'moderator') return 'Moderator';
  if (user.role === 'writer') return 'Writer';
  return 'Reader';
}

export function isPremiumOrOwner(user: OwnershipCandidate | null | undefined): boolean {
  if (!user || isBannedUser(user)) return false;
  if (isAppOwner(user)) return true;
  return Boolean(user.role === 'writer' || user.role === 'moderator' || (user.xp || 0) > 500);
}
