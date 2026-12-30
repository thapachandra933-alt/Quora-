export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessPosition {
  board: (ChessPiece | null)[]; // 64 squares: 0 = a8 ... 63 = h1
  turn: PieceColor;
  castling: CastlingRights;
  epSquare: number; // -1 if none
  halfmove: number;
  fullmove: number;
}

export interface ChessMove {
  from: number;
  to: number;
  piece: PieceType;
  color: PieceColor;
  captured?: PieceType;
  promotion?: PieceType;
  isCastleKing?: boolean;
  isCastleQueen?: boolean;
  isEnPassant?: boolean;
}

export interface ChessBotTier {
  elo: 600 | 1000 | 1400 | 1800 | 2200;
  label: string;
  tagline: string;
  depth: number;
  noise: number;
}

export const CHESS_BOT_TIERS: ChessBotTier[] = [
  { elo: 600, label: '600 · Novice', tagline: 'Relaxed beginner bot', depth: 1, noise: 180 },
  { elo: 1000, label: '1000 · Casual', tagline: 'Balanced club warm-up', depth: 2, noise: 75 },
  { elo: 1400, label: '1400 · Club', tagline: 'Solid tactical play', depth: 2, noise: 20 },
  { elo: 1800, label: '1800 · Expert', tagline: 'Sharp positional play', depth: 3, noise: 6 },
  { elo: 2200, label: '2200 · Master', tagline: 'Deep calculating engine', depth: 3, noise: 0 },
];

export const INITIAL_CHESS_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';

export function squareToCoord(sq: number): { rank: number; file: number } {
  return { rank: Math.floor(sq / 8), file: sq % 8 };
}

export function coordToSquare(rank: number, file: number): number {
  return rank * 8 + file;
}

export function squareName(sq: number): string {
  if (sq < 0 || sq > 63) return '-';
  const { rank, file } = squareToCoord(sq);
  return `${FILES[file]}${8 - rank}`;
}

export function parseSquareName(name: string): number {
  if (!name || name === '-' || name.length < 2) return -1;
  const f = FILES.indexOf(name[0].toLowerCase());
  const rNum = Number(name[1]);
  if (f < 0 || !Number.isFinite(rNum) || rNum < 1 || rNum > 8) return -1;
  return (8 - rNum) * 8 + f;
}

export function parseFen(fen: string): ChessPosition {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const board: (ChessPiece | null)[] = new Array(64).fill(null);

  const rows = placement.split('/');
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else {
        const lower = ch.toLowerCase() as PieceType;
        if ('pnbrqk'.includes(lower) && f < 8) {
          board[r * 8 + f] = {
            color: ch === ch.toUpperCase() ? 'w' : 'b',
            type: lower,
          };
          f++;
        }
      }
    }
  }

  const turn: PieceColor = parts[1] === 'b' ? 'b' : 'w';
  const castleStr = parts[2] || '-';
  const castling: CastlingRights = {
    wK: castleStr.includes('K'),
    wQ: castleStr.includes('Q'),
    bK: castleStr.includes('k'),
    bQ: castleStr.includes('q'),
  };
  const epSquare = parseSquareName(parts[3] || '-');
  const halfmove = Math.max(0, Number(parts[4] ?? 0) || 0);
  const fullmove = Math.max(1, Number(parts[5] ?? 1) || 1);

  return { board, turn, castling, epSquare, halfmove, fullmove };
}

export function serializeFen(pos: ChessPosition): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[r * 8 + f];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }

  let castle = '';
  if (pos.castling.wK) castle += 'K';
  if (pos.castling.wQ) castle += 'Q';
  if (pos.castling.bK) castle += 'k';
  if (pos.castling.bQ) castle += 'q';
  if (!castle) castle = '-';

  const ep = pos.epSquare >= 0 ? squareName(pos.epSquare) : '-';
  return `${rows.join('/')} ${pos.turn} ${castle} ${ep} ${pos.halfmove} ${pos.fullmove}`;
}

export function clonePosition(pos: ChessPosition): ChessPosition {
  return {
    board: pos.board.map((p) => (p ? { ...p } : null)),
    turn: pos.turn,
    castling: { ...pos.castling },
    epSquare: pos.epSquare,
    halfmove: pos.halfmove,
    fullmove: pos.fullmove,
  };
}

