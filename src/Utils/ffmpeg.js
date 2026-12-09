// Author: NABIL (NEO). Part of Baileys-Neo, GPL-3.0.
import { Rift } from '../Rift/index.js';
import { spawn } from 'child_process';

/**
 * FFmpeg runner built on spawn (no shell, streamed output).
 *
 * Baileys-Neo: replaces execFile, which buffers all output in memory up to a
 * fixed limit and writes thumbnails through a temporary file. With spawn the
 * output is streamed from stdout, stderr is capped, and every run has a
 * timeout and can be cancelled, so large media cannot hang the bot.
 */

/** Default time limit for one FFmpeg run. */
export const FFMPEG_TIMEOUT_MS = 30000;

/** Only the tail of stderr is kept for error messages. */
const MAX_STDERR_BYTES = 8 * 1024;

/**
 * Run FFmpeg and collect stdout.
 *
 * @param {string[]} args FFmpeg arguments (without the binary name)
 * @param {object} [options]
 * @param {string} [options.ffmpegPath] binary to run (default: FFMPEG_PATH env or 'ffmpeg')
 * @param {number} [options.timeoutMs] kill the process after this long (0 = no limit)
 * @param {AbortSignal} [options.signal] cancel the run
 * @param {Buffer | import('stream').Readable} [options.input] data piped to stdin (for 'pipe:0' input)
 * @returns {Promise<Buffer>} everything FFmpeg wrote to stdout
 */
export const runFFmpeg = (args, options = {}) => {
    const { ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg', timeoutMs = FFMPEG_TIMEOUT_MS, signal, input } = options;
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new Rift('CANCELLED', 'FFmpeg run aborted', { operation: 'runFFmpeg' }));
            return;
        }
        const child = spawn(ffmpegPath, ['-hide_banner', '-nostdin', ...args], {
            stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
            windowsHide: true
        });
        const stdout = [];
        let stderr = Buffer.alloc(0);
        let failure;
        let timer;
        const stop = (error) => {
            failure ??= error;
            child.kill('SIGKILL');
        };
        const onAbort = () => stop(new Rift('CANCELLED', 'FFmpeg run aborted', { operation: 'runFFmpeg' }));
        if (timeoutMs > 0) {
            timer = setTimeout(() => stop(new Rift('TIMED_OUT', `FFmpeg timed out after ${timeoutMs} ms`, { operation: 'runFFmpeg' })), timeoutMs);
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        child.stdout.on('data', (chunk) => stdout.push(chunk));
        child.stderr.on('data', (chunk) => {
            stderr = Buffer.concat([stderr, chunk]);
            if (stderr.length > MAX_STDERR_BYTES) {
                stderr = stderr.subarray(stderr.length - MAX_STDERR_BYTES);
            }
        });
        child.once('error', (error) => {
            failure ??=
                error.code === 'ENOENT'
                    ? new Rift('DEPENDENCY_MISSING', `FFmpeg not found ("${ffmpegPath}"). Install ffmpeg or set FFMPEG_PATH`, { operation: 'runFFmpeg' })
                    : error;
        });
        child.once('close', (code, killedBy) => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            if (failure) {
                reject(failure);
            }
            else if (code !== 0) {
                const detail = stderr.toString('utf8').trim();
                reject(new Rift('MEDIA_PROCESSING_FAILED', `FFmpeg failed (${killedBy || `code ${code}`})${detail ? `: ${detail}` : ''}`, { operation: 'runFFmpeg' }));
            }
            else {
                resolve(Buffer.concat(stdout));
            }
        });
        if (input) {
            child.stdin.on('error', () => { }); // FFmpeg may close stdin early; the exit code reports real failures
            if (Buffer.isBuffer(input)) {
                child.stdin.end(input);
            }
            else {
                input.pipe(child.stdin);
            }
        }
    });
};

/**
 * Grab one video frame as a JPEG, read straight from FFmpeg's stdout.
 *
 * @param {string} path video file path or URL FFmpeg can read
 * @param {string} [time] position, e.g. '00:00:00' or '1.5'
 * @param {{ width: number }} [size] output width; height keeps the aspect ratio
 * @param {Parameters<typeof runFFmpeg>[1]} [options]
 * @returns {Promise<Buffer>}
 */
export const extractVideoThumb = async (path, time = '00:00:00', size = { width: 32 }, options) => {
    const buffer = await runFFmpeg([
        '-loglevel', 'error',
        '-ss', String(time),
        '-i', path,
        '-an', '-sn', '-dn',
        '-map_metadata', '-1',
        '-vf', `scale=${Number(size.width) || 32}:-2`,
        '-frames:v', '1',
        '-c:v', 'mjpeg',
        '-f', 'image2pipe',
        'pipe:1'
    ], options);
    if (!buffer.length) {
        throw new Rift('MEDIA_PROCESSING_FAILED', 'FFmpeg returned no frame', { operation: 'extractVideoThumb' });
    }
    return buffer;
};
