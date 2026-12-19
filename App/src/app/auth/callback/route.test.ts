import { beforeEach, describe, expect, it, vi } from 'vitest';

// The server client wraps `next/headers`, which has no request scope
// under vitest — stub the whole module and script the two exchange
// methods the route can call.
const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

import { GET } from './route';

function request(query: string): Request {
  return new Request(`http://localhost:3000/auth/callback?${query}`);
}

beforeEach(() => {
  mocks.exchangeCodeForSession.mockReset();
  mocks.verifyOtp.mockReset();
  mocks.from.mockReset();
  mocks.update.mockReset();
  mocks.eq.mockReset();

  mocks.exchangeCodeForSession.mockResolvedValue({ data: null, error: null });
  mocks.verifyOtp.mockResolvedValue({ data: null, error: null });
  mocks.eq.mockResolvedValue({ error: null });
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.from.mockReturnValue({ update: mocks.update });
  mocks.createClient.mockResolvedValue({
    auth: {
      exchangeCodeForSession: mocks.exchangeCodeForSession,
      verifyOtp: mocks.verifyOtp,
    },
    from: mocks.from,
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('GET /auth/callback', () => {
  it('exchanges a PKCE code and redirects to the validated next path', async () => {
    const res = await GET(request('code=pkce-123&next=%2Freset-password'));

    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith('pkce-123');
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/reset-password');
  });

  it('verifies a token_hash link through verifyOtp', async () => {
    const res = await GET(
      request('token_hash=th-1&type=recovery&next=%2Freset-password'),
    );

    expect(mocks.verifyOtp).toHaveBeenCalledWith({
      type: 'recovery',
      token_hash: 'th-1',
    });
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toBe('/reset-password');
  });

  it('defaults next to /dashboard when absent', async () => {
    const res = await GET(request('code=abc'));
    expect(res.headers.get('location')).toBe('/dashboard');
  });

  // `next` is attacker-controllable query input: the callback has just
  // minted a session and must not hand the browser to another origin.
  it('refuses an off-origin next and falls back to /dashboard', async () => {
    for (const next of ['//evil.example', 'https://evil.example', '/\\x']) {
      const res = await GET(request(`code=abc&next=${encodeURIComponent(next)}`));
      expect(res.headers.get('location')).toBe('/dashboard');
    }
  });

  it('sends a failed exchange to /login with a reason, not a 404 or a raw error', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      error: { message: 'PKCE code verifier not found' },
    });

    const res = await GET(request('code=stale&next=%2Freset-password'));

    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/login?error=link_invalid');
    expect(console.warn).toHaveBeenCalled();
  });

  it('reports a link Supabase already rejected as expired, without touching the client', async () => {
    const res = await GET(
      request(
        'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      ),
    );

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toBe('/login?error=link_expired');
  });

  it('treats a bare visit with no credential as an invalid link', async () => {
    const res = await GET(request('next=%2Fdashboard'));

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toBe('/login?error=link_invalid');
  });

  it('emits a relative Location so the redirect works behind a reverse proxy', async () => {
    const res = await GET(request('code=abc&next=%2Fjoin%2Ftoken-1'));
    expect(res.headers.get('location')).toBe('/join/token-1');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('syncs the Google profile image to profiles.avatar_url on Google OAuth sign-in', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          app_metadata: { provider: 'google' },
          identities: [
            {
              provider: 'google',
              identity_data: {
                avatar_url: 'https://lh3.googleusercontent.com/a/avatar-1',
              },
            },
          ],
        },
        session: {
          provider_token: 'ya29.token',
        },
      },
      error: null,
    });

    const res = await GET(request('code=google-code&next=%2Fdashboard'));

    expect(mocks.from).toHaveBeenCalledWith('profiles');
    expect(mocks.update).toHaveBeenCalledWith({
      avatar_url: 'https://lh3.googleusercontent.com/a/avatar-1',
    });
    expect(mocks.eq).toHaveBeenCalledWith('user_id', 'user-123');
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/dashboard');
  });

  it('does not block sign-in if syncing the Google avatar fails', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          app_metadata: { provider: 'google' },
          user_metadata: {
            picture: 'https://lh3.googleusercontent.com/a/avatar-2',
          },
        },
        session: {
          provider_token: 'ya29.token',
        },
      },
      error: null,
    });
    mocks.eq.mockResolvedValue({ error: { message: 'db unavailable' } });

    const res = await GET(request('code=google-code&next=%2Fdashboard'));

    expect(console.warn).toHaveBeenCalled();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/dashboard');
  });

  it('does not update profiles.avatar_url on non-OAuth PKCE exchanges', async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          app_metadata: { provider: 'google' },
          user_metadata: {
            avatar_url: 'https://lh3.googleusercontent.com/a/avatar-2',
          },
        },
        session: { provider_token: null },
      },
      error: null,
    });

    const res = await GET(request('code=reset-code&next=%2Freset-password'));

    expect(mocks.from).not.toHaveBeenCalled();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/reset-password');
  });
});
