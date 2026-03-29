/**
 * Gmail notifier — sends HTML email via nodemailer + Gmail SMTP.
 *
 * SETUP:
 *  1. Enable 2-Step Verification on your Google account:
 *     https://myaccount.google.com/security
 *  2. Create an App Password at https://myaccount.google.com/apppasswords
 *     (name it anything, e.g. "Prenotami Checker")
 *  3. In your .env set:
 *       GMAIL_USER=you@gmail.com
 *       GMAIL_APP_PASSWORD=xxxx xxxx xxxx xxxx
 *       NOTIFY_EMAIL=recipient@example.com   (can be the same as GMAIL_USER)
 *
 * All three variables must be present for this notifier to activate.
 */

import nodemailer from 'nodemailer';

const { GMAIL_USER, GMAIL_APP_PASSWORD, NOTIFY_EMAIL } = process.env;

export function isEnabled() {
  return Boolean(GMAIL_USER && GMAIL_APP_PASSWORD && NOTIFY_EMAIL);
}

const transporter = isEnabled()
  ? nodemailer.createTransport({ service: 'gmail', auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD } })
  : null;

export async function send({ subject, html }) {
  try {
    await transporter.sendMail({ from: GMAIL_USER, to: NOTIFY_EMAIL, subject, html });
    console.log(`[gmail] Sent: ${subject}`);
  } catch (err) {
    console.error(`[gmail] Failed: ${err.message}`);
  }
}