export function isSquareAttacked(
  board: (ChessPiece | null)[],
  targetSq: number,
  byColor: PieceColor
): boolean {
  const { rank, file } = squareToCoord(targetSq);

  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1; // attacker pawn sits one rank "behind" target
  const pawnRank = rank + pawnDir;
  if (pawnRank >= 0 && pawnRank < 8) {
    for (const df of [-1, 1]) {
      const pf = file + df;
      if (pf >= 0 && pf < 8) {
        const p = board[pawnRank * 8 + pf];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, df] of knightOffsets) {
    const nr = rank + dr;
    const nf = file + df;
    if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
      const p = board[nr * 8 + nf];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let df = -1; df <= 1; df++) {
      if (dr === 0 && df === 0) continue;
      const kr = rank + dr;
      const kf = file + df;
      if (kr >= 0 && kr < 8 && kf >= 0 && kf < 8) {
        const p = board[kr * 8 + kf];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal rays (rook, queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, df] of ortho) {
    let r = rank + dr;
    let f = file + df;
    while (r >= 0 && r < 8 && f >= 0 && f < 8) {
      const p = board[r * 8 + f];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      f += df;
    }
  }

  // Diagonal rays (bishop, queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, df] of diag) {
    let r = rank + dr;
    let f = file + df;
    while (r >= 0 && r < 8 && f >= 0 && f < 8) {
      const p = board[r * 8 + f];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      f += df;
    }
  }

  return false;
}

export function findKingSquare(
  board: (ChessPiece | null)[],
  color: PieceColor
): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === color && p.type === 'k') return i;
  }
  return -1;
}

export function isInCheck(pos: ChessPosition, color: PieceColor): boolean {
  const kSq = findKingSquare(pos.board, color);
  if (kSq < 0) return false;
  return isSquareAttacked(pos.board, kSq, color === 'w' ? 'b' : 'w');
}

