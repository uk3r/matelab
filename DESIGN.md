# MateLab design system

The look is "Clubhouse + Scoresheet": the fonts and backgrounds of a members' chess club (a serif type, espresso or linen grounds, brass accents, coach notes set like a book) on a walnut board, with moves kept in a scoresheet table. Every page and component follows this file. When code and this file disagree, fix one of them on purpose; don't let them drift apart.

Sources: `src/index.css` (tokens and base controls), `src/App.css` (layout and components), `src/components/Board.tsx` (board), `src/lib/review.ts` and `src/components/ClassMark.tsx` (move classes).

---

## 1. Principles

- **Print, not app.** Use hairline rules, type and whitespace instead of cards, shadows and pills. No gradients, no glows, no rounded "bubbles".
- **Brass is the only accent.** Use it for the current or selected item, links, primary actions and good outcomes. Red is only for errors and losses.
- **Serif speaks, mono records.** The serif (Cormorant) is for things a person would say: headlines, the wordmark, big numbers. Mono (Plex Mono) is for data: moves, ratings, evals, labels. The sans (Archivo) is for body text and controls.
- **Both themes always.** Every color comes from a token, so dark and light change together.

## 2. Color tokens

These are set on `[data-theme]` on `<html>`. Dark is the default, and `prefers-color-scheme` decides the first visit.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#17110d` espresso | `#f3ebde` linen | page background |
| `--bg-sunk` | `#110c09` | `#eadfcd` | inputs, textareas |
| `--row-hi` | `#241910` | `#ece0cb` | hovered or current row |
| `--tx` | `#efe4d2` | `#2a1c12` | main text |
| `--mu` | `#a8957d` | `#76614e` | secondary text, labels, inactive tabs |
| `--faint` | `#6f604f` | `#b4a18b` | decoration only (nav "·") |
| `--rule` | `#33261d` | `#e0d2bd` | hairline dividers, input borders |
| `--rule-strong` | `#4c3a2b` | `#cbb698` | button borders, scrollbars |
| `--brass` | `#c8a04a` | `#94701f` | accent (see Principles) |
| `--on-brass` | `#17110d` | `#fbf6ec` | text on brass fills |
| `--red` | `#e0614f` | `#b03a2b` | wrong answers, losses, rating drops |
| `--sq-light` | `#d9bf94` | `#ecd6ae` | light squares |
| `--sq-dark` | `#8b5e3c` | `#a8784f` | dark squares |
| `--sq-hi` | `#c9a74f` | `#d9b75a` | last-move tint (mixed with transparent) |
| `--eval-white` / `--eval-black` | `#efe4d2` / `#0d0907` | `#fbf6ec` / `#2a1c12` | eval bar, eval graph, piece-color dots |

| `--badge-ink` | `#fff` | `#fff` | text on the move-class badge |
| `--arrow-best` | green, 85% | darker green, 82% | "best was" arrow |
| `--arrow-engine` | blue, 80% | darker blue, 78% | live engine arrow |

**Move classes:** tokens `--cls-*` (light-mode values are darker for contrast on linen). `CLASS_INFO` in `review.ts` refers to the tokens, and `ClassMark.tsx` draws the marks. Colors follow meaning: blue-green = brilliant, blue = great, greens = good moves (lighter means weaker), brown = book, gray = forced, yellow → orange → red = errors, rose = missed win.

| Class | Token | Dark | Light | Mark | Meaning |
|---|---|---|---|---|---|
| Brilliant | `--cls-brilliant` | `#2bb3a3` | `#12877a` | !! | A sound sacrifice (best or nearly best) when the game wasn't already won |
| Great | `--cls-great` | `#5b93d6` | `#2f65ad` | ! | The only good move, or one that swings the result |
| Best | `--cls-best` | `#6fb04e` | `#3f8a26` | ★ | The engine's top move |
| Excellent | `--cls-excellent` | `#8dbb63` | `#5a8f2e` | thumbs-up icon | Loses under 2% winning chances |
| Good | `--cls-good` | `#a3b483` | `#6f8250` | check icon | Loses 2–5% |
| Book | `--cls-book` | `#b08a5e` | `#8a6436` | open-book icon | Known opening theory (Lichess chess-openings list, `public/openings.json`) |
| Forced | `--cls-forced` | `#8f8679` | `#776e62` | □ | The only legal move |
| Inaccuracy | `--cls-inaccuracy` | `#e3b62e` | `#a87f00` | ?! | Loses 5–10% |
| Mistake | `--cls-mistake` | `#e7832f` | `#c0581a` | ? | Loses 10–20% |
| Miss | `--cls-miss` | `#e0604a` | `#b8402c` | × | Fails to punish the opponent's error |
| Missed win | `--cls-missed-win` | `#d0507a` | `#a8325c` | − | Lets a forced mate or decisive shot go |
| Blunder | `--cls-blunder` | `#d9362b` | `#a91f17` | ?? | Loses 20% or more |

