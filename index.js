import 'dotenv/config';
import { initDb } from './server/db.js';
import { startServer } from './server/api.js';
import { startWhatsApp } from './agent/whatsapp.js';

initDb();
startServer(Number(process.env.PORT) || 3000);
startWhatsApp();
