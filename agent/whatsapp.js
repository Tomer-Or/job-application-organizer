import pkg from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';
import { extractJob } from './extractor.js';
import { insertJob } from '../server/db.js';

const { Client, LocalAuth } = pkg;

const parseList = (s) =>
  (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

export function startWhatsApp() {
  const groupNames = new Set(
    parseList(process.env.GROUP_NAME ?? 'Referally Student 🐼')
  );
  const targetGroupIds = new Set(parseList(process.env.GROUP_ID));

  const client = new Client({
    authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      protocolTimeout: 120000,
    },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    webVersionCache: {
      type: 'remote',
      remotePath:
        'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/{version}.html',
    },
  });

  client.on('qr', (qr) => {
    console.log('\n[whatsapp] Scan this QR with WhatsApp → Linked Devices:\n');
    qrcode.generate(qr, { small: true });
  });

  client.on('authenticated', () => {
    console.log('[whatsapp] authenticated');
  });

  client.on('auth_failure', (msg) => {
    console.error('[whatsapp] auth failure:', msg);
  });

  client.on('disconnected', (reason) => {
    console.warn('[whatsapp] disconnected:', reason);
  });

  client.on('ready', async () => {
    console.log('[whatsapp] ready');
    if (targetGroupIds.size > 0) {
      console.log(
        `[whatsapp] using GROUP_ID from env: ${[...targetGroupIds].join(', ')}`
      );
    }
    if (groupNames.size > 0) {
      console.log(
        `[whatsapp] will also resolve by name: ${[...groupNames].join(', ')}`
      );
      console.log(
        `[whatsapp] tip: send any message in a target group to register it (or set GROUP_ID in .env to skip).\n`
      );
    }
    // Best-effort group listing — useful for onboarding, but getChats() can hang on
    // accounts with many large groups, so we cap it and never block startup on it.
    const listingTimeoutMs = 30000;
    Promise.race([
      client.getChats(),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error('listing timeout')), listingTimeoutMs)
      ),
    ])
      .then((chats) => {
        const groups = chats.filter((c) => c.isGroup);
        console.log(`[whatsapp] ${groups.length} group(s) visible:`);
        for (const g of groups) {
          const marker = groupNames.has(g.name) ? '  ← target' : '';
          console.log(`  • ${g.name}  [${g.id._serialized}]${marker}`);
        }
        for (const g of groups) {
          if (groupNames.has(g.name)) {
            targetGroupIds.add(g.id._serialized);
          }
        }
        if (targetGroupIds.size > 0) {
          console.log(
            `\n[whatsapp] now listening to: ${[...targetGroupIds].join(', ')}\n`
          );
        }
      })
      .catch((err) => {
        console.warn(
          `[whatsapp] group listing skipped (${err.message}); falling back to lazy resolution.`
        );
      });
  });

  // message_create fires for both incoming AND your own outgoing messages, so
  // self-tests in a group you control still get processed. Dedup is handled by
  // the UNIQUE message_id column in SQLite.
  client.on('message_create', async (message) => {
    try {
      const chatId = message.id?.remote;
      if (!chatId) return;

      if (!targetGroupIds.has(chatId)) {
        // Lazy resolution: only groups end in @g.us, so we skip DMs cheaply
        // without hitting message.getChat().
        if (!chatId.endsWith('@g.us')) return;
        const chat = await message.getChat();
        if (!groupNames.has(chat.name)) return;
        targetGroupIds.add(chatId);
        console.log(`[whatsapp] matched group "${chat.name}" → ${chatId}`);
      }

      if (!message.body || !message.body.trim()) return;

      const extracted = await extractJob(message.body);
      if (!extracted) return;

      const inserted = insertJob({
        ...extracted,
        original_message: message.body,
        message_id: message.id?._serialized ?? null,
      });

      if (inserted) {
        console.log(
          `[agent] saved job #${inserted.id}: ${inserted.title ?? '(no title)'} @ ${
            inserted.company ?? '(no company)'
          }`
        );
      }
    } catch (err) {
      console.error('[whatsapp] message handler error:', err.message);
    }
  });

  client.initialize();
  return client;
}