Icons are lucide line icons drawn in the class color, never emoji. The scoresheet marks Brilliant, Great, Inaccuracy and the four error classes; the tally lists all twelve. Errors (`ERROR_CLASSES`: mistake, miss, missed win, blunder) get the scoresheet rule, graph dots and coaching.

## 3. Typography

| Role | Font | Size and weight | Where |
|---|---|---|---|
| Wordmark | Cormorant Garamond | 26px / 600 | masthead |
| Big number | Cormorant | 64px (rating), 44px (rating change) / 500 | puzzles |
| Headline, accuracy, lesson count | Cormorant | 27px / 500, line-height 1.1 | move note, puzzle status, player rows, lessons |
| Nav, W/L/½ | Cormorant | 18px / 500–600 | masthead tabs, game list |
| Margin note | Cormorant *italic* | 1.08rem | coach tip, beside a brass rule |
| Body | Archivo | 15px root; **0.8 / 0.875 / 0.95rem** only | notes, lists |
| Controls and inputs | Archivo | 0.875rem / 500 | buttons, inputs |
| Label | IBM Plex Mono | 10.5px / uppercase / 0.09em tracking / `--mu` | section heads and table headers: always the `.label` class |
| Data | Plex Mono | 0.8rem | moves, ratings, evals, metadata |

**Serif scale:** 18 / 27 / 44 / 64px. **Body scale:** 0.8 / 0.875 / 0.95rem. Don't add new sizes.
| Board coordinates | Plex Mono | 10px / 500, in the opposite square's color | board edges |

The fonts come from `@fontsource`: Cormorant 500, 600 and 500-italic; Archivo 400 and 500; Plex Mono 400 and 500. Don't use a weight that isn't loaded.

## 4. Spacing and shape

- **Scale:** 4 / 8 / 12 / 16 / 24 / 36px for every gap, padding and margin. 1–2px is allowed only for hairline nudges.
- **Page:** masthead padding 16px × 24px. Grid padding 24px 24px 36px with 36px column gaps.
- **Column rhythm:** the report column stacks sections 24px apart; the sidebar uses 12px gaps, plus 16px above each new section head.
- **Section head:** a label above a 1px `--rule` line (8px below the text, 12px margin under the line).
- **Rows:** game rows have 8px vertical padding, scoresheet cells 4px × 8px, theme rows 4px.
- **Radius:** 2px for buttons, inputs and the board; 1px for small swatches (eval bar, ticks, piece dots); fully round only for the error badge and graph dots.
- **Lines:** 1px hairlines everywhere. Brass rules mark what's selected (see Section 6).

## 5. Board and pieces

