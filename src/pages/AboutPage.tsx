/** About: credits, privacy and source code. Linked from the footer on Home. */
export default function AboutPage({ repoUrl }: { repoUrl: string | null }) {
  return (
    <main className="home account about">
      <h1 className="home-greeting">About MateLab.</h1>
      <p className="margin-note account-note">
        A chess training site for reviewing your games, solving puzzles and learning openings. It’s free and
        open-source, and Stockfish runs on your own device.
      </p>

      <section className="sources">
        <div className="section-head"><span className="label">Privacy</span></div>
        <p className="body small">
          Without an account, everything stays in this browser. With an account, we store your email address and your
          MateLab data (Chess.com username, puzzle rating and history, your puzzles and your settings) with{' '}
          <a href="https://supabase.com" target="_blank" rel="noreferrer">Supabase</a>, and only you can read it.
          Your games are fetched from Chess.com’s public API and analysed in your browser, so they aren’t stored on our side.
          No ads, no tracking, nothing sold. To erase your MateLab data, sign in and use “Delete my data” on the
          Account page. To also remove your email from sign-in, open an issue on the GitHub repository.
        </p>
      </section>

      <section className="sources">
        <div className="section-head"><span className="label">Credits</span></div>
        <dl className="facts">
          <dt>Engine</dt><dd><a href="https://stockfishchess.org" target="_blank" rel="noreferrer">Stockfish</a>, GPLv3</dd>
          <dt>Puzzles</dt><dd><a href="https://database.lichess.org/#puzzles" target="_blank" rel="noreferrer">Lichess puzzle database</a>, public domain</dd>
          <dt>Openings</dt><dd><a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">lichess-org/chess-openings</a>, public domain; move popularity from the <a href="https://lichess.org/api#tag/Opening-Explorer" target="_blank" rel="noreferrer">Lichess masters explorer</a></dd>
          <dt>Pieces</dt><dd>Colin M.L. Burnett, Armando Hernandez Marroquin, Alexis Luengas, Maurizio Monge, pirouetti, therealqtpi, Nikolay Anzarov, James Faure (GPL, Apache, MIT, AGPL, CC BY)</dd>
          <dt>Rules</dt><dd><a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noreferrer">chess.js</a>, BSD</dd>
          <dt>Board</dt><dd><a href="https://github.com/Clariity/react-chessboard" target="_blank" rel="noreferrer">react-chessboard</a>, MIT</dd>
          <dt>Drills</dt><dd><a href="https://github.com/open-spaced-repetition/ts-fsrs" target="_blank" rel="noreferrer">ts-fsrs</a>, MIT</dd>
          <dt>Fonts</dt><dd>Cormorant Garamond, Archivo, IBM Plex Mono, SIL Open Font License</dd>
          <dt>Games</dt><dd>Chess.com Published-Data API</dd>
        </dl>
        <p className="label credit">MateLab is not affiliated with Chess.com or Lichess.</p>
      </section>

      <section className="sources">
        <div className="section-head"><span className="label">Source code</span></div>
        <p className="body small">
          MateLab is open-source under the GNU AGPL-3.0.{' '}
          {repoUrl ? <a href={repoUrl} target="_blank" rel="noreferrer">View the code on GitHub ↗</a> : 'The code will be linked here once it’s published.'}
        </p>
      </section>
    </main>
  )
}
