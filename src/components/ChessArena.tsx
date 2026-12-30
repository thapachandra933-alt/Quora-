import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bot,
  Check,
  Copy,
  Crown,
  Flag,
  Globe,
  LogIn,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Undo2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { ChessProfile, ChessRoom, UserAccountProfile } from '../types';
import {
  applyMove,
  CHESS_BOT_TIERS,
  evaluateGameStatus,
  getLegalMoves,
  INITIAL_CHESS_FEN,
  moveToSan,
  parseFen,
  pickBotMove,
  serializeFen,
  type ChessMove,
  type ChessPiece,
  type ChessPosition,
  type PieceColor,
  type PieceType,
} from '../utils/chessEngine';
import {
  cancelWaitingChessRoom,
  createOnlineChessRoom,
  joinOnlineChessRoom,
  subscribeChessRoom,
  subscribeOpenChessRooms,
  submitOnlineChessMove,
} from '../services/accountService';

export interface ChessArenaProps {
  account: UserAccountProfile | null;
  chessProfile: ChessProfile;
  onRecordGameResult: (
    outcome: 'win' | 'loss' | 'draw',
    opponentElo: number
  ) => Promise<void>;
  onOpenAuth: () => void;
  compact?: boolean;
}

type ChessPlayMode = 'ai' | 'local' | 'online';

interface OfflineHistorySnap {
  pos: ChessPosition;
  san: string;
  from: number;
  to: number;
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const START_COUNTS: Record<PieceType, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

function computeCapturedFromBoard(board: (ChessPiece | null)[]): {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  whiteAdvantage: number;
} {
  const onBoardWhite: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const onBoardBlack: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  let whitePts = 0;
  let blackPts = 0;

  for (const sq of board) {
    if (!sq) continue;
    if (sq.color === 'w') {
      onBoardWhite[sq.type]++;
      whitePts += PIECE_VALUES[sq.type];
    } else {
      onBoardBlack[sq.type]++;
      blackPts += PIECE_VALUES[sq.type];
    }
  }

  const order: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const t of order) {
    const missingBlack = Math.max(0, START_COUNTS[t] - onBoardBlack[t]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(t);
    const missingWhite = Math.max(0, START_COUNTS[t] - onBoardWhite[t]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(t);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whitePts - blackPts,
  };
}

function StauntonPieceSvg({
  piece,
  sizeClass = 'h-[78%] w-[78%]',
}: {
  piece: ChessPiece;
  sizeClass?: string;
}) {
  const isWhite = piece.color === 'w';
  const fill = isWhite ? '#f8fafc' : '#18181b';
  const stroke = isWhite ? '#0f172a' : '#e2e8f0';
  const detail = isWhite ? '#334155' : '#94a3b8';

  switch (piece.type) {
    case 'p':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
            stroke={stroke}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'r':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            <path d="M11 14h23" fill="none" stroke={detail} strokeWidth="1.4" />
          </g>
        </svg>
      );
    case 'n':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            <circle cx="15" cy="15.5" r="1.2" fill={detail} stroke="none" />
          </g>
        </svg>
      );
    case 'b':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
            <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke={detail} strokeWidth="1.5" />
          </g>
        </svg>
      );
    case 'q':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="6" cy="12" r="2.2" />
            <circle cx="14" cy="9" r="2.2" />
            <circle cx="22.5" cy="8" r="2.2" />
            <circle cx="31" cy="9" r="2.2" />
            <circle cx="39" cy="12" r="2.2" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-0.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          </g>
        </svg>
      );
    case 'k':
      return (
        <svg viewBox="0 0 45 45" className={`${sizeClass} drop-shadow-xs select-none`}>
          <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22.5 11.63V6M20 8h5" fill="none" stroke={stroke} strokeWidth="2.2" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" fill="none" stroke={detail} strokeWidth="1.4" />
          </g>
        </svg>
      );
  }
}