- **Library:** react-chessboard 5 (`Board.tsx` wrapper). Rules come from chess.js; analysis from Stockfish 19 lite (single-thread WASM, one worker per core during review).
- **Squares:** `--sq-light` and `--sq-dark` (walnut). 2px board radius.
- **Pieces:** cburnett SVGs in `public/pieces/cburnett/` (GPLv2+/BSD/GFDL), with no drop shadow.
- **Animation:** 180ms everywhere (set once in `Board.tsx`).
- **Last move:** `--sq-hi` mixed with transparent. Brilliant, great, inaccuracy and error moves are tinted in their class color instead. A round badge with the class mark (`--badge-ink` on the class color) sits on the top-right corner of the destination square.
- **Hint square:** 3px brass inset ring.
- **Eval bar:** 26px wide on the board's left. The label is horizontal mono at 10.5px/500, in the leading side's ink, at that side's end. It shows one decimal with no sign ("2.5"), and mates as "M3".
- **Interaction** (`Board.tsx`, whenever a page passes a FEN and `onPieceDrop`):
  - **Click to move:** clicking a piece of the side to move selects it (its square gets `--sq-hi` at 55%). Legal moves show a solid dot (28% of the square) and captures a ring around the target piece (94% circle, ring about 15% of its radius, with a gap to the piece), both in `--move-hint`. Clicking a dot or ring moves; clicking the piece again or any other square deselects.
  - **Drag:** the piece lifts on press (activation distance 0), follows the pointer at its normal size, and leaves no ghost. Dots and rings show while dragging, and dropping on the start square counts as a click.
  - **Right-click highlight:** a right-click (not an arrow drag) toggles a `--sq-mark` overlay (bright red at 80%, a deeper red in light mode) on that square. You can mark several squares; any left-click on the board, any drag or any move clears them.
  - **Drawn arrows** (right-drag) appear only on release; there's no preview while dragging.
- **Board size:** one token, `--board-size: min(100%, 100vh − 110px, 1000px)` (`App.css`) for the board plus eval bar, which fills the height under the masthead. Puzzles caps at `100vh − 170px` to leave room for its headline. On 1440×900 the boards are 752px (Review) and 730px (Puzzles).

## 6. Components and states

**Buttons** (`index.css`)
- Default: transparent, 1px `--rule-strong` border, 2px radius, 6px × 14px padding; the border turns brass on hover.
- `.primary`: brass fill with `--on-brass` text. Use one per area, for the main action only.
- `.ghost`: no border; the icon or text turns brass on hover (board controls, theme toggle).
- `.link`: bare brass text, underlined on hover.
- Disabled: 45% opacity.

**Selection patterns** (all brass)
- *Underline* for tabs: masthead nav, `.text-tabs`.
- *Left rule* for list items, always **2px**: `.theme-index`, `.game-row.on` and the margin note in brass; scoresheet error rows in the class color.
- *Fill* for the current move: `.ss-move.on`, `.variation-moves button.on`.

**Inputs:** `--bg-sunk` background, 1px `--rule` border, 2px radius, and a 1px brass outline on focus.

**Text blocks:** `.note` (label → headline → body → margin note); `.facts` (a `dl` grid of muted terms and values); `.tally` (a mono table).

**Icons:** lucide-react at the default stroke width, colored `--mu`, turning `--tx` on hover.

## 7. Layout

