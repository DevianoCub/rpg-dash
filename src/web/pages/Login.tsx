import { useState } from 'react';
import type { FormEvent } from 'react';

interface LoginProps {
  onSubmit: (password: string) => void;
  busy: boolean;
  error: string | null;
}

export function Login({ onSubmit, busy, error }: LoginProps) {
  const [password, setPassword] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password) return;
    onSubmit(password);
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-mark" aria-hidden="true">◆</div>
        <div>
          <span className="eyebrow">Life RPG</span>
          <h1>Unlock the hub</h1>
          <p className="hint">Enter the password from <code>RPG_PASSWORD</code> on the host machine.</p>
        </div>

        <label className="field">
          <span>Password</span>
          <input
            type="password"
            value={password}
            autoFocus
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {error && <p className="edit-error">{error}</p>}

        <button type="submit" className="btn btn-primary full" disabled={busy || !password}>
          {busy ? 'Checking…' : 'Enter'}
        </button>
      </form>
    </div>
  );
}
