# Prenotami Slot Checker

Automated Playwright-based checker for appointment slots on [Prenota.Mi](https://prenotami.esteri.it) — the Italian Ministry of Foreign Affairs booking portal used by consulates worldwide.

Polls every 5 minutes (configurable) and notifies you via **email** and/or **Telegram** the moment a slot opens up. Works for any consulate and any service (CIE, Passport, Schengen visa, Citizenship, etc.).

## Setup

### 1. Prerequisites

- **Node.js** 18+ (LTS recommended)
- At least one notification channel: **Gmail** and/or **Telegram** (both optional — but you need at least one or you'll never hear about slots)

### 2. Install

```bash
cd prenotami-checker
npm install
npx playwright install chromium
```

### 3. Configure

```bash
cp .env.example .env
```

Edit `.env` and fill in:

| Variable | Required | Description |
|---|---|---|
| `PRENOTAMI_EMAIL` | Yes | Your Prenota.Mi login email |
| `PRENOTAMI_PASSWORD` | Yes | Your Prenota.Mi password |
| `GMAIL_USER` | No | Gmail address to send notifications from |
| `GMAIL_APP_PASSWORD` | No | Gmail App Password (not your account password) |
| `NOTIFY_EMAIL` | No | Where to receive email notifications |
| `TELEGRAM_BOT_TOKEN` | No | Telegram bot token |
| `TELEGRAM_CHAT_ID` | No | Your Telegram user or chat ID |
| `CHECK_INTERVAL_MS` | No | Polling interval in ms (default: `300000` = 5 min) |
| `TARGET_SERVICE` | No | Service name to match — see your consulate's `/Services` page (default: `Id card`) |

Both notification channels are optional but you should enable at least one.

#### Gmail setup

1. Go to your [Google Account](https://myaccount.google.com/security) and enable **2-Step Verification**
2. Go to [App Passwords](https://myaccount.google.com/apppasswords)
3. Create a new app password — name it anything (e.g. "Prenotami")
4. Copy the 16-character password into `GMAIL_APP_PASSWORD`
5. Set `GMAIL_USER` to your Gmail address and `NOTIFY_EMAIL` to wherever you want alerts sent (can be the same address)

#### Telegram setup

1. Open Telegram and message [@BotFather](https://t.me/BotFather)
2. Send `/newbot` and follow the prompts to create a bot
3. Copy the token it gives you into `TELEGRAM_BOT_TOKEN`
4. Start a chat with your new bot (search its username and press Start)
5. Get your chat ID by messaging [@userinfobot](https://t.me/userinfobot) — copy the `Id` value into `TELEGRAM_CHAT_ID`

### 4. Run

```bash
# Continuous polling (default)
npm start

# Single check (good for testing)
npm run check-once

# With visible browser (for debugging / OTP entry)
node index.js --headed

# Single check + visible browser
node index.js --once --headed
```

## How It Works

1. Launches a stealth-configured Chromium browser
2. Logs into Prenota.Mi with your credentials
3. Navigates to the Services page
4. Finds the target service and clicks it
5. Checks the calendar/booking page for available slots
6. If slots are found → sends email and/or Telegram notification with a direct link
7. If OTP is required → notifies you to run with `--headed`
8. Takes debug screenshots (`last-services-page.png`, `last-calendar-page.png`)
9. Waits 5 minutes and repeats

## ⚠️ Important Notes

### Bot Detection

Prenota.Mi has bot detection that can **lock your account** if it detects automated access patterns. This script uses:

- `playwright-extra` with the stealth plugin
- Randomized delays between actions
- Realistic user agent and viewport
- 5-minute intervals (not aggressive)

Even so, **use at your own risk**. If your account gets locked, it typically unlocks after 24 hours, or you can contact `londra.informatica@esteri.it` (though Toronto may have a different contact).

### OTP Challenges

Prenota.Mi may require an OTP (one-time password) on login. If this happens:

1. The script will pause and notify you via email
2. Run with `--headed` to see the browser and enter the OTP manually
3. After the first manual login, subsequent sessions may not require OTP

### Toronto Slot Release Pattern

Per the Toronto consulate: **new appointments are released daily around 6:00 PM ET**. Consider running the checker more aggressively around that window by temporarily adjusting `CHECK_INTERVAL_MS` to `60000` (1 minute).

### Optimal Strategy

```bash
# Run a cron that starts aggressive checking at 5:50 PM ET
# and switches back to relaxed mode at 6:30 PM ET
```

Or just keep it running 24/7 at 5-minute intervals — it's lightweight.

## Debugging

The script saves screenshots on each run:

- `last-services-page.png` — what the services page looks like
- `last-calendar-page.png` — what the calendar/booking page looks like
- `error-screenshot.png` — captured on errors

These are invaluable for figuring out if selectors need updating (Prenota.Mi changes its UI periodically).

## First Run Recommendation

1. Run `node index.js --once --headed` first
2. Watch the browser — verify login works, see the services page
3. Confirm the service name matches `TARGET_SERVICE` in your `.env`
4. Adjust selectors in `index.js` if the UI has changed
5. Once satisfied, run `npm start` in the background

## Running as a Background Service (Optional)

```bash
# Using pm2
npm install -g pm2
pm2 start index.js --name prenotami-checker
pm2 save
pm2 startup  # auto-start on reboot

# Or using screen/tmux
screen -S prenotami
npm start
# Ctrl+A, D to detach
```
