import { useState } from 'react';
import { Leaf, X } from 'lucide-react';
import { basicAuth, requestApi } from '../api.js';

export default function AccountPage({ register, navigate, onSignIn }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const username = fields.get('username');
    const password = fields.get('password');
    const body = { username, password };

    setPending(true);
    setError('');
    try {
      // Registration creates the account first. Login then checks the credentials.
      if (register) await requestApi('/api/register', { method: 'POST', body });
      await requestApi('/api/login', { method: 'POST', body });

      // The account and Basic Auth header stay in React memory for this visit.
      const authorization = basicAuth(username, password);
      const [user, restaurants] = await Promise.all([
        requestApi('/api/user', { authorization }),
        requestApi('/api/owner/restaurants', { authorization }),
      ]);
      onSignIn({ ...user, authorization, restaurants });
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="account-page">
      <div className="account-shell">
        <header className="account-header">
          <button type="button" className="account-brand" disabled={pending} onClick={() => navigate('/')} aria-label="FoodFlow home">
            <Leaf size={25} strokeWidth={1.7} />
            <span>FoodFlow<span className="account-brand-dot">.</span></span>
          </button>
        </header>

        <div className="account-content">
          <section className="account-card" aria-labelledby="account-title">
            <button type="button" className="account-close" aria-label="Back to FoodFlow" disabled={pending} onClick={() => navigate('/')}>
              <X size={14} />
            </button>

            <div className="account-card-heading">
              <h1 id="account-title">{register ? 'Sign up' : 'Sign in'}</h1>
              <button type="button" className="account-link" disabled={pending} onClick={() => navigate(register ? '/login' : '/register')}>
                {register ? 'I have an account' : 'Create an account'}
              </button>
            </div>
            <p className="account-intro">
              {register ? 'Good food is just around the corner.' : 'Welcome back to your local favourites.'}
            </p>

            <form className="account-form" onSubmit={submit} aria-busy={pending}>
              <label>
                Username
                <input name="username" placeholder="Enter your username" autoComplete="username" maxLength={100} disabled={pending} required />
              </label>
              <label>
                Password
                <input name="password" type="password" placeholder={register ? 'Choose a password' : 'Enter your password'}
                  autoComplete={register ? 'new-password' : 'current-password'} disabled={pending} required />
              </label>
              {error && <p role="alert" className="account-error">{error}</p>}
              <button type="submit" className="account-submit" disabled={pending}>
                {pending ? 'Please wait...' : register ? 'Create account' : 'Sign in'}
              </button>
            </form>

            <button type="button" className="account-link account-browse" disabled={pending} onClick={() => navigate('/')}>
              Browse restaurants
            </button>
            <p className="account-footer">Local favourites. A little closer.</p>
          </section>
        </div>
      </div>
    </main>
  );
}
