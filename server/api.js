import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listJobs, updateStatus } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const VALID_STATUSES = ['New', 'Applied', 'Closed'];

export function startServer(port) {
  const app = express();
  app.use(express.json());

  app.get('/api/jobs', (_req, res) => {
    res.json(listJobs());
  });

  app.patch('/api/jobs/:id/status', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'invalid id' });
    }
    const { status } = req.body ?? {};
    if (!VALID_STATUSES.includes(status)) {
      return res
        .status(400)
        .json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    const updated = updateStatus(id, status);
    if (!updated) return res.status(404).json({ error: 'job not found' });
    res.json(updated);
  });

  app.use(express.static(PUBLIC_DIR));

  app.listen(port, '127.0.0.1', () => {
    console.log(`[server] listening on http://localhost:${port}`);
  });
}
