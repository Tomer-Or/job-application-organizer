# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

A local-only Node.js agent that listens to a single WhatsApp group, asks the OpenAI API to decide whether each message is a job/internship opening and extract structured fields, persists hits to SQLite, and exposes a localhost dashboard for viewing/filtering/status-managing those jobs.

## Run / develop

- `npm install` — installs deps (note: `whatsapp-web.js` pulls Chromium via puppeteer; first install is slow and downloads ~170 MB)
- `node index.js` (or `npm start`) — boots the whole stack; on first run a QR code prints to the terminal — scan it from WhatsApp → Linked Devices
- No test runner, linter, or build step is configured. `index.js` is the only entry point.

## Architecture

`index.js` is a thin orchestrator that boots three independent subsystems in order:

1. `server/db.js` — `better-sqlite3` connection + schema migration + prepared statements (`insertJob`, `listJobs`, `updateStatus`). DB file is `./jobs.db`.
2. `server/api.js` — Express app with two endpoints (`GET /api/jobs`, `PATCH /api/jobs/:id/status`) and static serving of `/public`.
3. `agent/whatsapp.js` — `whatsapp-web.js` Client with `LocalAuth` (session persisted in `.wwebjs_auth/`). On `ready` it logs every group name + id; on each `message` it filters by `chat.name === process.env.GROUP_NAME` then hands the body to `agent/extractor.js`.

The subsystems do not import each other directly. Their only shared state is the SQLite DB — the agent writes rows via `db.insertJob`, the API reads them. This makes each piece independently restartable and testable.

## Where to tune detection accuracy

`agent/extractor.js` is the only place where job-detection logic lives. It uses OpenAI Chat Completions with **forced function calling** (`tool_choice: { type: "function", function: { name: "record_job" } }`) so the model always emits structured arguments. The function's JSON Schema constrains the output (notably `category` is enum-restricted to `Software | Hardware | Product | Other`). OpenAI's automatic prompt caching kicks in for the repeated system prompt — no explicit cache markers needed.

If detection is too noisy or too strict, edit the system prompt and/or the function description there — not in `agent/whatsapp.js`.

## Non-obvious things to know

- **Dedup**: `jobs.message_id` is a UNIQUE column populated from `message.id._serialized`. Inserts use `INSERT OR IGNORE` so reconnects don't double-insert.
- **Group matching is by display name** (`chat.name`), set via `GROUP_NAME` env var. The first-run console listing is there so you can copy the exact name (emoji + invisible chars matter).
- **Session persistence**: deleting `.wwebjs_auth/` forces a fresh QR scan on next start.
- **Filtering is client-side**: `GET /api/jobs` always returns everything; the frontend (`public/app.js`) does category/status/search filtering and sorting in JS. Don't move filtering into the API without a reason.
- **Model**: `gpt-4o-mini` — defined as a constant at the top of `agent/extractor.js`.
