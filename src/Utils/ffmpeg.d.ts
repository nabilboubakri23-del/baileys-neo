// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
// Baileys-Neo type definitions.
import type { Readable } from 'stream';
/** Default time limit for one FFmpeg run, in ms. */
export declare const FFMPEG_TIMEOUT_MS = 30000;
export interface FFmpegOptions {
    /** Binary to run. Default: the `FFMPEG_PATH` environment variable, then `'ffmpeg'`. */
    ffmpegPath?: string;
    /** Kill the process after this long, in ms (`0` = no limit). Default {@link FFMPEG_TIMEOUT_MS}. */
    timeoutMs?: number;
    /** Cancel the run. */
    signal?: AbortSignal;
    /** Data piped to stdin (for a `pipe:0` input). */
    input?: Buffer | Readable;
}
/**
 * Run FFmpeg (spawned, no shell) and collect stdout.
 * @param args FFmpeg arguments, without the binary name
 * @returns everything FFmpeg wrote to stdout
 */
export declare const runFFmpeg: (args: string[], options?: FFmpegOptions) => Promise<Buffer>;
/**
 * Grab one video frame as a JPEG, read straight from FFmpeg's stdout.
 * @param path video file path or URL FFmpeg can read
 * @param time position, e.g. `'00:00:00'` or `'1.5'`. Default `'00:00:00'`
 * @param size output width; the height keeps the aspect ratio. Default `{ width: 32 }`
 */
export declare const extractVideoThumb: (path: string, time?: string | number, size?: {
    width: number;
}, options?: FFmpegOptions) => Promise<Buffer>;
