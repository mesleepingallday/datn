/** The chat belongs to one signed-in user: clear it on sign-out or when a different user is signed in. */
export function chatOwnerChanged(prevUserId: string | null, status: string, userId: string | null): boolean {
  if (status === 'signed-out') return true;
  return status === 'signed-in' && prevUserId != null && userId != null && prevUserId !== userId;
}
