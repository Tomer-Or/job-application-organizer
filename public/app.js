const STATUS_CYCLE = { New: 'Applied', Applied: 'Closed', Closed: 'New' };

const state = {
  jobs: [],
  expanded: new Set(),
};

const els = {
  rows: document.getElementById('rows'),
  empty: document.getElementById('empty'),
  meta: document.getElementById('meta'),
  search: document.getElementById('search'),
  category: document.getElementById('category'),
  status: document.getElementById('status'),
  refresh: document.getElementById('refresh'),
};

async function loadJobs() {
  const res = await fetch('/api/jobs');
  if (!res.ok) {
    els.meta.textContent = `Failed to load: HTTP ${res.status}`;
    return;
  }
  state.jobs = await res.json();
  render();
}

function render() {
  const q = els.search.value.trim().toLowerCase();
  const cat = els.category.value;
  const stat = els.status.value;

  const filtered = state.jobs.filter((j) => {
    if (cat && j.category !== cat) return false;
    if (stat && j.status !== stat) return false;
    if (q) {
      const hay = `${j.title ?? ''} ${j.company ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  els.meta.textContent = `${filtered.length} of ${state.jobs.length} jobs`;
  els.rows.innerHTML = '';
  els.empty.hidden = filtered.length > 0;

  for (const j of filtered) {
    els.rows.appendChild(buildRow(j));
    if (state.expanded.has(j.id)) {
      els.rows.appendChild(buildOriginalRow(j));
    }
  }
}

function buildRow(j) {
  const tr = document.createElement('tr');
  tr.dataset.id = j.id;

  tr.appendChild(td(j.title ?? muted('—')));
  tr.appendChild(td(j.company ?? muted('—')));
  tr.appendChild(td(j.location ?? muted('—')));
  tr.appendChild(td(j.category ?? muted('—')));

  const linkTd = document.createElement('td');
  const safeLink = httpUrl(j.application_link);
  if (safeLink) {
    const a = document.createElement('a');
    a.href = safeLink;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Open ↗';
    linkTd.appendChild(a);
  } else {
    linkTd.appendChild(muted('—'));
  }
  tr.appendChild(linkTd);

  const statusTd = document.createElement('td');
  const badge = document.createElement('span');
  badge.className = `badge ${j.status}`;
  badge.textContent = j.status;
  badge.title = 'Click to cycle status';
  badge.addEventListener('click', () => cycleStatus(j.id, badge));
  statusTd.appendChild(badge);
  tr.appendChild(statusTd);

  tr.appendChild(td(formatDate(j.date_detected)));

  const toggleTd = document.createElement('td');
  const btn = document.createElement('button');
  btn.className = 'toggle';
  btn.textContent = state.expanded.has(j.id) ? 'Hide' : 'View Original';
  btn.addEventListener('click', () => {
    if (state.expanded.has(j.id)) state.expanded.delete(j.id);
    else state.expanded.add(j.id);
    render();
  });
  toggleTd.appendChild(btn);
  tr.appendChild(toggleTd);

  return tr;
}

function buildOriginalRow(j) {
  const tr = document.createElement('tr');
  tr.className = 'original';
  const cell = document.createElement('td');
  cell.colSpan = 8;
  const pre = document.createElement('pre');
  pre.textContent = j.original_message ?? '';
  cell.appendChild(pre);
  tr.appendChild(cell);
  return tr;
}

async function cycleStatus(id, badge) {
  const job = state.jobs.find((j) => j.id === id);
  if (!job) return;
  const next = STATUS_CYCLE[job.status] ?? 'New';
  const previous = job.status;

  job.status = next;
  badge.className = `badge ${next}`;
  badge.textContent = next;

  try {
    const res = await fetch(`/api/jobs/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    job.status = previous;
    badge.className = `badge ${previous}`;
    badge.textContent = previous;
    alert(`Failed to update status: ${err.message}`);
  }
}

function td(content) {
  const c = document.createElement('td');
  if (content instanceof Node) c.appendChild(content);
  else c.textContent = content;
  return c;
}

function muted(text) {
  const span = document.createElement('span');
  span.className = 'muted';
  span.textContent = text;
  return span;
}

function httpUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

els.search.addEventListener('input', render);
els.category.addEventListener('change', render);
els.status.addEventListener('change', render);
els.refresh.addEventListener('click', loadJobs);

loadJobs();
setInterval(loadJobs, 30_000);
