/**
 * Telegram notifier — sends a message via the Telegram Bot API.
 *
 * SETUP:
 *  1. Open Telegram and message @BotFather: https://t.me/BotFather
 *  2. Send /newbot and follow the prompts; copy the token you receive.
 *  3. Search for your new bot in Telegram and press Start.
 *  4. Get your chat ID by messaging @userinfobot: https://t.me/userinfobot
 *     Copy the "Id" value it replies with.
 *  5. In your .env set:
 *       TELEGRAM_BOT_TOKEN=123456:ABCdefGhIjKlmNoPQRstuVwXyZ
 *       TELEGRAM_CHAT_ID=987654321
 *
 * Both variables must be present for this notifier to activate.
 */

const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env;

export function isEnabled() {
  return Boolean(TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID);
}

export async function send({ subject, text }) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: text || subject,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    });
    if (!res.ok) {
      console.error(`[telegram] Failed (${res.status}): ${await res.text()}`);
    } else {
      console.log('[telegram] Message sent');
    }
  } catch (err) {
    console.error(`[telegram] Error: ${err.message}`);
  }
}
