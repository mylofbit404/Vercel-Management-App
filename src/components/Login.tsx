import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { appLogin } from '../lib/session';
import { validatePassword, validateUsername } from '../lib/validation';

interface LoginProps {
  onSuccess: (password: string) => void | Promise<void>;
}

export function Login({ onSuccess }: LoginProps): JSX.Element {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);

  // check server app-login configured (no secrets returned); hide setup hint once configured
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/configured', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d: { configured?: boolean }) => { if (!cancelled) setConfigured(Boolean(d.configured)); })
      .catch(() => { if (!cancelled) setConfigured(null); });
    return () => { cancelled = true; };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    const usernameError = validateUsername(username);
    if (usernameError) { setError(usernameError); return; }
    const passwordError = validatePassword(password);
    if (passwordError) { setError(passwordError); return; }

    setBusy(true);
    const result = await appLogin(username.trim(), password);
    if (!result.ok) {
      setBusy(false);
      setError(result.error ?? 'Login failed');
      return;
    }
    try {
      await onSuccess(password);
    } catch {
      setError('Logged in, but the local vault could not be unlocked.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen" id="main">
      <section className="auth-card" aria-labelledby="login-title">
        <header className="auth-header">
          <span className="brand-mark" aria-hidden="true">VMA</span>
          <h1 id="login-title">Vercel Management App</h1>
          <p className="muted">Sign in to your control panel. Your Vercel API keys are encrypted on this device and sent only to this server's proxy.</p>
        </header>
        <form onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span className="field-label">Username</span>
            <input
              className="input"
              type="text"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
        {configured === false ? (
          <p className="auth-foot muted">No default password. Configure <code>APP_USERNAME</code> and <code>APP_PASSWORD</code> on the server. See Docs.</p>
        ) : null}
      </section>
    </main>
  );
}