function generatePseudoMoves(pos: ChessPosition): ChessMove[] {
  const moves: ChessMove[] = [];
  const us = pos.turn;
  const them: PieceColor = us === 'w' ? 'b' : 'w';

  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p || p.color !== us) continue;
    const { rank, file } = squareToCoord(sq);

    if (p.type === 'p') {
      const dir = us === 'w' ? -1 : 1;
      const startRank = us === 'w' ? 6 : 1;
      const promoRank = us === 'w' ? 0 : 7;

      const oneStepRank = rank + dir;
      if (oneStepRank >= 0 && oneStepRank < 8) {
        const oneSq = coordToSquare(oneStepRank, file);
        if (!pos.board[oneSq]) {
          if (oneStepRank === promoRank) {
            for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
              moves.push({ from: sq, to: oneSq, piece: 'p', color: us, promotion: promo });
            }
          } else {
            moves.push({ from: sq, to: oneSq, piece: 'p', color: us });
            if (rank === startRank) {
              const twoSq = coordToSquare(rank + dir * 2, file);
              if (!pos.board[twoSq]) {
                moves.push({ from: sq, to: twoSq, piece: 'p', color: us });
              }
            }
          }
        }

        // Captures + En Passant
        for (const df of [-1, 1]) {
          const cf = file + df;
          if (cf < 0 || cf >= 8) continue;
          const capSq = coordToSquare(oneStepRank, cf);
          const target = pos.board[capSq];
          if (target && target.color === them) {
            if (oneStepRank === promoRank) {
              for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
                moves.push({
                  from: sq,
                  to: capSq,
                  piece: 'p',
                  color: us,
                  captured: target.type,
                  promotion: promo,
                });
              }
            } else {
              moves.push({
                from: sq,
                to: capSq,
                piece: 'p',
                color: us,
                captured: target.type,
              });
            }
          } else if (capSq === pos.epSquare) {
            moves.push({
              from: sq,
              to: capSq,
              piece: 'p',
              color: us,
              captured: 'p',
              isEnPassant: true,
            });
          }
        }
      }
      continue;
    }

    if (p.type === 'n') {
      const knightOffsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, df] of knightOffsets) {
        const nr = rank + dr;
        const nf = file + df;
        if (nr < 0 || nr >= 8 || nf < 0 || nf >= 8) continue;
        const to = coordToSquare(nr, nf);
        const target = pos.board[to];
        if (!target || target.color === them) {
          moves.push({
            from: sq,
            to,
            piece: 'n',
            color: us,
            captured: target?.type,
          });
        }
      }
      continue;
    }

    if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
      const dirs: number[][] = [];
      if (p.type === 'b' || p.type === 'q') {
        dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      }
      if (p.type === 'r' || p.type === 'q') {
        dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      }
      for (const [dr, df] of dirs) {
        let nr = rank + dr;
        let nf = file + df;
        while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
          const to = coordToSquare(nr, nf);
          const target = pos.board[to];
          if (!target) {
            moves.push({ from: sq, to, piece: p.type, color: us });
          } else {
            if (target.color === them) {
              moves.push({
                from: sq,
                to,
                piece: p.type,
                color: us,
                captured: target.type,
              });
            }
            break;
          }
          nr += dr;
          nf += df;
        }
      }
      continue;
    }

    if (p.type === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let df = -1; df <= 1; df++) {
          if (dr === 0 && df === 0) continue;
          const nr = rank + dr;
          const nf = file + df;
          if (nr < 0 || nr >= 8 || nf < 0 || nf >= 8) continue;
          const to = coordToSquare(nr, nf);
          const target = pos.board[to];
          if (!target || target.color === them) {
            moves.push({
              from: sq,
              to,
              piece: 'k',
              color: us,
              captured: target?.type,
            });
          }
        }
      }

      // Castling
      if (us === 'w' && sq === 60) {
        if (
          pos.castling.wK &&
          !pos.board[61] &&
          !pos.board[62] &&
          pos.board[63]?.color === 'w' &&
          pos.board[63]?.type === 'r' &&
          !isSquareAttacked(pos.board, 60, 'b') &&
          !isSquareAttacked(pos.board, 61, 'b') &&
          !isSquareAttacked(pos.board, 62, 'b')
        ) {
          moves.push({ from: 60, to: 62, piece: 'k', color: 'w', isCastleKing: true });
        }
        if (
          pos.castling.wQ &&
          !pos.board[59] &&
          !pos.board[58] &&
          !pos.board[57] &&
          pos.board[56]?.color === 'w' &&
          pos.board[56]?.type === 'r' &&
          !isSquareAttacked(pos.board, 60, 'b') &&
          !isSquareAttacked(pos.board, 59, 'b') &&
          !isSquareAttacked(pos.board, 58, 'b')
        ) {
          moves.push({ from: 60, to: 58, piece: 'k', color: 'w', isCastleQueen: true });
        }
      } else if (us === 'b' && sq === 4) {
        if (
          pos.castling.bK &&
          !pos.board[5] &&
          !pos.board[6] &&
          pos.board[7]?.color === 'b' &&
          pos.board[7]?.type === 'r' &&
          !isSquareAttacked(pos.board, 4, 'w') &&
          !isSquareAttacked(pos.board, 5, 'w') &&
          !isSquareAttacked(pos.board, 6, 'w')
        ) {
          moves.push({ from: 4, to: 6, piece: 'k', color: 'b', isCastleKing: true });
        }
        if (
          pos.castling.bQ &&
          !pos.board[3] &&
          !pos.board[2] &&
          !pos.board[1] &&
          pos.board[0]?.color === 'b' &&
          pos.board[0]?.type === 'r' &&
          !isSquareAttacked(pos.board, 4, 'w') &&
          !isSquareAttacked(pos.board, 3, 'w') &&
          !isSquareAttacked(pos.board, 2, 'w')
        ) {
          moves.push({ from: 4, to: 2, piece: 'k', color: 'b', isCastleQueen: true });
        }
      }
    }
  }

  return moves;
}

export function applyMove(pos: ChessPosition, move: ChessMove): ChessPosition {
  const next = clonePosition(pos);
  const movingPiece = next.board[move.from];
  if (!movingPiece) return next;

  next.board[move.from] = null;

  if (move.isEnPassant) {
    const capSq =
      move.color === 'w' ? move.to + 8 : move.to - 8;
    next.board[capSq] = null;
  }

  next.board[move.to] = {
    color: movingPiece.color,
    type: move.promotion ?? movingPiece.type,
  };

  if (move.isCastleKing) {
    if (move.color === 'w') {
      next.board[61] = next.board[63];
      next.board[63] = null;
    } else {
      next.board[5] = next.board[7];
      next.board[7] = null;
    }
  } else if (move.isCastleQueen) {
    if (move.color === 'w') {
      next.board[59] = next.board[56];
      next.board[56] = null;
    } else {
      next.board[3] = next.board[0];
      next.board[0] = null;
    }
  }

  // Update castling rights
  if (movingPiece.type === 'k') {
    if (move.color === 'w') {
      next.castling.wK = false;
      next.castling.wQ = false;
    } else {
      next.castling.bK = false;
      next.castling.bQ = false;
    }
  }
  if (move.from === 63 || move.to === 63) next.castling.wK = false;
  if (move.from === 56 || move.to === 56) next.castling.wQ = false;
  if (move.from === 7 || move.to === 7) next.castling.bK = false;
  if (move.from === 0 || move.to === 0) next.castling.bQ = false;

  // Update en passant target
  if (movingPiece.type === 'p' && Math.abs(move.to - move.from) === 16) {
    next.epSquare = (move.from + move.to) / 2;
  } else {
    next.epSquare = -1;
  }

  // Halfmove & fullmove
  if (movingPiece.type === 'p' || move.captured) {
    next.halfmove = 0;
  } else {
    next.halfmove += 1;
  }
  if (pos.turn === 'b') {
    next.fullmove += 1;
  }
  next.turn = pos.turn === 'w' ? 'b' : 'w';
  return next;
}

