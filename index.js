import 'dotenv/config';
import fs from 'node:fs';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import nodemailer from 'nodemailer';

// ── Config ──────────────────────────────────────────────────────────
const {
  PRENOTAMI_EMAIL,
  PRENOTAMI_PASSWORD,
  GMAIL_USER,
  GMAIL_APP_PASSWORD,
  NOTIFY_EMAIL,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  CHECK_INTERVAL_MS = '300000',
  TARGET_SERVICE = 'Id card',
} = process.env;

const INTERVAL = parseInt(CHECK_INTERVAL_MS, 10);
const RUN_ONCE = process.argv.includes('--once');
const HEADLESS = !process.argv.includes('--headed');

const BASE_URL = 'https://prenotami.esteri.it';
const LOGIN_URL = BASE_URL;
const SERVICES_URL = `${BASE_URL}/Services`;
const SESSION_FILE = 'session.json';

// ── Stealth ─────────────────────────────────────────────────────────
chromium.use(StealthPlugin());

// ── Email Transporter ───────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_APP_PASSWORD,
  },
});

// ── Telegram ────────────────────────────────────────────────────────
async function sendTelegram(message) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return;
  try {
    const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      log(`❌ Telegram failed (${res.status}): ${err}`);
    } else {
      log('📨 Telegram message sent');
    }
  } catch (err) {
    log(`❌ Telegram error: ${err.message}`);
  }
}

async function sendNotification(subject, htmlBody, telegramText) {
  // Email
  try {
    await transporter.sendMail({
      from: GMAIL_USER,
      to: NOTIFY_EMAIL,
      subject,
      html: htmlBody,
    });
    log(`📧 Email sent: ${subject}`);
  } catch (err) {
    log(`❌ Email failed: ${err.message}`);
  }

  // Telegram (plain-text version)
  const tgMsg = telegramText || subject;
  await sendTelegram(tgMsg);
}

// ── Helpers ─────────────────────────────────────────────────────────
function log(msg) {
  const ts = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });
  console.log(`[${ts}] ${msg}`);
}

function randomDelay(min = 800, max = 2500) {
  return new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
}

// ── Login ────────────────────────────────────────────────────────────
async function login(page, context) {
  log('Logging in (full flow)...');

  await page.goto(LOGIN_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await randomDelay(1500, 3000);

  // Click the OAuth2 login button — redirects to iam.esteri.it
  await page.waitForSelector('#pingid-button', { timeout: 15000 });
  await randomDelay(500, 1000);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }),
    page.click('#pingid-button'),
  ]);
  await randomDelay(1500, 3000);

  if (!page.url().includes('iam.esteri.it')) {
    log('❌ Did not land on IAM login page. Unexpected redirect.');
    return { status: 'login_failed' };
  }

  // Fields: name="callback_1" = username, name="callback_2" = password
  await page.waitForSelector('input[name="callback_1"]', { timeout: 15000 });

  await page.click('input[name="callback_1"]');
  await randomDelay(300, 600);
  await page.fill('input[name="callback_1"]', PRENOTAMI_EMAIL);
  await randomDelay(400, 800);

  await page.click('input[name="callback_2"]');
  await randomDelay(300, 600);
  await page.fill('input[name="callback_2"]', PRENOTAMI_PASSWORD);
  await randomDelay(500, 1000);

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }),
    page.click('button[type="submit"]'),
  ]);
  log('Credentials submitted, waiting for redirect...');
  await randomDelay(2000, 4000);

  const postLoginUrl = page.url();
  log(`Post-login URL: ${postLoginUrl}`);

  // Still on IAM = OTP challenge or bad credentials
  if (postLoginUrl.includes('iam.esteri.it')) {
    const pageText = await page.$eval('body', (el) => el.innerText);
    if (/otp|one.time|verification code|codice/i.test(pageText)) {
      log('⚠️  OTP page detected! Cannot proceed automatically.');
      log('   Run with --headed and enter the OTP manually.');
      await sendNotification(
        '⚠️ Prenotami: OTP Required',
        '<p>The checker hit an OTP challenge.</p><p>Run with <code>--headed</code> to enter it manually.</p>',
        '⚠️ Prenotami: OTP required. Run with --headed to enter it manually.'
      );
      return { status: 'otp_required' };
    }
    log('❌ Login failed (still on IAM page). Check credentials.');
    return { status: 'login_failed' };
  }

  if (!postLoginUrl.includes('prenotami.esteri.it')) {
    log(`❌ Unexpected post-login URL: ${postLoginUrl}`);
    return { status: 'login_failed' };
  }

  // Save session so future checks skip this whole flow
  await context.storageState({ path: SESSION_FILE });
  log('Session saved.');
  return { status: 'ok' };
}

