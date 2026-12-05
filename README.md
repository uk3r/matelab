# MateLab

A chess training site: review your Chess.com games with Stockfish, explained at your level; solve rated puzzles
and puzzles made from your own mistakes; and (soon) build and drill an opening repertoire.

Everything runs in your browser. Stockfish analyses on your own device, and accounts (email sign-in) keep your
puzzle rating, puzzles and settings in sync across devices.

## Run it locally

```sh
npm install
npm run dev
```

Then open http://localhost:5173.

## How it's built

- React + TypeScript + Vite
- [chess.js](https://github.com/jhlywa/chess.js) for the rules, [react-chessboard](https://github.com/Clariity/react-chessboard) for the board
- [Stockfish](https://stockfishchess.org/) 19 (WebAssembly build) for analysis, one engine per CPU core during reviews
- [Supabase](https://supabase.com/) for email-link sign-in and per-user data (Row Level Security; see `supabase/schema.sql`)
- Design system: [DESIGN.md](DESIGN.md)

## Credits

- **Stockfish:** the Stockfish developers, GPLv3
- **Puzzles:** the [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0
- **Opening names:** [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0
- **Piece sets:** see [public/pieces/CREDITS.md](public/pieces/CREDITS.md) (GPLv2+, Apache 2.0, MIT, AGPLv3+, CC BY 4.0)
- **Fonts:** Cormorant Garamond, Archivo and IBM Plex Mono, SIL Open Font License
- **Chess.com data:** via the public [Chess.com Published-Data API](https://www.chess.com/news/view/published-data-api)

MateLab is not affiliated with Chess.com or Lichess.

## License

[GNU AGPL-3.0](LICENSE). You may use, change and share this code; if you run a modified version as a website,
you must offer its source code to its users.
