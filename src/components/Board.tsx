import { Chessboard, type ChessboardOptions } from 'react-chessboard'

// The cburnett set (Colin M.L. Burnett, GPLv2+/BSD/GFDL). More sets come with board settings.
const PIECE_SET = 'cburnett'
const KEYS = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK']
const pieces = Object.fromEntries(
  KEYS.map((k) => [
    k,
    () => <img src={`/pieces/${PIECE_SET}/${k}.svg`} alt="" draggable={false} style={{ width: '100%', height: '100%', display: 'block' }} />,
  ]),
)

const notation = { fontFamily: 'var(--mono)', fontSize: '10px', fontWeight: 500 }

/** The app's chessboard: walnut squares from the theme tokens, shared piece set and notation style. */
export function Board(props: { options: ChessboardOptions }) {
  return (
    <Chessboard
      options={{
        pieces,
        darkSquareStyle: { backgroundColor: 'var(--sq-dark)' },
        lightSquareStyle: { backgroundColor: 'var(--sq-light)' },
        darkSquareNotationStyle: { ...notation, color: 'var(--sq-light)' },
        lightSquareNotationStyle: { ...notation, color: 'var(--sq-dark)' },
        animationDurationInMs: 180,
        boardStyle: { borderRadius: '2px', overflow: 'hidden' },
        ...props.options,
      }}
    />
  )
}
