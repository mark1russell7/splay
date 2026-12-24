/**
 * The sounds of a picture that moves. A tracker reads the pieces of each frame, and it gives the sounds of the changes:
 * a snap for each piece that shifts, a split, a join and a change of shape. A long move gives more snaps than a short one.
 *
 * A tracker is a calculation. It plays nothing and it reads no page. Give its answer to `playAll` of a player.
 */

import type { SoundHit } from "./sound-player.js";

/** A piece of a picture: a box, or a line with the box around it. */
export interface MotionPiece {
  /** The id. It is the same in each frame. */
  readonly id: string;
  /** The left edge, in pixels of the view. */
  readonly x: number;
  /** The top edge, in pixels of the view. */
  readonly y: number;
  /** The width, in pixels. */
  readonly w: number;
  /** The height, in pixels. */
  readonly h: number;
  /** The id of the piece that holds this piece. Pieces that appear in one parent give one split. */
  readonly parent?: string | undefined;
  /** The depth in the picture. A deeper piece has a higher note. */
  readonly depth?: number;
  /** The name of the shape. A new name gives the sound of a change of shape. */
  readonly shape?: string;
}

/** One frame of a picture. */
export interface MotionFrame {
  /** The pieces in the view. */
  readonly pieces: Iterable<MotionPiece>;
  /** The width of the view, in pixels. */
  readonly width: number;
  /** The height of the view, in pixels. */
  readonly height: number;
  /** True for a view that goes out: the snaps are the reverse sounds. */
  readonly out?: boolean;
}

/** The options of a tracker. */
export interface MotionOptions {
  /** The way of a piece for one snap, in pixels. The default is 60. */
  readonly step?: number;
  /** The number of pieces that snap in one step. More pieces than this number make the step longer. The default is 16. */
  readonly pieces?: number;
  /** The largest number of sounds of one frame. The default is 8. */
  readonly most?: number;
  /** The largest number of pieces that the tracker reads in one frame. The default is 600. */
  readonly read?: number;
}

/** A tracker of a picture that moves. */
export interface MotionTracker {
  /** This function reads the next frame, and gives the sounds of the changes. The first frame gives none. */
  next(frame: MotionFrame): SoundHit[];
  /** This function forgets the last frame. Call it when the picture shows different data. */
  reset(): void;
}

interface Known {
  piece: MotionPiece;
  /** The way of the piece, as a part of one step. It starts at a different part for each piece, so the snaps spread. */
  way: number;
  note: number;
}

/** The part of the golden ratio: its multiples spread evenly between 0 and 1. */
const GOLDEN = 0.618_034;

/** This function gives the side of a place in the view. */
const panOf = (piece: MotionPiece, width: number): number => Math.min(0.7, Math.max(-0.7, ((piece.x + piece.w / 2) / Math.max(1, width) - 0.5) * 1.4));

/** This function tells if a piece is fully in the view. A piece at an edge comes and goes with the view, so it does not split or join. */
const inView = (piece: MotionPiece, frame: MotionFrame): boolean => piece.x > 0 && piece.y > 0 && piece.x + piece.w < frame.width && piece.y + piece.h < frame.height;

const wayOf = (a: MotionPiece, b: MotionPiece): number => Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(a.x + a.w - b.x - b.w, a.y + a.h - b.y - b.h));

/** This function makes a tracker. */
export function motionSounds(options: MotionOptions = {}): MotionTracker {
  const { step = 60, pieces: full = 16, most = 8, read = 600 } = options;
  let known: Map<string, Known> | undefined;
  let count = 0;

  return {
    next(frame) {
      const before = known;
      const after = new Map<string, Known>();
      const changes: SoundHit[] = [];
      const shifts: { hit: SoundHit; way: number }[] = [];
      const groups = new Set<string>();
      const reverse = frame.out === true;
      const long = step * Math.max(1, (before?.size ?? 0) / full);
      const group = (event: "split" | "join", piece: MotionPiece): void => {
        const key = `${event} ${piece.parent ?? piece.id}`;
        if (groups.has(key)) return;
        groups.add(key);
        changes.push({ event, pitch: 0.85 + Math.min(4, piece.depth ?? 0) * 0.14, pan: panOf(piece, frame.width) });
      };

      for (const piece of frame.pieces) {
        if (after.size >= read) break;
        const old = before?.get(piece.id);
        if (old === undefined) {
          count += 1;
          const part = (count * GOLDEN) % 1;
          after.set(piece.id, { piece, way: part, note: part });
          if (before !== undefined && inView(piece, frame)) group("split", piece);
          continue;
        }
        const moved = wayOf(old.piece, piece) / long;
        const way = old.way + moved;
        after.set(piece.id, { piece, way: way % 1, note: old.note });
        const note = { pitch: 0.9 + old.note * 0.35, pan: panOf(piece, frame.width), reverse };
        if (old.piece.shape !== piece.shape) changes.push({ event: "shape", ...note });
        else if (way >= 1) shifts.push({ hit: { event: "shift", ...note }, way: moved });
      }
      // A full frame can leave out a piece that is still there, so only a frame with room tells that a piece is gone.
      if (before !== undefined && after.size < read) {
        for (const [id, { piece }] of before) if (!after.has(id) && inView(piece, frame)) group("join", piece);
      }
      known = after;
      shifts.sort((a, b) => b.way - a.way);
      return [...changes, ...shifts.map(({ hit }) => hit)].slice(0, most);
    },
    reset() {
      known = undefined;
    },
  };
}