- **Masthead:** wordmark, then a 28px brass rule, then the serif nav (separated by "·"), with the theme toggle pushed to the right.
- **Home page:** one centered column (max 960px, 36px padding and gaps). It holds a serif greeting at 44px; the section index (a brass top rule, a hairline between entries, a 27px serif title, a muted one-line note, and a brass mono figure on the right, with "Coming soon" sections in `--faint`); then **Recent games**: your three latest games in a 3-column grid (one column ≤720px). Each has a non-interactive board (no coordinates, from your side) showing a position after move 10, chosen from the game URL so it stays the same each visit, with a W/L/½ line underneath. With no username saved, this area shows a "Create an account" link instead.
- **Game picker (Review, when no game is open or after "← Games"):** the same centered column, with a 44px serif heading, the username form, and then one section per time control, **sorted by how many games you've played** (ties go bullet → blitz → rapid → daily). Each section has a 27px serif title over a brass rule with a mono count, its 8 newest games in two columns, and "Show all n". Below that come Upload PGN / Paste PGN / Analyze a position.
- **Account page:** the same column at 640px max. Until Supabase sign-up exists, "account" means a linked Chess.com username stored in this browser.
- Games load once into a shared store (`lib/games.ts`), automatically for a saved username.
- **Working pages (Review, Puzzles): two columns,** `minmax(0,1fr) | 400px`. The board is on the left and the report on the right, where the report is sticky and scrolls on its own. No left sidebar: filters and modes go at the top of the report column, and a "← Games" link returns to Home.
- **≤960px:** one column (board → report), with nothing sticky.
- **≤520px:** the masthead wraps and the brass rule is hidden.
- Nav: Home · Review · Openings · Puzzles. All pages stay mounted; switching tabs only hides them.
- **Openings index:** the centered column with a 44px serif heading, a search input (name or ECO code; results are ruled rows with a 19px serif name, a mono ECO code and the numbered moves), then "From your games" (the families you play, with a mono W/D/L tally and score), then A–Z sections (27px serif letter over a brass rule, mono count) with the families in three columns (two at ≤720px).
- **Opening page:** board | report like Review. The report has "← Openings" and the step controls, a note (brass ECO · family label, serif headline), the scoresheet, **Variations**, Transpositions, other lines with the same name, and Your games. Opening pages have links (`#/openings/<name>`, `/<n>` for the nth line of a shared name); other tabs keep the address bare.
- **Variation tree:** nested text with 1px `--rule` indent guides and lucide chevrons in `--mu`. Named entries are links (name without the family prefix, then the moves in mono `--mu`, then a mono count of lines below on the right). Where theory splits without a name, an italic brass "Splits n ways" previews that position; the previewed entry gets the 2px brass left rule. Each named entry ends with progress marks in small mono letters (L learned, P practiced, D drilled: in a repertoire and every one of your moves drilled), `--mu` until done, then brass.
- **Opening page modes:** `.text-tabs` under the report-top: Overview · Learn · Practice · Drill.
- **Repertoire builder** (`#/openings/repertoire-white` / `-black`, listed first on the Openings index as "Your repertoire"): board | report. White · Black as text tabs; a note with the position (label: after which move, your move or theirs, a "Casual"-style **Off book** tag when off book), what you play or are prepared for, the opening as a margin note, and Undo / Replace / Remove actions. Below: your move or prepared replies, **Book moves** (rows like Continuations: mono move, muted name, the masters percentage in brass mono, line count; rows in the repertoire keep the 2px brass left rule; "Add all" for their replies; "Add the line to …" for a deeper named line), **From your games** suggestions (Add · Show · Skip), the scoresheet, and the whole repertoire as a nested move tree. Book moves are drawn as brass arrows (six at most).
- **Add to repertoire:** a row of links under the opening's headline (Overview) and a button when a Learn line ends; a clash with your own move offers "Replace …".
- **Practice:** the same `.facts` grid (Side, Line, Opponent, Book depth, Start, Level). The level picker is a row of mono figures (400 … 2800), the current one underlined in brass; settings lock during a game. The coach note shows the move, In book / Out of book, and the opening reached as a margin note; game events (you left the book, the bot left it, a trap, punished or missed) are a list with a 2px left rule (brass for good, `--cls-mistake` for slips). "Your results" is a mono `.tally` of won/drawn/lost per level.
- **Learn:** the board faces your side and only takes moves; the report has a `.facts` grid (Side: White · Black; Lines: This line · All variations · Random), then the coach note (label in brass, or `--cls-blunder` for a wrong guess; serif headline; body; one `.primary` action). A wrong guess tints its squares in `--cls-blunder`; "Show the move" draws a brass arrow; while exploring, Stockfish's reply is the engine arrow. Below: **Continuations** at a split (rows with the 2px brass left rule on hover, eval in brass mono on the right, line count under it), **Traps & punishments** (their move in `--cls-mistake` mono, your punishment in brass mono, a "Try it" link), **Stockfish** alternatives in a mono `.tally`, the scoresheet, and "Choose a line" (the variation tree, whose names pick the line).
- **Drill** (the opening page's Drill tab, and `#/openings/drill` for the whole repertoire, linked from "Your repertoire" as a brass "Drill now (n due)"): board | report. The board faces the card's side; their last move plays after a beat with the last-move tint. The note shows the scope and card counts; the coach note is labeled New card / Review / Trap · side, with the moves so far in mono. A right move offers Hard · **Good** · Easy (Enter = Good); a wrong one tints its squares in `--cls-blunder`, draws the right move as a brass arrow, and counts as Again. Done: cards drilled, right first time, when the next is due. Traps from Learn have an "Add to drills" link. Home's Openings entry shows "n due" as its brass figure.
- **Your openings report** (`#/openings/report`, the last row of "Your repertoire" on the index): the centered column with a back link, 44px serif heading and White · Black text tabs. A summary note (brass label with the game count, serif headline with the share that stayed in the repertoire, a `.facts` grid with the W/D/L tally in and out of it). **Where you leave your repertoire**: ruled rows, most games first, as a serif sentence ("You played Nc3; your repertoire has Nf3." or "Unprepared: 1… d5", their move in `--cls-mistake` mono, yours in brass mono), the tally on the right, the position in muted mono, then Show · Add a reply · Drill links. With no repertoire, the lines you play most with "Add to repertoire". **Lines that cost you points**: named lines with 3+ games, worst score first; the tally in `--cls-mistake` under 40%, brass from 60%; Practice · Drill links.
- Addresses may carry a query: `?tab=learn|practice|drill&side=w|b` on an opening page, `?at=<moves>` on the repertoire builder and drill (a drill from that position).
- The puzzle theme list sits in the report column as wrapped text tabs with a brass underline.

---

## 8. Decisions log

**2026-12-04: audit fixes (all approved)**
- Kept **react-chessboard** rather than chessground; it handles custom pieces and square colors.
- Move-class and arrow colors became theme tokens. The class set grew to 12 (Brilliant, Book, Forced and Missed win were added), with line-icon marks instead of "!?" and emoji.
- Type, spacing, rule-width and board-size scales were set (Sections 3–5). Tables use `.label`. Removed the `!important`s, the inline margin and the unused tokens. Darkened light-mode `--mu` to about 5:1 contrast.
- The sticky offset needed no change: the masthead only wraps at ≤520px, where nothing is sticky.

**2026-12-04: Home page and two-column layout (approved)**
- Added a Home page with the section index and the games list. Review and Puzzles dropped the left sidebar and use board | report. The eval bar is 26px wide with a horizontal short label.

**2026-12-04: game picker and recent games (approved with changes)**
- Review opens to a game picker with time-control sections ordered by how much you play each. Home shows the 3 latest games with mini boards, or a create-account link when signed out.

**2026-12-04: time control labels (approved)**
- Time controls are spelled out ("10 min", "3 min + 2 sec", "30 sec", "1 day per move"). Home puts the capitalized type in front ("Rapid · 10 min · Dec 4"); picker rows show only the length, since the section names the type. Unrated games get a small uppercase "Casual" tag (hairline border, `--mu`).

**2026-12-04: Openings, phase 1 (approved)**
- Added the Openings tab: an A–Z index with search and "From your games", and a page for every named Lichess line with its variation tree, transpositions and your record. The opening name in Review's report links to its page; the Home entry is no longer "Coming soon".
- Data: `tools/build_openings.mjs` also writes `public/openings-index.json` (every named line with its moves, and lines that reach the same position by another move order).
- Back links (`.back-link`) no longer wrap on phones.

**2026-12-04: Your openings report (approved)**
- Your Chess.com games replayed against your repertoire: where each game left it (your different move or an unprepared reply), with your score in and out of it, and named lines by score. Links open the builder at that position, a drill from there, or an opening's Practice and Drill tabs. No new storage.

**2026-12-04: Openings, phase 5: Drills (approved)**
- Spaced repetition with ts-fsrs (MIT): each of your repertoire moves is a card, plus trap cards added from Learn. Due cards first, then up to 10 new a day (shallowest first, shuffled within a depth so every reply comes up). One learning step: a right answer on a new card is due in days; a miss returns once in the session. A card resets if you change your move there. Synced as `user_data.opening_cards`.

**2026-12-04: Openings, phase 4: Repertoire (approved)**
- White and Black repertoires kept by position (your one move on your turn, every prepared reply on theirs), built on the board with book moves offered, from your Chess.com games, or added from opening pages and Learn. Synced as `user_data.repertoire`.

**2026-12-04: Openings, phase 3: Practice (approved)**
- Practice against Stockfish at 400–2800 in 200-point steps (UCI_Elo from 1400; weighted weak choices below), with opponent behavior (chosen line, any book line, popular first, realistic, walks into traps), book depth and start point. Results are filed per variation reached and level; "Review this game" opens it in Review.
- "Popular first" uses masters move counts saved once into `public/openings-popularity.json` by `tools/build_popularity.mjs` (the Lichess players database now needs a key; the masters one doesn't).

**2026-12-04: Openings, phase 2: Learn (approved)**
- Learn mode with Stockfish: plain-language move ideas, guess-your-move with explanations for wrong guesses, your own ideas evaluated, split points with an eval per continuation, traps found among the opponent's natural mistakes (with a punish-it quiz), transpositions, and lines-learned progress (synced as `opening_progress`).
- The opening page gained an Overview tab next to Learn, to keep the phase 1 page.

**2026-12-04: board interaction (approved)**
- Added click-to-move with legal-move dots and capture rings. Dragging lifts the piece immediately, at normal size and with no ghost, and drawn arrows show only on release.

**2026-12-04: right-click square highlights (approved)**
- A right-click toggles a red overlay on a square; any left-click or move clears it.

**2026-12-04: bigger board, stronger highlight (approved)**
- The step controls moved from under the board to the top of the report column, next to "← Games". The masthead is 52px tall, the page padding 16px and the board column gaps 8px. Right-click highlights use `--sq-mark`.

**2026-12-04: puzzle feedback and explanations (approved)**
- **Correct move:** a green ✓ badge (`--cls-best`) on the destination square and a green tint on the move. "Correct, keep going." until the last move, then "Solved."
- **Wrong move:** a red ✕ badge (`--cls-blunder`) and red tint for 0.9s, then the piece slides back. Input is locked meanwhile.
- **Progress pips:** next to the puzzle headline, 12×4px bars, one per move to find (only when there's more than one). They're `--rule-strong` when empty, `--cls-best` when found and faded `--cls-blunder` when missed after Show solution.
- **Move note:** above the actions in the report column. A label "Correct · Rxd5" or "Not quite · Kh7" in the class color sits over a serif italic margin note with a 2px rule in the same color.
- **Walk-through:** in the Result section, every move of the solution. Your moves get an explanation in serif italic; replies are muted mono.
- **Explanation rules** (`lib/explain.ts`), in priority order: mate → promotion → forced mate (≤4) → fork → winning capture or sequence (counting the final recapture) → sacrifice → favorable trade when ahead → check → material won later → "only move that keeps the advantage". Wrong moves get a depth-12 Stockfish reply and are described as allowing mate, dropping a piece, a bad grab, "playable but weaker" or "lets the advantage slip". The text never names the correct move.

**2026-12-04: accounts (approved, email link only)**
- **Top bar:** "Sign in" in serif `--mu`, right-aligned before the theme toggle. When signed in it becomes a 30px circle with a brass hairline and the email's initial, which fills brass on hover. It opens the Account page.
- **Account page** (the same 640px column): signed out, it shows "Sign in or create an account.", a margin note and an email form ("Send sign-in link"), then "Check your inbox." Signed in, it shows "Your account.", the email in a facts list, the Chess.com username form and a Sign out button.
- **Data:** `supabase/schema.sql` holds one `user_data` row per user, with RLS limiting each user to their own row. `lib/account.ts` merges the row into localStorage before the app renders, pushes changes to synced keys 0.8s later, and on sign-out clears this browser's copy.

**2026-12-04: board & pieces settings (approved)**
- **Settings page** (`pages/SettingsPage.tsx`): opened from the top-bar account menu ("Board & pieces"). It uses the working-page layout, with a live, movable preview board on the left and options on the right.
- **Account menu:** clicking the "Sign in" text or the initial circle opens a dropdown (`--bg`, `--rule-strong` border, brass top rule) with the email, then Board & pieces, Account (or Sign in) and Sign out.
- **Board colors:** six themes set via `:root[data-board=…]`, each overriding `--sq-light`, `--sq-dark` and `--sq-hi`: walnut (default; follows light/dark), brown, green, blue, slate, rosewood. They're shown as 3-column swatch tiles with a 2×2 square sample, and the selected tile gets a brass border.
- **Piece sets:** 10 sets in `public/pieces/<set>/` with licenses in `public/pieces/CREDITS.md`, shown as tiles with a white knight and black queen. Non-commercial and unlicensed sets are excluded on purpose, and mono is excluded because it uses one design for both colors.
- **Display:** coordinates inside, outside (a 14px mono gutter left and bottom) or off; animation fast 100ms, normal 180ms or off; last-move highlight on/off (move-quality and right/wrong tints always show); legal-move dots on/off.
- Stored in `matelab.boardSettings` and synced to the account under `settings.board`.
