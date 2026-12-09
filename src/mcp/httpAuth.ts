/**
 * Bearer-token auth for the hosted MCP endpoint (v0.6.0).
 *
 * Pure functions, so they are unit-testable without a network:
 * the caller supplies `getUserIdForToken`, which in production is
 * Supabase `auth.getUser(token)` (see src/mcp/http.ts). A token is
 * the user's own Supabase session token — it proves who they are,
 * and it expires when their session does. There is no shared API key
 * and no Reflow password stored anywhere in this repo.
 */
export function parseBearerToken(
  authorization: string | string[] | undefined,
): string | null {
  if (typeof authorization !== 'string') return null
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

export type GetUserIdForToken = (token: string) => Promise<string | null>

export async function authenticateMcpRequest(
  authorization: string | string[] | undefined,
  getUserIdForToken: GetUserIdForToken,
): Promise<{ userId: string } | { error: string; status: 401 }> {
  const token = parseBearerToken(authorization)
  if (!token) {
    return { error: 'Missing Authorization: Bearer <token>. Sign in to Reflow first.', status: 401 }
  }
  let userId: string | null
  try {
    userId = await getUserIdForToken(token)
  } catch {
    return { error: 'Could not verify the token.', status: 401 }
  }
  if (!userId) {
    return { error: 'Invalid or expired token. Sign in to Reflow again.', status: 401 }
  }
  return { userId }
}
