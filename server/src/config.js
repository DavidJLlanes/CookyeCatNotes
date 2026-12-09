import { join, resolve } from 'node:path';

/**
 * Repeating reminders ("every day at 9:00") are rolled forward with local
 * calendar maths, so the server must think in David's time zone or they drift
 * an hour at every DST change. Node reads TZ when it is first needed.
 */
process.env.TZ ||= 'Europe/Madrid';

/** All settings come from environment variables (see ../README.md). */
export const config = {
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '127.0.0.1',
  /** Public path prefix the reverse proxy forwards, e.g. /notas-api. */
  basePath: (process.env.BASE_PATH ?? '/notas-api').replace(/\/$/, ''),
  dataDir: resolve(process.env.DATA_DIR ?? './data'),
  /**
   * Daily copy of the data (one, overwritten each day). On the VPS BACKUP_DIR=/var/backups/cookyecat-push
   * (outside DATA_DIR); if it can't be written, DATA_DIR/backups is used.
   */
  backupDirs: [process.env.BACKUP_DIR, join(resolve(process.env.DATA_DIR ?? './data'), 'backups')].filter(Boolean),
  /** A single copy of the notes: each day's replaces the previous one (David's decision). */
  backupKeep: Number(process.env.BACKUP_KEEP ?? 1),
  backupMaxBytes: Number(process.env.BACKUP_MAX_MB ?? 300) * 1024 * 1024,
  /** Contact for push services (required by the VAPID spec). */
  subject: process.env.VAPID_SUBJECT ?? 'mailto:admin@djl.com.es',
  /** Allowed browser origin for CORS (only needed if the API is on another origin). */
  allowOrigin: process.env.ALLOW_ORIGIN ?? 'https://djl.com.es',
  tickMs: Number(process.env.TICK_MS ?? 10_000),
  maxBodyBytes: 512 * 1024,
  /** Keep below the reverse proxy limit (nginx default client_max_body_size is 1 MB). */
  maxSyncBodyBytes: 1024 * 1024,
};
