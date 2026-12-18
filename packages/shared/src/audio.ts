/**
 * Audio blocks: an attached sound file (a voice note, an interview…) played in the browser's own player.
 *
 * Browsers and systems name the same formats differently ("audio/x-m4a" for an .m4a picked on a Mac, "audio/x-wav"
 * on Windows…), so a file is recognized by its type or, failing that, by the end of its name.
 */

/** Sound types the browsers can play. */
const AUDIO_TYPES = /^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|x-aac|ogg|opus|wav|x-wav|wave|vnd\.wave|webm|flac|x-flac)$/i;
const AUDIO_FILE = /\.(mp3|m4a|aac|oga|ogg|opus|wav|weba|flac)$/i;

/** What a file input offers in an audio block. */
export const AUDIO_ACCEPT = "audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac";

/** Whether a file is a sound the audio block can play, from its type or its name. */
export function isPlayableAudio(mimeType: string | null | undefined, name?: string | null): boolean {
  const type = (mimeType ?? "").toLowerCase().split(";")[0]!.trim();
  if (AUDIO_TYPES.test(type)) return true;
  // A file sent without a type, or as "application/octet-stream": its name tells.
  return (!type || type === "application/octet-stream") && AUDIO_FILE.test(name ?? "");
}

/** Speeds offered by the player, in the order a click goes through them. */
export const AUDIO_SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;

/** The speed after `speed` in AUDIO_SPEEDS (back to 1 after the last one). */
export function nextAudioSpeed(speed: number): number {
  const i = AUDIO_SPEEDS.findIndex((s) => s === speed);
  return AUDIO_SPEEDS[(i + 1) % AUDIO_SPEEDS.length] ?? 1;
}
