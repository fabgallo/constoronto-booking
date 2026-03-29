import 'dotenv/config';
import * as file from './notifiers/file.js';
import * as gmail from './notifiers/gmail.js';
import * as telegram from './notifiers/telegram.js';

const notifiers = { file, gmail, telegram };

const payload = {
  subject: '🧪 Prenotami: notification test',
  html: '<h2>Test</h2><p>If you received this, the notifier is working correctly.</p>',
  text: '🧪 Prenotami notification test — if you received this, the notifier is working correctly.',
};

console.log('Notifier status:');
for (const [name, notifier] of Object.entries(notifiers)) {
  console.log(`  ${name}: ${notifier.isEnabled() ? 'enabled' : 'disabled (not configured)'}`);
}
console.log('');

for (const [name, notifier] of Object.entries(notifiers)) {
  if (!notifier.isEnabled()) continue;
  process.stdout.write(`Sending via ${name}... `);
  await notifier.send(payload);
}
