/**
 * Tests for hosted-MCP auth gating (src/mcp/httpAuth.ts).
 * No token → 401. Bad/expired token → 401. Valid token → user id.
 */
import { describe, expect, it } from 'vitest'
import { authenticateMcpRequest, parseBearerToken } from '../httpAuth'

describe('parseBearerToken', () => {
  it('parses a Bearer token', () => {
    expect(parseBearerToken('Bearer abc123')).toBe('abc123')
  })
  it('rejects anything that is not a Bearer token', () => {
    expect(parseBearerToken(undefined)).toBeNull()
    expect(parseBearerToken('Basic abc123')).toBeNull()
    expect(parseBearerToken('Bearer')).toBeNull()
  })
})

describe('authenticateMcpRequest', () => {
  const validate = async (token: string) =>
    token === 'good-token' ? 'user-a' : null

  it('401s with no Authorization header', async () => {
    const result = await authenticateMcpRequest(undefined, validate)
    expect(result).toEqual({
      error: 'Missing Authorization: Bearer <token>. Sign in to Reflow first.',
      status: 401,
    })
  })

  it('401s with an invalid or expired token', async () => {
    const result = await authenticateMcpRequest('Bearer stale-token', validate)
    expect(result).toEqual({
      error: 'Invalid or expired token. Sign in to Reflow again.',
      status: 401,
    })
  })

  it('returns the user id for a valid token', async () => {
    expect(await authenticateMcpRequest('Bearer good-token', validate)).toEqual({
      userId: 'user-a',
    })
  })

  it('401s when token verification itself throws', async () => {
    const result = await authenticateMcpRequest('Bearer good-token', async () => {
      throw new Error('network down')
    })
    expect('error' in result && result.status).toBe(401)
  })
})
