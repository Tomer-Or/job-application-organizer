# Job Application Organizer

A local-only Node.js agent that monitors WhatsApp groups for job and internship openings, classifies each message with OpenAI, and serves a localhost dashboard for tracking your applications.

---

## How it works

1. A WhatsApp linked-device session watches one or more groups for new messages.
2. Each message is sent to `gpt-4o-mini` using forced function calling — the model returns a structured JSON object with `is_job` and extracted fields (title, company, location, category, link).
3. Genuine job postings are saved to a local SQLite database. Duplicate messages are silently ignored.
4. A small Express server exposes the data via a REST API and serves a static dashboard at `http://localhost:3000`.

Nothing leaves your machine except the message text sent to OpenAI for classification.

---

## Stack

| Layer | Library |
|---|---|
| WhatsApp client | [whatsapp-web.js](https://wwebjs.dev/) + puppeteer |
| AI classification | [openai](https://github.com/openai/openai-node) — `gpt-4o-mini`, forced function calling |
| Database | [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) — `jobs.db` (local SQLite) |
| Server | [express](https://expressjs.com/) — REST API + static files |
| Frontend | Plain HTML / CSS / JS |

---

## Requirements

- **Node.js 18+**
- An **OpenAI API key**
- A **WhatsApp account** to use as a linked device (no Business API needed)
- ~170 MB free disk space for the bundled Chromium (downloaded once on first `npm install`)

---

## Setup

### 1. Install dependencies

```bash
npm install
```

> The first install is slow — `whatsapp-web.js` downloads a Chromium build (~170 MB) via puppeteer.

### 2. Create your `.env`

```bash
cp .env.example .env
```

Edit `.env` and fill in your values:

```env
OPENAI_API_KEY=sk-...
GROUP_NAME=My Job Group 🐼
PORT=3000
```

See the [Environment variables](#environment-variables) section for all options.

### 3. Start

```bash
npm start
```

On first run a QR code prints in the terminal. Open WhatsApp on your phone → **Settings → Linked Devices → Link a Device** → scan it.

Once connected, the agent lists every visible group and its ID:

```
[whatsapp] 4 group(s) visible:
  • My Job Group 🐼  [120363422517527071@g.us]  ← target
  • Family Chat       [120363422517527072@g.us]
```

If your target group isn't marked `← target`, copy its exact name (emoji and invisible characters matter) into `GROUP_NAME` in `.env` and restart.

Open **http://localhost:3000** to see the dashboard.

The WhatsApp session is cached in `.wwebjs_auth/`, so subsequent runs skip the QR scan.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | Yes | Your OpenAI API key |
| `GROUP_NAME` | Yes* | Display name(s) of the groups to monitor, comma-separated |
| `GROUP_ID` | No | WhatsApp group ID(s), comma-separated — faster startup, skips name resolution |
| `PORT` | No | Dashboard port (default: `3000`) |

\* Either `GROUP_NAME` or `GROUP_ID` must be set. Once the agent resolves a group by name, you can copy its ID into `GROUP_ID` to skip name resolution on future starts.

**Monitoring multiple groups:**

```env
GROUP_NAME=Job Group 🐼,Referrals 2025
GROUP_ID=120363422517527071@g.us,120363422517527072@g.us
```

---

## Dashboard

The dashboard auto-refreshes every 30 seconds and lets you:

- **Filter** by category (Software / Hardware / Product / Other) and status (New / Applied / Closed)
- **Search** by title or company name
- **Cycle status** by clicking the colored badge on any row (New → Applied → Closed → New)
- **View the original WhatsApp message** by clicking "View Original" on any row

---

## Project structure

```
├── index.js               # Entry point — boots DB, API server, and WhatsApp client
├── server/
│   ├── db.js              # SQLite schema + prepared statements (insert, list, update)
│   └── api.js             # Express server (GET /api/jobs, PATCH /api/jobs/:id/status)
├── agent/
│   ├── whatsapp.js        # WhatsApp client, group matching, message routing
│   └── extractor.js       # OpenAI classifier — edit here to tune detection accuracy
└── public/
    ├── index.html
    ├── style.css
    └── app.js             # Client-side filtering, status cycling, auto-refresh
```

The three subsystems (`db`, `api`, `agent`) share only the SQLite file — they do not import each other. This makes each one independently restartable.

---

## Tuning detection accuracy

All detection logic lives in `agent/extractor.js`. The OpenAI system prompt and the JSON Schema for the `record_job` function are both defined there.

- To reduce false positives (non-job messages being saved), tighten the system prompt.
- To catch more postings, broaden it.
- The `category` field is enum-constrained to `Software | Hardware | Product | Other`.

Do not edit `agent/whatsapp.js` for detection changes — it only handles routing.

---

## API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/jobs` | Returns all jobs as a JSON array (filtering is done client-side) |
| `PATCH` | `/api/jobs/:id/status` | Updates a job's status; body: `{"status": "Applied"}` |

Valid status values: `New`, `Applied`, `Closed`.

---

## Notes

- **Deduplication**: each WhatsApp message has a serialized ID stored in a `UNIQUE` column. Reconnects and replays never create duplicate rows.
- **Session reset**: delete `.wwebjs_auth/` to force a fresh QR scan on next start.
- **Wipe the database**: delete `jobs.db` to start fresh.
- **Cost**: `gpt-4o-mini` is very cheap. Classifying hundreds of messages per day costs fractions of a cent.

---

## License

MIT
