import type { BuiltApp } from '../types';
import { CHESS_GAME_HTML } from './games/chessHtml';
import { LUDO_GAME_HTML } from './games/ludoHtml';
import {
  CONNECT4_GAME_HTML,
  GAME_2048_HTML,
  MEMORY_GAME_HTML,
  SNAKE_GAME_HTML,
  TICTACTOE_GAME_HTML,
} from './games/arcadeHtml';

export interface SparkGameEntry {
  id: string;
  title: string;
  category: 'Board' | 'Strategy' | 'Puzzle' | 'Arcade';
  players: string;
  description: string;
  keywords: string[];
  code: string;
}

export const SPARK_GAMES: SparkGameEntry[] = [
  {
    id: 'chess',
    title: 'Chess Master',
    category: 'Board',
    players: 'Offline 600–2200 ELO · 2P · Online Rooms',
    description:
      'Interactive Staunton Chess board with 600–2200 ELO bots, live ELO rating tracking, local 2-player pass-and-play, and real-time Online multiplayer rooms.',
    keywords: ['chess', 'checkmate', 'shatranj'],
    code: CHESS_GAME_HTML,
  },
  {
    id: 'ludo',
    title: 'Ludo Royal',
    category: 'Board',
    players: '2–4 Players · AI Bots',
    description:
      'Classic 4-color Ludo board with animated dice, safe star squares, captures, bonus rolls, and AI bots.',
    keywords: ['ludo', 'pachisi', 'parcheesi'],
    code: LUDO_GAME_HTML,
  },
  {
    id: 'connect4',
    title: 'Connect 4',
    category: 'Strategy',
    players: 'vs AI Bot · 2P Local',
    description:
      'Drop tokens into the 7×6 rack and line up four in a row against a lookahead AI bot or a friend.',
    keywords: ['connect 4', 'connect four', 'four in a row'],
    code: CONNECT4_GAME_HTML,
  },
  {
    id: '2048',
    title: '2048 Merge',
    category: 'Puzzle',
    players: 'Solo · Swipe & Keys',
    description:
      'Slide and merge matching tiles to reach 2048 with undo support and persistent high-score tracking.',
    keywords: ['2048', 'tile merge'],
    code: GAME_2048_HTML,
  },
  {
    id: 'snake',
    title: 'Snake Arcade',
    category: 'Arcade',
    players: 'Solo · 3 Speeds',
    description:
      'Classic arcade snake with Chill, Classic, and Turbo speeds, keyboard or D-pad controls, and best score.',
    keywords: ['snake'],
    code: SNAKE_GAME_HTML,
  },
  {
    id: 'tictactoe',
    title: 'Tic-Tac-Toe',
    category: 'Strategy',
    players: 'Unbeatable AI · 2P',
    description:
      'Quick 3×3 matches against an unbeatable minimax AI, a casual bot, or local 2-player mode.',
    keywords: ['tic tac toe', 'tic-tac-toe', 'tictactoe', 'noughts and crosses'],
    code: TICTACTOE_GAME_HTML,
  },
  {
    id: 'memory',
    title: 'Memory Match',
    category: 'Puzzle',
    players: 'Solo · 4×4 or 6×4',
    description:
      'Flip cards, clear matching pairs in as few moves as possible, and beat your fastest completion time.',
    keywords: ['memory', 'memory match', 'card match'],
    code: MEMORY_GAME_HTML,
  },
];

export function getSparkGameById(id?: string | null): SparkGameEntry | null {
  if (!id) return null;
  const clean = id.trim().toLowerCase();
  return SPARK_GAMES.find((g) => g.id === clean) ?? null;
}

export function matchSparkGameFromPrompt(text: string): SparkGameEntry | null {
  const lower = text.toLowerCase();
  for (const game of SPARK_GAMES) {
    for (const kw of game.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return game;
      }
    }
  }
  return null;
}

export function sparkGameToBuiltApp(game: SparkGameEntry): BuiltApp {
  return {
    id: `game-${game.id}`,
    title: game.title,
    prompt: `Playable ${game.title} (${game.players})`,
    description: game.description,
    code: game.code,
    createdAt: 1733900000000,
    updatedAt: 1733900000000,
    buildSteps: [
      `Design ${game.title} board and rules engine`,
      'Wire AI opponent and local player controls',
      'Add score tracking and responsive mobile layout',
    ],
    buildNotes: game.description,
  };
}