export function ChessArena({
  account,
  chessProfile,
  onRecordGameResult,
  onOpenAuth,
  compact = false,
}: ChessArenaProps) {
  const [playMode, setPlayMode] = useState<ChessPlayMode>('ai');
  const [botElo, setBotElo] = useState<600 | 1000 | 1400 | 1800 | 2200>(1000);
  const [playerSideChoice, setPlayerSideChoice] = useState<'w' | 'b' | 'random'>('w');
  const [resolvedAiSide, setResolvedAiSide] = useState<PieceColor>('w');
  const [flipped, setFlipped] = useState(false);

  // Offline state
  const [offlinePos, setOfflinePos] = useState<ChessPosition>(() =>
    parseFen(INITIAL_CHESS_FEN)
  );
  const [offlineHistory, setOfflineHistory] = useState<OfflineHistorySnap[]>([]);
  const [offlineLastMove, setOfflineLastMove] = useState<{ from: number; to: number } | null>(
    null
  );
  const [botThinking, setBotThinking] = useState(false);
  const [offlineGameId, setOfflineGameId] = useState(1);

  // Board interaction state
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromoMoves, setPendingPromoMoves] = useState<ChessMove[] | null>(null);

  // Online state
  const [openRooms, setOpenRooms] = useState<ChessRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<ChessRoom | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const recordedOfflineRef = useRef<number>(0);
  const recordedOnlineRef = useRef<Set<string>>(new Set());

  // Subscribe public lobby when on Online mode
  useEffect(() => {
    if (playMode !== 'online' || !account) return;
    return subscribeOpenChessRooms((rooms) => {
      setOpenRooms(rooms);
    });
  }, [playMode, account]);

  // Subscribe active online room
  useEffect(() => {
    if (!activeRoomId) {
      setActiveRoom(null);
      return;
    }
    return subscribeChessRoom(activeRoomId, (room) => {
      setActiveRoom(room);
    });
  }, [activeRoomId]);

  const startNewOfflineGame = useCallback(
    (nextMode?: ChessPlayMode, overrideChoice?: 'w' | 'b' | 'random') => {
      const targetMode = nextMode ?? playMode;
      const choice = overrideChoice ?? playerSideChoice;
      const chosenSide: PieceColor =
        choice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;

      setResolvedAiSide(chosenSide);
      setOfflinePos(parseFen(INITIAL_CHESS_FEN));
      setOfflineHistory([]);
      setOfflineLastMove(null);
      setSelectedSq(null);
      setPendingPromoMoves(null);
      setBotThinking(false);
      setOfflineGameId((id) => id + 1);

      if (targetMode === 'ai') {
        setFlipped(chosenSide === 'b');
      } else if (targetMode === 'local') {
        setFlipped(false);
      }
    },
    [playMode, playerSideChoice]
  );

  // Active position & status
  const isOnlinePlaying = playMode === 'online' && Boolean(activeRoom);
  const activePos = useMemo<ChessPosition>(() => {
    if (isOnlinePlaying && activeRoom) {
      return parseFen(activeRoom.fen);
    }
    return offlinePos;
  }, [isOnlinePlaying, activeRoom, offlinePos]);

  const gameStatus = useMemo(() => evaluateGameStatus(activePos), [activePos]);
  const legalMoves = useMemo(() => getLegalMoves(activePos), [activePos]);
  const kingInCheckSq = useMemo(() => {
    if (!gameStatus.inCheck) return -1;
    return activePos.board.findIndex(
      (p) => p?.color === activePos.turn && p.type === 'k'
    );
  }, [activePos, gameStatus.inCheck]);

  const onlineMyColor: PieceColor | null = useMemo(() => {
    if (!activeRoom || !account) return null;
    if (activeRoom.whiteUid === account.uid) return 'w';
    if (activeRoom.blackUid === account.uid) return 'b';
    return null;
  }, [activeRoom, account]);

  // Auto-flip board for black in online games
  useEffect(() => {
    if (isOnlinePlaying && onlineMyColor) {
      setFlipped(onlineMyColor === 'b');
    }
  }, [isOnlinePlaying, onlineMyColor]);

  // Trigger Bot Move in AI mode
  useEffect(() => {
    if (playMode !== 'ai') return;
    if (gameStatus.state !== 'playing') return;
    if (activePos.turn === resolvedAiSide) return;

    setBotThinking(true);
    const timer = window.setTimeout(() => {
      const botMove = pickBotMove(activePos, botElo);
      if (botMove) {
        const san = moveToSan(activePos, botMove, legalMoves);
        const nextPos = applyMove(activePos, botMove);
        setOfflineHistory((prev) => [
          ...prev,
          { pos: activePos, san, from: botMove.from, to: botMove.to },
        ]);
        setOfflinePos(nextPos);
        setOfflineLastMove({ from: botMove.from, to: botMove.to });
      }
      setBotThinking(false);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [playMode, gameStatus.state, activePos, resolvedAiSide, botElo, legalMoves]);

  // Record ELO when Offline AI match completes
  useEffect(() => {
    if (playMode !== 'ai') return;
    if (gameStatus.state === 'playing') return;
    if (recordedOfflineRef.current === offlineGameId) return;
    recordedOfflineRef.current = offlineGameId;

    const outcome: 'win' | 'loss' | 'draw' =
      gameStatus.winner === 'draw'
        ? 'draw'
        : gameStatus.winner === resolvedAiSide
          ? 'win'
          : 'loss';

    void onRecordGameResult(outcome, botElo);
  }, [playMode, gameStatus, offlineGameId, resolvedAiSide, botElo, onRecordGameResult]);

  // Record ELO when Online match completes
  useEffect(() => {
    if (!activeRoom || !onlineMyColor || !account) return;
    const isFinished =
      activeRoom.status === 'checkmate' ||
      activeRoom.status === 'stalemate' ||
      activeRoom.status === 'draw' ||
      activeRoom.status === 'resigned';
    if (!isFinished) return;
    if (!activeRoom.blackUid) return;
    if (recordedOnlineRef.current.has(activeRoom.id)) return;
    recordedOnlineRef.current.add(activeRoom.id);

    const outcome: 'win' | 'loss' | 'draw' =
      activeRoom.winner === 'draw' || activeRoom.winner === ''
        ? 'draw'
        : activeRoom.winner === onlineMyColor
          ? 'win'
          : 'loss';
    const opponentElo =
      onlineMyColor === 'w' ? activeRoom.blackElo || 1200 : activeRoom.whiteElo || 1200;

    void onRecordGameResult(outcome, opponentElo);
  }, [activeRoom, onlineMyColor, account, onRecordGameResult]);

  const canInteractBoard = useMemo(() => {
    if (playMode === 'local') {
      return gameStatus.state === 'playing';
    }
    if (playMode === 'ai') {
      return (
        gameStatus.state === 'playing' &&
        !botThinking &&
        activePos.turn === resolvedAiSide
      );
    }
    if (playMode === 'online' && activeRoom && onlineMyColor) {
      return (
        activeRoom.status === 'active' &&
        gameStatus.state === 'playing' &&
        activePos.turn === onlineMyColor &&
        !onlineBusy
      );
    }
    return false;
  }, [
    playMode,
    gameStatus.state,
    botThinking,
    activePos.turn,
    resolvedAiSide,
    activeRoom,
    onlineMyColor,
    onlineBusy,
  ]);

  const commitMove = useCallback(
    async (move: ChessMove) => {
      setSelectedSq(null);
      setPendingPromoMoves(null);

      const san = moveToSan(activePos, move, legalMoves);
      const nextPos = applyMove(activePos, move);

      if (playMode === 'online' && activeRoom) {
        setOnlineBusy(true);
        setOnlineError(null);
        try {
          const nextStatus = evaluateGameStatus(nextPos);
          await submitOnlineChessMove(activeRoom.id, {
            fen: serializeFen(nextPos),
            moves: [...activeRoom.moves, san],
            turn: nextPos.turn,
            status:
              nextStatus.state === 'checkmate'
                ? 'checkmate'
                : nextStatus.state === 'stalemate'
                  ? 'stalemate'
                  : nextStatus.state === 'draw'
                    ? 'draw'
                    : 'active',
            winner: nextStatus.winner,
            lastMoveSan: san,
          });
        } catch (err) {
          setOnlineError(
            err instanceof Error ? err.message : 'Failed to sync chess move.'
          );
        } finally {
          setOnlineBusy(false);
        }
        return;
      }

      setOfflineHistory((prev) => [
        ...prev,
        { pos: activePos, san, from: move.from, to: move.to },
      ]);
      setOfflinePos(nextPos);
      setOfflineLastMove({ from: move.from, to: move.to });
    },
    [activePos, legalMoves, playMode, activeRoom]
  );

  const selectedSquareMoves = useMemo(() => {
    if (selectedSq === null) return [];
    return legalMoves.filter((m) => m.from === selectedSq);
  }, [selectedSq, legalMoves]);

  const handleSquareClick = (sq: number) => {
    if (!canInteractBoard) return;

    // If clicking a legal target of the currently selected square
    const matchingMoves = selectedSquareMoves.filter((m) => m.to === sq);
    if (matchingMoves.length > 0) {
      if (matchingMoves.length > 1 && matchingMoves.some((m) => m.promotion)) {
        setPendingPromoMoves(matchingMoves);
      } else {
        void commitMove(matchingMoves[0]);
      }
      return;
    }

    const piece = activePos.board[sq];
    if (piece && piece.color === activePos.turn) {
      if (playMode === 'ai' && piece.color !== resolvedAiSide) return;
      if (playMode === 'online' && piece.color !== onlineMyColor) return;
      setSelectedSq((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSq(null);
    }
  };

  const handleUndoOffline = () => {
    if (playMode === 'online' || botThinking || offlineHistory.length === 0) return;
    const stepsBack =
      playMode === 'ai' &&
      offlineHistory.length >= 2 &&
      activePos.turn === resolvedAiSide
        ? 2
        : 1;
    const targetIdx = Math.max(0, offlineHistory.length - stepsBack);
    const targetSnap = offlineHistory[targetIdx];
    const newHist = offlineHistory.slice(0, targetIdx);
    const prevLast = newHist[newHist.length - 1];
    setOfflinePos(targetSnap.pos);
    setOfflineHistory(newHist);
    setOfflineLastMove(prevLast ? { from: prevLast.from, to: prevLast.to } : null);
    setSelectedSq(null);
    setPendingPromoMoves(null);
  };

  const handleCreateRoom = async (isPublic: boolean) => {
    if (!account) {
      onOpenAuth();
      return;
    }
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const room = await createOnlineChessRoom({
        uid: account.uid,
        displayName: account.displayName || chessProfile.displayName,
        elo: chessProfile.elo,
        isPublic,
      });
      setActiveRoomId(room.id);
      setActiveRoom(room);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Unable to create chess room.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    if (!account) {
      onOpenAuth();
      return;
    }
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const room = await joinOnlineChessRoom({
        roomCodeOrId: code,
        uid: account.uid,
        displayName: account.displayName || chessProfile.displayName,
        elo: chessProfile.elo,
      });
      setActiveRoomId(room.id);
      setActiveRoom(room);
      setJoinCodeInput('');
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Unable to join chess room.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleResignOnline = async () => {
    if (!activeRoom || !onlineMyColor || activeRoom.status !== 'active') return;
    setOnlineBusy(true);
    try {
      await submitOnlineChessMove(activeRoom.id, {
        fen: activeRoom.fen,
        moves: activeRoom.moves,
        turn: activeRoom.turn,
        status: 'resigned',
        winner: onlineMyColor === 'w' ? 'b' : 'w',
        lastMoveSan: 'Resigned',
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to resign.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleCancelOrLeaveRoom = async () => {
    if (
      activeRoom &&
      activeRoom.status === 'waiting' &&
      account &&
      activeRoom.whiteUid === account.uid
    ) {
      await cancelWaitingChessRoom(activeRoom.id);
    }
    setActiveRoomId(null);
    setActiveRoom(null);
    setSelectedSq(null);
  };

  const capturedInfo = useMemo(
    () => computeCapturedFromBoard(activePos.board),
    [activePos.board]
  );

  const moveList = useMemo(() => {
    const raw =
      playMode === 'online' && activeRoom
        ? activeRoom.moves
        : offlineHistory.map((h) => h.san);
    const pairs: Array<{ moveNum: number; white: string; black?: string }> = [];
    for (let i = 0; i < raw.length; i += 2) {
      pairs.push({
        moveNum: Math.floor(i / 2) + 1,
        white: raw[i],
        black: raw[i + 1],
      });
    }
    return pairs;
  }, [playMode, activeRoom, offlineHistory]);

  // Build 64 rendered squares respecting board orientation
  const renderedSquares = useMemo(() => {
    const list: number[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const rank = flipped ? 7 - row : row;
        const file = flipped ? 7 - col : col;
        list.push(rank * 8 + file);
      }
    }
    return list;
  }, [flipped]);

  const legalTargetMap = useMemo(() => {
    const map = new Map<number, ChessMove>();
    for (const m of selectedSquareMoves) {
      if (!map.has(m.to)) map.set(m.to, m);
    }
    return map;
  }, [selectedSquareMoves]);

  const statusText = useMemo(() => {
    if (playMode === 'online') {
      if (!activeRoom) return 'Choose or create an Online Match';
      if (activeRoom.status === 'waiting') {
        return `Waiting for opponent · Code: ${activeRoom.code}`;
      }
      if (activeRoom.status === 'resigned') {
        const winnerName =
          activeRoom.winner === 'w' ? activeRoom.whiteName : activeRoom.blackName;
        return `${winnerName} won by resignation`;
      }
    }

    if (gameStatus.state === 'checkmate') {
      return `Checkmate · ${gameStatus.winner === 'w' ? 'White' : 'Black'} wins`;
    }
    if (gameStatus.state === 'stalemate') return 'Stalemate · Draw';
    if (gameStatus.state === 'draw') return 'Draw · 50-move / Insufficient material';
    if (botThinking) return `Spark Bot (${botElo} ELO) is thinking...`;
    return `${activePos.turn === 'w' ? 'White' : 'Black'} to move${
      gameStatus.inCheck ? ' · Check!' : ''
    }`;
  }, [playMode, activeRoom, gameStatus, botThinking, botElo, activePos.turn]);

  const activeBotTier =
    CHESS_BOT_TIERS.find((t) => t.elo === botElo) ?? CHESS_BOT_TIERS[1];

  const showBoard = playMode !== 'online' || Boolean(activeRoom);

  return (
    <div
      className={`flex h-full min-h-0 flex-col overflow-y-auto bg-slate-950 text-slate-100 ${
        compact ? 'p-3' : 'p-3 sm:p-5'
      }`}
    >
      {/* Top Bar: Mode Tabs + Player ELO Badge */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2.5">
        <div
          role="tablist"
          aria-label="Chess play mode"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-950 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'ai'}
            onClick={() => {
              setPlayMode('ai');
              setSelectedSq(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              playMode === 'ai'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>Offline · vs AI (ELO)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'local'}
            onClick={() => {
              setPlayMode('local');
              setSelectedSq(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              playMode === 'local'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Offline · 2P Local</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'online'}
            onClick={() => {
              setPlayMode('online');
              setSelectedSq(null);
              setOnlineError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              playMode === 'online'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Online Match</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs">
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-semibold text-amber-200">
              {chessProfile.elo} ELO
            </span>
            <span className="text-[11px] text-amber-300/80">
              {chessProfile.wins}W · {chessProfile.losses}L · {chessProfile.draws}D
            </span>
          </div>
          {!account && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <LogIn className="h-3 w-3" />
              <span>Save Rating</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Chess Workspace */}
      {!showBoard ? (
        /* Online Lobby View */
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 py-2">
          {!account ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-center">
              <Globe className="mx-auto h-8 w-8 text-blue-400" />
              <h3 className="mt-3 font-display text-base font-semibold text-white">
                Play Online Chess with Live ELO
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Create a free Quora account (no Google or email required) or sign in to create
                live Chess rooms, join friends with a room code, and climb the ELO ladder.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Create Account (No Google) / Sign In</span>
              </button>
            </div>
          ) : (
            <>
              {onlineError && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  <span>{onlineError}</span>
                  <button
                    type="button"
                    onClick={() => setOnlineError(null)}
                    className="text-red-300 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Plus className="h-4 w-4 text-blue-400" />
                    <span>Create Live Match</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Open a public table for anyone to join, or a private code for a friend.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={onlineBusy}
                      onClick={() => void handleCreateRoom(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      <Wifi className="h-3.5 w-3.5" />
                      <span>Create Public Match</span>
                    </button>
                    <button
                      type="button"
                      disabled={onlineBusy}
                      onClick={() => void handleCreateRoom(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                    >
                      <span>Private Room Code</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Crown className="h-4 w-4 text-emerald-400" />
                    <span>Join by Room Code</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Enter a 6-character code shared by another player.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (joinCodeInput.trim()) void handleJoinRoom(joinCodeInput);
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. K7M9QP"
                      maxLength={10}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs uppercase text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={onlineBusy || !joinCodeInput.trim()}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      Join
                    </button>
                  </form>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-white">
                    Open Public Tables ({openRooms.length})
                  </h4>
                  <span className="text-[11px] text-slate-400">Live updates</span>
                </div>
                {openRooms.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
                    No open public tables right now — create one above and share or wait for an
                    opponent.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {openRooms.map((rm) => {
                      const isMine = rm.whiteUid === account.uid;
                      return (
                        <div
                          key={rm.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-semibold text-white">
                              <span className="truncate">{rm.whiteName}</span>
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                                {rm.whiteElo} ELO
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">
                              Code: {rm.code}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={onlineBusy}
                            onClick={() => void handleJoinRoom(rm.code)}
                            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                          >
                            {isMine ? 'Reopen Table' : 'Join Match'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Interactive Chess Board + Right Control Column */
        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,520px)_minmax(260px,1fr)]">
          {/* Board Column */}
          <div className="flex flex-col gap-2">
            {/* Top Opponent Strip */}
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    (flipped ? 'w' : 'b') === 'w'
                      ? 'bg-slate-100 ring-1 ring-slate-400'
                      : 'bg-slate-700 ring-1 ring-slate-500'
                  }`}
                />
                <span className="truncate font-semibold text-white">
                  {playMode === 'online' && activeRoom
                    ? flipped
                      ? `${activeRoom.whiteName} (${activeRoom.whiteElo})`
                      : activeRoom.blackUid
                        ? `${activeRoom.blackName} (${activeRoom.blackElo})`
                        : 'Waiting for opponent...'
                    : playMode === 'ai'
                      ? `Spark Bot (${botElo} ELO)`
                      : flipped
                        ? 'Player 1 (White)'
                        : 'Player 2 (Black)'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-300">
                {(flipped ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack).map(
                  (t, i) => (
                    <span key={`${t}-${i}`} className="font-mono uppercase opacity-80">
                      {t}
                    </span>
                  )
                )}
                {flipped && capturedInfo.whiteAdvantage > 0 && (
                  <span className="ml-1 font-semibold text-emerald-400">
                    +{capturedInfo.whiteAdvantage}
                  </span>
                )}
                {!flipped && capturedInfo.whiteAdvantage < 0 && (
                  <span className="ml-1 font-semibold text-emerald-400">
                    +{Math.abs(capturedInfo.whiteAdvantage)}
                  </span>
                )}
              </div>
            </div>

            {/* 8x8 Chess Board */}
            <div className="relative mx-auto aspect-square w-full max-w-[520px] overflow-hidden rounded-xl border-2 border-slate-700 bg-slate-900 shadow-lg select-none">
              <div className="grid h-full w-full grid-cols-8 grid-rows-8">
                {renderedSquares.map((sq, renderIdx) => {
                  const rank = Math.floor(sq / 8);
                  const file = sq % 8;
                  const isLight = (rank + file) % 2 === 0;
                  const piece = activePos.board[sq];
                  const isSelected = selectedSq === sq;
                  const legalTarget = legalTargetMap.get(sq);
                  const isLastMove =
                    playMode !== 'online' &&
                    offlineLastMove &&
                    (offlineLastMove.from === sq || offlineLastMove.to === sq);
                  const isKingCheck = sq === kingInCheckSq;

                  const showRankLabel = renderIdx % 8 === 0;
                  const showFileLabel = renderIdx >= 56;

                  return (
                    <button
                      key={sq}
                      type="button"
                      onClick={() => handleSquareClick(sq)}
                      aria-label={`Square ${'abcdefgh'[file]}${8 - rank}`}
                      className={`relative flex items-center justify-center transition-colors focus:outline-none ${
                        isKingCheck
                          ? 'bg-red-600/85'
                          : isSelected
                            ? 'bg-amber-400/80'
                            : isLastMove
                              ? isLight
                                ? 'bg-amber-200/85'
                                : 'bg-emerald-600/80'
                              : isLight
                                ? 'bg-[#efe6d5]'
                                : 'bg-[#4f775d]'
                      }`}
                    >
                      {showRankLabel && (
                        <span
                          className={`pointer-events-none absolute top-0.5 left-1 text-[9px] font-bold ${
                            isLight ? 'text-[#4f775d]' : 'text-[#efe6d5]'
                          }`}
                        >
                          {8 - rank}
                        </span>
                      )}
                      {showFileLabel && (
                        <span
                          className={`pointer-events-none absolute right-1 bottom-0.5 text-[9px] font-bold ${
                            isLight ? 'text-[#4f775d]' : 'text-[#efe6d5]'
                          }`}
                        >
                          {'abcdefgh'[file]}
                        </span>
                      )}

                      {piece && <StauntonPieceSvg piece={piece} />}

                      {legalTarget && !piece && (
                        <span className="pointer-events-none absolute h-3 w-3 rounded-full bg-slate-950/35" />
                      )}
                      {legalTarget && piece && (
                        <span className="pointer-events-none absolute inset-1 rounded-full border-[3px] border-slate-950/45" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Pawn Promotion Overlay */}
              {pendingPromoMoves && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4">
                  <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-center shadow-xl">
                    <div className="text-xs font-semibold text-white">
                      Choose Promotion Piece
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-2">
                      {pendingPromoMoves.map((mv) => (
                        <button
                          key={mv.promotion}
                          type="button"
                          onClick={() => void commitMove(mv)}
                          className="flex h-14 w-14 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 hover:border-emerald-400 hover:bg-slate-700"
                        >
                          <StauntonPieceSvg
                            piece={{ color: mv.color, type: mv.promotion ?? 'q' }}
                            sizeClass="h-10 w-10"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Player Strip */}
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    (flipped ? 'b' : 'w') === 'w'
                      ? 'bg-slate-100 ring-1 ring-slate-400'
                      : 'bg-slate-700 ring-1 ring-slate-500'
                  }`}
                />
                <span className="truncate font-semibold text-white">
                  {playMode === 'online' && activeRoom
                    ? flipped
                      ? `${activeRoom.blackName} (${activeRoom.blackElo})`
                      : `${activeRoom.whiteName} (${activeRoom.whiteElo})`
                    : playMode === 'ai'
                      ? `${chessProfile.displayName} (${chessProfile.elo} ELO)`
                      : flipped
                        ? 'Player 2 (Black)'
                        : 'Player 1 (White)'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-300">
                {(flipped ? capturedInfo.capturedByBlack : capturedInfo.capturedByWhite).map(
                  (t, i) => (
                    <span key={`${t}-${i}`} className="font-mono uppercase opacity-80">
                      {t}
                    </span>
                  )
                )}
                {!flipped && capturedInfo.whiteAdvantage > 0 && (
                  <span className="ml-1 font-semibold text-emerald-400">
                    +{capturedInfo.whiteAdvantage}
                  </span>
                )}
                {flipped && capturedInfo.whiteAdvantage < 0 && (
                  <span className="ml-1 font-semibold text-emerald-400">
                    +{Math.abs(capturedInfo.whiteAdvantage)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Controls & Move History Column */}
          <div className="flex flex-col gap-3">
            {/* Status Card */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Match Status
                </div>
                {gameStatus.inCheck && gameStatus.state === 'playing' && (
                  <span className="inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-red-300">
                    <ShieldAlert className="h-3 w-3" />
                    Check
                  </span>
                )}
              </div>
              <div className="mt-1 text-sm font-semibold text-white">{statusText}</div>

              {playMode === 'online' && activeRoom && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5 text-xs">
                  <span className="rounded bg-slate-800 px-2 py-1 font-mono text-slate-200">
                    Room: {activeRoom.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeRoom.code);
                      setCopiedCode(true);
                      window.setTimeout(() => setCopiedCode(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  >
                    {copiedCode ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                  </button>
                  {onlineError && (
                    <div className="w-full text-[11px] text-red-400">{onlineError}</div>
                  )}
                </div>
              )}
            </div>

            {/* ELO Difficulty & Side Picker for Offline AI */}
            {playMode === 'ai' && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-white">
                    <span>AI Opponent Level</span>
                    <span className="text-emerald-400">{activeBotTier.elo} ELO</span>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1">
                    {CHESS_BOT_TIERS.map((tier) => (
                      <button
                        key={tier.elo}
                        type="button"
                        onClick={() => setBotElo(tier.elo)}
                        className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                          botElo === tier.elo
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {tier.elo}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {activeBotTier.label} — {activeBotTier.tagline}
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-2.5">
                  <div className="text-xs font-semibold text-white">Play As</div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(['w', 'b', 'random'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => {
                          setPlayerSideChoice(side);
                          startNewOfflineGame('ai', side);
                        }}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          playerSideChoice === side
                            ? 'bg-slate-100 text-slate-900'
                            : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {side === 'w' ? 'White' : side === 'b' ? 'Black' : 'Random'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Flip Board</span>
              </button>

              {playMode !== 'online' ? (
                <>
                  <button
                    type="button"
                    disabled={botThinking || offlineHistory.length === 0}
                    onClick={handleUndoOffline}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewOfflineGame()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>New Game</span>
                  </button>
                </>
              ) : (
                <>
                  {activeRoom?.status === 'active' && (
                    <button
                      type="button"
                      disabled={onlineBusy}
                      onClick={() => void handleResignOnline()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/60"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>Resign</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCancelOrLeaveRoom()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <span>
                      {activeRoom?.status === 'waiting' ? 'Cancel Room' : 'Back to Lobby'}
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Move History */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white">
                <span>Move History</span>
                <span className="text-[11px] font-normal text-slate-400">
                  {moveList.length} {moveList.length === 1 ? 'turn' : 'turns'}
                </span>
              </div>
              {moveList.length === 0 ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Make a move on the board to begin.</span>
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto pr-1 text-xs">
                  <div className="grid grid-cols-[32px_1fr_1fr] gap-y-1 font-mono">
                    {moveList.map((pair) => (
                      <div key={pair.moveNum} className="contents">
                        <span className="text-slate-500">{pair.moveNum}.</span>
                        <span className="text-slate-100">{pair.white}</span>
                        <span className="text-slate-300">{pair.black ?? ''}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
