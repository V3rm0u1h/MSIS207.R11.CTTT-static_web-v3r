import type { User } from 'firebase/auth';
import { useEffect, useId, useState } from 'react';
import { register, signIn, signOutUser, subscribeToAuth } from '../lib/firebase';
import type { Post } from '../types/post';
import { MediaUpload } from './MediaUpload';

export interface FanComposerProps {
  onPosted: (post: Post) => void;
}

/**
 * Sign-in + composer. Loaded lazily (React.lazy) so the Firebase SDK is not
 * in the bundle that paints the streak counter and table (LCP).
 */
export default function FanComposer({ onPosted }: FanComposerProps) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = { name: useId(), email: useId(), password: useId() };

  useEffect(() => subscribeToAuth(setUser), []);

  if (user === undefined) return <p className="muted">Checking sign-in…</p>;
  if (user) {
    return (
      <>
        <p>
          Signed in as <strong>{user.displayName ?? user.email}</strong>{' '}
          <button type="button" className="secondary" onClick={() => void signOutUser()}>
            Sign out
          </button>
        </p>
        <MediaUpload onPosted={onPosted} />
      </>
    );
  }

  const submit = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const text = (key: string) => {
      const value = data.get(key);
      return typeof value === 'string' ? value : '';
    };
    const email = text('email').trim();
    const password = text('password');
    const name = text('name').trim();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') await register(name, email, password);
      else await signIn(email, password);
    } catch {
      setError(mode === 'register' ? 'Could not create the account (password needs 6+ characters).' : 'Wrong email or password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="stack"
      aria-label={mode === 'register' ? 'Create an account' : 'Sign in to post'}
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget);
      }}
    >
      {mode === 'register' ? (
        <>
          <label htmlFor={ids.name}>Display name</label>
          <input id={ids.name} name="name" autoComplete="nickname" required maxLength={60} />
        </>
      ) : null}
      <label htmlFor={ids.email}>Email</label>
      <input id={ids.email} name="email" type="email" autoComplete="email" required />
      <label htmlFor={ids.password}>Password</label>
      <input id={ids.password} name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={6} />
      <button type="submit" disabled={busy}>
        {mode === 'register' ? 'Create account' : 'Sign in'}
      </button>
      <button type="button" className="secondary" onClick={() => setMode(mode === 'register' ? 'signin' : 'register')}>
        {mode === 'register' ? 'I already have an account' : 'Create an account instead'}
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}
