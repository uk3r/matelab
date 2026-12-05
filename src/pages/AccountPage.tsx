import { useState } from 'react'
import { deleteMyData, sendSignInLink, signOut, useSession } from '../lib/account'
import { loadGames, useGames } from '../lib/games'

/** Account page: email-link sign-in when signed out; your details and Chess.com link when signed in. */
export default function AccountPage({ onDone }: { onDone: () => void }) {
  const session = useSession()
  return session ? <SignedIn email={session.user.email ?? ''} onDone={onDone} /> : <SignIn />
}

function SignIn() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  if (state === 'sent') {
    return (
      <main className="home account">
        <h1 className="home-greeting">Check your inbox.</h1>
        <p className="margin-note account-note">
          We sent a sign-in link to <strong>{email}</strong>. Open it on this device and you’ll be signed in.
          It can take a minute; check spam if it doesn’t arrive.
        </p>
        <button className="link" onClick={() => setState('idle')}>Use a different email</button>
      </main>
    )
  }

  return (
    <main className="home account">
      <h1 className="home-greeting">Sign in or create an account.</h1>
      <p className="margin-note account-note">
        Enter your email and we’ll send you a link. No password needed. Your puzzle rating, your puzzles and your
        settings are saved to your account and follow you to any device.
      </p>
      <section className="sources">
        <div className="section-head">
          <span className="label">Email</span>
        </div>
        <form
          className="inline-form"
          onSubmit={async (e) => {
            e.preventDefault()
            setState('sending')
            setError(null)
            const err = await sendSignInLink(email)
            if (err) {
              setError(err)
              setState('idle')
            } else setState('sent')
          }}
        >
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email address" autoComplete="email" />
          <button type="submit" className="primary" disabled={state === 'sending' || !email.trim()}>
            {state === 'sending' ? 'Sending' : 'Send sign-in link'}
          </button>
        </form>
        {error && <p className="error small">{error}</p>}
      </section>
    </main>
  )
}

function SignedIn({ email, onDone }: { email: string; onDone: () => void }) {
  const { username: saved, loading, error } = useGames()
  const [username, setUsername] = useState(saved)

  return (
    <main className="home account">
      <h1 className="home-greeting">Your account.</h1>
      <dl className="facts">
        <dt>Signed in as</dt>
        <dd className="mono">{email}</dd>
      </dl>
      <section className="sources">
        <div className="section-head">
          <span className="label">Chess.com username</span>
        </div>
        <form
          className="inline-form"
          onSubmit={async (e) => {
            e.preventDefault()
            await loadGames(username)
            onDone()
          }}
        >
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" aria-label="Chess.com username" />
          <button type="submit" className="primary" disabled={loading || !username.trim()}>
            {loading ? 'Linking' : saved ? 'Update' : 'Link account'}
          </button>
        </form>
        {error && <p className="error small">{error}</p>}
      </section>
      <div className="actions">
        <button className="account-signout" onClick={() => void signOut()}>Sign out</button>
        <button
          className="ghost danger"
          onClick={async () => {
            if (!window.confirm('Delete your saved MateLab data (puzzle rating, puzzles, settings, Chess.com link) from your account? This can’t be undone.')) return
            const err = await deleteMyData()
            if (err) window.alert(`Couldn’t delete: ${err}`)
          }}
        >
          Delete my data
        </button>
      </div>
    </main>
  )
}
