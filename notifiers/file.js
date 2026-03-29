/**
 * File notifier — always active, no configuration required.
 *
 * Appends one NDJSON line to notifications.log for every notification event.
 * The file is created automatically on first use.
 *
 * Each line is valid JSON:
 *   {"ts":"2026-03-29T18:04:22.123Z","subject":"🎉 ...","text":"🎉 SLOT FOUND!\n..."}
 *
 * Useful commands:
 *   tail -f notifications.log          # watch live
 *   cat notifications.log | jq '.'    # pretty-print all entries
 */

import fs from 'node:fs';

const LOG_FILE = 'notifications.log';

export function isEnabled() {
  return true;
}

export async function send({ subject, text }) {
  const entry = JSON.stringify({ ts: new Date().toISOString(), subject, text: text || subject });
  try {
    fs.appendFileSync(LOG_FILE, entry + '\n');
  } catch (err) {
    console.error(`[file] Failed to write log: ${err.message}`);
  }
}
