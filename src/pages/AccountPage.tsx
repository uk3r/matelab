import { useState } from 'react'
import { loadGames, useGames } from '../lib/games'

/**
 * Account page. Until sign-up (Supabase) is connected, an "account" is your linked Chess.com
 * username, kept in this browser. Sign-up replaces the note below without changing the link step.
 */
export default function AccountPage({ onDone }: { onDone: () => void }) {
  const { username: saved, loading, error } = useGames()
  const [username, setUsername] = useState(saved)

  return (
    <main className="home account">
      <h1 className="home-greeting">Create your account.</h1>
      <p className="margin-note account-note">
        Sign-up with email is on its way. For now, link your Chess.com username and MateLab will load your games,
        save your puzzles and remember your settings in this browser.
      </p>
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
            {loading ? 'Linking' : 'Link account'}
          </button>
        </form>
        {error && <p className="error small">{error}</p>}
      </section>
    </main>
  )
}
