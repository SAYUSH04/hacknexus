// Limits for a team's PPT, shared by the page that sends it and the server that checks it.

/** Ten teams at this size use a quarter of Neon's free 1 GB. */
export const DECK_MAX_BYTES = 25 * 1024 * 1024;
/** Vercel refuses requests over 4.5 MB. Smaller pieces also lose less when the Wi-Fi drops. */
export const DECK_PART_BYTES = 2 * 1024 * 1024;

export const partCount = (size: number) => Math.ceil(size / DECK_PART_BYTES);
export const partSize = (size: number, part: number) => Math.min(DECK_PART_BYTES, size - part * DECK_PART_BYTES);

export const megabytes = (bytes: number) => `${Math.max(0.1, bytes / 1024 / 1024).toFixed(1)} MB`;