export function getLegalMoves(pos: ChessPosition): ChessMove[] {
  const pseudo = generatePseudoMoves(pos);
  return pseudo.filter((mv) => {
    const next = applyMove(pos, mv);
    return !isInCheck(next, pos.turn);
  });
}

export function hasInsufficientMaterial(board: (ChessPiece | null)[]): boolean {
  const minors: Array<{ color: PieceColor; type: PieceType; sq: number }> = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.type === 'k') continue;
    if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
    minors.push({ color: p.color, type: p.type, sq: i });
  }
  if (minors.length <= 1) return true;
  if (
    minors.length === 2 &&
    minors[0].type === 'b' &&
    minors[1].type === 'b'
  ) {
    const c0 = (Math.floor(minors[0].sq / 8) + (minors[0].sq % 8)) % 2;
    const c1 = (Math.floor(minors[1].sq / 8) + (minors[1].sq % 8)) % 2;
    if (c0 === c1) return true;
  }
  return false;
}

export function evaluateGameStatus(pos: ChessPosition): {
  state: 'playing' | 'checkmate' | 'stalemate' | 'draw';
  inCheck: boolean;
  winner: '' | PieceColor | 'draw';
} {
  const legal = getLegalMoves(pos);
  const inCheck = isInCheck(pos, pos.turn);
  if (legal.length === 0) {
    if (inCheck) {
      return {
        state: 'checkmate',
        inCheck: true,
        winner: pos.turn === 'w' ? 'b' : 'w',
      };
    }
    return { state: 'stalemate', inCheck: false, winner: 'draw' };
  }
  if (pos.halfmove >= 100 || hasInsufficientMaterial(pos.board)) {
    return { state: 'draw', inCheck, winner: 'draw' };
  }
  return { state: 'playing', inCheck, winner: '' };
}

export function moveToSan(
  pos: ChessPosition,
  move: ChessMove,
  allLegal?: ChessMove[]
): string {
  if (move.isCastleKing) {
    const next = applyMove(pos, move);
    const st = evaluateGameStatus(next);
    return `O-O${st.state === 'checkmate' ? '#' : st.inCheck ? '+' : ''}`;
  }
  if (move.isCastleQueen) {
    const next = applyMove(pos, move);
    const st = evaluateGameStatus(next);
    return `O-O-O${st.state === 'checkmate' ? '#' : st.inCheck ? '+' : ''}`;
  }

  const legal = allLegal ?? getLegalMoves(pos);
  const pieceLetter = move.piece === 'p' ? '' : move.piece.toUpperCase();
  let disambig = '';
  if (move.piece !== 'p') {
    const sameTarget = legal.filter(
      (m) =>
        m.from !== move.from &&
        m.to === move.to &&
        m.piece === move.piece
    );
    if (sameTarget.length > 0) {
      const fromCoord = squareToCoord(move.from);
      const sameFile = sameTarget.some((m) => m.from % 8 === fromCoord.file);
      const sameRank = sameTarget.some(
        (m) => Math.floor(m.from / 8) === fromCoord.rank
      );
      if (!sameFile) {
        disambig = FILES[fromCoord.file];
      } else if (!sameRank) {
        disambig = String(8 - fromCoord.rank);
      } else {
        disambig = squareName(move.from);
      }
    }
  } else if (move.captured) {
    disambig = FILES[move.from % 8];
  }

  const capStr = move.captured ? 'x' : '';
  const promoStr = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  const next = applyMove(pos, move);
  const st = evaluateGameStatus(next);
  const suffix = st.state === 'checkmate' ? '#' : st.inCheck ? '+' : '';
  return `${pieceLetter}${disambig}${capStr}${squareName(move.to)}${promoStr}${suffix}`;
}