// ── Core Logic ──────────────────────────────────────────────────────
async function checkForSlots() {
  log('Starting slot check...');

  const browser = await chromium.launch({
    headless: HEADLESS,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
    ],
  });

  const hasSession = fs.existsSync(SESSION_FILE);
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'it-IT',
    timezoneId: 'America/Toronto',
    storageState: hasSession ? SESSION_FILE : undefined,
  });

  const page = await context.newPage();

  try {
    // ── Step 1: Go straight to Services (skip login if session is valid) ──
    if (hasSession) {
      log('Resuming saved session, navigating to Services...');
    } else {
      log('No saved session, will log in first...');
    }

    await page.goto(SERVICES_URL, { waitUntil: 'networkidle', timeout: 30000 });
    await randomDelay(1000, 2000);

    // ── Step 2: Login if session expired / not present ───────────────
    if (!page.url().includes('prenotami.esteri.it/Services')) {
      log('Redirected away from Services — session expired or missing. Logging in...');
      const loginResult = await login(page, context);
      if (loginResult.status !== 'ok') {
        await browser.close();
        return loginResult;
      }
      // After login we're on /UserArea — navigate to Services
      await page.goto(SERVICES_URL, { waitUntil: 'networkidle', timeout: 30000 });
      await randomDelay(1000, 2000);
    }

    // ── Step 4: Find the target service ─────────────────────────────
    log(`Looking for service: "${TARGET_SERVICE}"...`);

    // Take a screenshot for debugging
    await page.screenshot({ path: 'last-services-page.png', fullPage: true });

    // Services are rendered in #dataTableServices as rows: [Type, Service, Description, Booking, Link, Email]
    // Match by the Service column (2nd td) or any column containing TARGET_SERVICE text
    await page.waitForSelector('#dataTableServices tbody tr', { timeout: 15000 });

    const serviceRow = page.locator('#dataTableServices tbody tr').filter({
      hasText: new RegExp(TARGET_SERVICE, 'i'),
    }).first();

    const rowCount = await page.locator('#dataTableServices tbody tr').filter({
      hasText: new RegExp(TARGET_SERVICE, 'i'),
    }).count();

    if (rowCount === 0) {
      log(`Service "${TARGET_SERVICE}" not found in table. Available services:`);
      const allRows = await page.$$eval('#dataTableServices tbody tr', (rows) =>
        rows.map((r) => r.querySelectorAll('td')[1]?.textContent?.trim()).filter(Boolean)
      );
      log(allRows.join(', '));
      await browser.close();
      return { status: 'service_not_found' };
    }

    const bookingHref = await serviceRow.locator('a[href^="/Services/Booking/"]').getAttribute('href');
    log(`Found service — booking URL: ${bookingHref}`);

    // Navigate directly to the booking page
    await page.goto(`${BASE_URL}${bookingHref}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
    await randomDelay(2000, 4000);

    // ── Step 5: Check for available slots ────────────────────────────
    log('Checking for available appointment slots...');

    await page.screenshot({ path: 'last-calendar-page.png', fullPage: true });

    const calendarText = await page.$eval('body', (el) => el.innerText);

    // Positive signals: green/yellow dates, available time slots
    const hasAvailableSlots =
      // Green or yellow calendar cells (available dates)
      (await page.$$('.day-available, .day-green, .day-yellow, td.available, .fc-event')).length > 0 ||
      // Clickable time slots
      (await page.$$('.time-slot, .slot-available, [class*="available"]')).length > 0 ||
      // Text indicators
      /disponibil/i.test(calendarText) ||
      // Non-disabled date cells in calendar
      (await page.$$('td:not(.disabled):not(.old):not(.new) .day, .datepicker td.day:not(.disabled)')).length > 0;

    // Negative signals: "no availability" messages
    const noSlotsIndicators =
      /non ci sono date|nessun appuntamento|non disponibil|no available|no appointment|lista.*attesa|waiting list/i.test(
        calendarText
      );

    if (hasAvailableSlots && !noSlotsIndicators) {
      log('🎉 SLOTS POTENTIALLY AVAILABLE!');

      const detectedAt = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });
      await sendNotification(
        `🎉 Prenotami: "${TARGET_SERVICE}" Slot Found!`,
        `
        <h2>An appointment slot may be available!</h2>
        <p><strong>Service:</strong> ${TARGET_SERVICE}</p>
        <p><strong>Detected at:</strong> ${detectedAt}</p>
        <p><a href="${SERVICES_URL}" style="font-size:18px; font-weight:bold;">👉 Book now on Prenota.Mi</a></p>
        <p style="color:red;">Slots disappear in seconds. Act fast!</p>
        `,
        `🎉 SLOT FOUND!\n\nService: ${TARGET_SERVICE}\nTime: ${detectedAt}\n\n👉 Book NOW: ${SERVICES_URL}\n\nSlots disappear in seconds!`
      );

      await browser.close();
      return { status: 'slots_available' };
    }

    // Check for waiting list option
    const hasWaitingList =
      /lista.*attesa|waiting list|iscri.*lista/i.test(calendarText);

    if (hasWaitingList) {
      log('ℹ️  No slots available, but a Waiting List option was detected.');
    } else {
      log('❌ No slots available.');
    }

    // Log a snippet of what we saw
    const snippet = calendarText.substring(0, 500).replace(/\n+/g, ' | ');
    log(`Calendar page text: ${snippet}`);

    await browser.close();
    return { status: 'no_slots', hasWaitingList };

  } catch (err) {
    log(`❌ Error during check: ${err.message}`);
    await page.screenshot({ path: 'error-screenshot.png', fullPage: true }).catch(() => {});
    await browser.close();
    return { status: 'error', error: err.message };
  }
}

// ── Main Loop ───────────────────────────────────────────────────────
async function main() {
  log('=== Prenotami CIE Slot Checker ===');
  log(`Target service: ${TARGET_SERVICE}`);
  log(`Interval: ${INTERVAL / 1000}s | Headless: ${HEADLESS} | Run once: ${RUN_ONCE}`);
  log('');

  if (RUN_ONCE) {
    const result = await checkForSlots();
    log(`Result: ${JSON.stringify(result)}`);
    process.exit(0);
  }

  // Continuous polling loop
  let consecutiveErrors = 0;
  const MAX_CONSECUTIVE_ERRORS = 5;

  while (true) {
    const result = await checkForSlots();

    if (result.status === 'error') {
      consecutiveErrors++;
      log(`Consecutive errors: ${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}`);

      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        log('Too many consecutive errors. Sending alert and pausing for 30 min...');
        await sendNotification(
          '⚠️ Prenotami Checker: Repeated Errors',
          `<p>The checker hit ${MAX_CONSECUTIVE_ERRORS} consecutive errors. Last error:</p><pre>${result.error}</pre><p>Pausing for 30 minutes.</p>`,
          `⚠️ Checker hit ${MAX_CONSECUTIVE_ERRORS} consecutive errors.\nLast: ${result.error}\nPausing 30 min.`
        );
        await new Promise((r) => setTimeout(r, 30 * 60 * 1000));
        consecutiveErrors = 0;
        continue;
      }
    } else {
      consecutiveErrors = 0;
    }

    if (result.status === 'login_failed') {
      log('Login failed — stopping. Fix credentials in .env and restart.');
      await sendNotification(
        '❌ Prenotami Checker: Login Failed',
        '<p>Login to Prenota.Mi failed. Please check your credentials.</p>',
        '❌ Prenotami login failed. Check credentials in .env.'
      );
      process.exit(1);
    }

    if (result.status === 'otp_required') {
      log('OTP required — pausing for 10 min then retrying...');
      await new Promise((r) => setTimeout(r, 10 * 60 * 1000));
      continue;
    }

    log(`Next check in ${INTERVAL / 1000} seconds...\n`);
    await new Promise((r) => setTimeout(r, INTERVAL));
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