// --- ELO AI Engine (Minimax + Alpha-Beta + PST + ELO Calibration) ---

const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const PAWN_PST = [
  0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5,  5, 10, 25, 25, 10,  5,  5,
  0,  0,  0, 20, 20,  0,  0,  0,
  5, -5,-10,  0,  0,-10, -5,  5,
  5, 10, 10,-20,-20, 10, 10,  5,
  0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const ROOK_PST = [
  0,  0,  0,  0,  0,  0,  0,  0,
  5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  0,  0,  0,  5,  5,  0,  0,  0,
];

const QUEEN_PST = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
  -5,   0,  5,  5,  5,  5,  0, -5,
  0,    0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20,
];

const KING_PST = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
  20,  20,  0,  0,  0,  0, 20, 20,
  20,  30, 10,  0,  0, 10, 30, 20,
];

function getPstValue(type: PieceType, sq: number, color: PieceColor): number {
  const rank = Math.floor(sq / 8);
  const file = sq % 8;
  const idx = color === 'w' ? rank * 8 + file : (7 - rank) * 8 + file;
  switch (type) {
    case 'p':
      return PAWN_PST[idx];
    case 'n':
      return KNIGHT_PST[idx];
    case 'b':
      return BISHOP_PST[idx];
    case 'r':
      return ROOK_PST[idx];
    case 'q':
      return QUEEN_PST[idx];
    case 'k':
      return KING_PST[idx];
  }
}

function evaluateBoard(pos: ChessPosition): number {
  let score = 0; // positive = white advantage
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p) continue;
    const val = PIECE_VALUES[p.type] + getPstValue(p.type, sq, p.color);
    score += p.color === 'w' ? val : -val;
  }
  return score;
}

function orderMoves(moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const scoreA =
      (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) +
      (a.promotion ? PIECE_VALUES[a.promotion] : 0) +
      (a.isCastleKing || a.isCastleQueen ? 40 : 0);
    const scoreB =
      (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) +
      (b.promotion ? PIECE_VALUES[b.promotion] : 0) +
      (b.isCastleKing || b.isCastleQueen ? 40 : 0);
    return scoreB - scoreA;
  });
}

function alphabeta(
  pos: ChessPosition,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean
): number {
  const legal = getLegalMoves(pos);
  if (legal.length === 0) {
    if (isInCheck(pos, pos.turn)) {
      return maximizingWhite ? -50000 - depth * 100 : 50000 + depth * 100;
    }
    return 0;
  }
  if (depth <= 0) {
    return evaluateBoard(pos);
  }

  const ordered = orderMoves(legal);
  if (maximizingWhite) {
    let best = -Infinity;
    for (const mv of ordered) {
      const val = alphabeta(applyMove(pos, mv), depth - 1, alpha, beta, false);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const mv of ordered) {
      const val = alphabeta(applyMove(pos, mv), depth - 1, alpha, beta, true);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function pickBotMove(pos: ChessPosition, botElo: number): ChessMove | null {
  const legal = getLegalMoves(pos);
  if (legal.length === 0) return null;

  const tier =
    CHESS_BOT_TIERS.find((t) => t.elo === botElo) ??
    CHESS_BOT_TIERS[1];

  const ordered = orderMoves(legal);
  const maximizingWhite = pos.turn === 'w';

  const scored = ordered.map((mv) => {
    const next = applyMove(pos, mv);
    const raw = alphabeta(
      next,
      Math.max(0, tier.depth - 1),
      -Infinity,
      Infinity,
      !maximizingWhite
    );
    const jitter = tier.noise > 0 ? (Math.random() - 0.5) * 2 * tier.noise : 0;
    return {
      mv,
      raw,
      noisy: raw + jitter,
    };
  });

  scored.sort((a, b) =>
    maximizingWhite ? b.noisy - a.noisy : a.noisy - b.noisy
  );

  // At lowest ELO (600), occasionally pick from top 3 candidate moves
  if (tier.elo <= 600 && scored.length > 2 && Math.random() < 0.35) {
    return scored[Math.floor(Math.random() * Math.min(3, scored.length))].mv;
  }

  return scored[0]?.mv ?? legal[0];
}

export function calculateNewElo(
  playerElo: number,
  opponentElo: number,
  score: 1 | 0.5 | 0,
  kFactor = 32
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  const delta = Math.max(-64, Math.min(64, Math.round(kFactor * (score - expected))));
  return Math.max(100, Math.min(4000, playerElo + delta));
}
