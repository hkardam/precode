/* PreCode demo app. Static, no build step. State lives in memory and localStorage. */
{
const KEY = 'precode-demo-v1';
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved && saved.v === 3 ? saved : null;
  } catch (error) {
    return null;
  }
}
let S; // set at boot by migrate(load())
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (error) {
    // Storage can be full or blocked; the demo still works in memory.
  }
}
const blobs = {}; // media too large to persist: id -> object URL (this session only)

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
const uid = () => Math.random().toString(36).slice(2, 9);
const U = (id) => S.users.find((u) => u.id === id) || { id, name: 'Unknown', initials: '?', role: 'Guest', cap: 1 };
const leadsOf = (p) => p.leads && p.leads.length ? p.leads : [p.lead];
const P = (id) => S.projects.find((p) => p.id === id) || { id, name: id, repos: [] };
const TK = (id) => S.tasks.find((t) => t.id === id);
const W = (id) => S.workflows.find((w) => w.id === id);
const I = (id) => S.integrations.find((i) => i.id === id);
const first = (id) => U(id).name.split(' ')[0];
const ago = (ts) => {
  const seconds = (Date.now() - ts) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago';
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago';

  const days = Math.floor(seconds / 86400);
  return days === 1 ? 'yesterday' : days + 'd ago';
};
const clock = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const midnight = (ts) => {
  const date = new Date(ts);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};
const dueStr = (ts) => {
  const days = Math.round((midnight(ts) - midnight(Date.now())) / 864e5);
  const label = new Date(ts).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });

  if (days < 0) return 'overdue · ' + label;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return 'due ' + label;
};
const av = (id, sm) => `<span class="pc-avatar${sm ? ' pc-avatar--sm' : ''}" title="${esc(U(id).name)}">${esc(U(id).initials)}</span>`;
const badge = (word, kind) => `<span class="pc-badge${kind ? ' pc-badge--' + kind : ''}">${esc(word)}</span>`;
const rich = (s) => esc(s).replace(/`([^`]+)`/g, '<span class="pc-mono">$1</span>').replace(/@(\w+)/g, '<span class="mention">@$1</span>');
const STOP = new Set(['a', 'an', 'the', 'for', 'of', 'and', 'to', 'with', 'in', 'on', 'between', 'by']);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').split('-').filter((w) => w && !STOP.has(w)).slice(0, 3).join('-') || 'task';
const branchFor = (t) => t.branch || `${t.id.toLowerCase()}-${slug(t.title)}`;
const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;

const ST = { open: ['Awaiting solution', 'pending'], draft: ['Draft', ''], submitted: ['Submitted', 'review'], changes: ['Changes requested', 'rejected'], approved: ['Approved', 'approved'], inprogress: ['In progress', 'review'], done: ['Done', 'approved'] };
const sb = (st) => badge(ST[st][0], ST[st][1]);
const PRS = { review: ['Review requested', 'pending'], open: ['PR open', 'review'], failed: ['Checks failed', 'rejected'], merged: ['Merged', 'approved'] };
const INS = { connected: ['Connected', 'approved'], reconnect: ['Reconnect', 'rejected'], off: ['Not connected', ''], connecting: ['Connecting', 'pending'] };
const ROLES = ['Admin', 'Lead/Reviewer', 'Developer', 'Guest'];
const canReviewRole = (id) => ['Admin', 'Lead/Reviewer'].includes(U(id).role);

const ICONS = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/>',
  flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v4a3 3 0 0 0 3 3h6.5"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  ide: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 10l-2.5 2.5L9 15M15 10l2.5 2.5L15 15"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  filter: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  branch: '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8v8M18 10.5c0 4-6 3-11 6"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  board: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  files: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  git: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7M8.5 6.5c5 0 7 1.5 7.5 3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v5h5"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  q: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 16.8h.01"/>',
  suggest: '<path d="M4 20h4L18 10l-4-4L4 16z"/><path d="M14 20h6"/>',
  pin: '<path d="M9 3h6l-1 6 3 3H7l3-3zM12 12v9"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  collapse: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  text: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  todo: '<rect x="3.5" y="4" width="6" height="6" rx="1"/><path d="M5 7l1 1 2-2M13 7h8M3.5 14h6v6h-6zM13 17h8"/>',
  callout: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  code: '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
  diagram: '<rect x="3" y="4" width="7" height="5" rx="1"/><rect x="14" y="15" width="7" height="5" rx="1"/><path d="M6.5 9v3a3 3 0 0 0 3 3H14"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-9 8"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  book: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'
};
const ic = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const stepIcon = (s) => s.kind === 'when' ? 'bolt' : s.kind === 'if' ? 'filter' : s.type.startsWith('slack') ? 'chat' : s.type.startsWith('github') ? 'branch' : s.type.startsWith('mcp') ? 'plug' : s.type.startsWith('task') ? 'tasks' : 'ext';

/* ---------- ephemeral UI state ---------- */
const ui = {
  taskView: 'board', tf: { project: 'all', who: 'all', q: '' }, dashTab: 'tasks', wfSel: null, openRuns: {}, team: 'platform',
  tl: 'all', cmTab: 'write', cmDraft: '', pop: null, menu: null, secMenu: null, noteForm: null, showNote: {}, padFull: false, editDesc: false,
  pq: { q: '', status: 'all', team: 'all' }, pview: 'cards', ptf: { q: '', who: 'all' },
  cx: { pid: null, sel: 'context' }, spec: { busy: null, step: 0, screen: 0, tid: null },
  chat: { sel: null, project: 'all', src: { tasks: true, skills: true, docs: true, context: true }, busy: false, draft: '', stop: null },
  ide: { cm: { kind: 'drift', ref: 'task', text: '' }, sel: null, tab: 'detail', prompt: null, term: [], panel: false, done: true, filter: '', pick: false, busy: false, running: false, finished: false }
};

ui.ai = { text: '', busy: false, step: 0, draft: null, err: null };

/* ---------- derived ---------- */
const isActive = (t) => t.status !== 'done';
const canWrite = (t) => S.me === t.assignee && ['open', 'draft', 'changes'].includes(t.status);
const canReview = (t) => t.status === 'submitted' && S.me !== t.assignee && (S.me === t.reviewer || S.me === t.creator);
const openCount = (u) => S.tasks.filter((t) => t.assignee === u && isActive(t)).length;
const mentionsFor = (userId) => {
  const mention = '@' + first(userId);
  const matches = [];

  S.tasks.forEach((task) => {
    task.comments.forEach((comment) => {
      if (comment.text.includes(mention) && comment.by !== userId) {
        matches.push({ t: task, c: comment });
      }
    });
  });

  return matches.sort((a, b) => b.c.at - a.c.at);
};
const URG = { changes: 0, open: 1, draft: 2, submitted: 3, approved: 4, inprogress: 5, done: 6 };
const byUrgency = (a, b) => (URG[a.status] - URG[b.status]) || (a.due - b.due);
const awaiting = () => {
  const write = S.tasks.filter((t) => canWrite(t));
  const reviews = S.tasks.filter((t) => canReview(t));
  const prs = S.prs.filter((p) => p.reviewer === S.me && ['review', 'failed'].includes(p.status));
  return { write, reviews, prs, n: write.length + reviews.length + prs.length };
};

/* ---------- toasts & overlays ---------- */
function toast(html, ms = 4200) {
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="dot"></span><div>${html}</div>`;
  const box = $('#toasts'); box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => el.remove(), ms);
}
function overlay(html, drawer) {
  const o = $('#overlay');
  o.innerHTML = `<div class="scrim${drawer ? ' drawer-scrim' : ''}">${html}</div>`;
  focusable();
  const f = o.querySelector('input:not([type=checkbox]):not([type=file]), textarea, select, button.pc-btn--primary');
  if (f) f.focus();
}
const closeOverlay = () => { $('#overlay').innerHTML = ''; };
const modal = (title, body, foot, wide) => overlay(`<div class="pc-card modal${wide ? ' modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
  <div class="pc-card__head"><h2 class="pc-card__title">${esc(title)}</h2><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="close" aria-label="Close">Close</button></div>
  ${body}${foot ? `<div class="pc-composer__foot">${foot}</div>` : ''}</div>`);
const drawer = (title, body, head = '') => overlay(`<aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(title)}">
  <div class="pc-card__head"><h2 class="pc-card__title">${esc(title)}</h2>${head}<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="close">Close</button></div>
  <div class="pc-card__body">${body}</div></aside>`, true);

/* ---------- diagram: "a -> b" lines to a layered SVG ---------- */
let dgN = 0;
function parseDiagram(src) {
  const nodes = [], seen = new Set(), edges = [], hl = new Set();
  const add = (raw) => { let n = raw.trim(); if (n.startsWith('*')) { n = n.slice(1).trim(); if (n) hl.add(n); } if (!n) return null; if (!seen.has(n)) { seen.add(n); nodes.push(n); } return n; };
  String(src || '').split('\n').forEach((line) => {
    const parts = line.split('->').map(add).filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) edges.push([parts[i], parts[i + 1]]);
  });
  return { nodes, edges, hl };
}
function diagram(src, caption) {
  const { nodes, edges, hl } = parseDiagram(src);
  if (!nodes.length) return '<div class="hint">Add a line such as <span class="pc-mono">client -> api</span> to draw.</div>';
  const lvl = new Map(), inc = new Set(edges.map((e) => e[1]));
  const roots = nodes.filter((n) => !inc.has(n)); if (!roots.length) roots.push(nodes[0]);
  const q = [];
  const bfs = () => { while (q.length) { const n = q.shift(); edges.forEach(([a, b]) => { if (a === n && !lvl.has(b)) { lvl.set(b, lvl.get(n) + 1); q.push(b); } }); } };
  roots.forEach((r) => { lvl.set(r, 0); q.push(r); }); bfs();
  nodes.forEach((n) => { if (!lvl.has(n)) { lvl.set(n, 0); q.push(n); bfs(); } });
  const cols = []; nodes.forEach((n) => { const l = lvl.get(n); (cols[l] = cols[l] || []).push(n); });
  const maxLen = Math.max(...nodes.map((n) => n.length));
  const w = Math.min(170, Math.max(92, maxLen * 7 + 22)), h = 30, gx = 46, gy = 14;
  const rows = Math.max(...cols.map((c) => c.length));
  const back = edges.some(([a, b]) => lvl.get(b) <= lvl.get(a));
  const base = rows * (h + gy) - gy + 4;
  const H = base + (back ? 30 : 4), Wd = cols.length * (w + gx) - gx + 8;
  const pos = {};
  cols.forEach((c, l) => c.forEach((n, i) => { pos[n] = { x: 4 + l * (w + gx), y: 4 + i * (h + gy) + ((rows - c.length) * (h + gy)) / 2 }; }));
  const id = 'ah' + (++dgN);
  const maxC = Math.floor((w - 14) / 6.6);
  const paths = edges.map(([a, b]) => {
    const A = pos[a], B = pos[b];
    if (lvl.get(b) > lvl.get(a)) { const x1 = A.x + w, y1 = A.y + h / 2, x2 = B.x - 2, y2 = B.y + h / 2, mx = (x1 + x2) / 2; return `<path class="edge" marker-end="url(#${id})" d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}"/>`; }
    const x1 = A.x + w / 2, y1 = A.y + h, x2 = B.x + w / 2, y2 = B.y + h + 2, yy = base + 22;
    return `<path class="edge" marker-end="url(#${id})" d="M${x1} ${y1} C${x1} ${yy} ${x2} ${yy} ${x2} ${y2}"/>`;
  }).join('');
  const boxes = nodes.map((n) => { const p = pos[n]; const label = n.length > maxC ? n.slice(0, maxC - 1) + '…' : n;
    return `<rect class="node${hl.has(n) ? ' node--hl' : ''}" x="${p.x}" y="${p.y}" width="${w}" height="${h}" rx="6"/><text x="${p.x + w / 2}" y="${p.y + 19}" text-anchor="middle">${esc(label)}</text>`; }).join('');
  const alt = (caption ? caption + ': ' : '') + edges.map(([a, b]) => `${a} to ${b}`).join(', ');
  return `<svg viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" role="img" aria-label="${esc(alt)}"><defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="arrow" d="M0 0L10 5L0 10z"/></marker></defs>${paths}${boxes}</svg>`;
}

/* ---------- workflows engine (simulated) ---------- */
const CAT = (kind, type) => (S.catalogue[kind] || []).find((c) => c.type === type) || { label: type };
const needsOk = (c) => !c.needs || (I(c.needs) && I(c.needs).status === 'connected');
function stepTitle(s) { const c = CAT(s.kind, s.type); return `${esc(c.label)}${c.field && s.value ? ` <span class="pc-chip">${esc(s.value)}</span>` : ''}`; }
function runWorkflow(w, ctx = {}) {
  const t = ctx.task, log = [], trig = w.steps[0];
  if (!trig) return null;
  const tc = CAT('when', trig.type);
  if (t && !ctx.test && trig.value && !/^Any /.test(trig.value) && tc.field === 'Project' && P(t.project).name !== trig.value) return null;
  log.push(`Trigger: ${trig.type}${t ? ' ' + t.id : ''}${ctx.test ? ' (test run)' : ''}`);
  let ok = true, skipped = false;
  for (const s of w.steps.slice(1)) {
    const c = CAT(s.kind, s.type);
    if (s.kind === 'if') {
      let pass = true;
      if (s.type === 'label') pass = !!t && t.labels.includes(s.value);
      if (s.type === 'project') pass = !!t && P(t.project).name === s.value;
      if (s.type === 'over') pass = !!t && openCount(t.assignee) > U(t.assignee).cap;
      if (s.type === 'pr.links') pass = !!t;
      log.push(`Condition: ${c.label}${s.value ? ' ' + s.value : ''} ${pass ? 'matched' : 'not met. Stopped.'}`);
      if (!pass) { skipped = true; break; }
      continue;
    }
    if (!needsOk(c)) { const app = I(c.needs); log.push(`Error: ${app ? app.name : c.needs} is not connected. Reconnect it in Integrations.`); log.push(`Run failed at step ${w.steps.indexOf(s) + 1}`); ok = false; break; }
    const v = s.value || '';
    const line = {
      'slack.post': `Slack: posted ${t ? t.id + ' "' + t.title + '"' : 'message'} to ${v}`,
      'slack.dm': `Slack: sent a DM to ${t && v === 'the reviewer' ? U(t.reviewer).name : v}`,
      'github.branch': `GitHub: created branch ${t ? branchFor(t) : 'precode-test'} in ${v}`,
      'github.review': `GitHub: requested review from ${t ? U(t.reviewer).name : v}`,
      'linear.issue': `Linear: created issue in ${v}${t ? ' linked to ' + t.id : ''}`,
      'jira.issue': `Jira: created issue in ${v}`,
      'mcp.call': `MCP: ${v} returned 2 results`,
      'task.create': `PreCode: created a triage task in ${v}`,
      'task.status': `PreCode: ${t ? t.id : 'task'} set to ${v}`
    }[s.type] || `${c.label}: done`;
    if (s.type === 'task.status' && t && !ctx.test && /done/i.test(v)) { t.status = 'done'; t.activity.unshift({ at: Date.now(), text: `Workflow "${w.name}" set the task to Done` }); }
    log.push(line);
  }
  const run = { at: Date.now(), ok, skipped, log };
  w.runs.unshift(run); w.runs = w.runs.slice(0, 12);
  return run;
}
function fire(type, t) {
  S.workflows.filter((w) => w.on && w.steps[0] && w.steps[0].type === type).forEach((w) => {
    const r = runWorkflow(w, { task: t });
    if (r && !r.ok) toast(`Workflow <b>${esc(w.name)}</b> failed. <a href="#workflow-${esc(w.id)}">See run log</a>`, 6000);
    else if (r && !r.skipped) toast(`Workflow <b>${esc(w.name)}</b> ran: ${esc(r.log[r.log.length - 1])}`);
  });
}

/* ---------- nav ---------- */
function nav(route) {
  const a = awaiting().n;
  const item = (h, icon, label, extra = '', cur = route === h || route.startsWith(h.replace(/s$/, '') + '-'), sub = false) => `<a class="pc-nav__item${sub ? ' pc-nav__item--sub' : ''}" href="#${h}"${cur ? ' aria-current="page"' : ''}>${ic(icon)}${label}${extra}</a>`;
  const dark = document.documentElement.dataset.theme === 'dark';
  return `<div class="pc-nav__brand"><span class="pc-nav__mark"></span>PreCode</div>
    ${item('dashboard', 'dash', 'Dashboard', a ? `<span class="pc-count">${a}</span>` : '')}
    ${isLead() ? item('report', 'chart', 'Team report', '', route === 'report', true) : ''}
    ${item('tasks', 'tasks', 'Tasks')}
    ${item('workflows', 'flow', 'Workflows')}
    ${item('chat', 'sparkle', 'Assistant')}
    <div class="pc-nav__label">Organization</div>
    ${item('projects', 'board', 'Projects')}
    ${item('projects/team', 'team', 'Team', '', route === 'projects/team', true)}
    ${item('integrations', 'plug', 'Integrations')}
    <div class="pc-nav__label">Surfaces</div>
    ${item('surfaces', 'layout', 'Overview')}
    ${item('ide', 'ide', 'IDE extension')}
    ${item('gitlab', 'git', 'GitLab app')}
    ${item('slack', 'chat', 'Slack app')}
    <div class="pc-spacer"></div>
    <div class="pc-nav__user">
      <label for="viewas">Viewing as</label>
      <select id="viewas" class="pc-select" data-bind="viewas" aria-label="Viewing as">${S.users.map((u) => opt(u.id, `${u.name} · ${u.role}`, u.id === S.me)).join('')}</select>
      <div class="pc-row-flex"><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="theme">${ic(dark ? 'sun' : 'moon')}${dark ? 'Light' : 'Dark'}</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="reset">${ic('reset')}Reset demo</button></div>
    </div>`;
}

/* ---------- Dashboard ---------- */
function rowTask(t, action) {
  return `<li class="pc-list__row" data-go="task-${esc(t.id)}"><span class="pc-list__status">${sb(t.status)}</span>
    <div class="pc-list__main"><div class="pc-list__title">${esc(t.title)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(t.id)}</span>· ${esc(P(t.project).name)} · ${esc(action || dueStr(t.due))}</div></div>${av(t.assignee)}</li>`;
}
function vDashboard() {
  const aw = awaiting();
  const myTasks = S.tasks.filter((t) => t.assignee === S.me && isActive(t)).sort(byUrgency);
  const prs = S.prs.filter((p) => p.status !== 'merged').sort((a, b) => (a.reviewer === S.me ? 0 : 1) - (b.reviewer === S.me ? 0 : 1));
  const ment = mentionsFor(S.me);
  const ready = S.tasks.filter((t) => t.status === 'approved');
  const failed = S.workflows.filter((w) => w.runs[0] && !w.runs[0].ok);
  const tabs = [['tasks', 'Tasks', myTasks.length], ['reviews', 'Reviews', aw.reviews.length], ['prs', 'Pull requests', prs.length], ['mentions', 'Mentions', ment.length]];
  let rows = '';
  if (ui.dashTab === 'tasks') rows = myTasks.map((t) => rowTask(t, t.status === 'changes' ? (t.comments.length + ' comment' + (t.comments.length === 1 ? '' : 's')) : t.status === 'submitted' ? 'reviewer ' + U(t.reviewer).name : t.status === 'approved' ? 'ready for agents' : t.status === 'inprogress' ? 'on ' + branchFor(t) : null)).join('');
  if (ui.dashTab === 'reviews') rows = aw.reviews.map((t) => `<li class="pc-list__row" data-go="task-${esc(t.id)}"><span class="pc-list__status">${badge('In review', 'review')}</span><div class="pc-list__main"><div class="pc-list__title">${esc(t.title)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(t.id)}</span>· solution by ${esc(first(t.assignee))} · ${ago(t.solution.submittedAt)}</div></div><a class="pc-btn pc-btn--sm" href="#task-${esc(t.id)}">Review</a></li>`).join('');
  if (ui.dashTab === 'prs') rows = prs.map((p) => `<li class="pc-list__row" data-act="pr" data-id="${esc(p.id)}"><span class="pc-list__status">${badge(...PRS[p.status])}</span><div class="pc-list__main"><div class="pc-list__title">${esc(p.title)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(p.id)}</span>· ${esc(first(p.author))} · <span class="pc-mono">${esc(p.diff)}</span>${p.reviewer === S.me ? ' · needs your review' : ''}</div></div><button class="pc-btn pc-btn--sm" data-act="pr" data-id="${esc(p.id)}">Open</button></li>`).join('');
  if (ui.dashTab === 'mentions') rows = ment.map(({ t, c }) => `<li class="pc-list__row" data-go="task-${esc(t.id)}"><span class="pc-list__status">${badge('Mention', 'pending')}</span><div class="pc-list__main"><div class="pc-list__title">${rich(c.text)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(t.id)}</span>· ${esc(U(c.by).name)} · ${ago(c.at)}</div></div>${av(c.by)}</li>`).join('');
  const runs = S.workflows.flatMap((w) => w.runs.slice(0, 2).map((r) => ({ w, r }))).sort((a, b) => b.r.at - a.r.at).slice(0, 5);
  const act = S.tasks.flatMap((t) => t.activity.map((a) => ({ t, a }))).sort((x, y) => y.a.at - x.a.at).slice(0, 6);
  return `<div class="pc-pagehead"><h1>Dashboard</h1><span class="pc-spacer"></span><a class="pc-btn" href="#tasks" data-act="mywork">${ic('filter')}My work</a><button class="pc-btn pc-btn--primary" data-act="newTask">${ic('plus')}New task</button>
    <p class="sub">Good to see you, ${esc(first(S.me))}. Everything waiting on you, sorted by what's blocked first.</p></div>
  <div class="pc-stats">
    <div class="pc-stat"><div class="pc-stat__label">Awaiting you</div><div class="pc-stat__value">${aw.n}</div><div class="pc-stat__note">${aw.write.length} to write · ${aw.reviews.length} to review · ${aw.prs.length} PRs</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Open PRs</div><div class="pc-stat__value">${prs.length}</div><div class="pc-stat__note">${S.prs.filter((p) => p.status === 'review').length} need review · ${S.prs.filter((p) => p.status === 'failed').length} failing</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Ready for agents</div><div class="pc-stat__value">${ready.length}</div><div class="pc-stat__note">approved, not started</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Failed runs</div><div class="pc-stat__value">${failed.length}</div><div class="pc-stat__note">${failed.length ? esc(failed.map((w) => w.name).join(', ')) : 'all workflows healthy'}</div></div>
  </div>
  <div class="cols">
    <div class="pc-card">
      <div class="pc-card__head" style="padding-bottom:0;border:0"><h2 class="pc-card__title">My queue</h2></div>
      <div class="pc-tabs" style="padding:0 16px;overflow-x:auto" role="tablist">${tabs.map(([k, l, n]) => `<button class="pc-tab" role="tab" aria-selected="${ui.dashTab === k}" data-act="dashTab" data-k="${k}">${l}${n ? `<span class="pc-count">${n}</span>` : ''}</button>`).join('')}</div>
      ${rows ? `<ul class="pc-list">${rows}</ul>` : `<div class="empty"><div class="heading">Nothing here</div>You're clear on ${esc(tabs.find((x) => x[0] === ui.dashTab)[1].toLowerCase())}.</div>`}
      <div class="pc-card__foot"><a href="#tasks">View all tasks</a></div>
    </div>
    <div class="stack">
      ${rpDashCard()}
      <div class="pc-card"><div class="pc-card__head"><span class="dot"></span><h2 class="pc-card__title">Ready for agents</h2><span class="pc-spacer"></span><a class="small" href="#ide">Open IDE demo</a></div>
        <ul class="pc-list">${ready.map((t) => `<li class="pc-list__row" data-go="task-${esc(t.id)}"><div class="pc-list__main"><div class="pc-list__title">${esc(t.title)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(t.id)}</span>· approved by ${esc(first(t.approvedBy))} ${ago(t.approvedAt)}</div></div>${av(t.assignee, true)}</li>`).join('') || '<li class="pc-list__row static pc-muted">No approved solutions waiting.</li>'}</ul></div>
      <div class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Workflow runs</h2><span class="pc-spacer"></span><a class="small" href="#workflows">All workflows</a></div>
        <ul class="pc-list">${runs.map(({ w, r }) => `<li class="pc-list__row" data-go="workflow-${esc(w.id)}">${r.ok ? (r.skipped ? badge('Skipped') : badge('Succeeded', 'approved')) : badge('Run failed', 'rejected')}<div class="pc-list__main"><div class="pc-list__title">${esc(w.name)}</div><div class="pc-list__meta">${ago(r.at)} · ${esc(r.log[r.log.length - 1])}</div></div></li>`).join('')}</ul></div>
      <div class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Activity</h2></div>
        <ul class="timeline">${act.map(({ t, a }) => `<li><time>${ago(a.at)}</time><span><a href="#task-${esc(t.id)}" class="pc-mono small">${esc(t.id)}</a> ${esc(a.text)}</span></li>`).join('')}</ul></div>
    </div>
  </div>`;
}

/* ---------- Tasks ---------- */
const COLS = [['open', 'Open', ['open']], ['draft', 'Solution draft', ['draft', 'changes']], ['submitted', 'In review', ['submitted']], ['approved', 'Ready for agents', ['approved']], ['inprogress', 'In progress', ['inprogress']], ['done', 'Done', ['done']]];
function filteredTasks() {
  const { project, who, q } = ui.tf;
  return S.tasks.filter((t) => (project === 'all' || t.project === project)
    && (who === 'all' || (who === 'mine' && t.assignee === S.me) || (who === 'created' && t.creator === S.me) || (who === 'review' && t.reviewer === S.me))
    && (!q || (t.title + ' ' + t.id + ' ' + t.desc).toLowerCase().includes(q.toLowerCase())));
}
function taskCard(t) {
  const next = canWrite(t) ? 'Write solution' : canReview(t) ? 'Review' : '';
  const v = viewOf(P(t.project)), c = v.card;
  const chips = [...(c.labels ? t.labels : []), ...(c.repos ? t.repos : [])].map((x) => `<span class="pc-chip">${esc(x)}</span>`).join('')
    + v.fields.filter((f) => f.card && (t.custom || {})[f.id]).map((f) => `<span class="pc-chip" title="${esc(f.name)}">${esc(f.name)}: ${esc(t.custom[f.id])}</span>`).join('');
  return `<article class="pc-card tcard" data-go="task-${esc(t.id)}">
    ${c.id || c.due ? `<div class="pc-row-flex small">${c.id ? `<span class="pc-mono pc-muted nw">${esc(t.id)}</span>` : ''}<span class="pc-spacer"></span>${c.due ? `<span class="pc-muted nw">${esc(dueStr(t.due))}</span>` : ''}</div>` : ''}
    <h3>${esc(t.title)}</h3>${c.desc ? `<p class="small pc-muted clamp">${esc(t.desc)}</p>` : ''}
    ${chips ? `<div class="pc-row-flex" style="flex-wrap:wrap;gap:4px">${chips}</div>` : ''}
    <div class="pc-row-flex small">${sb(t.status)}<span class="pc-spacer"></span>${next ? `<span class="nw" style="color:var(--brand);font-weight:500">${next}</span>` : c.assignee ? av(t.assignee, true) : ''}</div>
  </article>`;
}
function vTasks() {
  const list = filteredTasks();
  const view = ui.taskView === 'board'
    ? `<div class="board">${COLS.map(([k, l, sts]) => { const ts = list.filter((t) => sts.includes(t.status)).sort(byUrgency); return `<section class="board__col" aria-label="${l}"><div class="board__head">${k === 'approved' ? '<span class="dot"></span>' : ''}${l}<span class="pc-spacer"></span><span class="pc-count">${ts.length}</span></div>${ts.map(taskCard).join('') || '<div class="small pc-muted" style="padding:8px">None</div>'}</section>`; }).join('')}</div>`
    : `<div class="pc-card"><ul class="pc-list">${list.sort(byUrgency).map((t) => rowTask(t)).join('') || '<li class="pc-list__row static pc-muted">No tasks match these filters.</li>'}</ul></div>`;
  return `<div class="pc-pagehead"><h1>Tasks</h1><span class="pc-spacer"></span><button class="pc-btn pc-btn--primary" data-act="newTask">${ic('plus')}New task</button>
    <p class="sub">Create a task, the assignee answers with a solution made of sections, and a reviewer approves it for coding agents.</p></div>
  <div class="toolbar">
    <input class="pc-input" type="search" placeholder="Search tasks" value="${esc(ui.tf.q)}" data-bind="tq" aria-label="Search tasks">
    <select class="pc-select pc-select--md" data-bind="tproject" aria-label="Project">${opt('all', 'All projects', ui.tf.project === 'all')}${S.projects.map((p) => opt(p.id, p.name, ui.tf.project === p.id)).join('')}</select>
    <select class="pc-select pc-select--md" data-bind="twho" aria-label="People">${[['all', 'Everyone'], ['mine', 'Assigned to me'], ['created', 'Created by me'], ['review', 'I review']].map(([v, l]) => opt(v, l, ui.tf.who === v)).join('')}</select>
    <span class="pc-spacer"></span>
    <div class="seg" role="group" aria-label="View"><button aria-pressed="${ui.taskView === 'board'}" data-act="taskView" data-v="board">Board</button><button aria-pressed="${ui.taskView === 'list'}" data-act="taskView" data-v="list">List</button></div>
  </div>${view}`;
}

/* ---------- Task page: GitHub-style timeline with a pinned, Notion-style solution ---------- */
const LANGS = ['ts', 'js', 'py', 'go', 'sql', 'json', 'bash', 'yaml'];
const SEC = {
  text: ['Text', 'Plain writing. Type / in an empty text section to change its type.', 'text'],
  checklist: ['Checklist', 'Steps or acceptance criteria to tick off', 'todo'],
  callout: ['Callout', 'A note or warning that should stand out', 'callout'],
  code: ['Code', 'A snippet with a language', 'code'],
  diagram: ['Diagram', 'Boxes and arrows from simple lines', 'diagram'],
  media: ['Media', 'Images, recordings and PDFs', 'image']
};
const DEF_TITLE = { text: 'Approach', checklist: 'Acceptance criteria', callout: 'Note', code: 'Reference code', diagram: 'Diagram', media: 'Screens and recordings' };
function newSection(type) {
  const b = { id: uid(), t: type, title: DEF_TITLE[type], v: '', notes: [] };
  if (type === 'code') b.lang = 'ts';
  if (type === 'media') b.items = [];
  if (type === 'diagram') { b.v = '*request -> service\nservice -> store'; b.caption = ''; }
  if (type === 'checklist') b.todos = [{ id: uid(), text: '', done: false }];
  if (type === 'callout') b.tone = 'note';
  return b;
}
function normTask(t) {
  t.activity = t.activity || []; t.comments = t.comments || []; t.labels = t.labels || []; t.repos = t.repos || []; t.files = t.files || [];
  t.solution = t.solution || { blocks: [], savedAt: null };
  t.solution.blocks.forEach((b) => { b.id = b.id || uid(); if (b.title == null) b.title = DEF_TITLE[b.t] || 'Section'; b.notes = b.notes || []; if (b.t === 'checklist') b.todos = b.todos || []; });
}
function migrate(s) {
  const seed = window.PC_SEED();
  if (!s) s = seed;
  else if ((s.v || 1) < 2) {
    ['users', 'projects', 'teams', 'tasks'].forEach((k) => seed[k].forEach((x) => { if (!s[k].some((y) => y.id === x.id)) s[k].push(x); }));
    s.projects.forEach((p) => { const sp = seed.projects.find((q) => q.id === p.id); if (!p.status) p.status = sp ? sp.status : 'on'; if (p.milestone === undefined) p.milestone = sp ? sp.milestone : null; });
    s.seq = Math.max(s.seq, seed.seq); s.v = 2;
  }
  const cx = window.PC_CTX();
  s.projects.forEach((p) => { if (!p.ctx) p.ctx = cx[p.id] || { context: '', files: [] }; });
  seed.integrations.forEach((x) => { if (!s.integrations.some((y) => y.id === x.id)) s.integrations.push(x); });
  seed.prs.forEach((x) => { if (!s.prs.some((y) => y.id === x.id)) s.prs.push(x); });
  s.chats = s.chats || [];
  s.chats.forEach((c) => c.msgs.forEach((m) => { if (m.pending) { m.pending = false; m.text = m.text || 'Stopped.'; delete m.think; } }));
  s.tasks.forEach(normTask);
  return s;
}
const log = (t, text, kind) => t.activity.push({ at: Date.now(), by: S.me, kind, text: `${U(S.me).name} ${text}` });
const findSec = (t, sid) => t.solution.blocks.find((b) => b.id === sid);
const canNote = (t) => ['submitted', 'changes'].includes(t.status) && S.me !== t.assignee && (S.me === t.reviewer || S.me === t.creator || U(S.me).role === 'Admin');
const openNotes = (t) => t.solution.blocks.reduce((a, b) => a + b.notes.filter((n) => !n.resolved).length, 0);
const secText = (b) => b.t === 'checklist' ? (b.todos || []).map((x) => x.text).join('\n') : (b.v || '');
const para = (s) => String(s || '').trim() ? String(s).trim().split(/\n{2,}/).map((p) => `<p>${rich(p).replace(/\n/g, '<br>')}</p>`).join('') : '<p class="pc-muted">Empty</p>';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const isoDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function mediaThumb(t, m, i, mi, edit) {
  const src = m.src || blobs[m.id];
  const img = src && /^image\//.test(m.type || '') ? `<img src="${esc(src)}" alt="${esc(m.name)}">` : '';
  return `<div class="pc-media__item" data-act="lightbox" data-t="${esc(t.id)}" data-i="${i}" data-m="${mi}" title="${esc(m.name)}">${img || esc(m.name)}${edit ? `<button class="rm" data-act="rmMedia" data-i="${i}" data-m="${mi}" aria-label="Remove ${esc(m.name)}">×</button>` : ''}</div>`;
}
function secContent(t, b, i, edit) {
  const bind = (k) => `data-bind="block" data-k="${k}" data-i="${i}"`;
  if (b.t === 'text') return edit ? `<textarea class="pad-in auto" rows="1" ${bind('v')} aria-label="${esc(b.title)}" placeholder="Write here, or type / to change the section type">${esc(b.v)}</textarea>` : `<div class="pad-p">${para(b.v)}</div>`;
  if (b.t === 'callout') {
    const w = b.tone === 'warning';
    return `<div class="callout${w ? ' callout--warn' : ''}"><span class="callout__ic">${ic(w ? 'warn' : 'callout')}</span><div class="callout__body">${edit ? `<textarea class="pad-in auto" rows="1" ${bind('v')} aria-label="${esc(b.title)}" placeholder="What should stand out?">${esc(b.v)}</textarea>` : para(b.v)}</div>${edit ? `<select class="pc-select" ${bind('tone')} aria-label="Callout tone">${opt('note', 'Note', !w)}${opt('warning', 'Warning', w)}</select>` : ''}</div>`;
  }
  if (b.t === 'checklist') {
    const todos = b.todos || [], done = todos.filter((x) => x.done).length;
    return `<ul class="todo">${todos.map((x, j) => `<li class="${x.done ? 'is-done' : ''}"><input type="checkbox" data-bind="tododone" data-i="${i}" data-j="${j}"${x.done ? ' checked' : ''}${edit ? '' : ' disabled'} aria-label="Done: ${esc(x.text || 'item')}">${edit ? `<input class="pad-line" data-bind="todo" data-i="${i}" data-j="${j}" value="${esc(x.text)}" placeholder="To-do" aria-label="Checklist item"><button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn todo__rm" data-act="rmTodo" data-i="${i}" data-j="${j}" aria-label="Remove item">${ic('x')}</button>` : `<span>${rich(x.text)}</span>`}</li>`).join('')}</ul>
      ${edit ? `<button class="pad-ghost" data-act="addTodo" data-i="${i}" data-j="${todos.length - 1}">${ic('plus')}Add item</button>` : ''}<div class="hint">${done} of ${todos.length} done${edit ? ' · Enter adds an item, Backspace on an empty item removes it' : ''}</div>`;
  }
  if (b.t === 'code') return edit ? `<div class="code-tag"><select class="pc-select" ${bind('lang')} aria-label="Language">${LANGS.map((l) => opt(l, l, b.lang === l)).join('')}</select></div><textarea class="pc-textarea code-in auto" spellcheck="false" ${bind('v')} aria-label="Code">${esc(b.v)}</textarea>` : `<div class="code-tag">${esc(b.lang)}</div><pre class="code-view">${esc(b.v)}</pre>`;
  if (b.t === 'diagram') return edit ? `<div class="diagram-edit"><figure class="pc-diagram" style="margin:0" id="dg-${i}">${diagram(b.v, b.caption)}</figure><div class="field-row"><textarea class="pc-textarea code-in" spellcheck="false" ${bind('v')} aria-label="Diagram source" style="min-height:96px">${esc(b.v)}</textarea><div class="stack-sm"><input class="pc-input" ${bind('caption')} placeholder="Caption, read by screen readers and agents" value="${esc(b.caption || '')}" aria-label="Diagram caption"><div class="hint">One edge per line: <span class="pc-mono">api -> queue</span>. Start a node with <span class="pc-mono">*</span> to mark the key node.</div></div></div></div>`
    : `<figure class="pc-diagram" style="margin:0">${diagram(b.v, b.caption)}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
  if (b.t === 'media') return `<div class="pc-media">${(b.items || []).map((m, mi) => mediaThumb(t, m, i, mi, edit)).join('')}${edit ? `<label class="pc-media__item pc-media__add" tabindex="0">+ Add file<input type="file" accept="image/*,video/*,application/pdf" multiple data-media="${i}"></label>` : ''}</div>${edit ? '<div class="hint" style="margin-top:6px">Images, screen recordings and PDFs. Click a thumbnail to open it.</div>' : ''}`;
  return '';
}
function noteCounts(b) {
  const o = b.notes.filter((n) => !n.resolved), q = o.filter((n) => n.kind === 'question').length, c = o.filter((n) => n.kind === 'comment').length, s = o.length - q - c;
  return (q ? badge(plural(q, 'question'), 'review') : '') + (c ? badge(plural(c, 'comment'), 'review') : '') + (s ? badge(plural(s, 'suggestion'), 'pending') : '');
}
function noteView(t, b, n) {
  const kind = n.kind === 'question' ? ['Question', 'review'] : n.kind === 'comment' ? ['Comment', 'review'] : ['Suggestion', 'pending'];
  const ids = `data-s="${esc(b.id)}" data-n="${esc(n.id)}"`;
  if (n.resolved && !ui.showNote[n.id]) return `<button class="note-resolved" data-act="showNote" ${ids}>${ic('check')}<span><b>${kind[0]}</b> from ${esc(U(n.by).name)} ${n.applied ? 'applied' : 'resolved'}${n.replies.length ? ` · ${plural(n.replies.length, 'reply').replace('replys', 'replies')}` : ''}</span><span class="pc-spacer"></span><span class="small">Show</span></button>`;
  const canRes = !n.resolved && (S.me === t.assignee || S.me === n.by);
  const apply = n.proposed != null && !n.resolved && canWrite(t);
  const before = n.applied ? n.before : secText(b);
  return `<article class="note" id="note-${esc(n.id)}" aria-label="${kind[0]} from ${esc(U(n.by).name)}">
    <div class="note__head">${badge(kind[0], kind[1])}${av(n.by, true)}<b>${esc(U(n.by).name)}</b><span class="pc-muted small">${ago(n.at)}</span><span class="pc-spacer"></span>${n.resolved ? `${badge(n.applied ? 'Applied' : 'Resolved', 'approved')}<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="showNote" ${ids}>Hide</button>` : ''}${canRes ? `<button class="pc-btn pc-btn--sm" data-act="resolveNote" ${ids}>${ic('check')}Resolve</button>` : ''}</div>
    ${n.quote ? `<blockquote class="note__quote" data-act="jumpMark" data-n="${esc(n.id)}">${esc(n.quote)}</blockquote>` : ''}
    <div class="note__body">${rich(n.text)}</div>
    ${n.proposed != null ? `<div class="sugg" role="group" aria-label="Suggested change"><div class="sugg__row sugg__del"><span aria-hidden="true">−</span><div>${esc(before) || '<i>Empty</i>'}</div></div><div class="sugg__row sugg__add"><span aria-hidden="true">+</span><div>${esc(n.proposed)}</div></div>${apply ? `<div class="sugg__foot"><button class="pc-btn pc-btn--sm" data-act="applyNote" ${ids}>${ic('check')}Apply suggestion</button></div>` : !n.resolved && S.me === t.assignee ? '<div class="sugg__foot small pc-muted">You can apply it once the reviewer requests changes.</div>' : ''}</div>` : ''}
    ${n.replies.map((r) => `<div class="note__reply">${av(r.by, true)}<div><b>${esc(U(r.by).name)}</b> <span class="pc-muted small">${ago(r.at)}</span><div>${rich(r.text)}</div></div></div>`).join('')}
    ${n.resolved ? '' : `<form class="note__replyform" data-form="noteReply" ${ids}><input class="pc-input" name="text" placeholder="Reply…" required aria-label="Reply"><button class="pc-btn pc-btn--sm">Reply</button></form>`}
  </article>`;
}
function noteForm(t, b) {
  const k = ui.noteForm.kind, q = k === 'question', c = k === 'comment';
  return `<form class="note note--form" data-form="addNote" data-s="${esc(b.id)}" data-kind="${k}">
    <div class="note__head">${q ? badge('Question', 'review') : c ? badge('Comment', 'review') : badge('Suggestion', 'pending')}<span class="pc-muted small">on “${esc(b.title)}”</span></div>
    ${c && ui.noteForm.quote ? `<blockquote class="note__quote">${esc(ui.noteForm.quote)}</blockquote>` : ''}
    <textarea class="pc-textarea" name="text" required placeholder="${q ? 'What should the author clarify?' : c ? 'Add a comment…' : 'Why this change?'}" aria-label="${q ? 'Question' : c ? 'Comment' : 'Reason for the suggestion'}"></textarea>
    ${q || c ? '' : `<label class="field"><span>Suggested ${b.t === 'checklist' ? 'items, one per line' : b.t === 'diagram' ? 'diagram source' : b.t === 'code' ? 'code' : 'text'}</span><textarea class="pc-textarea${['code', 'diagram'].includes(b.t) ? ' code-in' : ''}" name="proposed" rows="4">${esc(secText(b))}</textarea></label>`}
    <div class="pc-row-flex"><span class="pc-spacer"></span><button type="button" class="pc-btn pc-btn--ghost pc-btn--sm" data-act="cancelNote">Cancel</button><button class="pc-btn pc-btn--sm">${q ? 'Add question' : c ? 'Comment' : 'Add suggestion'}</button></div></form>`;
}
function typeMenu() {
  return `<div class="pad-menu pad-menu--types" role="menu" aria-label="Section types"><div class="pad-menu__label">${ui.menu.mode === 'convert' ? 'Turn into' : 'Add a section'}</div>${Object.entries(SEC).map(([k, [l, d, icn]]) => `<button role="menuitem" data-act="secType" data-k="${k}"><span class="pad-menu__ic">${ic(icn)}</span><span><b>${l}</b><span>${esc(d)}</span></span></button>`).join('')}</div>`;
}
function secView(t, b, i, edit) {
  const notes = b.notes.map((n) => noteView(t, b, n)).join('');
  const form = ui.noteForm && ui.noteForm.id === b.id ? noteForm(t, b) : '';
  const last = t.solution.blocks.length - 1;
  const smenu = ui.secMenu === i ? `<div class="pad-menu" role="menu" aria-label="Section options">
      <button role="menuitem" data-act="mvBlock" data-i="${i}" data-d="-1"${i === 0 ? ' disabled' : ''}>${ic('up')}Move up</button>
      <button role="menuitem" data-act="mvBlock" data-i="${i}" data-d="1"${i === last ? ' disabled' : ''}>${ic('down')}Move down</button>
      <button role="menuitem" data-act="dupBlock" data-i="${i}">${ic('copy')}Duplicate</button>
      <button role="menuitem" data-act="convertSec" data-i="${i}">${ic('refresh')}Turn into…</button>
      <button role="menuitem" data-act="rmBlock" data-i="${i}" class="danger">${ic('trash')}Delete</button></div>` : '';
  return `<section class="sec${edit ? ' sec--edit' : ''}" id="sec-${esc(b.id)}" aria-label="${esc(b.title || SEC[b.t][0])}">
    ${edit ? `<div class="sec__gutter"><button class="sec__btn" data-act="secAdd" data-i="${i}" aria-label="Add a section below">${ic('plus')}</button><button class="sec__btn" data-act="secMenu" data-i="${i}" aria-label="Section options" aria-expanded="${ui.secMenu === i}">${ic('grip')}</button></div>` : ''}
    <div class="sec__main">
      <div class="sec__head">${edit ? `<input class="sec__title" value="${esc(b.title)}" data-bind="block" data-k="title" data-i="${i}" aria-label="Section heading" placeholder="Heading">` : `<h3 class="sec__title">${esc(b.title || SEC[b.t][0])}</h3>`}
        <span class="sec__type">${ic(SEC[b.t][2])}${SEC[b.t][0]}</span>${noteCounts(b)}<span class="pc-spacer"></span>
        ${canNote(t) ? `<span class="sec__review"><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="noteForm" data-id="${esc(b.id)}" data-k="question">${ic('q')}Question</button>${b.t !== 'media' ? `<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="noteForm" data-id="${esc(b.id)}" data-k="suggestion">${ic('suggest')}Suggest</button>` : ''}</span>` : ''}
      </div>
      ${smenu}
      <div class="sec__body">${secContent(t, b, i, edit)}</div>
      ${notes || form ? `<div class="notes">${notes}${form}</div>` : ''}
      ${ui.menu && ui.menu.i === i ? typeMenu() : ''}
    </div></section>`;
}
function pad(t) {
  const edit = canWrite(t), blocks = t.solution.blocks, open = openNotes(t);
  const resolved = blocks.reduce((a, b) => a + b.notes.filter((n) => n.resolved).length, 0);
  const st = edit ? (t.status === 'changes' ? sb('changes') : badge('Draft')) : sb(t.status === 'inprogress' || t.status === 'done' ? 'approved' : t.status);
  const props = `<dl class="props">
    <dt>${ic('team')}Author</dt><dd>${av(t.assignee, true)}${esc(U(t.assignee).name)}</dd>
    <dt>${ic('check')}Reviewer</dt><dd>${av(t.reviewer, true)}${esc(U(t.reviewer).name)}</dd>
    <dt>${ic('flow')}Status</dt><dd>${st}</dd>
    <dt>${ic('q')}Review notes</dt><dd>${open ? `<b>${open} open</b>` : 'None open'}${resolved ? ` · ${resolved} resolved` : ''}</dd>
    <dt>${ic('edit')}Last edited</dt><dd id="autosave">${t.solution.savedAt ? `${ago(t.solution.savedAt)} · ${clock(t.solution.savedAt)}` : 'Not started'}</dd></dl>`;
  let body;
  if (!edit && !blocks.length) body = `<div class="empty"><div class="heading">Waiting for ${esc(U(t.assignee).name)} to write a solution</div><p>Solutions are made of sections: text, checklists, callouts, code, diagrams and media.</p>${S.me !== t.assignee ? `<p style="margin-top:12px"><button class="pc-btn" data-act="viewas" data-u="${esc(t.assignee)}">View as ${esc(U(t.assignee).name)}</button></p>` : ''}</div>`;
  else body = (edit && !blocks.length ? '<p class="pad-hint">Start with a section. Keep one idea per section, written so a developer or an agent can follow it.</p>' : '')
    + blocks.map((b, i) => secView(t, b, i, edit)).join('')
    + (edit ? `<div class="sec-add"><button class="pad-ghost" data-act="secAdd" data-i="-1">${ic('plus')}Add a section</button>${ui.menu && ui.menu.i === -1 ? typeMenu() : ''}</div>` : '');
  const foot = edit ? `<div class="pad__foot"><span class="small pc-muted">${open ? `${plural(open, 'open review note')} · ` : ''}Reviewer: ${esc(U(t.reviewer).name)}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="saveDraft">Save draft</button><button class="pc-btn pc-btn--primary" data-act="submit"${blocks.length ? '' : ' disabled'}>${t.status === 'changes' ? 'Resubmit for review' : 'Submit for review'}</button></div>` : '';
  return `<section class="pad${ui.padFull ? ' pad--full' : ''}" aria-label="Pinned solution">
    <div class="pad__bar">${ic('pin')}<span class="body-strong">Pinned</span><span class="pc-muted">· Solution</span><span class="pc-spacer"></span>${canNote(t) ? '<span class="small pc-muted pad__tip">Select text to comment, or use Question or Suggest on a section</span>' : ''}<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="padFull">${ic(ui.padFull ? 'collapse' : 'expand')}${ui.padFull ? 'Exit full screen' : 'Full screen'}</button></div>
    <div class="pad__page"><h2 class="pad__title">${esc(t.title)}</h2>${props}<div class="pad__secs">${body}</div></div>${foot}</section>`;
}

/* Timeline: comments and the change log, oldest first */
const EVK = { created: ['plus', ''], assign: ['team', ''], label: ['tag', ''], edit: ['edit', ''], submit: ['send', 'review'], approve: ['check', 'approved'], changes: ['x', 'rejected'], revoke: ['x', 'rejected'], question: ['q', 'review'], suggest: ['suggest', 'pending'], resolve: ['check', 'approved'], apply: ['check', 'approved'], start: ['branch', 'review'], done: ['check', 'approved'], section: ['plus', ''], field: ['gear', ''], desc: ['edit', ''], spec: ['layout', ''], drift: ['branch', 'pending'], check: ['git', 'review'] };
function evKind(a) {
  if (a.kind && EVK[a.kind]) return EVK[a.kind];
  const x = a.text;
  return /revoked|requested changes/.test(x) ? EVK.changes : /approved/.test(x) ? EVK.approve : /submitted/.test(x) ? EVK.submit : /created/.test(x) ? EVK.created : /started/.test(x) ? EVK.start : /done/.test(x) ? EVK.done : EVK.edit;
}
function evText(a) {
  const who = (a.by && a.text.startsWith(U(a.by).name) ? U(a.by).name : null) || (S.users.find((u) => a.text.startsWith(u.name + ' ')) || {}).name || (a.text.match(/^(Claude Code|Cursor|Workflow "[^"]+")/) || [])[1];
  return who ? `<b>${esc(who)}</b>${rich(a.text.slice(who.length))}` : rich(a.text);
}
const roleOf = (t, u) => u === t.creator && u === t.reviewer ? 'Creator · reviewer' : u === t.creator ? 'Creator' : u === t.assignee ? 'Assignee' : u === t.reviewer ? 'Reviewer' : '';
function ghComment(t, c, verb) {
  const r = roleOf(t, c.by);
  return `<div class="tl-item tl-comment">${av(c.by)}<div class="gh-card"><div class="gh-card__head"><b>${esc(U(c.by).name)}</b><span class="pc-muted">${verb} ${ago(c.at)}</span><span class="pc-spacer"></span>${r ? `<span class="gh-role">${r}</span>` : ''}</div><div class="gh-card__body">${para(c.text)}</div></div></div>`;
}
function timeline(t) {
  const f = ui.tl;
  const items = [...(f !== 'log' ? t.comments.map((c) => ({ at: c.at, c })) : []), ...(f !== 'comments' ? t.activity.map((a) => ({ at: a.at, a })) : [])].sort((x, y) => x.at - y.at);
  return items.map(({ c, a }) => {
    if (c) return ghComment(t, c, 'commented');
    const [icn, tone] = evKind(a);
    return `<div class="tl-item tl-event"><span class="tl-ico${tone ? ' tl-ico--' + tone : ''}">${ic(icn)}</span><div class="tl-text">${evText(a)} <span class="pc-muted">· ${ago(a.at)}</span></div></div>`;
  }).join('') || `<div class="tl-item tl-event"><span class="tl-ico"></span><div class="tl-text pc-muted">No ${f === 'comments' ? 'comments' : 'changes'} yet.</div></div>`;
}
function reviewBox(t) {
  const open = openNotes(t), st = t.status, notesTxt = open ? ` · ${plural(open, 'open review note')}` : '';
  let tone = '', icn = 'edit', title = '', sub = '', acts = '';
  const viewAs = (u) => S.me !== u ? `<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="viewas" data-u="${esc(u)}">View as ${esc(U(u).name)}</button>` : '';
  if (st === 'submitted') {
    tone = 'review'; icn = 'send';
    if (canReview(t)) { title = `${U(t.assignee).name} is waiting for your review`; sub = `${plural(t.solution.blocks.length, 'section')} · submitted ${ago(t.solution.submittedAt)}${notesTxt}. Approving publishes it to the IDE extension and to workflows listening for <span class="pc-mono">solution.approved</span>.`; acts = '<button class="pc-btn pc-btn--danger" data-act="reqChanges">Request changes</button><button class="pc-btn pc-btn--primary" data-act="approve">Approve</button>'; }
    else { title = `Waiting on ${U(t.reviewer).name} to review`; sub = `Submitted ${ago(t.solution.submittedAt)}${notesTxt}. Reviewers can ask questions and suggest changes on each section.`; acts = (S.me === t.assignee ? '<button class="pc-btn pc-btn--sm" data-act="withdraw">Withdraw to edit</button>' : '') + viewAs(t.reviewer); }
  } else if (st === 'changes') {
    tone = 'rejected'; icn = 'x'; title = `${U(t.reviewer).name} requested changes`;
    sub = canWrite(t) ? `Apply or resolve the notes on the pinned solution, then resubmit${notesTxt}.` : `Waiting for ${U(t.assignee).name} to update the solution${notesTxt}.`;
    acts = canWrite(t) ? '' : viewAs(t.assignee);
  } else if (st === 'approved') {
    tone = 'approved'; icn = 'check'; title = `Approved by ${U(t.approvedBy).name}`; sub = `${ago(t.approvedAt)} · visible in the IDE extension as ready for agents.${t.spec ? '' : ' Next step: write the change spec.'}`;
    acts = `${t.spec ? '' : `<button class="pc-btn pc-btn--primary pc-btn--sm" data-act="writeSpec">${ic('layout')}Write change spec</button>`}<a class="pc-btn pc-btn--sm" href="#ide" data-act="ideOpen" data-id="${esc(t.id)}">${ic('ide')}Open in IDE demo</a>${S.me === t.reviewer || S.me === t.creator ? '<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="revoke">Revoke</button>' : ''}`;
  } else if (st === 'inprogress') { tone = 'review'; icn = 'branch'; title = 'Being built'; sub = `On <span class="pc-mono">${esc(branchFor(t))}</span> · approved by ${esc(U(t.approvedBy || t.reviewer).name)}`; }
  else if (st === 'done') { tone = 'approved'; icn = 'check'; title = 'Done'; sub = `Approved by ${esc(U(t.approvedBy || t.reviewer).name)} and shipped.`; }
  else { tone = 'pending'; icn = 'edit'; title = canWrite(t) ? 'Write the solution, then submit it for review' : `Waiting for ${U(t.assignee).name} to ${st === 'draft' ? 'finish' : 'write'} a solution`; sub = `Reviewer: ${esc(U(t.reviewer).name)} · ${esc(dueStr(t.due))}`; acts = canWrite(t) ? '' : viewAs(t.assignee); }
  return `<div class="review-box"><span class="tl-ico tl-ico--${tone}">${ic(icn)}</span><div style="flex:1;min-width:200px"><div class="body-strong">${esc(title)}</div><div class="small pc-muted">${sub}</div></div><div class="pc-row-flex" style="flex-wrap:wrap">${acts}</div></div>`;
}
function composerBox() {
  return `<div class="tl-item tl-comment">${av(S.me)}<form class="gh-card" data-form="comment"><div class="gh-card__head gh-tabs" role="tablist"><button type="button" role="tab" aria-selected="${ui.cmTab === 'write'}" data-act="cmTab" data-k="write">Write</button><button type="button" role="tab" aria-selected="${ui.cmTab === 'preview'}" data-act="cmTab" data-k="preview">Preview</button></div>
    <div class="gh-card__body">${ui.cmTab === 'write' ? `<textarea class="pc-textarea" name="text" data-bind="cmdraft" placeholder="Leave a comment. Use @name to mention and \`backticks\` for code." aria-label="Comment">${esc(ui.cmDraft)}</textarea>` : `<div class="gh-preview">${ui.cmDraft.trim() ? para(ui.cmDraft) : '<p class="pc-muted">Nothing to preview</p>'}</div>`}</div>
    <div class="gh-card__foot"><span class="small pc-muted">Commenting as ${esc(U(S.me).name)}</span><span class="pc-spacer"></span><button class="pc-btn">Comment</button></div></form></div>`;
}
function popover(t, k) {
  const row = (on, act, key, v, inner) => `<button role="option" aria-selected="${on}" data-act="${act}" data-k="${key}" data-v="${esc(v)}">${on ? ic('check') : '<span class="ck"></span>'}${inner}</button>`;
  if (k === 'assignee' || k === 'reviewer') {
    const list = S.users.filter((u) => (k === 'assignee' ? u.role !== 'Guest' : canReviewRole(u.id)));
    return `<div class="gh-pop" role="listbox" aria-label="${k}">${list.map((u) => row(t[k] === u.id, 'setField', k, u.id, `${av(u.id, true)}<span>${esc(u.name)}</span><span class="pc-muted small gh-pop__end">${k === 'assignee' ? `${openCount(u.id)} of ${u.cap}` : esc(u.role)}</span>`)).join('')}</div>`;
  }
  if (k === 'project') return `<div class="gh-pop" role="listbox" aria-label="Project">${S.projects.map((p) => row(t.project === p.id, 'setField', 'project', p.id, `<span>${esc(p.name)}</span>`)).join('')}</div>`;
  if (k === 'labels') {
    const all = [...new Set(['agent-ready', 'security', 'bug', 'needs-design', ...S.tasks.flatMap((x) => x.labels)])];
    return `<div class="gh-pop" role="listbox" aria-label="Labels">${all.map((l) => row(t.labels.includes(l), 'toggleLabel', 'labels', l, `<span class="pc-chip">${esc(l)}</span>`)).join('')}<form data-form="addLabel" class="gh-pop__form"><input class="pc-input" name="label" placeholder="New label" required aria-label="New label"><button class="pc-btn pc-btn--sm">Add</button></form></div>`;
  }
  if (k === 'due') return `<form class="gh-pop gh-pop__form" data-form="setDue"><input class="pc-input" type="date" name="due" value="${isoDate(t.due)}" required aria-label="Due date"><button class="pc-btn pc-btn--sm">Save</button></form>`;
  return '';
}
function sidebar(t) {
  const sec = (k, label, body, edit = true) => `<div class="gh-side__sec"><div class="gh-side__head"><span>${label}</span>${edit && U(S.me).role !== 'Guest' ? `<button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="pop" data-k="${k}" aria-label="Edit ${label}" aria-expanded="${ui.pop === k}">${ic('gear')}</button>` : ''}</div><div class="gh-side__body">${body}</div>${ui.pop === k ? popover(t, k) : ''}</div>`;
  const prs = S.prs.filter((p) => p.task === t.id);
  const people = [...new Set([t.creator, t.assignee, t.reviewer, ...t.comments.map((c) => c.by), ...t.solution.blocks.flatMap((b) => b.notes.map((n) => n.by))])];
  const handoff = ['approved', 'inprogress', 'done'].includes(t.status);
  const res = t.solution.blocks.map((b, i) => `precode://${t.id}/${b.t === 'diagram' ? 'diagram' : b.t === 'media' ? 'media' : 'block'}/${i + 1}`);
  if (t.spec) res.push(`precode://${t.id}/spec`);
  const v = viewOf(P(t.project)), guest = U(S.me).role === 'Guest', tn = t.ext && (TRACKERS.find((x) => x[0] === t.ext.tracker) || [])[1];
  const parts = {
    assignee: () => sec('assignee', 'Assignee', `${av(t.assignee, true)}<span>${esc(U(t.assignee).name)}</span>`),
    reviewer: () => sec('reviewer', 'Reviewer', `${av(t.reviewer, true)}<span>${esc(U(t.reviewer).name)}</span>`),
    labels: () => sec('labels', 'Labels', t.labels.map((l) => `<span class="pc-chip">${esc(l)}</span>`).join('') || '<span class="pc-muted">None yet</span>'),
    project: () => sec('project', 'Project', `<a href="#project-${esc(t.project)}">${esc(P(t.project).name)}</a>`),
    due: () => sec('due', 'Due date', esc(dueStr(t.due))),
    repos: () => sec('repos', 'Repos', t.repos.map((r) => `<span class="pc-chip">${esc(r)}</span>`).join('') || '<span class="pc-muted">None</span>', false),
    branch: () => t.branch ? sec('branch', 'Development', `${ic('branch')}<span class="pc-chip">${esc(t.branch)}</span>`, false) : '',
    prs: () => sec('prs', 'Linked pull requests', prs.map((p) => `<button class="gh-link" data-act="pr" data-id="${esc(p.id)}">${badge(...PRS[p.status])}<span class="pc-mono small">${esc(p.id)}</span></button>`).join('') || '<span class="pc-muted">None yet</span>', false),
    handoff: () => handoff ? sec('handoff', '<span class="dot"></span> Agent handoff', `<p class="small pc-muted">Agents fetch it with <span class="pc-mono">get_solution("${esc(t.id)}")</span> and these resources:</p><div class="res">${res.map((r) => `<span>${esc(r)}</span>`).join('')}</div>`, false) : '',
    people: () => sec('people', plural(people.length, 'participant'), `<div class="avstack">${people.map((u) => av(u, true)).join('')}</div>`, false)
  };
  const custom = v.fields.map((f) => { const val = (t.custom || {})[f.id] ?? '';
    const ctl = f.type === 'select' ? `<select class="pc-select" data-bind="cfield" data-f="${esc(f.id)}"${guest ? ' disabled' : ''} aria-label="${esc(f.name)}">${opt('', 'Not set', !val)}${f.options.map((o) => opt(o, o, o === val)).join('')}</select>` : `<input class="pc-input" type="${f.type === 'number' ? 'number' : 'text'}" data-bind="cfieldt" data-f="${esc(f.id)}" value="${esc(val)}"${guest ? ' disabled' : ''} aria-label="${esc(f.name)}">`;
    return `<div class="gh-side__sec"><div class="gh-side__head"><span>${esc(f.name)}</span></div><div class="gh-side__body">${ctl}</div></div>`; }).join('');
  return `<aside class="gh-side" aria-label="Task details">
    ${v.order.filter((k) => v.side[k]).map((k) => parts[k]()).join('')}${custom}
    ${(t.links || []).length ? sec('links', 'Linked tasks', taskLinks(t), false) : ''}${t.code ? sec('code', 'Linked code', `<span class="pc-chip pc-mono">${esc(t.code.file)}:${esc(t.code.lines)}</span>`, false) : ''}
    ${t.ext ? sec('ext', 'Synced with', `<span class="pc-chip">${esc(tn || t.ext.tracker)}</span><span class="pc-mono small">${esc(t.ext.key)}</span>`, false) : ''}
  </aside>`;
}
function vTask(id) {
  const t = TK(id);
  if (!t) return `<div class="empty"><div class="heading">No task ${esc(id)}</div><a href="#tasks">Back to tasks</a></div>`;
  const p = P(t.project), canDesc = S.me === t.creator || U(S.me).role === 'Admin';
  const counts = { all: t.comments.length + t.activity.length, comments: t.comments.length, log: t.activity.length };
  const desc = ui.editDesc ? `<form class="stack-sm" data-form="editDesc"><textarea class="pc-textarea" name="desc" required aria-label="Description">${esc(t.desc)}</textarea><div class="pc-row-flex"><span class="pc-spacer"></span><button type="button" class="pc-btn pc-btn--ghost pc-btn--sm" data-act="editDesc">Cancel</button><button class="pc-btn pc-btn--sm">Save</button></div></form>` : para(t.desc);
  return `<div class="crumb"><a href="#projects">Projects</a><span>/</span><a href="#project-${esc(p.id)}">${esc(p.name)}</a><span>/</span><span class="pc-mono">${esc(t.id)}</span></div>
  <header class="gh-header">
    <h1>${esc(t.title)} <span class="gh-num">${esc(t.id)}</span></h1>
    <div class="gh-meta"><span class="pc-badge gh-state${ST[t.status][1] ? ' pc-badge--' + ST[t.status][1] : ''}">${ST[t.status][0]}</span><span><b>${esc(U(t.creator).name)}</b> opened this task ${ago(t.created)} · ${plural(t.comments.length, 'comment')} · ${plural(t.solution.blocks.length, 'section')}${openNotes(t) ? ` · ${plural(openNotes(t), 'open review note')}` : ''}</span></div>
  </header>
  <div class="gh">
    <div class="gh-main"><div class="tl">
      <div class="tl-item tl-comment">${av(t.creator)}<div class="gh-card"><div class="gh-card__head"><b>${esc(U(t.creator).name)}</b><span class="pc-muted">opened ${ago(t.created)}</span><span class="pc-spacer"></span><span class="gh-role">Creator</span>${canDesc && !ui.editDesc ? `<button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="editDesc" aria-label="Edit description">${ic('edit')}</button>` : ''}</div><div class="gh-card__body">${desc}</div></div></div>
      <div class="tl-pin">${pad(t)}</div>
      ${canSpec(t) ? `<div class="tl-pin">${specCard(t)}</div>` : ''}
      ${canSpec(t) && driftOf(t).length ? `<div class="tl-pin">${driftCard(t)}</div>` : ''}
      ${docsReady(t) ? `<div class="tl-pin">${docsCard(t)}</div>` : ''}
      <div class="tl-filter"><span class="body-strong">Activity</span><span class="pc-spacer"></span><div class="seg" role="group" aria-label="Show">${[['all', 'Everything'], ['comments', 'Comments'], ['log', 'Change log']].map(([k, l]) => `<button aria-pressed="${ui.tl === k}" data-act="tl" data-k="${k}">${l} <span class="pc-muted">${counts[k]}</span></button>`).join('')}</div></div>
      ${timeline(t)}
      <div class="tl-item tl-review">${reviewBox(t)}</div>
      ${composerBox()}
    </div></div>
    ${sidebar(t)}
  </div>`;
}

/* ---------- Workflows ---------- */
function vWorkflows(id) {
  const w = W(id) || W(ui.wfSel) || S.workflows[0];
  if (w) ui.wfSel = w.id;
  const list = S.workflows.map((x) => { const r = x.runs[0]; return `<li class="pc-list__row" data-go="workflow-${esc(x.id)}" aria-current="${x === w}"><span style="width:64px;flex:none">${x.on ? badge('On', 'approved') : badge('Paused')}</span><div class="pc-list__main"><div class="pc-list__title">${esc(x.name)}</div><div class="pc-list__meta">${r ? (r.ok ? 'Last run ' + ago(r.at) : `<span style="color:var(--rejected)">Run failed ${ago(r.at)}</span>`) : 'Never run'}</div></div></li>`; }).join('');
  let builder = '<div class="pc-card empty">No workflows yet.</div>';
  if (w) {
    const r = w.runs[0];
    const nodes = w.steps.map((s, i) => {
      const c = CAT(s.kind, s.type), app = c.needs && I(c.needs);
      const warn = c.needs && !needsOk(c) ? `<div class="pc-node__warn">${badge(`${app ? app.name : c.needs} ${app && app.status === 'reconnect' ? 'needs reconnecting' : 'not connected'}`, 'rejected')} <a class="small" href="#integrations">Fix</a></div>` : '';
      return `${i ? '<div class="pc-connector"></div>' : ''}<div class="pc-node${s.kind === 'when' ? ' pc-node--trigger' : ''}"><div class="pc-node__icon">${ic(stepIcon(s))}</div><div class="pc-node__body"><div class="pc-node__kind">${s.kind === 'when' ? 'When' : s.kind === 'if' ? 'If' : 'Then'}</div><div class="pc-node__title">${stepTitle(s)}</div>${c.detail ? `<div class="pc-node__detail">${esc(c.detail)}</div>` : ''}${warn}</div>
        <div class="pc-node__tools">${c.field || s.kind === 'when' ? `<button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="editStep" data-i="${i}" aria-label="Edit step">${ic('edit')}</button>` : ''}${s.kind !== 'when' ? `<button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="rmStep" data-i="${i}" aria-label="Remove step">${ic('trash')}</button>` : ''}</div></div>`;
    }).join('');
    const runs = w.runs.map((x, i) => `<li class="pc-list__row" data-act="toggleRun" data-i="${i}"><span class="pc-list__status">${x.ok ? (x.skipped ? badge('Skipped') : badge('Succeeded', 'approved')) : badge('Run failed', 'rejected')}</span><div class="pc-list__main"><div class="pc-list__title">${clock(x.at)} · ${ago(x.at)}</div><div class="pc-list__meta">${esc(x.log[x.log.length - 1])}</div></div><span class="small pc-muted">${ui.openRuns[w.id + i] ? 'Hide log' : 'Show log'}</span></li>${ui.openRuns[w.id + i] ? `<li><pre class="runlog">${esc(x.log.join('\n'))}</pre></li>` : ''}`).join('');
    builder = `<div class="pc-card"><div class="pc-card__head" style="flex-wrap:wrap"><input class="name-in" value="${esc(w.name)}" data-bind="wfname" aria-label="Workflow name">${w.on ? badge('On', 'approved') : badge('Paused')}<span class="pc-spacer"></span><span class="small pc-muted">${r ? `Last run ${clock(r.at)} · ${r.ok ? (r.skipped ? 'skipped' : 'succeeded') : '<span style="color:var(--rejected)">Run failed</span>'}` : 'Never run'}</span></div>
      <div class="pc-card__body"><div class="pc-flow">${nodes}<div class="pc-connector"></div><button class="pc-node-add" data-act="addStep" aria-label="Add step">+</button></div></div>
      <div class="pc-composer__foot"><button class="pc-btn pc-btn--ghost pc-btn--danger" data-act="delWf">${ic('trash')}Delete</button><span class="pc-spacer"></span><button class="pc-btn" data-act="toggleWf">${w.on ? 'Pause' : 'Turn on'}</button><button class="pc-btn pc-btn--primary" data-act="testWf">${ic('play')}Test run</button></div></div>
      <div class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Runs</h2><span class="pc-count">${w.runs.length}</span></div><ul class="pc-list">${runs || '<li class="pc-list__row static pc-muted">No runs yet. Use Test run, or trigger the event from Tasks.</li>'}</ul></div>`;
  }
  return `<div class="pc-pagehead"><h1>Workflows</h1><span class="pc-spacer"></span><button class="pc-btn" data-act="newWf">${ic('plus')}New workflow</button>
    <p class="sub">When → If → Then automations on PreCode events and actions from connected apps. Approving a solution or creating a task fires them live in this demo.</p></div>
  ${wfAiBox()}
  <div class="cols cols--wf"><div class="pc-card wf-list"><ul class="pc-list">${list}</ul></div><div class="stack">${builder}</div></div>`;
}

/* ---------- Projects & teams: two tabs, plus a tracking page per project ---------- */
const PST = { on: ['On track', 'approved'], risk: ['At risk', 'rejected'], paused: ['Paused', ''] };
const GROUPS = [['Open', ['open', 'draft', 'changes'], 'var(--pending)'], ['In review', ['submitted'], 'var(--review)'], ['Ready', ['approved'], 'var(--signal)'], ['Building', ['inprogress'], 'var(--brand)'], ['Done', ['done'], 'var(--approved)']];
const projTasks = (pid) => S.tasks.filter((t) => t.project === pid);
function statusBar(ts) {
  const g = GROUPS.map(([l, s, c]) => [l, ts.filter((t) => s.includes(t.status)).length, c]).filter((x) => x[1]);
  return `<div class="bar" role="img" aria-label="${esc(g.map(([l, n]) => `${n} ${l}`).join(', ') || 'No tasks')}">${g.map(([l, n, c]) => `<span style="width:${(n / Math.max(1, ts.length)) * 100}%;background:${c}" title="${n} ${l}"></span>`).join('')}</div>
    <div class="small pc-muted">${g.map(([l, n]) => `${n} ${l.toLowerCase()}`).join(' · ') || 'No tasks yet'}</div>`;
}
function pgTabs(active) {
  return `<div class="pc-tabs" role="tablist">${[['projects', 'projects', 'Projects', S.projects.length], ['teams', 'projects/team', 'Team', S.teams.length]].map(([k, h, l, n]) => `<a class="pc-tab" role="tab" href="#${h}" aria-selected="${active === k}">${l}<span class="pc-count">${n}</span></a>`).join('')}</div>`;
}
function projCard(p) {
  const ts = projTasks(p.id), done = ts.filter((t) => t.status === 'done').length, pct = ts.length ? Math.round((done / ts.length) * 100) : 0;
  const team = S.teams.find((x) => x.id === p.team), members = team ? team.members : [];
  return `<article class="pc-card proj" data-go="project-${esc(p.id)}" aria-label="${esc(p.name)}">
    <div class="pc-row-flex"><h3 class="heading">${esc(p.name)}</h3><span class="pc-spacer"></span>${badge(...PST[p.status])}</div>
    ${p.client ? `<div class="small"><span class="pc-muted">Client</span> <b>${esc(p.client)}</b></div>` : ''}
    <p class="small pc-muted clamp">${esc(p.desc)}</p>
    <div class="pc-row-flex small">${p.milestone ? `${ic('flag')}<b>${esc(p.milestone.name)}</b><span class="pc-muted nw">${esc(dueStr(p.milestone.due))}</span>` : '<span class="pc-muted">No milestone</span>'}</div>
    ${statusBar(ts)}
    <div class="pc-row-flex"><div class="avstack">${members.slice(0, 4).map((u) => av(u, true)).join('')}</div><span class="small pc-muted">${plural(ts.length, 'task')} · ${pct}% done</span><span class="pc-spacer"></span><span class="small pc-muted">Leads ${leadsOf(p).map((u) => esc(first(u))).join(', ')}</span></div>
  </article>`;
}
function projTable(list) {
  const n = (ts, s) => ts.filter((t) => s.includes(t.status)).length;
  return `<div class="pc-card" style="overflow:hidden"><div class="table-wrap"><table class="pc-table"><thead><tr><th>Project</th><th>Status</th><th>Leads</th><th>Milestone</th><th>Open</th><th>In review</th><th>Ready</th><th>Building</th><th>Done</th></tr></thead><tbody>
    ${list.map((p) => { const ts = projTasks(p.id); return `<tr class="click" data-go="project-${esc(p.id)}"><td><span class="body-strong">${esc(p.name)}</span>${p.client ? `<div class="small pc-muted">${esc(p.client)}</div>` : ''}</td><td>${badge(...PST[p.status])}</td><td><div class="pc-row-flex">${leadsOf(p).map((u) => av(u, true)).join('')}<span class="small">${leadsOf(p).map((u) => esc(first(u))).join(', ')}</span></div></td><td class="small">${p.milestone ? `${esc(p.milestone.name)}<div class="pc-muted">${esc(dueStr(p.milestone.due))}</div>` : '<span class="pc-muted">None</span>'}</td>${GROUPS.map(([, s]) => `<td>${n(ts, s)}</td>`).join('')}</tr>`; }).join('')}
  </tbody></table></div></div>`;
}
function vProjects() {
  const q = ui.pq;
  const list = S.projects.filter((p) => (q.status === 'all' || p.status === q.status) && (q.team === 'all' || p.team === q.team) && (!q.q || `${p.name} ${p.desc} ${p.repos.join(' ')}`.toLowerCase().includes(q.q.toLowerCase())));
  const cnt = (s) => (s === 'all' ? S.projects.length : S.projects.filter((p) => p.status === s).length);
  return `<div class="pc-pagehead"><h1>Projects</h1><span class="pc-spacer"></span><button class="pc-btn pc-btn--primary" data-act="newProject">${ic('plus')}New project</button>
    <p class="sub">Each project tracks its own tasks, milestone and repos, and holds the skill files, documents and context the assistant and agents read. Open one to see its board.</p></div>
  ${pgTabs('projects')}
  <div class="toolbar">
    <input class="pc-input" type="search" placeholder="Search projects" value="${esc(q.q)}" data-bind="pq" aria-label="Search projects">
    <div class="seg" role="group" aria-label="Status">${[['all', 'All'], ['on', 'On track'], ['risk', 'At risk'], ['paused', 'Paused']].map(([k, l]) => `<button aria-pressed="${q.status === k}" data-act="pstat" data-k="${k}">${l} <span class="pc-muted">${cnt(k)}</span></button>`).join('')}</div>
    <select class="pc-select pc-select--md" data-bind="pteam" aria-label="Team">${opt('all', 'All teams', q.team === 'all')}${S.teams.map((x) => opt(x.id, x.name, q.team === x.id)).join('')}</select>
    <span class="pc-spacer"></span>
    <div class="seg" role="group" aria-label="View"><button aria-pressed="${ui.pview === 'cards'}" data-act="pview" data-k="cards">Cards</button><button aria-pressed="${ui.pview === 'table'}" data-act="pview" data-k="table">Table</button></div>
  </div>
  ${!list.length ? '<div class="pc-card empty"><div class="heading">No projects match</div>Try another status or team.</div>' : ui.pview === 'table' ? projTable(list) : `<div class="proj-grid">${list.map(projCard).join('')}</div>`}`;
}
function boardCols(list, p) {
  const v = p && viewOf(p), g = v ? v.group : 'status';
  if (g === 'assignee') return [...new Set(list.map((t) => t.assignee))].map((u) => [u, U(u).name, list.filter((t) => t.assignee === u)]);
  if (g === 'label') return [...[...new Set(list.flatMap((t) => t.labels))].map((l) => [l, l, list.filter((t) => t.labels.includes(l))]), ['', 'No label', list.filter((t) => !t.labels.length)]];
  if (g.startsWith('f:')) { const f = v.fields.find((x) => 'f:' + x.id === g); if (f) { const val = (t) => (t.custom || {})[f.id] || ''; return [...f.options.map((o) => [o, o, list.filter((t) => val(t) === o)]), ['', 'Not set', list.filter((t) => !f.options.includes(val(t)))]]; } }
  return COLS.map(([k, l, sts]) => [k, l, list.filter((t) => sts.includes(t.status)), k === 'approved']);
}
function boardView(list, p) {
  const sort = sortFn(p);
  return `<div class="board">${boardCols(list, p).map(([k, l, ts, dot]) => { ts = ts.sort(sort); return `<section class="board__col" aria-label="${esc(l)}"><div class="board__head">${dot ? '<span class="dot"></span>' : ''}${esc(l)}<span class="pc-spacer"></span><span class="pc-count">${ts.length}</span></div>${ts.map(taskCard).join('') || '<div class="small pc-muted" style="padding:8px">None</div>'}</section>`; }).join('')}</div>`;
}
function vProject(rid) {
  const [id, sub] = rid.split('/');
  const p = S.projects.find((x) => x.id === id);
  if (!p) return `<div class="empty"><div class="heading">No such project</div><a href="#projects">Back to projects</a></div>`;
  const ts = projTasks(p.id), f = ui.ptf;
  const team = S.teams.find((x) => x.id === p.team) || { name: 'No team', members: [] };
  const people = [...new Set([...team.members, ...ts.map((t) => t.assignee)])];
  const list = ts.filter((t) => (f.who === 'all' || t.assignee === f.who) && (!f.q || `${t.title} ${t.id}`.toLowerCase().includes(f.q.toLowerCase())));
  const n = (s) => ts.filter((t) => s.includes(t.status)).length;
  const done = n(['done']), pct = ts.length ? Math.round((done / ts.length) * 100) : 0;
  const act = ts.flatMap((t) => t.activity.map((a) => ({ t, a }))).sort((x, y) => y.a.at - x.a.at).slice(0, 8);
  const stat = (label, v, note) => `<div class="pc-stat"><div class="pc-stat__label">${label}</div><div class="pc-stat__value">${v}</div><div class="pc-stat__note">${note}</div></div>`;
  return `<div class="crumb"><a href="#projects">Projects</a><span>/</span><span>${esc(p.name)}</span></div>
  <div class="pc-pagehead" style="margin-top:-12px"><h1>${esc(p.name)}</h1>${badge(...PST[p.status])}<span class="pc-spacer"></span><a class="pc-btn" href="#chat" data-act="askProject" data-id="${esc(p.id)}">${ic('sparkle')}Ask AI</a><button class="pc-btn pc-btn--primary" data-act="newTask" data-project="${esc(p.id)}">${ic('plus')}New task</button>
    <p class="sub">${esc(p.desc)}</p></div>
  <div class="proj-meta">
    ${p.client ? `<span><span class="pc-muted">Client</span> <b>${esc(p.client)}</b></span>` : ''}
    <span class="pc-row-flex">${leadsOf(p).map((u) => av(u, true)).join('')}<span><span class="pc-muted">Leads</span> ${leadsOf(p).map((u) => esc(U(u).name)).join(' and ')}</span></span>
    <span><span class="pc-muted">Team</span> ${esc(team.name)}</span>
    <span class="pc-row-flex">${p.repos.map((r) => `<span class="pc-chip">${esc(r)}</span>`).join('')}</span>
    <label class="pc-row-flex"><span class="pc-muted">Status</span><select class="pc-select" data-bind="pstatus" data-id="${esc(p.id)}" aria-label="Project status">${Object.entries(PST).map(([k, [l]]) => opt(k, l, p.status === k)).join('')}</select></label>
  </div>
  ${projTabs(p, sub)}
  ${sub === 'context' ? vContext(p) : sub === 'settings' ? vProjSettings(p) : sub === 'view' ? vProjView(p) : `<div class="pc-stats pc-stats--5">
    ${stat('Open', n(['open', 'draft', 'changes']), `${n(['changes'])} changes requested`)}
    ${stat('In review', n(['submitted']), 'solutions to review')}
    ${stat('Ready for agents', n(['approved']), 'approved, not started')}
    ${stat('In progress', n(['inprogress']), 'being built')}
    ${stat('Done', done, `${pct}% of ${plural(ts.length, 'task')}`)}
  </div>
  ${p.milestone ? `<div class="pc-card milestone"><div class="pc-row-flex">${ic('flag')}<span class="body-strong">${esc(p.milestone.name)}</span><span class="small pc-muted">${esc(dueStr(p.milestone.due))}</span><span class="pc-spacer"></span><span class="small"><b>${pct}%</b> done</span></div><div class="pc-meter" style="width:100%;height:8px"><span style="width:${pct}%"></span></div>${statusBar(ts)}</div>` : ''}
  <div class="toolbar">
    <input class="pc-input" type="search" placeholder="Search ${esc(p.name)} tasks" value="${esc(f.q)}" data-bind="ptq" aria-label="Search tasks in this project">
    <select class="pc-select pc-select--md" data-bind="ptwho" aria-label="Assignee">${opt('all', 'Every assignee', f.who === 'all')}${people.map((u) => opt(u, U(u).name, f.who === u)).join('')}</select>
    <span class="pc-spacer"></span>
    <div class="seg" role="group" aria-label="View"><button aria-pressed="${ui.taskView === 'board'}" data-act="taskView" data-v="board">Board</button><button aria-pressed="${ui.taskView === 'list'}" data-act="taskView" data-v="list">List</button></div>
  </div>
  ${ui.taskView === 'board' ? boardView(list, p) : `<div class="pc-card"><ul class="pc-list">${list.sort(sortFn(p)).map((t) => rowTask(t)).join('') || '<li class="pc-list__row static pc-muted">No tasks match.</li>'}</ul></div>`}
  <div class="cols">
    <div class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Recent changes</h2></div><ul class="timeline">${act.map(({ t, a }) => `<li><time>${ago(a.at)}</time><span><a href="#task-${esc(t.id)}" class="pc-mono small">${esc(t.id)}</a> ${esc(a.text)}</span></li>`).join('') || '<li class="pc-muted">Nothing yet.</li>'}</ul></div>
    <div class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">People</h2><span class="pc-chip">${esc(team.name)}</span></div><ul class="pc-list">${people.map((u) => { const k = ts.filter((t) => t.assignee === u && isActive(t)).length; return `<li class="pc-list__row" data-act="member" data-id="${esc(u)}">${av(u)}<div class="pc-list__main"><div class="pc-list__title">${esc(U(u).name)}</div><div class="pc-list__meta">${esc(U(u).role)}</div></div><span class="small pc-muted">${plural(k, 'open task')} here</span></li>`; }).join('')}</ul></div>
  </div>`}`;
}
function teamCard(team) {
  const projs = S.projects.filter((p) => p.team === team.id);
  const rows = team.members.map((m) => {
    const u = U(m), k = openCount(m), pct = Math.min(100, Math.round((k / u.cap) * 100)), over = k > u.cap;
    return `<tr class="click" data-act="member" data-id="${esc(m)}"><td><div class="pc-row-flex">${av(m)}<span class="body-strong">${esc(u.name)}</span></div></td>
      <td><select class="pc-select" data-bind="role" data-id="${esc(m)}" aria-label="Role for ${esc(u.name)}">${ROLES.map((r) => opt(r, r, u.role === r)).join('')}</select></td>
      <td>${k} <span class="pc-muted small">of ${u.cap}</span></td>
      <td><div class="pc-row-flex"><div class="pc-meter${over ? ' pc-meter--over' : ''}"><span style="width:${over ? 100 : pct}%"></span></div>${over ? '<span class="small" style="color:var(--rejected)">Over</span>' : `<span class="small pc-muted">${pct}%</span>`}</div></td></tr>`;
  }).join('');
  return `<div class="pc-card" style="overflow:hidden"><div class="pc-card__head" style="flex-wrap:wrap"><h2 class="pc-card__title">${esc(team.name)}</h2><span class="pc-chip">${plural(team.members.length, 'member')}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--sm" data-act="invite" data-team="${esc(team.id)}">Invite</button></div>
    <div class="team-projs"><span class="small pc-muted">Projects</span>${projs.map((p) => `<a class="pc-chip" href="#project-${esc(p.id)}">${esc(p.name)}</a>`).join('') || '<span class="small pc-muted">None yet</span>'}</div>
    <div class="table-wrap"><table class="pc-table"><thead><tr><th>Member</th><th>Role</th><th>Open tasks</th><th>Load</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="pc-muted">No members yet.</td></tr>'}</tbody></table></div></div>`;
}
function vTeams() {
  return `<div class="pc-pagehead"><h1>Team</h1><span class="pc-spacer"></span><button class="pc-btn pc-btn--primary" data-act="newTeam">${ic('plus')}New team</button>
    <p class="sub">Lead/Reviewer and Admin can approve solutions. Developers are assigned tasks and submit solutions. Guests can comment.</p></div>
  ${pgTabs('teams')}
  <div class="stack">${S.teams.map(teamCard).join('')}</div>`;
}

/* ---------- Integrations ---------- */
const MCP_TOOLS = [
  ['tool', 'list_ready_solutions', 'Approved solutions for a repo'],
  ['tool', 'get_solution', "One solution's sections as structured text"],
  ['resource', 'precode://<task>/block/<n>', 'A single text or code block'],
  ['resource', 'precode://<task>/diagram/<n>', 'A diagram as nodes and edges, plus a PNG'],
  ['resource', 'precode://<task>/media/<n>', 'An image or recording frame'],
  ['resource', 'precode://<task>/spec', 'The change spec: screens, states and what changes'],
  ['tool', 'log_drift', 'Lets the agent or developer record where the build departs from the plan'],
  ['tool', 'update_task_status', 'Lets the agent mark a task in progress or done'],
  ['tool', 'create_task', 'Lets the agent log a new ticket, with linked code, from a conversation']
];
const THIRD_TOOLS = { sentry: ['list_issues', 'get_issue', 'search_events', 'get_trace', 'list_projects', 'resolve_issue'], figma: ['get_frame', 'get_image', 'list_components', 'get_variables', 'get_comments'], postgres: ['list_tables', 'describe_table', 'query'] };
function tile(x) {
  const [w, k] = INS[x.status];
  const action = x.status === 'reconnect' ? `<button class="pc-btn pc-btn--primary pc-btn--sm" data-act="connect" data-id="${x.id}">Reconnect</button>` : x.status === 'off' ? `<button class="pc-btn pc-btn--sm" data-act="connect" data-id="${x.id}">Connect</button>` : x.status === 'connecting' ? '<button class="pc-btn pc-btn--sm" disabled>Connecting</button>' : `<button class="pc-btn pc-btn--sm" data-act="configure" data-id="${x.id}">Configure</button>`;
  const used = S.workflows.filter((w) => w.steps.some((s) => CAT(s.kind, s.type).needs === x.id)).length;
  return `<div class="pc-int"><div class="pc-row-flex"><div class="pc-int__logo">${esc(x.initials)}</div><span class="pc-spacer"></span>${badge(w, k)}</div>
    <div><div class="pc-int__name">${esc(x.name)}</div><div class="pc-int__desc">${esc(x.desc)}${x.tools ? ` ${x.tools} tools exposed.` : ''}${x.status === 'reconnect' && x.note ? ' ' + esc(x.note) : ''}</div></div>
    <div class="pc-row-flex">${action}${x.endpoint ? `<span class="pc-mono small pc-muted">${esc(x.endpoint)}</span>` : used ? `<span class="small pc-muted">${used} workflow${used > 1 ? 's' : ''}</span>` : x.note && x.status === 'connected' ? `<span class="small pc-muted">${esc(x.note)}</span>` : ''}</div></div>`;
}
function vIntegrations() {
  const pc = I('precode');
  const apps = S.integrations.filter((x) => x.kind === 'app'), mcps = S.integrations.filter((x) => x.kind === 'mcp');
  const cmd = 'claude mcp add --transport http precode https://mcp.precode.dev/mcp';
  return `<div class="pc-pagehead"><h1>Integrations</h1><span class="pc-spacer"></span><button class="pc-btn" data-act="addMcp">${ic('plus')}Add MCP server</button>
    <p class="sub">Coding agents connect to the PreCode MCP server for context. Apps and third-party MCP servers power workflows and the Slack bot.</p></div>
  <div class="pc-card feature">
    <div class="stack-sm"><div class="pc-row-flex"><div class="pc-int__logo">MCP</div><div><div class="pc-int__name">${esc(pc.name)}</div><div class="pc-mono small pc-muted">${esc(pc.endpoint)}</div></div><span class="pc-spacer"></span>${badge(...INS[pc.status])}</div>
      <p class="small pc-muted">${esc(pc.desc)} Agents only see approved solutions, scoped to the repos the developer has open.</p>
      <div class="field"><span>Add to Claude Code</span><div class="snippet"><code>${esc(cmd)}</code><button class="pc-btn pc-btn--sm" data-act="copy" data-text="${esc(cmd)}">${ic('copy')}Copy</button></div></div>
      <div class="label pc-muted" style="text-transform:uppercase;margin-top:4px">Connected agents</div>
      <ul class="pc-list">${S.clients.map((c) => `<li class="pc-list__row static" style="min-height:36px;padding:4px 0">${av(c.user, true)}<div class="pc-list__main"><div class="small"><b>${esc(c.agent)}</b> · ${esc(U(c.user).name)}</div></div><span class="small pc-muted">${c.calls} calls · ${ago(c.at)}</span></li>`).join('')}</ul>
      <div class="pc-row-flex">${pc.status === 'connected' ? '<button class="pc-btn pc-btn--sm" data-act="rotate">Rotate token</button><button class="pc-btn pc-btn--ghost pc-btn--danger pc-btn--sm" data-act="disconnect" data-id="precode">Disconnect</button>' : `<button class="pc-btn pc-btn--primary pc-btn--sm" data-act="connect" data-id="precode">${pc.status === 'connecting' ? 'Connecting' : 'Connect'}</button>`}</div>
    </div>
    <div><div class="label pc-muted" style="text-transform:uppercase;margin-bottom:6px">Exposed to agents</div>${MCP_TOOLS.map(([k, n, d]) => `<div class="tool-row"><span class="pc-mono">${esc(n)}</span><span class="pc-muted" style="flex:1">${esc(d)}</span><span class="small pc-muted">${k}</span></div>`).join('')}</div>
  </div>
  <section class="stack-sm"><div class="label pc-muted" style="text-transform:uppercase">Apps</div><div class="pc-int-grid">${apps.map(tile).join('')}</div></section>
  <section class="stack-sm"><div class="label pc-muted" style="text-transform:uppercase">MCP servers workflows can call</div><div class="pc-int-grid">${mcps.map(tile).join('')}</div></section>`;
}
function slackDrawer() {
  const x = I('slack'), sl = S.slack;
  const t = S.tasks.find((k) => k.status === 'approved') || S.tasks[0];
  drawer('Slack bot', `${x.status !== 'connected' ? `<div class="pc-approval">${badge(...INS[x.status])}<div style="flex:1" class="small pc-muted">${esc(x.note || 'Not connected.')} Workflows that post to Slack will fail until you reconnect.</div><button class="pc-btn pc-btn--primary pc-btn--sm" data-act="connect" data-id="slack">Reconnect</button></div>` : ''}
    <div class="field"><span>Channel per project</span>${S.projects.map((p) => `<div class="pc-row-flex"><span style="width:110px" class="small">${esc(p.name)}</span><input class="pc-input" data-bind="slackch" data-id="${esc(p.id)}" value="${esc(sl.channels[p.id] || '')}" placeholder="#channel"></div>`).join('')}</div>
    <div><label class="switch"><input type="checkbox" data-bind="slackopt" data-k="digest"${sl.digest ? ' checked' : ''}>Morning digest of approved solutions</label>
      <label class="switch"><input type="checkbox" data-bind="slackopt" data-k="approvals"${sl.approvals ? ' checked' : ''}>Approval requests with Approve and Request changes buttons</label>
      <label class="switch"><input type="checkbox" data-bind="slackopt" data-k="mentions"${sl.mentions ? ' checked' : ''}>DM me when I'm mentioned</label></div>
    <div class="field"><span>Slash commands</span><div class="res" style="font-size:13px;line-height:22px"><span>/precode tasks <span class="pc-muted">· your open tasks</span></span><span>/precode new "title" @assignee <span class="pc-muted">· create a task</span></span><span>/precode approve PRE-139 <span class="pc-muted">· approve a submitted solution</span></span><span>/precode ready <span class="pc-muted">· solutions ready for agents</span></span></div></div>
    <div class="field"><span>Message preview</span><div class="slack-msg"><span class="logo"></span><div class="stack-sm" style="gap:6px;flex:1"><div class="small"><b>PreCode</b> <span class="pc-muted">APP · ${clock(Date.now())}</span></div>
      <div>Approved: <b>${esc(t.title)}</b> <span class="pc-mono small">${esc(t.id)}</span></div><div class="small pc-muted">${esc(U(t.reviewer).name)} approved ${esc(U(t.assignee).name)}'s solution · ${t.solution.blocks.length} sections · ready for agents</div>
      <div class="pc-row-flex"><span class="pc-btn pc-btn--sm">Open solution</span><span class="pc-btn pc-btn--sm">Copy prompt</span></div></div></div><div class="hint">Status words, never emoji, carry the state.</div></div>
    ${x.status === 'connected' ? '<div class="pc-row-flex"><button class="pc-btn pc-btn--ghost pc-btn--danger" data-act="disconnect" data-id="slack">Disconnect</button></div>' : ''}`, badge(...INS[x.status]));
}
function intDrawer(id) {
  if (id === 'slack') return slackDrawer();
  const x = I(id); if (!x) return;
  const used = S.workflows.filter((w) => w.steps.some((s) => CAT(s.kind, s.type).needs === x.id));
  const tools = THIRD_TOOLS[x.id] || x.toolNames || [];
  drawer(x.name, `<p class="pc-muted">${esc(x.desc)}</p>
    ${x.endpoint ? `<div class="field"><span>Endpoint</span><div class="snippet"><code>${esc(x.endpoint)}</code></div></div>` : ''}
    ${['github', 'gitlab'].includes(x.id) ? `<div class="pc-approval"><div style="flex:1" class="small">Adds the required <span class="pc-mono">precode/design-check</span> status, a bot comment on each ${x.id === 'gitlab' ? 'merge' : 'pull'} request, and blocks merges that drift from the approved design.</div><a class="pc-btn pc-btn--sm" href="#gitlab" data-act="close">See the demo</a></div>` : ''}
    ${tools.length ? `<div class="field"><span>Tools (${tools.length})</span><div class="res">${tools.map((n) => `<span>${esc(n)}</span>`).join('')}</div></div>` : ''}
    <div class="field"><span>Used by workflows</span>${used.length ? used.map((w) => `<a href="#workflow-${esc(w.id)}" data-act="close">${esc(w.name)}</a>`).join('') : '<span class="small pc-muted">None yet. Add a step from this app in Workflows.</span>'}</div>
    <div class="pc-row-flex"><button class="pc-btn pc-btn--ghost pc-btn--danger" data-act="disconnect" data-id="${esc(x.id)}">Disconnect</button></div>`, badge(...INS[x.status]));
}

/* ---------- IDE extension demo ---------- */
const WORKSPACE = ['delivery-api/src/orders/reattempt.ts', 'delivery-api/src/orders/reattempt.test.ts', 'delivery-api/src/otp/verify.ts', 'delivery-api/src/tracking/position.ts', 'delivery-web/src/orders/ReattemptSheet.tsx', 'delivery-web/src/map/CourierMap.tsx', 'rider-api/src/orders/nearby.ts', 'checkout-sdk/src/pay/collect.ts', 'payments-api/src/status/limiter.ts', 'renewals-web/src/premium/Calculator.tsx', 'policy-api/src/reminders/schedule.ts', 'README.md'];
function buildPrompt(t, files, target) {
  const blocks = t.solution.blocks; let n = 0; const lines = [];
  const req = [], refs = [], notes = [];
  const one = (x) => String(x || '').replace(/\s*\n+\s*/g, ' ').trim();
  blocks.forEach((b, i) => {
    const r = `precode://${t.id}/${b.t === 'diagram' ? 'diagram' : b.t === 'media' ? 'media' : 'block'}/${i + 1}`;
    if (b.t === 'text' && b.v.trim()) req.push(`${++n}. ${b.title ? b.title + ': ' : ''}${one(b.v)}`);
    if (b.t === 'checklist') (b.todos || []).filter((x) => x.text.trim()).forEach((x) => req.push(`${++n}. ${x.text.trim()}${b.title ? ` (${b.title})` : ''}`));
    if (b.t === 'callout' && b.v.trim()) notes.push(`${b.tone === 'warning' ? 'Warning' : 'Note'}: ${one(b.v)}`);
    if (b.t === 'diagram') { const d = parseDiagram(b.v); refs.push(`Diagram "${b.caption || b.title}": ${d.edges.map(([a, c]) => `${a} → ${c}`).join('; ')} (${r})`); }
    if (b.t === 'code') refs.push(`${b.title || 'Reference code'} (${b.lang}): ${r}`);
    if (b.t === 'media') refs.push(`${b.title || 'Media'}: ${(b.items || []).map((m) => m.name).join(', ')} (${r})`);
  });
  const mcp = target !== 'copy';
  lines.push(`Implement the approved solution for ${t.id} "${t.title}".`);
  lines.push(`Repo: ${t.repos.join(', ')} · branch ${branchFor(t)} · approved by ${U(t.approvedBy || t.reviewer).name}`);
  if (mcp) lines.push(`Fetch the full solution with get_solution("${t.id}") from the precode MCP server.`);
  lines.push('', 'Requirements (from the approved solution):', ...req);
  if (refs.length) lines.push('', ...refs);
  if (t.spec) lines.push('', `UI change spec (high level${mcp ? `, precode://${t.id}/spec` : ''}): ` + t.spec.screens.map((sc) => `${sc.title}: ${sc.regions.map((r) => r.label).join(', ')}`).join(' | '), 'States to design: ' + t.spec.states.map((x) => x[0]).join(', '));
  if (files.length) lines.push('', 'Context files: ' + files.join(', '));
  const dr = (t.drift || []).filter((x) => x.kind === 'drift' && x.status !== 'accepted');
  if (dr.length) lines.push('', 'Deviations already logged (revert the ones marked revert, keep the rest in mind):', ...dr.map((x) => `- ${x.status === 'revert' ? '[revert] ' : ''}${refLabel(t, x.ref)}: ${x.text}`));
  lines.push('', 'Constraints:', ...notes.map((x) => '- ' + x), '- Keep changes to the files above unless the solution says otherwise. Add or update tests.');
  if (mcp) lines.push('', `When you start, call update_task_status("${t.id}", "in_progress"). When tests pass, call it with "done".`);
  if (!mcp) {
    const code = blocks.filter((b) => b.t === 'code');
    if (code.length) lines.push('', ...code.map((b) => '```' + b.lang + '\n' + b.v + '\n```'));
  }
  return lines.join('\n');
}
function tokensOf(p, t) { const k = Math.round(p.body.length / 4 + t.solution.blocks.length * 140 + p.files.length * 320); return k >= 1000 ? '~' + (k / 1000).toFixed(1) + 'k tokens' : '~' + k + ' tokens'; }
function ideSide() {
  const f = ui.ide.filter.toLowerCase();
  const match = (t) => !f || (t.title + t.id).toLowerCase().includes(f);
  const row = (t, ready) => `<div class="pc-ide__row" role="treeitem" tabindex="0" aria-selected="${ui.ide.sel === t.id}" data-act="ideSel" data-id="${esc(t.id)}"><span class="pc-ide__dot${ready ? ' pc-ide__dot--ready' : ''}"></span><span class="pc-ide__title">${esc(t.title)}</span><span class="pc-ide__id">${esc(t.id)}</span></div>`;
  const ready = S.tasks.filter((t) => t.status === 'approved' && match(t)), prog = S.tasks.filter((t) => t.status === 'inprogress' && match(t)), done = S.tasks.filter((t) => t.status === 'done' && match(t));
  const pc = I('precode');
  return `<div class="pc-ide__bar">PreCode<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="ideRefresh" aria-label="Refresh">${ic('refresh')}</button></div>
    <div style="padding:0 8px 8px"><input class="pc-input" style="height:24px;font-size:13px" placeholder="Filter approved solutions" value="${esc(ui.ide.filter)}" data-bind="idefilter" aria-label="Filter approved solutions"></div>
    <div role="tree" aria-label="Approved solutions">
    <div class="pc-ide__section">▾ Ready for agents <span class="pc-count" style="margin-left:auto">${ready.length}</span></div>${ready.map((t) => row(t, true)).join('') || '<div class="pc-ide__row pc-muted" style="cursor:default">Nothing ready</div>'}
    <div class="pc-ide__section">▾ In progress <span class="pc-count" style="margin-left:auto">${prog.length}</span></div>${prog.map((t) => row(t)).join('')}
    <div class="pc-ide__section" data-act="ideDone" role="button" tabindex="0" aria-expanded="${!ui.ide.done}">${ui.ide.done ? '▸' : '▾'} Done this week <span class="pc-count" style="margin-left:auto">${done.length}</span></div>${ui.ide.done ? '' : done.map((t) => row(t)).join('')}
    </div><div class="pc-spacer"></div>
    <div style="padding:8px;border-top:1px solid var(--border)" class="pc-row-flex">${pc.status === 'connected' ? badge('MCP connected', 'approved') : badge('MCP disconnected', 'rejected')}<span class="pc-muted" style="font-size:12px">Claude Code</span></div>`;
}
function promptCard(t) {
  const p = ui.ide.prompt, mcpOn = I('precode').status === 'connected';
  const avail = WORKSPACE.filter((f) => !p.files.includes(f));
  return `<div class="pc-prompt">
    <div class="pc-prompt__head"><span class="pc-prompt__flag"></span><span style="font-weight:600">Prompt · ${esc(t.id)}</span><span class="pc-badge pc-badge--plain">${tokensOf(p, t)}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="regen">${ic('refresh')}Regenerate</button></div>
    <div class="pc-prompt__ctx"><span class="pc-muted" style="font-size:12px;margin-right:4px">Context</span><span class="pc-chip">solution: ${t.solution.blocks.length} sections</span>${p.files.map((f, i) => `<span class="pc-chip">${esc(f)}<button data-act="rmFile" data-i="${i}" aria-label="Remove ${esc(f)}">×</button></span>`).join('')}<button class="pc-chip add" data-act="pickFile">+ add file</button></div>
    ${ui.ide.pick ? `<div style="padding:8px 12px;border-bottom:1px solid var(--border)"><div class="filepick" role="listbox" aria-label="Workspace files">${avail.map((f) => `<button role="option" data-act="addFile" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div></div>` : ''}
    <pre class="pc-prompt__body" contenteditable="true" spellcheck="false" data-bind="promptbody" aria-label="Prompt, editable before sending">${esc(p.body)}</pre>
    <div class="pc-prompt__foot"><span class="pc-muted" style="font-size:12px">Send to</span><select class="pc-select" data-bind="target" aria-label="Target agent">${[['claude', 'Claude Code (MCP)'], ['cursor', 'Cursor (MCP)'], ['copy', 'Other agent (copy text)']].map(([v, l]) => `<option value="${v}"${p.target === v ? ' selected' : ''}${v !== 'copy' && !mcpOn ? ' disabled' : ''}>${l}</option>`).join('')}</select>
      ${mcpOn ? '' : '<span class="small" style="color:var(--rejected)">MCP disconnected</span>'}<span class="pc-spacer"></span>
      <button class="pc-btn pc-btn--sm" data-act="copyPrompt">${ic('copy')}Copy</button><button class="pc-btn pc-btn--primary pc-btn--sm" data-act="send"${ui.ide.running ? ' disabled' : ''}>${ic('send')}Send</button></div></div>
    <div class="hint">Edits here are local to this prompt and never change the approved solution. Send passes a short instruction plus <span class="pc-mono">precode://</span> references; the agent fetches the rest over MCP.</div>`;
}
function ideEditor() {
  const t = TK(ui.ide.sel);
  if (!t) return `<div class="ide__tabs"></div><div class="ide__view"><div class="empty" style="margin:auto"><div class="heading">Select an approved solution</div>Only solutions a reviewer approved show up here.</div></div>`;
  const file = (t.files[1] || t.files[0] || 'README.md');
  const code = (t.solution.blocks.find((b) => b.t === 'code') || {}).v || `// ${file}\n// Nothing here yet. Generate a prompt and send it to an agent.`;
  const tabs = `<button class="ide__tab" role="tab" aria-selected="${ui.ide.tab === 'detail'}" data-act="ideTab" data-k="detail"><span class="pc-nav__mark" style="width:12px;height:12px"></span>PreCode: ${esc(t.id)}</button><button class="ide__tab" role="tab" aria-selected="${ui.ide.tab === 'file'}" data-act="ideTab" data-k="file">${ic('files').replace('<svg', '<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.75"')}${esc(file.split('/').pop())}</button><button class="ide__tab" role="tab" aria-selected="${ui.ide.tab === 'chat'}" data-act="ideTab" data-k="chat">${ic('chat').replace('<svg', '<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.75"')}Claude Code</button>`;
  if (ui.ide.tab === 'chat') return `<div class="ide__tabs" role="tablist">${tabs}</div>${ideChat(t)}`;
  if (ui.ide.tab === 'file') return `<div class="ide__tabs" role="tablist">${tabs}</div><div class="ide__view"><div class="small pc-muted pc-mono">${esc(file)}</div><pre class="codefile">${code.split('\n').map((l) => `<span>${esc(l) || ' '}</span>`).join('')}</pre></div>`;
  const counts = {}; t.solution.blocks.forEach((b) => { counts[b.t] = (counts[b.t] || 0) + 1; });
  const actions = t.status === 'approved' ? `<button class="pc-btn pc-btn--primary pc-btn--sm" data-act="genPrompt"${ui.ide.busy ? ' disabled' : ''}>${ic('spark')}${ui.ide.busy ? 'Generating' : ui.ide.prompt && ui.ide.prompt.task === t.id ? 'Generate again' : 'Generate prompt'}</button><button class="pc-btn pc-btn--sm" data-act="startTask">${ic('branch')}Start task</button>`
    : t.status === 'inprogress' ? `<button class="pc-btn pc-btn--primary pc-btn--sm" data-act="genPrompt"${ui.ide.busy ? ' disabled' : ''}>${ic('spark')}${ui.ide.busy ? 'Generating' : 'Generate prompt'}</button><button class="pc-btn pc-btn--sm" data-act="markDone">${ic('check')}Mark done</button>` : '';
  return `<div class="ide__tabs" role="tablist">${tabs}</div><div class="ide__view">
    <div class="pc-row-flex"><span class="pc-ide__id">${esc(t.id)}</span>${sb(t.status === 'approved' ? 'approved' : t.status)}<span class="pc-muted" style="font-size:12px">${t.status === 'approved' ? 'by ' + esc(U(t.approvedBy).name) : t.branch ? 'on ' + esc(t.branch) : ''}</span><span class="pc-spacer"></span><a class="pc-btn pc-btn--ghost pc-btn--sm" href="#task-${esc(t.id)}">${ic('ext')}Open in web</a></div>
    <div style="font-weight:600;font-size:14px">${esc(t.title)}</div>
    <div class="pc-muted">${rich(t.desc)}</div>
    <div class="pc-row-flex" style="flex-wrap:wrap">${Object.entries(counts).map(([k, n]) => `<span class="pc-chip">${n} ${k}</span>`).join('')}${t.repos.map((r) => `<span class="pc-chip">${esc(r)}</span>`).join('')}${taskLinks(t)}</div>
    <div class="pc-row-flex" style="margin-top:4px">${actions}</div>
    ${ui.ide.prompt && ui.ide.prompt.task === t.id ? promptCard(t) : ''}
    ${canSpec(t) ? driftPanel(t) : ''}
  </div>`;
}
function ideTerm() {
  return `<div class="ide__panelhead"><span>Problems</span><span>Output</span><b>Terminal</b><span class="pc-spacer"></span>${ui.ide.finished ? `<button class="pc-btn pc-btn--sm" data-act="agentDone" style="text-transform:none;letter-spacing:0">${ic('check')}Simulate agent finishing</button>` : ''}<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="closeTerm" style="text-transform:none;letter-spacing:0">Close</button></div>
    <pre class="term" id="term" aria-live="polite">${ui.ide.term.map(([c, l]) => `<span class="${c}">${esc(l)}</span>`).join('\n')}</pre>`;
}
function ideStatus() { const t = TK(ui.ide.sel), pc = I('precode'); return `${ic('branch')}<span>${esc(t && t.branch ? t.branch : 'main')}</span><span>PreCode: ${S.tasks.filter((x) => x.status === 'approved').length} ready</span><span class="sp"></span><span>MCP: ${pc.status === 'connected' ? 'connected' : 'disconnected'}</span><span>Claude Code</span>`; }
function vIde() {
  if (!TK(ui.ide.sel) || !['approved', 'inprogress', 'done'].includes(TK(ui.ide.sel).status)) { const r = S.tasks.find((t) => t.status === 'approved') || S.tasks.find((t) => t.status === 'inprogress'); ui.ide.sel = r ? r.id : null; }
  const t = TK(ui.ide.sel), pc = I('precode');
  return `<div class="pc-pagehead"><h1>IDE extension</h1>${badge('Demo')}<span class="pc-spacer"></span><a class="pc-btn" href="#integrations">${ic('plug')}MCP settings</a>
    <p class="sub">How the VS Code extension looks. It is thin on purpose: it lists approved solutions, turns them into prompts and hands them to coding agents over MCP. Writing, reviewing and everything else opens in the web app.</p></div>
  <div class="ide-wrap" data-theme="dark"><div class="pc-ide ide">
    <div class="ide__title"><i></i><i></i><i></i><span class="t">${esc(t ? t.repos[0] : 'workspace')} — Editor</span></div>
    <div class="ide__body">
      <nav class="ide__acts" aria-label="Activity bar"><button aria-label="Explorer" data-act="ideTab" data-k="file">${ic('files')}</button><button aria-label="Search">${ic('search')}</button><button aria-label="Source control">${ic('git')}</button><button aria-label="PreCode" aria-pressed="true"><span class="mark"></span></button></nav>
      <aside class="ide__side" id="ide-side">${ideSide()}</aside>
      <section class="ide__editor" id="ide-editor">${ideEditor()}</section>
    </div>
    <div class="ide__panel" id="ide-term"${ui.ide.panel ? '' : ' hidden'}>${ideTerm()}</div>
    <div class="ide__status" id="ide-status">${ideStatus()}</div>
  </div></div>
  <div class="ide-notes">
    <div class="pc-stat"><div class="pc-stat__label">Reads</div><div class="pc-stat__value">Approved solutions only</div><div class="pc-stat__note">Ready for agents, In progress, Done this week. Nothing is edited here.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Builds</div><div class="pc-stat__value">A prompt from the sections</div><div class="pc-stat__note">Plus workspace files you pick. Edit it before sending.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Hands off</div><div class="pc-stat__value">Context over MCP</div><div class="pc-stat__note"><span class="pc-mono">get_solution</span>, <span class="pc-mono">precode://</span> resources and <span class="pc-mono">update_task_status</span>.</div></div>
  </div>`;
}
const ideRefresh = () => { if (location.hash !== '#ide') return; $('#ide-side').innerHTML = ideSide(); $('#ide-editor').innerHTML = ideEditor(); const p = $('#ide-term'); p.hidden = !ui.ide.panel; p.innerHTML = ideTerm(); $('#ide-status').innerHTML = ideStatus(); const tm = $('#term'); if (tm) tm.scrollTop = tm.scrollHeight; $('#nav').innerHTML = nav('ide'); focusable(); };

/* ---------- render ---------- */
let lastRoute = '';
function render() {
  let route = (location.hash.slice(1) || 'dashboard');
  if (route === 'teams') { route = 'projects/team'; history.replaceState(null, '', '#projects/team'); }
  if (route !== lastRoute) { Object.assign(ui, { pop: null, menu: null, secMenu: null, noteForm: null, editDesc: false, padFull: false, cmTab: 'write', cmDraft: '' }); if (route.startsWith('project-')) ui.ptf = { q: '', who: 'all' }; }
  let html;
  if (route === 'dashboard') html = vDashboard();
  else if (route === 'tasks') html = vTasks();
  else if (route.startsWith('task-')) html = vTask(route.slice(5));
  else if (route === 'workflows') html = vWorkflows();
  else if (route.startsWith('workflow-')) html = vWorkflows(route.slice(9));
  else if (route === 'projects') html = vProjects();
  else if (route.startsWith('project-')) html = vProject(route.slice(8));
  else if (route === 'projects/team') html = vTeams();
  else if (route === 'chat') html = vChat();
  else if (route === 'integrations') html = vIntegrations();
  else if (route === 'ide') html = vIde();
  else if (route === 'surfaces') html = vSurfaces();
  else if (route === 'gitlab') html = vGitlab();
  else if (route === 'slack') html = vSlack();
  else if (route === 'report') html = vReport();
  else html = vDashboard();
  $('#nav').innerHTML = nav(route);
  $('#main').classList.toggle('is-chat', route === 'chat');
  $('#main').innerHTML = html;
  if (route !== lastRoute) { window.scrollTo(0, 0); lastRoute = route; }
  document.body.style.overflow = ui.padFull && route.startsWith('task-') ? 'hidden' : '';
  focusable();
  document.querySelectorAll('textarea.auto').forEach(autosize);
  const tm = $('#term'); if (tm) tm.scrollTop = tm.scrollHeight;
  if (route === 'slack') { const sm = $('#sk-msgs'); if (sm) sm.scrollTop = sm.scrollHeight; }
  if (route === 'ide') ideChatScroll();
  afterRender(route);
  if (route.startsWith('task-')) { const t = curTask(); if (t) applyHighlights(t); }
}
const commit = () => { save(); render(); };
function focusable() { document.querySelectorAll('[data-go]:not([tabindex]), li[data-act]:not([tabindex]), tr[data-act]:not([tabindex])').forEach((el) => { el.tabIndex = 0; }); }
const curTask = () => TK((location.hash.match(/^#task-(.+)$/) || [])[1]);
const touch = (t) => {
  const now = Date.now(); t.solution.savedAt = now; if (t.status === 'open') t.status = 'draft';
  const last = t.activity.filter((a) => a.kind === 'edit').slice(-1)[0];
  if (last && last.by === S.me && now - last.at < 15 * 60e3) last.at = now;
  else t.activity.push({ at: now, by: S.me, kind: 'edit', text: `${U(S.me).name} edited the solution` });
};

/* ---------- text highlights: reviewers select text in a section and comment on it, Google Docs style ---------- */
function flash(el) { el.classList.add('is-flash'); setTimeout(() => el.classList.remove('is-flash'), 1500); }
function applyHighlights(t) {
  document.querySelectorAll('mark.hl').forEach((m) => { const p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); p.normalize(); });
  t.solution.blocks.forEach((b) => {
    const body = document.querySelector(`#sec-${b.id} .sec__body`); if (!body) return;
    b.notes.filter((n) => n.quote && !n.resolved).forEach((n) => {
      const words = n.quote.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (!words.length || !words[0]) return;
      const nodes = [], w = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let full = '', x; while ((x = w.nextNode())) { if (x.parentNode.closest('textarea, mark.hl')) continue; nodes.push({ node: x, start: full.length }); full += x.nodeValue; }
      const m = new RegExp(words.join('\\s+')).exec(full); if (!m) return;
      const s = m.index, e = s + m[0].length;
      nodes.filter((o) => o.start < e && o.start + o.node.nodeValue.length > s).reverse().forEach((o) => {
        const r = document.createRange(), a = Math.max(0, s - o.start), z = Math.min(o.node.nodeValue.length, e - o.start);
        r.setStart(o.node, a); r.setEnd(o.node, z);
        const mk = document.createElement('mark'); mk.className = 'hl'; mk.dataset.n = n.id; mk.dataset.act = 'jumpNote'; mk.title = 'Show comment';
        r.surroundContents(mk);
      });
    });
  });
}
function hidePop() { const p = document.getElementById('hl-pop'); if (p) p.remove(); }
document.addEventListener('mouseup', (e) => {
  if (e.target.closest && e.target.closest('#hl-pop')) return;
  setTimeout(() => {
    hidePop();
    const t = curTask(); if (!t || !canNote(t)) return;
    const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const r = sel.getRangeAt(0), host = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentNode).closest('.sec__body');
    if (!host) return;
    const quote = sel.toString().replace(/\s+/g, ' ').trim(); if (quote.length < 2) return;
    const sid = host.closest('.sec').id.slice(4), rect = r.getBoundingClientRect();
    const p = document.createElement('div'); p.id = 'hl-pop'; p.className = 'hl-pop';
    p.innerHTML = `<button type="button">${ic('q')}Comment</button>`;
    p.style.top = (window.scrollY + rect.top - 40) + 'px'; p.style.left = Math.max(8, window.scrollX + rect.left + rect.width / 2 - 45) + 'px';
    p.addEventListener('mousedown', (ev) => ev.preventDefault());
    p.querySelector('button').addEventListener('click', () => { hidePop(); window.getSelection().removeAllRanges(); ui.noteForm = { id: sid, kind: 'comment', quote: quote.slice(0, 400) }; render(); const f = document.querySelector('.note--form textarea'); if (f) { f.focus(); f.scrollIntoView({ block: 'center' }); } });
    document.body.appendChild(p);
  }, 0);
});
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#hl-pop')) hidePop(); });

/* ---------- actions ---------- */
const A = {
  close: () => closeOverlay(),
  theme: () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark'; S.theme = d.dataset.theme; commit(); },
  reset: () => modal('Reset the demo?', '<div class="pc-card__body"><p>This puts every task, workflow and integration back to the starting sample data. Your changes in this browser are cleared.</p></div>', '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" data-act="doReset">Reset demo</button>'),
  doReset: () => { try { localStorage.removeItem(KEY); } catch (e) {} const th = S.theme; S = migrate(null); S.theme = th; ensureFlows(); ui.ide = { ...ui.ide, sel: null, prompt: null, term: [], panel: false, running: false, finished: false, chat: { msgs: [], draft: '', busy: false } }; ui.sk = { conv: 'c:zomato', draft: '', typing: null, edit: null }; closeOverlay(); commit(); toast('Demo reset to the sample data.'); },
  viewas: (d) => { S.me = d.u; commit(); toast(`Viewing as <b>${esc(U(d.u).name)}</b> · ${esc(U(d.u).role)}`); },
  dashTab: (d) => { ui.dashTab = d.k; render(); },
  mywork: () => { ui.tf.who = 'mine'; },
  taskView: (d) => { ui.taskView = d.v; render(); },
  projTasks: (d) => { ui.tf.project = d.id; ui.tf.who = 'all'; location.hash = 'tasks'; },
  newTask: () => {
    const devs = S.users.filter((u) => u.role !== 'Guest'), revs = S.users.filter((u) => canReviewRole(u.id));
    const due = new Date(Date.now() + 5 * 864e5); const ds = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`;
    const proj = ui.tf.project !== 'all' ? ui.tf.project : S.projects[0].id;
    modal('New task', `<form id="newtask" data-form="newTask" class="pc-card__body">
      <label class="field"><span>Title</span><input class="pc-input" name="title" required placeholder="What needs a solution?"></label>
      <label class="field"><span>Description</span><textarea class="pc-textarea" name="desc" placeholder="The problem, constraints, and what a good solution covers."></textarea></label>
      <div class="field-row"><label class="field"><span>Project</span><select class="pc-select pc-select--md" name="project" data-bind="ntproject">${S.projects.map((p) => opt(p.id, p.name, p.id === proj)).join('')}</select></label>
        <label class="field"><span>Due</span><input class="pc-input" type="date" name="due" value="${ds}"></label></div>
      <div class="field-row"><label class="field"><span>Assignee</span><select class="pc-select pc-select--md" name="assignee">${devs.map((u) => opt(u.id, `${u.name} · ${openCount(u.id)} of ${u.cap} open${openCount(u.id) >= u.cap ? ' · Over' : ''}`, u.id === 'mr')).join('')}</select></label>
        <label class="field"><span>Reviewer</span><select class="pc-select pc-select--md" name="reviewer">${revs.map((u) => opt(u.id, u.name, u.id === 'ns')).join('')}</select></label></div>
      <div class="field"><span>Repos <span class="pc-muted">· linked to the project</span></span><div class="checks" id="nt-repos">${ntRepos(proj)}</div></div>
      <label class="field"><span>Labels</span><input class="pc-input" name="labels" placeholder="agent-ready, security"></label>
      <p class="hint">The assignee answers with sections: text, checklists, callouts, code, diagrams and media. Tasks labelled <span class="pc-mono">agent-ready</span> trigger the “Notify on approval” workflow.</p></form>`,
    '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="newtask">Create task</button>');
  },
  addBlock: (d) => { const t = curTask(); const b = { t: d.k, v: '' }; if (d.k === 'code') b.lang = 'ts'; if (d.k === 'media') b.items = []; if (d.k === 'diagram') { b.v = '*request -> service\nservice -> store'; b.caption = ''; } t.solution.blocks.push(b); touch(t); commit(); const els = document.querySelectorAll('.pc-block'); const last = els[els.length - 1]; if (last) { last.scrollIntoView({ block: 'center' }); const f = last.querySelector('textarea, label'); if (f) f.focus(); } },
  mvBlock: (d) => { const t = curTask(), b = t.solution.blocks, i = +d.i, j = i + +d.d; if (j < 0 || j >= b.length) return; [b[i], b[j]] = [b[j], b[i]]; touch(t); commit(); },
  rmBlock: (d) => { const t = curTask(); t.solution.blocks.splice(+d.i, 1); touch(t); commit(); },
  rmMedia: (d, el, e) => { e.stopPropagation(); const t = curTask(); t.solution.blocks[+d.i].items.splice(+d.m, 1); touch(t); commit(); },
  lightbox: (d) => { const t = TK(d.t), m = t.solution.blocks[+d.i].items[+d.m], src = m.src || blobs[m.id];
    const inner = src && /^image\//.test(m.type || '') ? `<img src="${esc(src)}" alt="${esc(m.name)}">` : src && /^video\//.test(m.type || '') ? `<video src="${esc(src)}" controls></video>` : `<div class="ph">${esc(m.name)}<br><span class="small">Preview not stored in this demo</span></div>`;
    overlay(`<div class="lightbox stack-sm" role="dialog" aria-label="${esc(m.name)}">${inner}<div class="pc-row-flex" style="color:var(--on-brand)"><span class="pc-mono small" style="color:#fff">${esc(m.name)}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--sm" data-act="close">Close</button></div></div>`); },
  saveDraft: () => { const t = curTask(); touch(t); commit(); toast('Draft saved. Only you can see it until you submit.'); },
  submit: () => { const t = curTask(); t.status = 'submitted'; t.solution.submittedAt = Date.now(); touch(t); t.activity.push({ at: Date.now(), text: `${U(S.me).name} submitted a solution` }); fire('solution.submitted', t); commit(); toast(`Submitted for review. ${esc(U(t.reviewer).name)} has been asked to review.`); },
  approve: () => { const t = curTask(); t.status = 'approved'; t.approvedBy = S.me; t.approvedAt = Date.now(); t.activity.push({ at: Date.now(), text: `${U(S.me).name} approved the solution. It is ready for agents.` }); fire('solution.approved', t); commit(); toast(`Approved. <b>${esc(t.id)}</b> is now ready for agents in the <a href="#ide" data-act="ideOpen" data-id="${esc(t.id)}">IDE extension</a>.`, 6000); },
  reqChanges: () => modal('Request changes', `<form id="rc" data-form="reqChanges" class="pc-card__body"><label class="field"><span>What should change?</span><textarea class="pc-textarea" name="text" required placeholder="Be specific: which block, and what a good answer looks like."></textarea></label></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="rc">Request changes</button>'),
  withdraw: () => { const t = curTask(); if (!t || S.me !== t.assignee || t.status !== 'submitted') return; t.status = 'draft'; t.activity.push({ at: Date.now(), by: S.me, kind: 'edit', text: `${U(S.me).name} withdrew the solution to edit it` }); commit(); toast('Back in draft. Submit again when you are done.'); },
  revoke: () => { const t = curTask(); t.status = 'submitted'; t.activity.push({ at: Date.now(), text: `${U(S.me).name} revoked the approval` }); commit(); toast('Approval revoked. The solution is back in review and hidden from the IDE.'); },
  pr: (d) => { const p = S.prs.find((x) => x.id === d.id); if (!p) return;
    const acts = p.status === 'failed' ? '<button class="pc-btn pc-btn--primary" data-act="prRerun" data-id="' + esc(p.id) + '">Re-run checks</button>' : p.status === 'review' && p.reviewer === S.me ? '<button class="pc-btn pc-btn--primary" data-act="prApprove" data-id="' + esc(p.id) + '">Approve PR</button>' : p.status === 'open' ? '<button class="pc-btn pc-btn--primary" data-act="prMerge" data-id="' + esc(p.id) + '">Merge</button>' : '';
    modal(p.title, `<div class="pc-card__body"><dl class="kv" style="margin:0"><dt>Status</dt><dd>${badge(...PRS[p.status])}</dd><dt>Pull request</dt><dd><span class="pc-mono">${esc(p.id)}</span></dd><dt>Author</dt><dd>${av(p.author, true)}${esc(U(p.author).name)}</dd><dt>Reviewer</dt><dd>${esc(U(p.reviewer).name)}</dd><dt>Diff</dt><dd class="pc-mono">${esc(p.diff)}</dd><dt>Checks</dt><dd>${esc(p.checks)}</dd>${p.task ? `<dt>Task</dt><dd><a href="#task-${esc(p.task)}" data-act="close" class="pc-mono">${esc(p.task)}</a> ${esc((TK(p.task) || {}).title || '')}</dd>` : ''}</dl><p class="hint" style="margin-top:12px">From the GitHub integration. Merging a PR that links a task fires the “Close task on merge” workflow.</p></div>`, `<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Close</button>${acts}`); },
  prRerun: (d) => { const p = S.prs.find((x) => x.id === d.id); closeOverlay(); toast('Re-running checks…', 1500); setTimeout(() => { p.status = 'open'; p.checks = 'passing'; commit(); toast(`Checks passing on <span class="pc-mono">${esc(p.id)}</span>.`); }, 1400); },
  prApprove: (d) => { const p = S.prs.find((x) => x.id === d.id); p.status = 'open'; closeOverlay(); commit(); toast(`You approved <span class="pc-mono">${esc(p.id)}</span>. It is ready to merge.`); },
  prMerge: (d) => { const p = S.prs.find((x) => x.id === d.id); p.status = 'merged'; closeOverlay(); S.workflows.filter((w) => w.on && w.steps[0] && w.steps[0].type === 'pr.merged').forEach((w) => { const r = runWorkflow(w, { task: TK(p.task) }); if (r) toast(`Workflow <b>${esc(w.name)}</b>: ${esc(r.log[r.log.length - 1])}`); }); commit(); toast(`Merged <span class="pc-mono">${esc(p.id)}</span>.`); },

  newWf: () => modal('New workflow', `<form id="nw" data-form="newWf" class="pc-card__body"><label class="field"><span>Name</span><input class="pc-input" name="name" required placeholder="Ping reviewer on submit"></label><label class="field"><span>When</span><select class="pc-select pc-select--md" name="trigger">${S.catalogue.when.map((c) => opt(c.type, c.label)).join('')}</select></label><p class="hint">You add If conditions and Then actions next. A workflow reads top to bottom like a sentence.</p></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="nw">Create workflow</button>'),
  toggleWf: () => { const w = W(ui.wfSel); w.on = !w.on; commit(); toast(`${esc(w.name)} is ${w.on ? 'on' : 'paused'}.`); },
  delWf: () => { const w = W(ui.wfSel); modal('Delete workflow?', `<div class="pc-card__body"><p>“${esc(w.name)}” and its run history will be deleted.</p></div>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" data-act="doDelWf">Delete workflow</button>'); },
  doDelWf: () => { S.workflows = S.workflows.filter((w) => w.id !== ui.wfSel); ui.wfSel = null; closeOverlay(); save(); location.hash = 'workflows'; render(); },
  testWf: () => { const w = W(ui.wfSel); const sample = S.tasks.find((t) => t.labels.includes('agent-ready') && t.status === 'approved') || S.tasks[0]; const r = runWorkflow(w, { task: sample, test: true }); if (!r) return; ui.openRuns = { [w.id + 0]: true }; commit(); toast(r.ok ? `Test run ${r.skipped ? 'stopped at a condition' : 'succeeded'} with <span class="pc-mono">${esc(sample.id)}</span>.` : 'Test run failed. See the run log.'); },
  toggleRun: (d) => { const k = ui.wfSel + d.i; ui.openRuns[k] = !ui.openRuns[k]; render(); },
  rmStep: (d) => { const w = W(ui.wfSel); w.steps.splice(+d.i, 1); commit(); },
  addStep: () => { const sec = (kind, title) => `<div class="field"><span>${title}</span><div class="cat-grid">${S.catalogue[kind].map((c) => { const app = c.needs && I(c.needs); return `<button class="cat-item" data-act="pickStep" data-kind="${kind}" data-type="${c.type}">${esc(c.label)}<span>${app ? esc(app.name) + (app.status === 'connected' ? '' : ' · not connected') : 'PreCode'}</span></button>`; }).join('')}</div></div>`;
    modal('Add a step', `<div class="pc-card__body">${sec('if', 'If · condition')}${sec('then', 'Then · action')}</div>`, '', true); },
  pickStep: (d) => { const w = W(ui.wfSel), c = CAT(d.kind, d.type); const s = { id: uid(), kind: d.kind, type: d.type, value: c.def }; if (d.kind === 'if') { const lastIf = w.steps.map((x) => x.kind).lastIndexOf('if'); w.steps.splice(Math.max(1, lastIf + 1), 0, s); } else w.steps.push(s); closeOverlay(); commit(); },
  editStep: (d) => { const w = W(ui.wfSel), s = w.steps[+d.i], c = CAT(s.kind, s.type);
    modal('Edit step', `<form id="es" data-form="editStep" data-i="${d.i}" class="pc-card__body">${s.kind === 'when' ? `<label class="field"><span>When</span><select class="pc-select pc-select--md" name="type">${S.catalogue.when.map((x) => opt(x.type, x.label, x.type === s.type)).join('')}</select></label>` : `<div class="body-strong">${esc(c.label)}</div>`}
      ${c.field || s.kind === 'when' ? `<label class="field"><span>${esc(c.field || 'Value')}</span><input class="pc-input" name="value" value="${esc(s.value || '')}"></label>` : ''}</form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="es">Save step</button>'); },

  member: (d, el, e) => { if (e.target.closest('select')) return; const u = U(d.id); const ts = S.tasks.filter((t) => t.assignee === d.id || t.reviewer === d.id);
    drawer(u.name, `<dl class="kv" style="margin:0"><dt>Role</dt><dd>${esc(u.role)}</dd><dt>Capacity</dt><dd>${u.cap} open tasks</dd><dt>Teams</dt><dd>${S.teams.filter((t) => t.members.includes(d.id)).map((t) => `<span class="pc-chip">${esc(t.name)}</span>`).join('')}</dd></dl>
      <div class="pc-card"><ul class="pc-list">${ts.sort(byUrgency).map((t) => `<li class="pc-list__row" data-go="task-${esc(t.id)}"><span class="pc-list__status">${sb(t.status)}</span><div class="pc-list__main"><div class="pc-list__title">${esc(t.title)}</div><div class="pc-list__meta"><span class="pc-mono">${esc(t.id)}</span>· ${t.assignee === d.id ? 'assignee' : 'reviewer'}</div></div></li>`).join('') || '<li class="pc-list__row static pc-muted">No tasks.</li>'}</ul></div>
      <div class="pc-row-flex"><button class="pc-btn" data-act="viewas" data-u="${esc(d.id)}">View the app as ${esc(u.name)}</button></div>`, `<span class="pc-badge">${esc(u.role)}</span>`); },
  invite: () => modal('Invite to team', `<form id="inv" data-form="invite" class="pc-card__body"><label class="field"><span>Name</span><input class="pc-input" name="name" required placeholder="Priya T."></label><div class="field-row"><label class="field"><span>Role</span><select class="pc-select pc-select--md" name="role">${ROLES.map((r) => opt(r, r, r === 'Developer')).join('')}</select></label><label class="field"><span>Capacity (open tasks)</span><input class="pc-input" type="number" min="1" max="12" name="cap" value="5"></label></div><p class="hint">In this demo the invite is accepted straight away.</p></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="inv">Send invite</button>'),
  newProject: () => modal('New project', `<form id="np" data-form="newProject" class="pc-card__body"><div class="field-row"><label class="field"><span>Name</span><input class="pc-input" name="name" required placeholder="Delivery Tracker"></label><label class="field"><span>Client</span><input class="pc-input" name="client" placeholder="Flipkart"></label></div><label class="field"><span>Description</span><input class="pc-input" name="desc" placeholder="What this project covers"></label><div class="field-row"><label class="field"><span>Team</span><select class="pc-select pc-select--md" name="team">${S.teams.map((t) => opt(t.id, t.name, t.id === ui.team)).join('')}</select></label><label class="field"><span>Leads (up to two)</span><select class="pc-select" name="leads" multiple size="3">${S.users.filter((u) => canReviewRole(u.id)).map((u, i) => opt(u.id, u.name, i < 2)).join('')}</select></label></div><label class="field"><span>Repos</span><input class="pc-input" name="repos" placeholder="mobile-app, api" required></label></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="np">Create project</button>'),

  connect: (d) => { const x = I(d.id); x.status = 'connecting'; closeOverlay(); commit(); setTimeout(() => { x.status = 'connected'; if (x.id === 'slack') x.note = ''; commit(); toast(`${esc(x.name)} connected.`); }, 1100); },
  disconnect: (d) => { const x = I(d.id); x.status = 'off'; closeOverlay(); commit(); toast(`${esc(x.name)} disconnected.${x.id === 'precode' ? ' Agents lose access to approved solutions until you reconnect.' : ''}`); },
  configure: (d) => intDrawer(d.id),
  rotate: () => toast('Token rotated. Connected agents re-authenticate on their next call.'),
  copy: (d) => copyText(d.text),
  addMcp: () => modal('Add MCP server', `<form id="am" data-form="addMcp" class="pc-card__body"><label class="field"><span>Name</span><input class="pc-input" name="name" required placeholder="Datadog MCP"></label><div class="field-row"><label class="field"><span>Transport</span><select class="pc-select pc-select--md" name="transport"><option value="http">Streamable HTTP</option><option value="stdio">stdio (local command)</option></select></label><label class="field"><span>URL or command</span><input class="pc-input" name="endpoint" required placeholder="https://mcp.example.com/mcp"></label></div><p class="hint">Its tools become Then actions in Workflows.</p></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="am">Add server</button>'),

  ideOpen: (d) => { ui.ide.sel = d.id; ui.ide.tab = 'detail'; },
  ideSel: (d) => { ui.ide.sel = d.id; ui.ide.cm = { ...ui.ide.cm, ref: 'task', text: '' }; ui.ide.tab = 'detail'; ui.ide.pick = false; ideRefresh(); },
  ideTab: (d) => { ui.ide.tab = d.k; ideRefresh(); },
  ideDone: () => { ui.ide.done = !ui.ide.done; ideRefresh(); },
  ideRefresh: () => { ideRefresh(); toast('Refreshed from PreCode.', 1500); },
  genPrompt: () => { const t = TK(ui.ide.sel); ui.ide.busy = true; ideRefresh(); setTimeout(() => { const target = I('precode').status === 'connected' ? 'claude' : 'copy'; const files = t.files.slice(0, 3); ui.ide.prompt = { task: t.id, files, target, body: buildPrompt(t, files, target) }; ui.ide.busy = false; ui.ide.pick = false; ideRefresh(); }, 700); },
  regen: () => { const t = TK(ui.ide.sel), p = ui.ide.prompt; p.body = buildPrompt(t, p.files, p.target); ideRefresh(); },
  pickFile: () => { ui.ide.pick = !ui.ide.pick; ideRefresh(); },
  addFile: (d) => { const t = TK(ui.ide.sel), p = ui.ide.prompt; p.files.push(d.f); p.body = buildPrompt(t, p.files, p.target); ui.ide.pick = false; ideRefresh(); },
  rmFile: (d) => { const t = TK(ui.ide.sel), p = ui.ide.prompt; p.files.splice(+d.i, 1); p.body = buildPrompt(t, p.files, p.target); ideRefresh(); },
  copyPrompt: () => copyText(ui.ide.prompt.body),
  startTask: () => { const t = TK(ui.ide.sel); t.status = 'inprogress'; t.branch = branchFor(t); t.activity.push({ at: Date.now(), text: `${U(S.me).name} started the task from the IDE on ${t.branch}` }); save(); ideRefresh(); toast(`Created branch <span class="pc-mono">${esc(t.branch)}</span>. ${esc(t.id)} is In progress on the web.`); },
  markDone: () => { const t = TK(ui.ide.sel); t.status = 'done'; t.activity.push({ at: Date.now(), text: `${U(S.me).name} marked the task done from the IDE` }); save(); ideRefresh(); toast(`${esc(t.id)} marked done.`); },
  closeTerm: () => { ui.ide.panel = false; ideRefresh(); },
  send: () => { const p = ui.ide.prompt; if (p.target === 'copy') return copyText(p.body); sendToAgent(); },
  agentDone: () => agentDone()
};

function copyText(text) {
  try { navigator.clipboard.writeText(text).then(() => toast('Copied to the clipboard.'), () => toast('The browser blocked the clipboard. Select the text and copy it instead.')); }
  catch (e) { toast('The browser blocked the clipboard. Select the text and copy it instead.'); }
}

const fast = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function stream(lines, done) {
  let i = 0;
  const step = () => {
    if (i >= lines.length) { ui.ide.running = false; if (done) done(); ideRefresh(); return; }
    const l = lines[i++]; if (typeof l === 'function') l(); else ui.ide.term.push(l);
    ideRefresh(); setTimeout(step, fast ? 60 : 420 + Math.random() * 300);
  };
  step();
}
function sendToAgent() {
  const p = ui.ide.prompt, t = TK(p.task), agent = p.target === 'cursor' ? 'Cursor' : 'Claude Code';
  const blocks = t.solution.blocks, refs = blocks.map((b, i) => [b, `precode://${t.id}/${b.t === 'diagram' ? 'diagram' : b.t === 'media' ? 'media' : 'block'}/${i + 1}`]);
  ui.ide.panel = true; ui.ide.running = true; ui.ide.finished = false;
  ui.ide.term = [['mu', `$ precode send ${t.id} --to ${agent === 'Cursor' ? 'cursor' : 'claude-code'}`]];
  const lines = [
    ['br', `PreCode  sent a short instruction + ${refs.length} resource references (${Math.round(p.body.length / 4)} tokens) to ${agent} over MCP`],
    ['', `${agent.toLowerCase().replace(' ', '-')}  connected to MCP server "precode" (mcp.precode.dev)`],
    ['', `  › precode.get_solution(task: "${t.id}")  →  ${blocks.length} sections, approved by ${U(t.approvedBy || t.reviewer).name}`],
    ...refs.filter(([b]) => b.t !== 'text').map(([b, r]) => { const d = b.t === 'diagram' ? parseDiagram(b.v) : null; return ['', `  › read ${r}  →  ${d ? `${d.nodes.length} nodes, ${d.edges.length} edges + PNG` : b.t === 'code' ? 'code (' + b.lang + ')' : (b.items || []).length + ' files'}`]; }),
    ...p.files.map((f) => ['mu', `  › read ${f}`]),
    ['', `  › precode.update_task_status(task: "${t.id}", status: "in_progress")`],
    () => { if (t.status === 'approved') { t.status = 'inprogress'; t.branch = branchFor(t); t.activity.push({ at: Date.now(), text: `${agent} started the task for ${U(S.me).name} on ${t.branch}` }); const c = S.clients.find((x) => x.user === S.me); if (c) { c.at = Date.now(); c.calls += 3 + refs.length; } save(); } ui.ide.term.push(['ok', `PreCode  ${t.id} moved to In progress on the web · branch ${branchFor(t)}`]); },
    ['', `${agent.toLowerCase().replace(' ', '-')}  Plan: ${blocks.filter((b) => b.t === 'text').length} requirements → edit ${p.files.length ? p.files.map((f) => f.split('/').pop()).join(', ') : 'the files it finds'}, then run the tests.`],
    ['mu', '  Working… (use “Simulate agent finishing” to complete the demo)']
  ];
  ideRefresh();
  stream(lines, () => { ui.ide.finished = true; toast(`${esc(t.id)} sent to ${agent}. The task is In progress on the <a href="#dashboard">dashboard</a>.`); });
}
function agentDone() {
  const p = ui.ide.prompt, t = TK(p.task), agent = p.target === 'cursor' ? 'Cursor' : 'Claude Code';
  ui.ide.finished = false; ui.ide.running = true;
  const n = (Math.max(...S.prs.filter((x) => x.repo === t.repos[0]).map((x) => +x.id.split('#')[1]), 40) + 1);
  stream([
    ['', `  › edited ${Math.max(2, p.files.length)} files, added tests`],
    ['ok', '  › tests: 14 passed'],
    ['', `  › git push origin ${branchFor(t)}`],
    ['', `  › precode.update_task_status(task: "${t.id}", status: "done")`],
    () => { const extra = WORKSPACE.find((f) => !t.files.includes(f) && !p.files.includes(f) && f !== 'README.md'); if (extra) { driftOf(t).push({ id: uid(), kind: 'drift', ref: 'task', by: S.me, agent, at: Date.now(), status: 'open', text: `Also changed \`${extra}\`, which the plan does not list, to keep the tests passing.` }); ui.ide.term.push(['mu', `  › logged drift: touched ${extra}, not in the plan`]); } t.status = 'done'; t.activity.push({ at: Date.now(), text: `${agent} marked the task done and opened ${t.repos[0]}#${n}` }); S.prs.unshift({ id: `${t.repos[0]}#${n}`, title: `feat: ${t.title.toLowerCase()}`, repo: t.repos[0], author: S.me, reviewer: t.reviewer, status: 'review', diff: '+' + (80 + Math.floor(Math.random() * 200)) + ' −' + Math.floor(Math.random() * 40), task: t.id, at: Date.now(), checks: 'passing' }); save(); ui.ide.term.push(['ok', `PreCode  ${t.id} is Done · PR ${t.repos[0]}#${n} opened for review by ${U(t.reviewer).name}`]); }
  ], () => toast(`${esc(t.id)} is done. PR <span class="pc-mono">${esc(t.repos[0])}#${n}</span> is waiting for review.`));
}

/* ---------- forms ---------- */
const F = {
  newTask: (fd) => {
    const id = `PRE-${++S.seq}`;
    const due = fd.get('due') ? new Date(fd.get('due') + 'T12:00:00').getTime() : Date.now() + 5 * 864e5;
    const t = { id, title: fd.get('title').trim(), desc: fd.get('desc').trim() || 'No description yet.', project: fd.get('project'), creator: S.me, assignee: fd.get('assignee'), reviewer: fd.get('reviewer'), status: 'open', due, created: Date.now(),
      labels: fd.get('labels').split(',').map((s) => s.trim()).filter(Boolean), repos: fd.getAll('repos').filter((r) => P(fd.get('project')).repos.includes(r)), files: [], comments: [], solution: { blocks: [], savedAt: null }, branch: null,
      activity: [{ at: Date.now(), text: `${U(S.me).name} created the task and assigned ${U(fd.get('assignee')).name}` }] };
    if (!t.repos.length) t.repos = P(t.project).repos.slice(0, 1);
    S.tasks.unshift(t); fire('task.created', t); closeOverlay(); save(); location.hash = 'task-' + id;
    toast(`Created <span class="pc-mono">${esc(id)}</span> and assigned ${esc(U(t.assignee).name)}.`);
  },
  reqChanges: (fd) => { const t = curTask(); t.status = 'changes'; t.comments.push({ by: S.me, at: Date.now(), text: fd.get('text').trim() }); t.activity.push({ at: Date.now(), text: `${U(S.me).name} requested changes` }); fire('changes.requested', t); closeOverlay(); commit(); toast(`Changes requested. ${esc(U(t.assignee).name)} can edit the solution again.`); },
  comment: (fd) => { const t = curTask(); t.comments.push({ by: S.me, at: Date.now(), text: fd.get('text').trim() }); commit(); },
  newWf: (fd) => { const c = CAT('when', fd.get('trigger')); const w = { id: slug(fd.get('name')) + '-' + uid().slice(0, 3), name: fd.get('name').trim(), on: false, steps: [{ id: uid(), kind: 'when', type: c.type, value: c.def }], runs: [] }; S.workflows.unshift(w); ui.wfSel = w.id; closeOverlay(); save(); location.hash = 'workflow-' + w.id; toast('Workflow created, paused. Add steps, test it, then turn it on.'); },
  editStep: (fd, form) => { const w = W(ui.wfSel), s = w.steps[+form.dataset.i]; const nt = fd.get('type'); if (nt && nt !== s.type) { s.type = nt; s.value = CAT('when', nt).def; } else if (fd.has('value')) s.value = fd.get('value'); closeOverlay(); commit(); },
  invite: (fd) => { const name = fd.get('name').trim(); const id = slug(name).replace(/-/g, '').slice(0, 6) + uid().slice(0, 2); const ini = name.split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase(); S.users.push({ id, name, initials: ini, role: fd.get('role'), cap: +fd.get('cap') || 5 }); const team = S.teams.find((t) => t.id === ui.team) || S.teams[0]; team.members.push(id); closeOverlay(); commit(); toast(`${esc(name)} joined ${esc(team.name)}.`); },
  newProject: (fd) => { const name = fd.get('name').trim(); S.projects.push({ id: slug(name) + uid().slice(0, 2), name, team: fd.get('team'), lead: fd.getAll('leads')[0], leads: fd.getAll('leads').slice(0, 2), client: fd.get('client').trim(), repos: fd.get('repos').split(',').map((s) => s.trim()).filter(Boolean), desc: fd.get('desc').trim() || 'New project.' }); ui.team = fd.get('team'); closeOverlay(); commit(); toast(`Project ${esc(name)} created.`); },
  addMcp: (fd) => { const name = fd.get('name').trim(); const x = { id: 'mcp-' + uid(), kind: 'mcp', name, initials: name.slice(0, 2).toUpperCase(), status: 'connecting', endpoint: fd.get('endpoint').trim(), tools: 0, desc: 'Custom MCP server.' }; S.integrations.push(x); closeOverlay(); commit();
    setTimeout(() => { x.tools = 2 + Math.floor(Math.random() * 6); x.toolNames = Array.from({ length: x.tools }, (_, i) => ['search', 'get_item', 'list_items', 'create_item', 'update_item', 'get_metrics', 'query'][i]); x.status = 'connected'; commit(); toast(`${esc(name)} connected. Found ${x.tools} tools.`); }, 1200); }
};

/* ---------- bindings (typing without re-render) ---------- */
const B = {
  viewas: (el) => A.viewas({ u: el.value }),
  tq: (el) => { ui.tf.q = el.value; const pos = el.selectionStart; render(); const n = $('[data-bind="tq"]'); n.focus(); n.setSelectionRange(pos, pos); },
  tproject: (el) => { ui.tf.project = el.value; render(); },
  twho: (el) => { ui.tf.who = el.value; render(); },
  team: (el) => { ui.team = el.value; render(); },
  role: (el) => { U(el.dataset.id).role = el.value; save(); toast(`${esc(U(el.dataset.id).name)} is now ${esc(el.value)}.`); },
  block: (el) => {
    const t = curTask(); if (!t) return; const b = t.solution.blocks[+el.dataset.i]; b[el.dataset.k] = el.value;
    const wasOpen = t.status === 'open'; touch(t); save();
    const a = $('#autosave'); if (a) a.textContent = 'Autosaved ' + clock(t.solution.savedAt);
    if (b.t === 'diagram') { const f = $('#dg-' + el.dataset.i); if (f) f.innerHTML = diagram(b.v, b.caption); }
    if (wasOpen) $('#nav').innerHTML = nav(location.hash.slice(1));
  },
  wfname: (el) => { W(ui.wfSel).name = el.value; save(); },
  slackch: (el) => { S.slack.channels[el.dataset.id] = el.value; save(); },
  slackopt: (el) => { S.slack[el.dataset.k] = el.checked; save(); },
  idefilter: (el) => { ui.ide.filter = el.value; const pos = el.selectionStart; $('#ide-side').innerHTML = ideSide(); const n = $('[data-bind="idefilter"]'); n.focus(); n.setSelectionRange(pos, pos); },
  promptbody: (el) => { ui.ide.prompt.body = el.textContent; },
  target: (el) => { const t = TK(ui.ide.sel), p = ui.ide.prompt; p.target = el.value; p.body = buildPrompt(t, p.files, p.target); ideRefresh(); }
};
const INPUT_ONLY = new Set(['tq', 'block', 'wfname', 'slackch', 'idefilter', 'promptbody']);

/* ---------- solution pad, review notes, GitHub-style sidebar, projects: actions ---------- */
const _newTask = A.newTask, _invite = A.invite;
const focusSec = (sid) => { const el = document.querySelector(`#sec-${sid} .sec__body textarea, #sec-${sid} .sec__body input:not([type=checkbox]), #sec-${sid} .sec__title`); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } };
Object.assign(A, {
  doReset: () => { try { localStorage.removeItem(KEY); } catch (e) {} const th = S.theme; S = migrate(null); S.theme = th; ui.ide = { ...ui.ide, sel: null, prompt: null, term: [], panel: false, running: false, finished: false }; closeOverlay(); commit(); toast('Demo reset to the sample data.'); },
  newTask: (d) => { const prev = ui.tf.project; if (d && d.project) ui.tf.project = d.project; _newTask(); ui.tf.project = prev; },
  projTasks: (d) => { location.hash = 'project-' + d.id; },
  pstat: (d) => { ui.pq.status = d.k; render(); },
  pview: (d) => { ui.pview = d.k; render(); },
  invite: (d) => { if (d && d.team) ui.team = d.team; _invite(); },
  newTeam: () => modal('New team', `<form id="nt" data-form="newTeam" class="pc-card__body"><label class="field"><span>Name</span><input class="pc-input" name="name" required placeholder="Design systems team"></label><div class="field"><span>Members</span><div class="checks">${S.users.map((u) => `<label><input type="checkbox" name="members" value="${esc(u.id)}">${esc(u.name)}</label>`).join('')}</div></div></form>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="nt">Create team</button>'),

  secAdd: (d) => { const i = +d.i; ui.menu = ui.menu && ui.menu.i === i && ui.menu.mode === 'insert' ? null : { i, mode: 'insert' }; ui.secMenu = null; render(); },
  secMenu: (d) => { const i = +d.i; ui.secMenu = ui.secMenu === i ? null : i; ui.menu = null; render(); },
  convertSec: (d) => { ui.menu = { i: +d.i, mode: 'convert' }; ui.secMenu = null; render(); },
  secType: (d) => {
    const t = curTask(), m = ui.menu; if (!t || !m) return;
    const bl = t.solution.blocks, nb = newSection(d.k);
    if (m.mode === 'convert') {
      const old = bl[m.i]; nb.id = old.id; nb.notes = old.notes;
      if (old.title && old.title !== DEF_TITLE[old.t]) nb.title = old.title;
      const txt = secText(old).replace(/^\/$/, '');
      if (['text', 'callout', 'code'].includes(d.k)) nb.v = txt;
      if (d.k === 'checklist' && txt.trim()) nb.todos = txt.split('\n').filter((x) => x.trim()).map((x) => ({ id: uid(), text: x.trim(), done: false }));
      bl[m.i] = nb; log(t, `turned “${nb.title}” into a ${SEC[d.k][0].toLowerCase()} section`, 'section');
    } else { bl.splice(m.i === -1 ? bl.length : m.i + 1, 0, nb); log(t, `added the section “${nb.title}”`, 'section'); }
    ui.menu = null; touch(t); commit(); focusSec(nb.id);
  },
  mvBlock: (d) => { const t = curTask(), b = t.solution.blocks, i = +d.i, j = i + +d.d; ui.secMenu = null; if (j < 0 || j >= b.length) return render(); [b[i], b[j]] = [b[j], b[i]]; log(t, `moved “${b[j].title}” ${+d.d < 0 ? 'up' : 'down'}`, 'section'); touch(t); commit(); },
  dupBlock: (d) => { const t = curTask(), b = t.solution.blocks, src = b[+d.i], c = JSON.parse(JSON.stringify(src)); c.id = uid(); c.notes = []; c.title = src.title + ' (copy)'; if (c.todos) c.todos.forEach((x) => { x.id = uid(); }); b.splice(+d.i + 1, 0, c); ui.secMenu = null; log(t, `duplicated “${src.title}”`, 'section'); touch(t); commit(); focusSec(c.id); },
  rmBlock: (d) => { const t = curTask(), b = t.solution.blocks, s = b[+d.i]; b.splice(+d.i, 1); ui.secMenu = null; log(t, `removed the section “${s.title}”`, 'section'); touch(t); commit(); toast(`Removed “${esc(s.title)}”.`); },
  addTodo: (d) => { const t = curTask(), b = t.solution.blocks[+d.i]; b.todos.splice(+d.j + 1, 0, { id: uid(), text: '', done: false }); touch(t); commit(); const el = document.querySelector(`[data-bind="todo"][data-i="${d.i}"][data-j="${+d.j + 1}"]`); if (el) el.focus(); },
  rmTodo: (d) => { const t = curTask(), b = t.solution.blocks[+d.i]; b.todos.splice(+d.j, 1); touch(t); commit(); const el = document.querySelector(`[data-bind="todo"][data-i="${d.i}"][data-j="${Math.max(0, +d.j - 1)}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } },

  jumpMark: (d) => { const m = document.querySelector(`mark.hl[data-n="${d.n}"]`); if (m) { m.scrollIntoView({ block: 'center', behavior: 'smooth' }); flash(m); } },
  jumpNote: (d) => { const n = document.getElementById('note-' + d.n); if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); flash(n); } },
  noteForm: (d) => { ui.noteForm = { id: d.id, kind: d.k }; render(); const f = document.querySelector('.note--form textarea'); if (f) { f.focus(); f.scrollIntoView({ block: 'center' }); } },
  cancelNote: () => { ui.noteForm = null; render(); },
  showNote: (d) => { ui.showNote[d.n] = !ui.showNote[d.n]; render(); },
  resolveNote: (d) => { const t = curTask(), b = findSec(t, d.s), n = b.notes.find((x) => x.id === d.n); n.resolved = true; n.resolvedBy = S.me; log(t, `resolved a ${n.kind} on “${b.title}”`, 'resolve'); commit(); },
  applyNote: (d) => {
    const t = curTask(), b = findSec(t, d.s), n = b.notes.find((x) => x.id === d.n);
    n.before = secText(b);
    if (b.t === 'checklist') b.todos = n.proposed.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => ({ id: uid(), text: x, done: (b.todos.find((o) => o.text === x) || {}).done || false }));
    else b.v = n.proposed;
    n.resolved = true; n.applied = true; n.resolvedBy = S.me;
    log(t, `applied a suggestion from ${U(n.by).name} on “${b.title}”`, 'apply'); touch(t); commit(); toast(`Suggestion applied to “${esc(b.title)}”.`);
  },
  padFull: () => { ui.padFull = !ui.padFull; render(); const p = $('.pad--full'); if (p) p.scrollTop = 0; else { const q = $('.pad'); if (q) q.scrollIntoView({ block: 'start' }); } },

  tl: (d) => { ui.tl = d.k; render(); },
  cmTab: (d) => { ui.cmTab = d.k; render(); if (d.k === 'write') { const x = $('[data-bind="cmdraft"]'); if (x) x.focus(); } },
  pop: (d) => { ui.pop = ui.pop === d.k ? null : d.k; render(); const f = $('.gh-pop input, .gh-pop button'); if (f) f.focus(); },
  setField: (d) => {
    const t = curTask(); ui.pop = null; if (t[d.k] === d.v) return render();
    const old = t[d.k]; t[d.k] = d.v;
    log(t, d.k === 'assignee' ? `assigned ${U(d.v).name} and unassigned ${U(old).name}` : d.k === 'reviewer' ? `requested a review from ${U(d.v).name}` : `moved the task from ${P(old).name} to ${P(d.v).name}`, d.k === 'project' ? 'field' : 'assign');
    commit();
  },
  toggleLabel: (d) => { const t = curTask(), has = t.labels.includes(d.v); t.labels = has ? t.labels.filter((l) => l !== d.v) : [...t.labels, d.v]; log(t, `${has ? 'removed' : 'added'} the label ${d.v}`, 'label'); commit(); },
  editDesc: () => { ui.editDesc = !ui.editDesc; render(); if (ui.editDesc) { const x = $('[data-form="editDesc"] textarea'); if (x) x.focus(); } },
  reqChanges: () => {
    const t = curTask(), open = openNotes(t);
    modal('Request changes', `<form id="rc" data-form="reqChanges" class="pc-card__body"><label class="field"><span>Summary for ${esc(U(t.assignee).name)}</span><textarea class="pc-textarea" name="text" required placeholder="Be specific: which section, and what a good answer looks like.">${open ? `See the ${plural(open, 'open review note')} on the solution.` : ''}</textarea></label>${open ? `<p class="hint">The ${plural(open, 'open note')} stay attached to their sections. ${esc(U(t.assignee).name)} can apply suggestions directly.</p>` : '<p class="hint">Tip: use Question and Suggest on a section to point at exactly what should change.</p>'}</form>`,
      '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="rc">Request changes</button>');
  }
});
Object.assign(F, {
  comment: (fd) => { const t = curTask(), text = String((ui.cmTab === 'write' ? fd.get('text') : ui.cmDraft) || '').trim(); if (!text) { toast('Write something first.'); return; } t.comments.push({ by: S.me, at: Date.now(), text }); ui.cmDraft = ''; ui.cmTab = 'write'; commit(); },
  addNote: (fd, form) => {
    const t = curTask(), b = findSec(t, form.dataset.s), kind = form.dataset.kind;
    const n = { id: uid(), kind, by: S.me, at: Date.now(), text: fd.get('text').trim(), resolved: false, replies: [] };
    if (kind === 'comment' && ui.noteForm && ui.noteForm.quote) n.quote = ui.noteForm.quote;
    if (kind === 'suggestion' && fd.has('proposed')) { const p = fd.get('proposed').trim(); if (p && p !== secText(b).trim()) n.proposed = p; }
    b.notes.push(n);
    log(t, kind === 'question' ? `asked a question on “${b.title}”` : kind === 'comment' ? `commented on “${b.title}”` : `suggested a change on “${b.title}”`, kind === 'suggestion' ? 'suggest' : 'question');
    ui.noteForm = null; commit();
    toast(`${kind === 'question' ? 'Question' : kind === 'comment' ? 'Comment' : 'Suggestion'} added to “${esc(b.title)}”. ${esc(U(t.assignee).name)} can reply${n.proposed ? ' or apply it' : ''}.`);
  },
  noteReply: (fd, form) => { const t = curTask(), b = findSec(t, form.dataset.s), n = b.notes.find((x) => x.id === form.dataset.n); n.replies.push({ by: S.me, at: Date.now(), text: fd.get('text').trim() }); commit(); },
  addLabel: (fd) => { const t = curTask(), l = fd.get('label').trim().toLowerCase().replace(/\s+/g, '-'); if (l && !t.labels.includes(l)) { t.labels.push(l); log(t, `added the label ${l}`, 'label'); } ui.pop = null; commit(); },
  setDue: (fd) => { const t = curTask(); t.due = new Date(fd.get('due') + 'T12:00:00').getTime(); log(t, `set the due date to ${new Date(t.due).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`, 'field'); ui.pop = null; commit(); },
  editDesc: (fd) => { const t = curTask(); t.desc = fd.get('desc').trim(); log(t, 'edited the description', 'desc'); ui.editDesc = false; commit(); },
  newTeam: (fd) => { const name = fd.get('name').trim(); S.teams.push({ id: slug(name) + uid().slice(0, 3), name, members: fd.getAll('members') }); closeOverlay(); save(); if (location.hash === '#projects/team') render(); else location.hash = 'projects/team'; toast(`${esc(name)} created.`); },
  newProject: (fd) => { const name = fd.get('name').trim(); const p = { id: slug(name) + uid().slice(0, 2), name, team: fd.get('team'), lead: fd.getAll('leads')[0], leads: fd.getAll('leads').slice(0, 2), client: fd.get('client').trim(), status: 'on', milestone: null, repos: fd.get('repos').split(',').map((s) => s.trim()).filter(Boolean), desc: fd.get('desc').trim() || 'New project.' }; S.projects.push(p); closeOverlay(); save(); location.hash = 'project-' + p.id; toast(`Project ${esc(name)} created.`); }
});
Object.assign(B, {
  block: (el) => {
    const t = curTask(); if (!t) return; const b = t.solution.blocks[+el.dataset.i]; if (!b) return;
    if (el.dataset.k === 'v' && b.t === 'text' && el.value === '/') { b.v = ''; ui.menu = { i: +el.dataset.i, mode: 'convert' }; ui.secMenu = null; render(); const f = $('.pad-menu button'); if (f) f.focus(); return; }
    b[el.dataset.k] = el.value;
    const wasOpen = t.status === 'open'; touch(t); save();
    const a = $('#autosave'); if (a) a.textContent = 'just now · ' + clock(t.solution.savedAt);
    if (b.t === 'diagram') { const f = $('#dg-' + el.dataset.i); if (f) f.innerHTML = diagram(b.v, b.caption); }
    if (el.classList.contains('auto')) autosize(el);
    if (wasOpen) $('#nav').innerHTML = nav(location.hash.slice(1));
  },
  todo: (el) => { const t = curTask(), b = t.solution.blocks[+el.dataset.i]; b.todos[+el.dataset.j].text = el.value; touch(t); save(); },
  tododone: (el) => { const t = curTask(), b = t.solution.blocks[+el.dataset.i]; b.todos[+el.dataset.j].done = el.checked; el.closest('li').classList.toggle('is-done', el.checked); touch(t); save(); },
  cmdraft: (el) => { ui.cmDraft = el.value; },
  pq: (el) => { ui.pq.q = el.value; const pos = el.selectionStart; render(); const n = $('[data-bind="pq"]'); n.focus(); n.setSelectionRange(pos, pos); },
  pteam: (el) => { ui.pq.team = el.value; render(); },
  ptq: (el) => { ui.ptf.q = el.value; const pos = el.selectionStart; render(); const n = $('[data-bind="ptq"]'); n.focus(); n.setSelectionRange(pos, pos); },
  ptwho: (el) => { ui.ptf.who = el.value; render(); },
  pstatus: (el) => { const p = S.projects.find((x) => x.id === el.dataset.id); p.status = el.value; commit(); toast(`${esc(p.name)} is now ${esc(PST[p.status][0].toLowerCase())}.`); }
});
['todo', 'cmdraft', 'pq', 'ptq'].forEach((k) => INPUT_ONLY.add(k));
/* =====================================================================
   Project context (skill files, documents), change specs, assistant chat
   ===================================================================== */
const tok = (s) => Math.round(String(s || '').length / 4);
const kfmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
const fileSlug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const sentence = (s) => (String(s || '').trim().match(/^[^.!?\n]+[.!?]?/) || [''])[0];
const ctxOf = (p) => (p.ctx = p.ctx || { context: '', files: [] });
const projCur = () => { const m = location.hash.match(/^#project-([^/]+)/); return m ? S.projects.find((p) => p.id === m[1]) : null; };
const CXK = { context: ['Project context', 'book'], skill: ['Skill file', 'sparkle'], doc: ['Document', 'files'] };
const cxItems = (p) => [{ id: 'context', kind: 'context', name: 'project-context.md', body: ctxOf(p).context, on: true }, ...ctxOf(p).files];
function cxCur(p) { if (ui.cx.pid !== p.id) ui.cx = { pid: p.id, sel: 'context' }; const it = cxItems(p); return it.find((x) => x.id === ui.cx.sel) || it[0]; }

function projTabs(p, sub) {
  const c = ctxOf(p), n = c.files.length + (c.context.trim() ? 1 : 0), cf = cfgOf(p);
  const on = [cf.sync.tracker, cf.docs.on, cf.review.on].filter(Boolean).length;
  const tab = (h, k, label, count) => `<a class="pc-tab" role="tab" href="#project-${esc(p.id)}${h}" aria-selected="${(sub || '') === k}">${label}${count != null ? `<span class="pc-count">${count}</span>` : ''}</a>`;
  return `<div class="pc-tabs" role="tablist">${tab('', '', 'Tasks', projTasks(p.id).length)}${tab('/context', 'context', 'Context &amp; skills', n)}${tab('/settings', 'settings', 'Sync &amp; automation', on || null)}${tab('/view', 'view', 'Issue view', null)}</div>`;
}
const SKILL_TPL = (name) => `---\nname: ${fileSlug(name.replace(/\.md$/, ''))}\ndescription: Use when ... (say in one sentence when an agent or teammate should reach for this skill)\n---\n# Title\n\n## When to use\n\n## Steps\n1. \n2. \n\n## Watch out for\n- \n`;
const DOC_TPL = (name) => `# ${name.replace(/\.md$/, '').replace(/-/g, ' ')}\n\n`;

function cxRow(it, cur) {
  return `<button class="cx__row" data-act="cxSel" data-id="${esc(it.id)}" aria-current="${cur.id === it.id}">${ic(CXK[it.kind][1])}<span class="cx__name">${esc(it.name)}</span>${it.on === false ? '<span class="cx__off">off</span>' : `<span class="cx__tok">${kfmt(tok(it.body))}</span>`}</button>`;
}
function vContext(p) {
  const cur = cxCur(p), files = ctxOf(p).files, skills = files.filter((f) => f.kind === 'skill'), docs = files.filter((f) => f.kind === 'doc');
  const total = cxItems(p).filter((x) => x.on !== false).reduce((a, x) => a + tok(x.body), 0);
  const isCtx = cur.kind === 'context';
  const hint = isCtx ? 'The brief every answer starts from: what this project is, its ground rules, what to avoid. Write it like a README for a new teammate.'
    : cur.kind === 'skill' ? 'A skill tells the assistant and coding agents how to do one kind of work. Start with a name and a one-line description of when to use it.'
    : 'Reference material: architecture notes, decisions, glossaries. The assistant searches it when you ask questions.';
  const group = (label, k, rows) => `<div class="cx__group"><span>${label}</span>${k ? `<button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="cxNew" data-k="${k}" aria-label="New ${k === 'skill' ? 'skill file' : 'document'}">${ic('plus')}</button>` : ''}</div>${rows || '<div class="cx__none">None yet</div>'}`;
  return `<div class="cx">
    <aside class="pc-card cx__list" aria-label="Project context files">
      ${group('Context', null, cxRow(cxItems(p)[0], cur))}
      ${group('Skill files', 'skill', skills.map((f) => cxRow(f, cur)).join(''))}
      ${group('Documents', 'doc', docs.map((f) => cxRow(f, cur)).join(''))}
      <div class="cx__foot"><label class="pc-btn pc-btn--sm">${ic('upload')}Upload<input type="file" hidden multiple accept=".md,.markdown,.txt,text/plain,text/markdown" data-cxup></label><span class="small pc-muted" title="Rough estimate, 4 characters per token">~${kfmt(total)} tokens in context</span></div>
    </aside>
    <section class="pc-card cx__edit" aria-label="${esc(cur.name)}">
      <div class="pc-card__head" style="flex-wrap:wrap">
        ${isCtx ? `<h2 class="pc-card__title">project-context.md</h2>${badge('Always included')}` : `<input class="name-in" value="${esc(cur.name)}" data-bind="cxname" aria-label="File name">${badge(CXK[cur.kind][0])}`}
        <span class="pc-spacer"></span>
        ${isCtx ? '' : `<label class="switch" style="padding:0"><input type="checkbox" data-bind="cxon"${cur.on !== false ? ' checked' : ''}>In AI context</label>`}
        <button class="pc-btn pc-btn--sm" data-act="cxDraft">${ic('spark')}Draft with AI</button>
        ${isCtx ? '' : `<button class="pc-btn pc-btn--ghost pc-btn--danger pc-btn--sm" data-act="cxDel">${ic('trash')}Delete</button>`}
      </div>
      <div class="pc-card__body">
        <textarea class="pc-textarea cx__ta" data-bind="cxbody" spellcheck="false" aria-label="${esc(cur.name)}" placeholder="${isCtx ? 'Describe the project, its ground rules and what to avoid.' : 'Write here, or upload a file.'}">${esc(cur.body)}</textarea>
        <div class="pc-row-flex"><span class="hint" style="flex:1">${hint}</span><span class="small pc-muted nw" id="cx-meta">~${kfmt(tok(cur.body))} tokens${cur.at ? ' · edited ' + ago(cur.at) : ''}</span></div>
      </div>
    </section></div>`;
}
const draftFor = (p, kind) => {
  const ts = projTasks(p.id), team = S.teams.find((x) => x.id === p.team);
  const warns = ts.flatMap((t) => t.solution.blocks.filter((b) => b.t === 'callout' && b.v.trim()).map((b) => `- ${sentence(b.v)} (${t.id})`));
  const approach = ts.filter((t) => ['approved', 'inprogress', 'done'].includes(t.status)).flatMap((t) => t.solution.blocks.filter((b) => b.t === 'text' && b.v.trim()).slice(0, 1).map((b) => `- ${t.title}: ${clip(sentence(b.v), 110)} (${t.id})`));
  const flows = ts.flatMap((t) => t.solution.blocks.filter((b) => b.t === 'diagram').map((b) => `- ${b.caption || b.title} (${t.id}): ${parseDiagram(b.v).edges.slice(0, 4).map(([a, c]) => `${a} -> ${c}`).join('; ')}`));
  if (kind === 'context') return `# ${p.name}${p.client ? ' for ' + p.client : ''}\n${p.desc}\n\n## Where it lives\n${p.repos.map((r) => `- ${r}`).join('\n')}\n\n## People\n- Leads: ${leadsOf(p).map((u) => U(u).name).join(', ')}\n${team ? `- Team: ${team.name} (${team.members.map((m) => first(m)).join(', ')})\n` : ''}\n${p.milestone ? `## Current milestone\n${p.milestone.name}, ${dueStr(p.milestone.due)}\n\n` : ''}## Ground rules\n${warns.slice(0, 4).join('\n') || '- (add the rules a new teammate must know)'}\n`;
  if (kind === 'skill') return `---\nname: ${fileSlug(p.name)}-conventions\ndescription: Use when writing or reviewing code in ${p.name} (${p.repos.join(', ')}).\n---\n# ${p.name} conventions\n\n## Decisions already made\n${approach.slice(0, 5).join('\n') || '- (none approved yet)'}\n\n## Watch out for\n${warns.slice(0, 5).join('\n') || '- (add constraints here)'}\n\n## Steps\n1. Read the approved solution for the task.\n2. Keep changes inside the repos above unless the solution says otherwise.\n3. Add or update tests.\n`;
  return `# ${p.name}: notes\n\n## Flows\n${flows.slice(0, 6).join('\n') || '- (no diagrams yet)'}\n\n## Decisions\n${approach.slice(0, 6).join('\n') || '- (none approved yet)'}\n\n## Open questions\n- \n`;
};

/* ---------- Change spec: a high-level UI plan written from an approved solution ---------- */
const canSpec = (t) => ['approved', 'inprogress', 'done'].includes(t.status);
const SPEC_STEPS = ['Reading the approved solution', 'Reading project context and skill files', 'Sketching the screens', 'Listing what changes'];
const UIK = [['toolbar', /search|filter|find|sort/i], ['steps', /step|flow|tour|wizard|onboard|sign.?in|qr|walk/i], ['table', /table|list|history|events|log|audit|rows|results|invoice|queue|solutions/i], ['chart', /chart|usage|metric|count|analytics|graph|trend|report|meter|tier/i], ['form', /setting|config|channel|schedule|toggle|option|limit|timezone|token|key|calculator|input|field/i], ['thread', /comment|note|review|question|suggest|approve|request changes/i], ['notice', /notif|slack|push|email|alert|message|digest|toast|post/i], ['status', /cache|offline|sync|reconnect|conflict|retry|backoff|park/i], ['action', /button|click|trigger|send|export|resend|start|run/i]];
const uiKind = (s, d = 'card') => (UIK.find(([, re]) => re.test(s)) || [d])[0];
const RANK = { toolbar: 0, banner: 1 };
function genSpec(t) {
  const p = P(t.project), bl = t.solution.blocks, regions = [], seen = new Set();
  const add = (kind, label, note, tone, extra) => { const k = kind + '|' + String(label).toLowerCase(); if (!String(label).trim() || seen.has(k) || regions.length >= 7) return; seen.add(k); regions.push({ kind, label: clip(label, 44), note: clip(note || label, 150), tone, ...extra }); };
  const main = uiKind(`${t.title} ${t.desc}`);
  bl.forEach((b) => {
    if (b.t === 'text' && b.v.trim()) add(uiKind(`${b.title} ${b.v}`), b.title, sentence(b.v));
    if (b.t === 'checklist') (b.todos || []).filter((x) => x.text.trim()).forEach((x) => add(uiKind(x.text), x.text, x.text));
    if (b.t === 'callout' && b.v.trim()) add('banner', b.title, sentence(b.v), b.tone);
    if (b.t === 'media' && (b.items || [])[0]) add('image', b.items[0].name, 'Reference attached to the solution');
  });
  if (regions.length < 3) add(main, 'Main content', sentence(t.desc) || t.title);
  regions.sort((a, b) => (RANK[a.kind] ?? 2) - (RANK[b.kind] ?? 2));
  const act = { form: 'Save changes', table: 'Export', chart: 'Download', thread: 'Submit', notice: 'Send test', steps: 'Continue', status: 'Retry now', action: 'Run' }[main] || 'Save';
  const screens = [{ title: t.title, route: `/${p.id}/${fileSlug(t.title).split('-').slice(0, 3).join('-')}`, action: act, regions }];
  const dg = bl.find((b) => b.t === 'diagram' && b.v.trim());
  if (dg) { const d = parseDiagram(dg.v); screens.push({ title: dg.caption || dg.title, route: 'flow · states', action: null, regions: [{ kind: 'steps', label: dg.title, note: `Shows where a run is in this flow: ${d.nodes.slice(0, 6).join(', ')}. The key node, ${[...d.hl][0] || d.nodes[0]}, is highlighted.`, flow: d.nodes.slice(0, 5), hl: [...d.hl] }, { kind: 'status', label: 'Current state', note: 'A pill per state so a person can see what an agent or run is doing right now.' }] }); }
  const noun = clip(t.title.replace(/^(add|show|create|new|support|enable|allow)\s+/i, ''), 30).toLowerCase();
  const states = [['Empty', `No ${noun} yet`, 'empty'], ['Loading', '', 'loading'], ['Error', 'Could not load. Try again.', 'error']];
  if (regions.some((r) => r.kind === 'status')) states.push(['Offline', 'Offline. Changes sync when you reconnect.', 'offline']);
  const isNew = /^(add|new|create|show|support|enable|allow|first|sample|sign in|offline|weekly|invoice|plans)/i.test(t.title);
  const changes = screens.flatMap((sc) => sc.regions.map((r) => ({ area: r.label, type: r.kind === 'banner' ? 'Guard' : isNew ? 'New' : 'Changed', what: r.note })));
  const questions = [];
  bl.forEach((b) => b.notes.filter((n) => n.kind === 'question' && !n.resolved).forEach((n) => questions.push(`${b.title}: ${n.text}`)));
  if (!bl.some((b) => b.t === 'media')) questions.push('No design reference is attached. Which existing screen should this extend?');
  bl.filter((b) => b.t === 'callout' && b.tone === 'warning').forEach((b) => questions.push(`How should the constraint “${clip(sentence(b.v), 70)}” show up for the user?`));
  const c = ctxOf(p), on = c.files.filter((f) => f.on !== false);
  const sources = [`Solution · ${plural(bl.length, 'section')}`, ...(c.context.trim() ? ['project-context.md'] : []), ...on.map((f) => f.name)];
  return { at: Date.now(), by: S.me, summary: `${t.title}. ${sentence(t.desc)} This touches ${plural(screens.length, 'screen')} in ${t.repos[0] || p.repos[0]}: ${[...new Set(screens.flatMap((s) => s.regions.map((r) => r.kind)))].slice(0, 5).join(', ')}.`, screens, states, changes, questions, sources };
}
function specMd(t) {
  const sp = t.spec;
  return [`# Change spec: ${t.title} (${t.id})`, '', sp.summary, '', ...sp.screens.flatMap((s) => [`## Screen: ${s.title} (${s.route})`, ...(s.action ? [`Primary action: ${s.action}`] : []), ...s.regions.map((r, i) => `${i + 1}. **${r.label}** (${r.kind}): ${r.note}`), '']),
    '## States', ...sp.states.map(([n, m]) => `- ${n}${m ? ': ' + m : ''}`), '', '## What changes', ...sp.changes.map((c) => `- ${c.type}: ${c.area}. ${c.what}`), ...(sp.questions.length ? ['', '## Open questions', ...sp.questions.map((q) => `- ${q}`)] : []), '', `_Sources: ${sp.sources.join(', ')}_`].join('\n');
}
const wfBars = (n) => Array.from({ length: n }, (_, i) => `<i style="width:${[92, 68, 82, 56][i % 4]}%"></i>`).join('');
function wfRegion(r, n) {
  const body = {
    toolbar: '<span class="wf-input">Search</span><span class="wf-chip">Filter</span><span class="wf-chip">Sort</span>',
    table: `<div class="wf-table"><div class="wf-tr wf-th"><i></i><i></i><i></i></div>${'<div class="wf-tr"><i></i><i></i><i></i></div>'.repeat(3)}</div>`,
    chart: `<div class="wf-chart">${[40, 65, 50, 80, 60, 90].map((h) => `<i style="height:${h}%"></i>`).join('')}</div>`,
    form: `${'<div class="wf-field"><i></i><span></span></div>'.repeat(2)}<div class="wf-toggle"><span></span><i></i></div>`,
    thread: `<div class="wf-msg"><span class="wf-av"></span><div>${wfBars(2)}</div></div><div class="wf-msg"><span class="wf-av"></span><div>${wfBars(1)}</div></div>`,
    notice: `<div class="wf-toast"><span class="wf-av"></span><div>${wfBars(2)}</div><span class="wf-chip">Open</span></div>`,
    banner: `<div class="wf-banner${r.tone === 'warning' ? ' is-warn' : ''}"><span class="wf-dot"></span><div>${wfBars(1)}</div></div>`,
    status: '<span class="wf-pill">Synced</span><span class="wf-pill is-warn">Conflict</span><span class="wf-pill">Retrying</span>',
    action: '<span class="wf-btn">Primary</span><span class="wf-btn is-ghost">Secondary</span>',
    steps: `<div class="wf-steps">${(r.flow || ['Step 1', 'Step 2', 'Step 3']).map((s, i) => `<span class="${(r.hl || []).includes(s) ? 'is-hl' : ''}"><em>${i + 1}</em>${esc(clip(s, 14))}</span>`).join('<u></u>')}</div>`,
    image: '<div class="wf-img"></div>',
    card: `<div class="wf-card">${wfBars(3)}</div>`
  }[r.kind] || `<div class="wf-card">${wfBars(3)}</div>`;
  return `<div class="wf-r wf-r--${r.kind}"><b class="wf-pin">${n}</b><span class="wf-cap">${esc(r.label)}</span><div class="wf-r__body">${body}</div></div>`;
}
function wireframe(sc) {
  let n = 0;
  return `<div class="wf" role="img" aria-label="Wireframe of ${esc(sc.title)}: ${esc(sc.regions.map((r) => r.label).join(', '))}"><div class="wf__bar"><i></i><i></i><i></i><span>${esc(sc.route)}</span></div><div class="wf__side"><i class="on"></i><i></i><i></i><i></i></div><div class="wf__main"><div class="wf__title"><b>${esc(clip(sc.title, 42))}</b>${sc.action ? `<span class="wf-btn">${esc(sc.action)}</span>` : ''}</div>${sc.regions.map((r) => wfRegion(r, ++n)).join('')}</div></div>`;
}
function specCard(t) {
  if (!canSpec(t)) return '';
  if (!t.spec && (['inprogress', 'done'].includes(t.status) || S.prs.some((x) => x.task === t.id))) return '';
  const sp = t.spec, busy = ui.spec.busy === t.id, built = ['inprogress', 'done'].includes(t.status);
  const stepper = `<ol class="steps" aria-label="Handoff steps"><li class="is-done"><span>${ic('check')}</span><div><b>Solution approved</b><small>${esc(U(t.approvedBy || t.reviewer).name)}${t.approvedAt ? ' · ' + ago(t.approvedAt) : ''}</small></div></li><li class="${sp ? 'is-done' : 'is-now'}"><span>${sp ? ic('check') : '2'}</span><div><b>Change spec <span class="pc-muted">(optional)</span></b><small>${sp ? 'Written ' + ago(sp.at) : busy ? 'Writing…' : 'Skip it, or write one before coding starts'}</small></div></li><li class="${built ? (t.status === 'done' ? 'is-done' : 'is-now') : ''}"><span>${t.status === 'done' ? ic('check') : '3'}</span><div><b>Build with agents</b><small>${t.status === 'done' ? 'Done' : built ? 'In progress' : 'After the spec'}</small></div></li></ol>`;
  let body;
  if (busy) body = `<div class="spec__busy" role="status" aria-live="polite"><ul>${SPEC_STEPS.map((s, i) => `<li class="${i < ui.spec.step ? 'is-done' : i === ui.spec.step ? 'is-now' : ''}">${i < ui.spec.step ? ic('check') : '<span class="spin"></span>'}${s}</li>`).join('')}</ul></div>`;
  else if (!sp) body = `<div class="spec__cta"><div><div class="heading">Turn this solution into a change spec</div><p class="small pc-muted">The AI reads the approved sections and this project's context, then sketches the screens that change: a lo-fi wireframe, the states to design, and a list of what is new or changed. Optional, and only offered before the code is written. Once a PR exists, this card offers a docs update instead.</p></div><button class="pc-btn pc-btn--primary" data-act="writeSpec">${ic('spark')}Write change spec</button></div>`;
  else {
    const si = Math.min(ui.spec.tid === t.id ? ui.spec.screen : 0, sp.screens.length - 1), sc = sp.screens[si];
    body = `<div class="spec__head">${badge('AI draft', 'review')}<span class="small pc-muted">by ${esc(U(sp.by).name)} · ${ago(sp.at)}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="specCopy">${ic('copy')}Copy as Markdown</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="writeSpec">${ic('refresh')}Regenerate</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="specDel">${ic('trash')}Remove</button></div>
    <p class="spec__sum">${esc(sp.summary)}</p>
    ${sp.screens.length > 1 ? `<div class="seg" role="group" aria-label="Screen">${sp.screens.map((s, i) => `<button aria-pressed="${i === si}" data-act="specScreen" data-i="${i}">${esc(clip(s.title, 26))}</button>`).join('')}</div>` : ''}
    <div class="spec__grid"><div>${wireframe(sc)}</div><ol class="spec__legend">${sc.regions.map((r, i) => `<li><b>${i + 1}</b><div><span class="body-strong">${esc(r.label)}</span> <span class="pc-chip">${esc(r.kind)}</span><div class="small pc-muted">${esc(r.note)}</div></div></li>`).join('')}</ol></div>
    <div class="spec__sec"><div class="label pc-muted">STATES TO DESIGN</div><div class="spec__states">${sp.states.map(([n, m, k]) => `<div class="wf-state wf-state--${k}"><span class="label">${n}</span>${k === 'loading' ? `<div class="wf-card">${wfBars(3)}</div>` : `<div class="wf-state__msg">${esc(m)}</div>`}</div>`).join('')}</div></div>
    <div class="spec__sec"><div class="label pc-muted">WHAT CHANGES</div><div class="table-wrap"><table class="pc-table"><thead><tr><th>Area</th><th>Type</th><th>Change</th></tr></thead><tbody>${sp.changes.map((c) => `<tr><td class="body-strong">${esc(c.area)}</td><td>${badge(c.type, c.type === 'New' ? 'approved' : c.type === 'Guard' ? 'pending' : 'review')}</td><td class="small">${esc(c.what)}</td></tr>`).join('')}</tbody></table></div></div>
    ${sp.questions.length ? `<div class="spec__sec"><div class="label pc-muted">OPEN QUESTIONS</div><ul class="spec__q">${sp.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul></div>` : ''}
    <div class="hint">Sources: ${sp.sources.map((s) => `<span class="pc-chip">${esc(s)}</span>`).join(' ')} · Agents get it as <span class="pc-mono">precode://${esc(t.id)}/spec</span> and in the generated prompt. This demo drafts it with rules in your browser; no model is called.</div>`;
  }
  return `<section class="spec pc-card" aria-label="Change spec"><div class="spec__top"><div class="pc-row-flex">${ic('layout')}<h2 class="pc-card__title">Change spec</h2></div>${stepper}</div><div class="spec__body">${body}</div></section>`;
}
function runSpec(t) {
  ui.spec = { busy: t.id, step: 0, screen: 0, tid: t.id }; render();
  const tick = () => {
    if (ui.spec.busy !== t.id) return;
    if (ui.spec.step >= SPEC_STEPS.length) { t.spec = genSpec(t); log(t, 'wrote a change spec', 'spec'); ui.spec = { busy: null, step: 0, screen: 0, tid: t.id }; save(); if (location.hash === '#task-' + t.id) render(); toast(`Change spec ready for <span class="pc-mono">${esc(t.id)}</span>. Review the wireframe and open questions.`); return; }
    setTimeout(() => { ui.spec.step++; if (location.hash === '#task-' + t.id) render(); tick(); }, fast ? 60 : 650);
  };
  tick();
}

/* ---------- Assistant chat ---------- */
const chatCur = () => S.chats.find((c) => c.id === ui.chat.sel);
function chatCtx(pid) {
  const ps = pid === 'all' ? S.projects : S.projects.filter((p) => p.id === pid), src = ui.chat.src, ids = new Set(ps.map((p) => p.id));
  const files = ps.flatMap((p) => ctxOf(p).files.filter((f) => f.on !== false).map((f) => ({ ...f, pid: p.id, pname: p.name })));
  return { ps, tasks: src.tasks ? S.tasks.filter((t) => ids.has(t.project)) : [], skills: src.skills ? files.filter((f) => f.kind === 'skill') : [], docs: src.docs ? files.filter((f) => f.kind === 'doc') : [], notes: src.context ? ps.filter((p) => ctxOf(p).context.trim()).map((p) => ({ id: 'context', pid: p.id, pname: p.name, name: 'project-context.md', body: ctxOf(p).context })) : [] };
}
const STOPQ = new Set('what the and for how are does with this that about tell show please can you our any has have which who when where why there from into need give list was were all out get use using make'.split(' '));
const qterms = (q) => [...new Set(String(q).toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [])].filter((w) => !STOPQ.has(w));
function snippet(body, ts) { const lines = String(body).split('\n').filter((l) => l.trim() && !/^(---|#)/.test(l.trim())); const hit = lines.find((l) => ts.some((w) => l.toLowerCase().includes(w))) || lines[0] || ''; return clip(hit.replace(/^[-*\d.\s]+/, ''), 170); }
function mdInline(s) { return esc(s).replace(/`([^`]+)`/g, '<span class="pc-mono">$1</span>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((#[\w\-/]+)\)/g, '<a href="$2">$1</a>'); }
function md(src) {
  return String(src).split('```').map((seg, i) => {
    if (i % 2) return `<pre class="code-view">${esc(seg.replace(/^[\w-]*\n/, ''))}</pre>`;
    let out = '', list = null;
    const close = () => { if (list) { out += `</${list}>`; list = null; } };
    seg.split('\n').forEach((l) => {
      let m;
      if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${mdInline(m[1])}</li>`; }
      else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${mdInline(m[1])}</li>`; }
      else if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); out += `<h4>${mdInline(m[1])}</h4>`; }
      else if (l.trim()) { close(); out += `<p>${mdInline(l)}</p>`; }
      else close();
    });
    close(); return out;
  }).join('');
}
function answer(q, c) {
  const x = chatCtx(c.project), L = q.toLowerCase(), all = c.project === 'all', srcs = [];
  const scope = all ? 'all projects' : P(c.project).name;
  const T = (t) => { if (!srcs.some((s) => s.id === t.id)) srcs.push({ k: 'task', id: t.id, label: t.id }); return t; };
  const Fl = (f) => { if (!srcs.some((s) => s.id === f.id && s.pid === f.pid)) srcs.push({ k: 'file', id: f.id, pid: f.pid, label: f.name }); return f; };
  const line = (t) => `- [${t.id}](#task-${t.id}) **${t.title}** · ${ST[t.status][0]} · ${first(t.assignee)}${isActive(t) ? ' · ' + dueStr(t.due) : ''}`;
  const done = (text, extra) => ({ text, srcs, ...extra });
  const ids = [...new Set((q.match(/PRE-\d+/gi) || []).map((s) => s.toUpperCase()))];
  const ts = x.tasks, none = (what) => done(`I can't see any ${what} in the current context (${scope}). Turn the source back on above the conversation, or pick another project.`);
  if (!ts.length && !x.skills.length && !x.docs.length && !x.notes.length) return done(`Every context source is switched off for ${scope}, so I only have your message to go on. Turn on tasks, skill files, documents or project context above the conversation and ask again.`);
  if (/^\s*(hi|hello|hey|yo)\b/.test(L) && L.length < 24) return done(`Hi ${first(S.me)}. I'm reading **${scope}**: ${plural(ts.length, 'task')}, ${plural(x.skills.length, 'skill file')}, ${plural(x.docs.length, 'document')}${x.notes.length ? ' and the project context' : ''}. Ask about status, what's ready for agents, who is overloaded, or what a skill file says.`);
  if (ids.length) {
    const found = ids.map((i) => TK(i)).filter(Boolean);
    if (!found.length) return done(`I can't find ${ids.join(', ')}. Check the id, or open the task list.`);
    return done(found.slice(0, 2).map((t) => {
      T(t); const open = openNotes(t);
      return `**[${t.id}](#task-${t.id}) · ${t.title}**\n- Status: ${ST[t.status][0]} · project ${P(t.project).name}\n- ${U(t.assignee).name} writes it, ${U(t.reviewer).name} reviews · ${dueStr(t.due)}\n- ${t.desc}\n- Solution: ${t.solution.blocks.length ? t.solution.blocks.map((b) => b.title).join(', ') : 'not started'}${open ? ` · ${plural(open, 'open review note')}` : ''}\n- Change spec: ${t.spec ? 'written ' + ago(t.spec.at) : canSpec(t) ? 'not written yet. Open the task and choose **Write change spec**.' : 'available once the solution is approved'}`;
    }).join('\n\n'));
  }
  let m;
  if ((m = L.match(/(?:write|draft|create|make|generate)\b.*\b(skill|document|doc|context)\b/))) {
    if (all) return done('Pick a single project above the conversation first. A skill file or document belongs to one project, and I draft it from that project\'s approved solutions.');
    const p = P(c.project), kind = m[1] === 'skill' ? 'skill' : m[1] === 'context' ? 'context' : 'doc';
    const body = draftFor(p, kind), name = kind === 'context' ? 'project-context.md' : kind === 'skill' ? `${fileSlug(p.name)}-conventions.md` : `${fileSlug(p.name)}-notes.md`;
    projTasks(p.id).filter((t) => canSpec(t)).slice(0, 3).forEach(T);
    return done(`Here's a draft ${kind === 'skill' ? 'skill file' : kind === 'doc' ? 'document' : 'project brief'} for **${p.name}**, built from its approved solutions. Edit it, then save it to the project.\n\n\`\`\`md\n${body}\n\`\`\``, { save: { pid: p.id, kind, name, body } });
  }
  if (/\b(ready|approved|agent|handoff|build next|pick up)\b/.test(L) && !/\bwho\b/.test(L)) {
    if (!ts.length) return none('tasks');
    const r = ts.filter((t) => t.status === 'approved').sort(byUrgency), b = ts.filter((t) => t.status === 'inprogress');
    r.concat(b).forEach(T);
    return done(`**Ready for agents in ${scope}: ${r.length}**\n${r.map(line).join('\n') || '- Nothing approved and waiting.'}\n\n**Being built: ${b.length}**\n${b.map(line).join('\n') || '- Nothing in progress.'}${r.some((t) => !t.spec) ? `\n\n${plural(r.filter((t) => !t.spec).length, 'approved task')} still ${r.filter((t) => !t.spec).length === 1 ? 'has' : 'have'} no change spec. Writing one first gives agents a UI plan to follow.` : ''}`);
  }
  if (/\b(review|waiting|blocked|stuck|changes requested|pending|overdue|late)\b/.test(L)) {
    if (!ts.length) return none('tasks');
    const rv = ts.filter((t) => t.status === 'submitted'), ch = ts.filter((t) => t.status === 'changes'), od = ts.filter((t) => isActive(t) && t.due < Date.now() - 864e5 && !['approved', 'inprogress'].includes(t.status));
    [...rv, ...ch, ...od].forEach(T);
    return done(`**Waiting on a reviewer: ${rv.length}**\n${rv.map((t) => `${line(t)} · reviewer ${first(t.reviewer)}`).join('\n') || '- None.'}\n\n**Changes requested: ${ch.length}**\n${ch.map(line).join('\n') || '- None.'}${od.length ? `\n\n**Overdue: ${od.length}**\n${od.map(line).join('\n')}` : ''}`);
  }
  if (/\b(who|workload|capacity|overload|busy|assign)\b/.test(L)) {
    if (!ts.length) return none('tasks');
    const people = [...new Set(ts.filter(isActive).map((t) => t.assignee))].sort((a, b) => openCount(b) - openCount(a));
    return done(`**Open work by person in ${scope}**\n${people.map((u) => `- **${U(u).name}** · ${ts.filter((t) => t.assignee === u && isActive(t)).length} here, ${openCount(u)} of ${U(u).cap} overall${openCount(u) > U(u).cap ? ' · **over capacity**' : ''}`).join('\n')}`);
  }
  if (/\b(spec|wireframe|ui|mockup|screen)\b/.test(L)) {
    const ready = ts.filter(canSpec), with_ = ready.filter((t) => t.spec), wo = ready.filter((t) => !t.spec);
    wo.slice(0, 5).concat(with_).forEach(T);
    return done(`A **change spec** is the second step after approval: the AI sketches the screens that change, the states to design and what is new or changed.\n\n- Written: ${with_.length}\n- Approved but not written: ${wo.length}\n${wo.slice(0, 5).map(line).join('\n')}\n\nOpen a task and choose **Write change spec** under the pinned solution.`);
  }
  if (/\b(status|summary|summari[sz]e|overview|how.*(going|doing)|progress|standup|where.*stand|health)\b/.test(L)) {
    if (!ts.length) return none('tasks');
    const g = (ps, s) => ps.filter((t) => s.includes(t.status)).length;
    const row = (p) => { const k = projTasks(p.id); return `- **${p.name}** · ${PST[p.status][0]} · ${g(k, ['open', 'draft', 'changes'])} open, ${g(k, ['submitted'])} in review, ${g(k, ['approved'])} ready, ${g(k, ['inprogress'])} building, ${g(k, ['done'])} done`; };
    if (all) return done(`**Across ${plural(x.ps.length, 'project')}**\n${x.ps.map(row).join('\n')}\n\nAsk about one project to get its milestone and what needs attention.`);
    const p = P(c.project), att = ts.filter((t) => ['changes', 'submitted'].includes(t.status)).sort(byUrgency);
    att.forEach(T);
    return done(`**${p.name}** is **${PST[p.status][0].toLowerCase()}**.${p.milestone ? ` Milestone **${p.milestone.name}**, ${dueStr(p.milestone.due)}.` : ' No milestone set.'}\n\n${row(p).replace(/^- \*\*[^*]+\*\* · [^·]+· /, '- ')}\n\n**Needs attention**\n${att.map(line).join('\n') || '- Nothing is blocked.'}\n\nContext available: ${plural(x.skills.length, 'skill file')}, ${plural(x.docs.length, 'document')}${x.notes.length ? ', project brief' : ''}.`);
  }
  const hs = (() => { const t = qterms(q); if (!t.length) return []; const sc = (s) => t.reduce((a, w) => a + (s.toLowerCase().includes(w) ? 1 : 0), 0); const out = []; [...x.skills, ...x.docs, ...x.notes].forEach((f) => { const n = sc(f.name + ' ' + f.body); if (n) out.push({ f, n: n + 0.5, snip: snippet(f.body, t) }); }); ts.forEach((k) => { const n = sc(k.title + ' ' + k.desc + ' ' + k.solution.blocks.map((b) => b.title + ' ' + secText(b)).join(' ')); if (n) out.push({ t: k, n, snip: clip(k.desc, 170) }); }); return out.sort((a, b) => b.n - a.n).slice(0, 5); })();
  if (hs.length) {
    hs.forEach((h) => (h.f ? Fl(h.f) : T(h.t)));
    return done(`Here's what ${scope} has on that:\n\n${hs.map((h) => h.f ? `- **${h.f.name}**${all ? ' (' + h.f.pname + ')' : ''}: ${h.snip}` : `- [${h.t.id}](#task-${h.t.id}) **${h.t.title}** · ${ST[h.t.status][0]}: ${h.snip}`).join('\n')}\n\nAsk me to open any of these in more detail, or to draft a skill file from them.`);
  }
  return done(`I couldn't find anything about that in ${scope}. I can see ${plural(ts.length, 'task')}, ${plural(x.skills.length, 'skill file')} and ${plural(x.docs.length, 'document')}.\n\nTry:\n- "Summarize where ${all ? 'each project' : P(c.project).name} stands"\n- "What is ready for agents?"\n- "Who is over capacity?"\n- "Draft a skill file for this project"`);
}
function chatSend(text) {
  text = String(text || '').trim(); if (!text || ui.chat.busy) return;
  let c = chatCur();
  if (!c) { c = { id: uid(), title: clip(text, 42), project: ui.chat.project, at: Date.now(), msgs: [] }; S.chats.unshift(c); ui.chat.sel = c.id; }
  c.project = ui.chat.project; c.at = Date.now();
  const x = chatCtx(c.project), r = answer(text, c);
  const m = { role: 'assistant', text: '', at: Date.now(), pending: true, think: `Reading ${plural(x.tasks.length, 'task')}, ${plural(x.skills.length, 'skill file')}, ${plural(x.docs.length, 'document')}${x.notes.length ? ' and project context' : ''}…`, srcs: r.srcs, save: r.save };
  c.msgs.push({ role: 'user', text, at: Date.now() }, m);
  ui.chat.draft = ''; ui.chat.busy = true; save(); render();
  const parts = r.text.split(/(\s+)/); let i = 0, timer = null;
  const finish = (stopped) => { clearTimeout(wait); clearInterval(timer); m.pending = false; delete m.think; if (stopped) m.text = (m.text || 'Stopped') + ' …'; ui.chat.busy = false; ui.chat.stop = null; save(); if (location.hash === '#chat') render(); };
  const wait = setTimeout(() => { timer = setInterval(() => { const n = fast ? parts.length : 3; m.text += parts.slice(i, i + n).join(''); i += n; const el = $('#cm-live'); if (el) { el.innerHTML = md(m.text) + '<span class="cm__caret"></span>'; const th = $('#cm-think'); if (th) th.remove(); const s = $('#chat-scroll'); if (s) s.scrollTop = s.scrollHeight; } if (i >= parts.length) finish(); }, 26); }, fast ? 0 : 700);
  ui.chat.stop = () => finish(true);
}
function chatMsg(m, i) {
  if (m.role === 'user') return `<div class="cm cm--me"><div class="cm__bubble">${esc(m.text).replace(/\n/g, '<br>')}</div></div>`;
  const srcs = !m.pending && m.srcs && m.srcs.length ? `<div class="cm__srcs"><span class="small pc-muted">Sources</span>${m.srcs.map((s) => s.k === 'task' ? `<a class="pc-chip" href="#task-${esc(s.id)}">${esc(s.label)}</a>` : `<a class="pc-chip" href="#project-${esc(s.pid)}/context" data-act="cxSel" data-pid="${esc(s.pid)}" data-id="${esc(s.id)}">${esc(s.label)}</a>`).join('')}</div>` : '';
  const acts = m.pending ? '' : `<div class="cm__acts"><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="chatCopy" data-i="${i}">${ic('copy')}Copy</button>${m.save ? `<button class="pc-btn pc-btn--sm" data-act="chatSave" data-i="${i}">${ic('plus')}Save as ${m.save.kind === 'skill' ? 'skill file' : m.save.kind === 'doc' ? 'document' : 'project context'}</button>` : ''}</div>`;
  return `<div class="cm cm--ai"><span class="cm__av">${ic('sparkle')}</span><div class="cm__col">${m.pending ? `<div class="cm__think" id="cm-think">${esc(m.think || '')}</div>` : ''}<div class="cm__md md"${m.pending ? ' id="cm-live"' : ''}>${md(m.text)}</div>${srcs}${acts}</div></div>`;
}
function vChat() {
  const c = chatCur(), scopeId = c ? c.project : ui.chat.project, x = chatCtx(scopeId), p = scopeId === 'all' ? null : P(scopeId);
  const all = scopeId === 'all' ? chatCtx('all') : x, src = ui.chat.src;
  const counts = { tasks: S.tasks.filter((t) => !p || t.project === p.id).length, skills: (p ? [p] : S.projects).reduce((a, q) => a + ctxOf(q).files.filter((f) => f.kind === 'skill' && f.on !== false).length, 0), docs: (p ? [p] : S.projects).reduce((a, q) => a + ctxOf(q).files.filter((f) => f.kind === 'doc' && f.on !== false).length, 0), context: (p ? [p] : S.projects).filter((q) => ctxOf(q).context.trim()).length };
  const sug = p ? [`Summarize where ${p.name} stands`, 'What is ready for agents?', 'Which solutions are waiting on review?', `Draft a skill file for ${p.name}`] : ['Summarize every project', 'What is ready for agents?', 'Who is over capacity?', 'Which solutions are waiting on review?'];
  const chip = (k, l, n) => `<button class="chat__chip" aria-pressed="${src[k]}" data-act="chatSrc" data-k="${k}">${ic(src[k] ? 'check' : 'plus')}${l} <span>${n}</span></button>`;
  return `<div class="chat">
    <aside class="chat__rail" aria-label="Conversations"><button class="pc-btn pc-btn--primary" data-act="chatNew">${ic('plus')}New chat</button><div class="label pc-muted" style="padding:8px 8px 0">RECENT</div>
      <div class="chat__list">${S.chats.map((q) => `<div class="chat__item" aria-current="${q.id === ui.chat.sel}"><button data-act="chatOpen" data-id="${esc(q.id)}"><span>${esc(q.title)}</span><small>${q.project === 'all' ? 'All projects' : esc(P(q.project).name)} · ${ago(q.at)}</small></button><button class="chat__del" data-act="chatDel" data-id="${esc(q.id)}" aria-label="Delete conversation">${ic('x')}</button></div>`).join('') || '<div class="small pc-muted" style="padding:8px">No conversations yet.</div>'}</div></aside>
    <section class="chat__main">
      <header class="chat__head"><h1>Assistant</h1><select class="pc-select pc-select--md" data-bind="chatproj" aria-label="Project context">${opt('all', 'All projects', scopeId === 'all')}${S.projects.map((q) => opt(q.id, q.name, scopeId === q.id)).join('')}</select><span class="pc-spacer"></span><div class="chat__chips" role="group" aria-label="Context sources">${chip('tasks', 'Tasks', counts.tasks)}${chip('skills', 'Skills', counts.skills)}${chip('docs', 'Docs', counts.docs)}${chip('context', 'Brief', counts.context)}</div>${p ? `<a class="pc-btn pc-btn--ghost pc-btn--sm" href="#project-${esc(p.id)}/context">${ic('edit')}Edit context</a>` : ''}</header>
      <div class="chat__scroll" id="chat-scroll"><div class="chat__thread">${c && c.msgs.length ? c.msgs.map(chatMsg).join('') : `<div class="chat__hello"><span class="cm__av cm__av--lg">${ic('sparkle')}</span><h2>Hi ${esc(first(S.me))}, what are we working on?</h2><p class="pc-muted">${p ? `I'm reading ${esc(p.name)}: ${plural(counts.tasks, 'task')}, ${plural(counts.skills, 'skill file')}, ${plural(counts.docs, 'document')}.` : `I'm reading all ${S.projects.length} projects. Pick one above to narrow what I use.`}</p><div class="chat__sug">${sug.map((s) => `<button data-act="chatAsk" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`}</div></div>
      <form class="chat__composer" data-form="chat"><div class="chat__box"><textarea id="chat-in" name="text" rows="1" data-bind="chatdraft" placeholder="${p ? 'Ask about ' + esc(p.name) : 'Ask about your projects'}, or say “draft a skill file”" aria-label="Message the assistant">${esc(ui.chat.draft)}</textarea>${ui.chat.busy ? `<button type="button" class="chat__send is-stop" data-act="chatStop" aria-label="Stop">${ic('x')}</button>` : `<button class="chat__send" aria-label="Send">${ic('up')}</button>`}</div>
      <p class="chat__fine">Demo assistant: answers are put together in your browser from this project's tasks, skill files, documents and brief. No model is called. Enter sends, Shift+Enter adds a line.</p></form>
    </section></div>`;
}
function afterRender(route) {
  if (route !== 'chat') return;
  const s = $('#chat-scroll'); if (s) s.scrollTop = s.scrollHeight;
  const ta = $('#chat-in'); if (ta) { autosize(ta); if (!ui.chat.busy && (document.activeElement === document.body || !document.activeElement)) ta.focus(); }
}

Object.assign(A, {
  askProject: (d) => { ui.chat.project = d.id; ui.chat.sel = null; },
  cxSel: (d) => { const p = d.pid ? P(d.pid) : projCur(); if (!p) return; ui.cx = { pid: p.id, sel: d.id }; if (!d.pid) render(); },
  cxNew: (d) => {
    const p = projCur(), files = ctxOf(p).files, base = d.k === 'skill' ? 'new-skill' : 'untitled';
    let name = base + '.md', n = 2; while (files.some((f) => f.name === name)) name = `${base}-${n++}.md`;
    const f = { id: uid(), kind: d.k, name, on: true, at: Date.now(), body: d.k === 'skill' ? SKILL_TPL(name) : DOC_TPL(name) };
    files.push(f); ui.cx.sel = f.id; commit(); const i = $('[data-bind="cxname"]'); if (i) { i.focus(); i.select(); }
  },
  cxDel: () => { const p = projCur(), it = cxCur(p); modal('Delete this file?', `<div class="pc-card__body"><p>“${esc(it.name)}” is removed from ${esc(p.name)}. The assistant and agents will no longer read it.</p></div>`, '<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" data-act="doCxDel">Delete file</button>'); },
  doCxDel: () => { const p = projCur(), c = ctxOf(p); c.files = c.files.filter((f) => f.id !== ui.cx.sel); ui.cx.sel = 'context'; closeOverlay(); commit(); toast('File deleted.'); },
  cxDraft: () => {
    const p = projCur(), it = cxCur(p), body = draftFor(p, it.kind), has = it.body.trim();
    const next = has ? it.body.replace(/\s+$/, '') + '\n\n' + body : body;
    if (it.kind === 'context') ctxOf(p).context = next; else { it.body = next; it.at = Date.now(); }
    commit(); toast(`Drafted from ${plural(projTasks(p.id).length, 'task')} and ${plural(p.repos.length, 'repo')}.${has ? ' Added below your text.' : ''} Edit freely.`);
  },
  writeSpec: () => { const t = curTask(); if (!t || ui.spec.busy) return; runSpec(t); },
  specCopy: () => copyText(specMd(curTask())),
  specDel: () => { const t = curTask(); delete t.spec; log(t, 'removed the change spec', 'spec'); commit(); },
  specScreen: (d) => { ui.spec.tid = curTask().id; ui.spec.screen = +d.i; render(); },
  chatNew: () => { ui.chat.sel = null; ui.chat.draft = ''; render(); },
  chatOpen: (d) => { const c = S.chats.find((q) => q.id === d.id); if (!c) return; ui.chat.sel = c.id; ui.chat.project = c.project; render(); },
  chatDel: (d) => { S.chats = S.chats.filter((q) => q.id !== d.id); if (ui.chat.sel === d.id) ui.chat.sel = null; commit(); },
  chatSrc: (d) => { ui.chat.src[d.k] = !ui.chat.src[d.k]; render(); },
  chatAsk: (d) => chatSend(d.q),
  chatStop: () => { if (ui.chat.stop) ui.chat.stop(); },
  chatCopy: (d) => copyText(chatCur().msgs[+d.i].text),
  chatSave: (d) => {
    const s = chatCur().msgs[+d.i].save, p = P(s.pid), c = ctxOf(p);
    if (s.kind === 'context') { c.context = c.context.trim() ? c.context.replace(/\s+$/, '') + '\n\n' + s.body : s.body; toast(`Added to the project context of ${esc(p.name)}.`); }
    else { let name = s.name, n = 2; while (c.files.some((f) => f.name === name)) name = s.name.replace(/\.md$/, '') + `-${n++}.md`; const f = { id: uid(), kind: s.kind, name, on: true, at: Date.now(), body: s.body }; c.files.push(f); toast(`Saved <b>${esc(name)}</b> to ${esc(p.name)}. <a href="#project-${esc(p.id)}/context" data-act="cxSel" data-pid="${esc(p.id)}" data-id="${esc(f.id)}">Open it</a>`, 6000); }
    save();
  }
});
Object.assign(F, { chat: (fd) => chatSend(fd.get('text')) });
Object.assign(B, {
  cxbody: (el) => { const p = projCur(), it = cxCur(p); if (it.kind === 'context') ctxOf(p).context = el.value; else { it.body = el.value; it.at = Date.now(); } save(); const m = $('#cx-meta'); if (m) m.textContent = `~${kfmt(tok(el.value))} tokens · saved just now`; const r = $('.cx__row[aria-current="true"] .cx__tok'); if (r) r.textContent = kfmt(tok(el.value)); },
  cxname: (el) => { const p = projCur(), it = cxCur(p); it.name = el.value; it.at = Date.now(); save(); const r = $('.cx__row[aria-current="true"] .cx__name'); if (r) r.textContent = el.value; },
  cxon: (el) => { const p = projCur(), it = cxCur(p); it.on = el.checked; commit(); toast(`${esc(it.name)} ${it.on ? 'is in' : 'is out of'} the AI context.`); },
  chatdraft: (el) => { ui.chat.draft = el.value; autosize(el); },
  chatproj: (el) => { ui.chat.project = el.value; const c = chatCur(); if (c) c.project = el.value; save(); render(); }
});
['cxbody', 'cxname', 'chatdraft'].forEach((k) => INPUT_ONLY.add(k));
document.addEventListener('keydown', (event) => {
  const isChatSubmit = event.target.id === 'chat-in'
    && event.key === 'Enter'
    && !event.shiftKey
    && !event.isComposing;

  if (!isChatSubmit) return;
  event.preventDefault();
  chatSend(event.target.value);
});
document.addEventListener('change', (e) => {
  const el = e.target; if (!el.matches || !el.matches('[data-cxup]')) return;
  const p = projCur(); if (!p) return;
  [...el.files].forEach((f) => {
    if (f.size > 4e5) { toast(`${esc(f.name)} is larger than 400 KB, so it was skipped.`); return; }
    const r = new FileReader();
    r.onload = () => { const body = String(r.result || ''), kind = /skill/i.test(f.name) || /^---\s*\n\s*name:/.test(body) ? 'skill' : 'doc'; const it = { id: uid(), kind, name: f.name, on: true, at: Date.now(), body }; ctxOf(p).files.push(it); ui.cx.sel = it.id; save(); if (projCur() === p) render(); toast(`Added <b>${esc(f.name)}</b> as a ${kind === 'skill' ? 'skill file' : 'document'}.`); };
    r.readAsText(f);
  });
  el.value = '';
});
/* ---------- Drift log: comments made in the IDE while building, tracked against the approved plan ---------- */
const DK = { drift: ['Drift from plan', 'pending'], question: ['Question', 'review'], note: ['Note', ''] };
const DS = { open: ['Open', 'pending'], accepted: ['Accepted', 'approved'], revert: ['Revert to plan', 'rejected'] };
const driftOf = (t) => (t.drift = t.drift || []);
const openDrift = (t) => driftOf(t).filter((d) => d.status === 'open' && d.kind === 'drift').length;
function refLabel(t, ref) { if (ref === 'task') return 'Whole task'; if (ref === 'prompt') return 'Generated prompt'; const b = t.solution.blocks.find((x) => x.id === ref); return b ? b.title : 'Removed section'; }
function driftItem(t, d, web) {
  const [kl, kk] = DK[d.kind], [sl, sk] = DS[d.status];
  const act = web && d.kind === 'drift' && d.status === 'open' && (S.me === t.reviewer || S.me === t.creator || U(S.me).role === 'Admin')
    ? `<div class="drift__acts"><button class="pc-btn pc-btn--sm" data-act="driftSet" data-id="${esc(d.id)}" data-v="accepted">${ic('check')}Accept the change</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="driftSet" data-id="${esc(d.id)}" data-v="revert">Ask to revert</button></div>` : '';
  return `<li class="drift__item">${av(d.by, true)}<div class="drift__main"><div class="pc-row-flex" style="flex-wrap:wrap;gap:6px">${badge(kl, kk)}<span class="pc-chip">${esc(refLabel(t, d.ref))}</span>${d.kind === 'drift' ? badge(sl, sk) : ''}<span class="small pc-muted">${esc(d.agent ? d.agent : first(d.by))} · ${ago(d.at)}${d.by !== S.me && !d.agent ? '' : ''}</span></div><div class="drift__text">${rich(d.text)}</div>${d.late ? `<div>${badge('Logged after the check caught it', 'pending')}</div>` : ''}${web && d.kind === 'drift' && d.status === 'open' ? driftSplit(t, d) : ''}${act}</div></li>`;
}
/* The GitLab finding a drift came from, shown as Plan says / Code does on the task page */
function driftSplit(t, d) {
  for (const pr of glPrs().filter((x) => x.task === t.id)) { const f = GL_MR[pr.id].findings.find((q) => (glOf().raised[glKey(pr, q)] || q.drift) === d.id); if (f) return glSplit(t, f); }
  return '';
}
function driftPanel(t) {
  const list = driftOf(t).slice().sort((a, b) => b.at - a.at), f = ui.ide.cm, n = openDrift(t);
  const refs = [['task', 'Whole task'], ['prompt', 'Generated prompt'], ...t.solution.blocks.map((b) => [b.id, b.title])];
  return `<div class="drift"><div class="drift__head"><span class="body-strong">Implementation notes</span>${n ? badge(plural(n, 'open drift'), 'pending') : badge('On plan', 'approved')}<span class="pc-spacer"></span><span class="small pc-muted">Visible to reviewers on the task page</span></div>
    <form class="drift__form" data-form="ideComment">
      <div class="pc-row-flex" style="flex-wrap:wrap"><div class="seg" role="group" aria-label="Comment type">${Object.entries(DK).map(([k, [l]]) => `<button type="button" aria-pressed="${f.kind === k}" data-act="ideCmKind" data-k="${k}">${l}</button>`).join('')}</div>
        <label class="small pc-muted">About</label><select class="pc-select" data-bind="idecmref" aria-label="Which part of the plan">${refs.map(([v, l]) => opt(v, l, f.ref === v)).join('')}</select></div>
      <textarea class="pc-textarea" name="text" rows="2" data-bind="idecmtext" placeholder="${f.kind === 'drift' ? 'What did you build differently from the plan, and why?' : f.kind === 'question' ? 'What is unclear in the plan?' : 'Anything the reviewer should know'}" aria-label="Comment">${esc(f.text)}</textarea>
      <div class="pc-row-flex"><span class="hint" style="flex:1">${f.kind === 'drift' ? 'Drifts are logged on the task, shown to the reviewer, and included in the next prompt.' : 'Saved on the task activity.'}</span><button class="pc-btn pc-btn--primary pc-btn--sm">${ic('chat')}Add comment</button></div></form>
    <ul class="drift__list">${list.map((d) => driftItem(t, d, false)).join('') || '<li class="small pc-muted" style="padding:8px 0">No comments yet. Note anything that differs from the approved plan as you build.</li>'}</ul></div>`;
}
function driftCard(t) {
  const list = driftOf(t).slice().sort((a, b) => b.at - a.at); if (!list.length) return '';
  const n = openDrift(t), acc = list.filter((d) => d.status === 'accepted').length, rev = list.filter((d) => d.status === 'revert').length;
  return `<section class="pc-card drift-card" aria-label="Drift from plan"><div class="pc-card__head">${ic('branch')}<h2 class="pc-card__title">Drift from plan</h2>${n ? badge(plural(n, 'open drift'), 'pending') : badge('Resolved', 'approved')}<span class="pc-spacer"></span><span class="small pc-muted">${plural(list.length, 'comment')} from the IDE${acc ? ` · ${acc} accepted` : ''}${rev ? ` · ${rev} to revert` : ''}</span></div><ul class="drift__list" style="padding:0 var(--space-4) var(--space-2)">${list.map((d) => driftItem(t, d, true)).join('')}</ul></section>`;
}
Object.assign(A, {
  ideCmKind: (d) => { ui.ide.cm.kind = d.k; ideRefresh(); },
  driftSet: (d) => { const t = curTask(), x = driftOf(t).find((q) => q.id === d.id); x.status = d.v; x.by2 = S.me; log(t, d.v === 'accepted' ? `accepted a drift on “${refLabel(t, x.ref)}”. The plan now follows the build.` : `asked to revert a drift on “${refLabel(t, x.ref)}” back to the plan`, 'drift'); commit(); toast(d.v === 'accepted' ? 'Drift accepted. Update the solution if the plan should change too.' : 'Marked to revert. The developer sees it in the IDE.'); }
});
Object.assign(F, {
  ideComment: (fd) => {
    const t = TK(ui.ide.sel), f = ui.ide.cm, text = String(fd.get('text') || '').trim(); if (!t || !text) { toast('Write the comment first.'); return; }
    driftOf(t).push({ id: uid(), kind: f.kind, ref: f.ref, by: S.me, at: Date.now(), text, status: 'open' });
    log(t, f.kind === 'drift' ? `logged a drift from the IDE on “${refLabel(t, f.ref)}”` : `commented from the IDE on “${refLabel(t, f.ref)}”`, 'drift');
    ui.ide.cm = { kind: f.kind, ref: f.ref, text: '' }; save(); ideRefresh();
    toast(f.kind === 'drift' ? `Drift logged on <span class="pc-mono">${esc(t.id)}</span>. ${esc(U(t.reviewer).name)} can accept it or ask to revert.` : 'Comment added.');
  }
});
Object.assign(B, { idecmtext: (el) => { ui.ide.cm.text = el.value; }, idecmref: (el) => { ui.ide.cm.ref = el.value; } });
INPUT_ONLY.add('idecmtext');
function autosize(el) { el.style.height = 'auto'; el.style.height = (el.scrollHeight + 2) + 'px'; }
document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.bind === 'todo') {
    if (e.key === 'Enter') { e.preventDefault(); A.addTodo({ i: el.dataset.i, j: el.dataset.j }); }
    else if (e.key === 'Backspace' && !el.value && curTask().solution.blocks[+el.dataset.i].todos.length > 1) { e.preventDefault(); A.rmTodo({ i: el.dataset.i, j: el.dataset.j }); }
  }
  if (e.key === 'Escape' && !$('#overlay').innerHTML) {
    if (ui.pop || ui.menu || ui.secMenu !== null || ui.noteForm) { ui.pop = null; ui.menu = null; ui.secMenu = null; ui.noteForm = null; render(); }
    else if (ui.padFull) { ui.padFull = false; render(); }
  }
});
document.addEventListener('click', (e) => {
  let ch = false;
  if (ui.pop && !e.target.closest('.gh-pop, [data-act="pop"]')) { ui.pop = null; ch = true; }
  if ((ui.menu || ui.secMenu !== null) && !e.target.closest('.pad-menu, [data-act="secAdd"], [data-act="secMenu"], [data-act="convertSec"]')) { ui.menu = null; ui.secMenu = null; ch = true; }
  if (ch) render();
});

/* ---------- Surfaces: every place PreCode shows up, who uses it, and which stage it covers ---------- */
const STAGES = ['Author', 'Review', 'Hand off', 'Build', 'Verify', 'Track'];
const SURFACES = [
  { id: 'web', name: 'Web app', icon: 'dash', who: ['BA', 'Designer', 'QA', 'Leads', 'PE', 'Group Leads'], job: 'The hub: BRD/CAD authoring, reviews, approvals, dashboards, admin setup.',
    does: ['Write the BRD and CAD as tasks with structured solutions', 'Review with inline questions and suggestions, then approve', 'Dashboards per project, plus teams, workflows and integrations setup'],
    cover: { Author: 2, Review: 2, 'Hand off': 1, Verify: 1, Track: 2 }, state: 'here', go: ['Open dashboard', '#dashboard'] },
  { id: 'mcp', name: 'MCP server', icon: 'plug', who: ['Cursor', 'Claude Code', 'Copilot'], whoLabel: 'Coding agents', job: 'Delivers approved context to agents, and lets agents raise Circuit Breaker deltas.',
    does: ['get_solution and precode:// resources serve approved designs only', 'log_drift raises a Circuit Breaker delta when the build has to leave the plan', 'update_task_status moves the task as the agent works'],
    cover: { 'Hand off': 2, Build: 2 }, state: 'live', go: ['MCP settings', '#integrations'] },
  { id: 'gitlab', name: 'GitHub / GitLab app', icon: 'git', who: ['Developers', 'Reviewers', 'CI'], job: 'Required status check comparing the PR to the approved design, PR comments, blocking merges on drift.',
    does: ['precode/design-check runs on every push', 'One bot comment lists what matches, what drifted and what is not in the design', 'Merge stays blocked until each drift is fixed or approved as a delta'],
    cover: { Review: 1, Verify: 2 }, state: 'demo', go: ['Open GitLab demo', '#gitlab'] },
  { id: 'chat', name: 'Chat bot', sub: 'Slack, Teams', icon: 'chat', who: ['Reviewers', 'Leads', 'BA'], job: 'Approve or reject with buttons, SLA nudges and escalations, "@bot why did we pick X?"',
    does: ['@PreCode turns a message into a ticket draft, created with one click', 'Approval requests with Approve and Request changes buttons', 'Nudges the reviewer as an SLA nears, escalates to the lead when it lapses', 'Answers "why" from the approved design and its review thread'],
    cover: { Author: 1, Review: 2, Build: 1, Track: 1 }, state: 'demo', go: ['Open Slack demo', '#slack'] },
  { id: 'rules', name: 'Rules files and git hooks', sub: 'AGENTS.md, .cursor/rules, pre-commit', icon: 'files', who: ['Developers', 'Agents without MCP'], job: 'Zero-install handoff spec and local checks.',
    does: ['AGENTS.md and .cursor/rules written from the approved design', 'A pre-commit hook flags files outside the design before they are pushed', 'Works with any agent that reads repo files'],
    cover: { 'Hand off': 2, Build: 1, Verify: 1 }, state: 'demo', go: ['Preview the files', 'rules'] },
  { id: 'ide', name: 'IDE extension', icon: 'ide', who: ['Developers'], job: 'Answer Socratic questions, raise the Circuit Breaker, see "why" for nearby code.',
    does: ['Answer the design\'s open questions without leaving the editor', 'Raise the Circuit Breaker when the plan no longer fits, logged as a drift', 'See why nearby code was built this way, and which design approved it'],
    cover: { Author: 1, 'Hand off': 1, Build: 2 }, state: 'demo', go: ['Open IDE demo', '#ide'] },
  { id: 'tracker', name: 'Tracker-embedded app', sub: 'Jira Forge, Linear', icon: 'board', who: ['Team Leads', 'Developers', 'QA'], job: 'Triage at card creation, verification status and approval links inside the ticket.',
    does: ['Asks at card creation whether the ticket needs a design, and links or starts one', 'Shows design approval and the merge check result on the ticket', 'QA sees what was verified against the design without leaving the tracker'],
    cover: { Author: 1, Verify: 1, Track: 2 }, state: 'planned', go: null }
];
const SFS = { here: ['This app', 'approved'], live: ['In Integrations', 'review'], demo: ['Demo', 'review'], planned: ['Planned', ''] };
function sfGo(s, primary) {
  if (!s.go) return '<span class="small pc-muted">Not in the demo yet</span>';
  const [label, to] = s.go, cls = `pc-btn pc-btn--sm${primary ? ' pc-btn--primary' : ''}`;
  if (to[0] === '#') return `<a class="${cls}" href="${to}">${label}</a>`;
  if (to === 'configure') return `<button class="${cls}" data-act="configure" data-id="slack">${label}</button>`;
  return `<button class="${cls}" data-act="rulesPreview">${label}</button>`;
}
function vSurfaces() {
  const cell = (v) => v === 2 ? '<span class="cov cov--main" title="Main job"></span>' : v === 1 ? '<span class="cov" title="Supporting"></span>' : '';
  return `<div class="pc-pagehead"><h1>Surfaces</h1><span class="pc-spacer"></span><a class="pc-btn" href="#gitlab">${ic('git')}GitLab app demo</a>
    <p class="sub">The web app is the hub. Every other surface meets people where they already work, and reads or writes the same approved designs.</p></div>
  <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Who covers which stage</h2><span class="pc-spacer"></span><span class="small pc-muted sf-legend"><span class="cov cov--main"></span>Main job<span class="cov"></span>Supporting</span></div>
    <div class="cov-wrap"><table class="cov-table"><thead><tr><th scope="col">Surface</th><th scope="col">Used by</th>${STAGES.map((s) => `<th scope="col">${s}</th>`).join('')}</tr></thead>
    <tbody>${SURFACES.map((s) => `<tr><th scope="row"><a href="#sf-${s.id}" data-act="sfJump" data-id="${s.id}">${esc(s.name)}</a></th><td class="small pc-muted">${esc(s.whoLabel || s.who.join(', '))}</td>${STAGES.map((st) => `<td>${cell(s.cover[st])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
  <div class="sf-grid">${SURFACES.map((s) => `<article class="sf-card" id="sf-${s.id}">
    <div class="pc-row-flex"><div class="pc-int__logo sf-ic">${ic(s.icon)}</div><div style="min-width:0"><div class="pc-int__name">${esc(s.name)}</div>${s.sub ? `<div class="small pc-muted pc-mono">${esc(s.sub)}</div>` : ''}</div><span class="pc-spacer"></span>${badge(...SFS[s.state])}</div>
    <div class="sf-who"><span class="label pc-muted">FOR</span>${s.who.map((w) => `<span class="pc-chip">${esc(w)}</span>`).join('')}</div>
    <p class="sf-job">${esc(s.job)}</p>
    <ul class="sf-does">${s.does.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
    <div class="pc-row-flex sf-foot">${sfGo(s, s.state === 'demo')}</div></article>`).join('')}</div>`;
}

/* Rules files: what a repo gets for one approved design, for agents and people without MCP */
function rulesFiles(t) {
  const req = [], notes = [];
  t.solution.blocks.forEach((b) => {
    if (b.t === 'text' && b.v.trim()) req.push(`${b.title}: ${b.v.replace(/\s*\n+\s*/g, ' ').trim()}`);
    if (b.t === 'checklist') (b.todos || []).forEach((x) => x.text.trim() && req.push(x.text.trim()));
    if (b.t === 'callout' && b.v.trim()) notes.push(b.v.replace(/\s*\n+\s*/g, ' ').trim());
  });
  const dirs = [...new Set((t.files.length ? t.files : t.repos.map((r) => r + '/src/x')).map((f) => f.split('/').slice(0, -1).join('/') + '/**'))];
  return {
    'AGENTS.md': [`# Agent instructions`, `<!-- Written by PreCode from an approved design. Do not edit by hand: changes come from the design. -->`, '',
      `## ${t.id}: ${t.title}`, `Approved by ${U(t.approvedBy || t.reviewer).name} on ${isoDate(t.approvedAt || Date.now())}. Branch: ${branchFor(t)}`, '',
      '## Requirements', ...req.map((r, i) => `${i + 1}. ${r}`), '',
      ...(notes.length ? ['## Constraints', ...notes.map((n) => `- ${n}`), ''] : []),
      '## Files in scope', ...(t.files.length ? t.files : t.repos).map((f) => `- ${f}`), '',
      '## When the design does not fit', 'Stop. Do not work around it. Raise a Circuit Breaker delta that says what has to change and why:', '', '    npx @precode/cli delta "<what changes and why>"', '',
      'The design reviewer approves or rejects it. The merge check stays red until they do.'].join('\n'),
    '.cursor/rules/precode.mdc': ['---', `description: Approved PreCode design ${t.id}. Use when editing the files it covers.`, `globs: ${dirs.join(', ')}`, 'alwaysApply: false', '---',
      `Follow the approved design for ${t.id} in AGENTS.md. Treat its requirements as the spec and its constraints as hard rules.`,
      'If a change would leave the design, stop and raise a Circuit Breaker delta instead of guessing.'].join('\n'),
    '.pre-commit-config.yaml': ['repos:', '  - repo: local', '    hooks:',
      '      - id: precode-scope', '        name: PreCode · changed files stay inside the approved design', `        entry: npx @precode/cli check scope --task ${t.id}`, '        language: system', '        pass_filenames: true', '',
      '      - id: precode-deltas', '        name: PreCode · no unapproved Circuit Breaker deltas', `        entry: npx @precode/cli check deltas --task ${t.id}`, '        language: system', '        pass_filenames: false', '        stages: [pre-push]'].join('\n')
  };
}
const rulesTasks = () => S.tasks.filter((t) => ['approved', 'inprogress'].includes(t.status));
function rulesModal() {
  const ts = rulesTasks(); if (!ts.length) { toast('No approved designs to write rules files from.'); return; }
  const r = ui.rules = ui.rules || { task: ts[0].id, file: 'AGENTS.md' };
  if (!ts.some((t) => t.id === r.task)) r.task = ts[0].id;
  const files = rulesFiles(TK(r.task)), body = files[r.file];
  modal('Rules files and git hooks', `<div class="pc-card__body stack-sm">
    <p class="small pc-muted" style="margin:0">Zero-install handoff: PreCode commits these to the branch when a design is approved. Agents without MCP read them, and the hooks run the same scope check as CI, locally.</p>
    <div class="pc-row-flex" style="flex-wrap:wrap"><label class="small pc-muted" for="rtask">Design</label><select id="rtask" class="pc-select" data-bind="rulestask">${ts.map((t) => opt(t.id, `${t.id} · ${t.title}`, t.id === r.task)).join('')}</select></div>
    <div class="pc-tabs" role="tablist">${Object.keys(files).map((f) => `<button class="pc-tab pc-mono" style="font-size:12px" role="tab" aria-selected="${f === r.file}" data-act="rulesFile" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>
    <pre class="rules-pre">${esc(body)}</pre></div>`,
    `<span class="hint" style="flex:1">${tok(body)} tokens · regenerated when the design changes</span><button class="pc-btn" data-act="copy" data-text="${esc(body)}">${ic('copy')}Copy</button><button class="pc-btn pc-btn--primary" data-act="close">Done</button>`, true);
}

/* ---------- GitLab / GitHub app demo: the design check on a merge request ---------- */
const GLH = {
  gitlab: { name: 'GitLab', mr: 'merge request', MR: 'Merge request', sig: '!', pipe: 'Pipeline', ov: 'Overview', ch: 'Changes', merge: 'Merge', req: 'Required by the approval rules on main', tag: 'external status check' },
  github: { name: 'GitHub', mr: 'pull request', MR: 'Pull request', sig: '#', pipe: 'Checks', ov: 'Conversation', ch: 'Files changed', merge: 'Merge pull request', req: 'Required by branch protection on main', tag: 'required status check' }
};
/* Mock diffs and findings for the seeded pull requests. Line rows: [sign, code, findingId?] */
const GL_MR = {
  'rider-api#57': { sha: '4e1c9a2', pipe: 1482, desc: 'Adds cursor pagination to `GET /orders/nearby` so the rider app loads open orders a page at a time instead of all at once.', files: [
    { path: 'rider-api/src/orders/nearby.ts', at: 8, lines: [[' ', 'export async function nearby(req: Request) {'], [' ', '  const pos = parsePosition(req.query);'], ['-', '  const orders = await db.orders.within(pos, 10_000);'], ['-', '  return orders.map(toCard);'], ['+', '  const cursor = decodeCursor(req.query.cursor);'], ['+', '  const PAGE_SIZE = 20;', 'f1'], ['+', '  const page = await db.orders.within(pos, 10_000, { after: cursor, limit: PAGE_SIZE });'], ['+', '  const next = page.length === PAGE_SIZE ? encodeCursor(page.at(-1)) : null;'], ['+', '  return { items: await Promise.all(page.map(toCard)), next };'], [' ', '}']] },
    { path: 'rider-api/src/orders/card.ts', at: 3, lines: [['-', 'export function toCard(o: Order): OrderCard {'], ['+', 'export async function toCard(o: Order): Promise<OrderCard> {'], [' ', '  return {'], [' ', '    id: o.id,'], [' ', '    distanceM: o.distanceM,'], ['-', '    photoUrl: cdnUrl(o.restaurant.photoKey),'], ['+', '    photo: await storage.read(o.restaurant.photoKey), // base64 bytes', 'f2'], [' ', '  };'], [' ', '}']] },
    { path: 'rider-api/docs/api.md', at: 40, lines: [[' ', '## GET /orders/nearby'], ['+', '`cursor` (optional): the `next` value from the previous page.'], ['+', 'Returns up to 20 orders, nearest first.']] }],
    findings: [
      { id: 'f1', ref: 'API change', rule: 'API contract', file: 'rider-api/src/orders/nearby.ts', title: 'Page size is 20, not 15', text: 'The approved design returns at most 15 orders per page. This change returns 20.', drift: 'dr1',
        plan: 'Return at most 15 orders per page, nearest first.', code: ['const PAGE_SIZE = 20;'], fix: [['-', '  const PAGE_SIZE = 20;'], ['+', '  const PAGE_SIZE = 15;']] },
      { id: 'f2', ref: 'API change', rule: 'API contract', file: 'rider-api/src/orders/card.ts', title: 'Photos returned as inline bytes', text: 'The design says restaurant photos are returned as URLs, never inline bytes. This change reads each image and puts it in the response.',
        plan: 'Restaurant photos are returned as URLs, never inline bytes.', code: ['photo: await storage.read(o.restaurant.photoKey), // base64 bytes'], fix: [['-', '    photo: await storage.read(o.restaurant.photoKey), // base64 bytes'], ['+', '    photoUrl: cdnUrl(o.restaurant.photoKey),']] },
      { id: 'f3', ref: 'Done when', rule: 'Acceptance criteria', sev: 'advisory', file: null, title: 'No load test for 400 open orders', text: 'The “Done when” list asks for a load test with 400 open orders. Nothing in this merge request adds one.',
        plan: 'Load test with 400 open orders.', code: null }],
    coverage: [{ text: '`cursor` argument on `GET /orders/nearby`' }, { text: 'At most 15 orders per page', f: 'f1' }, { text: 'Nearest first' }, { text: 'Photos as URLs, never inline bytes', f: 'f2' }, { text: 'Cursor documented in the API reference' }, { text: 'Load test with 400 open orders', f: 'f3' }, { text: 'Scrolls at 60 fps on a 3 GB phone', manual: true }] },
  'delivery-api#44': { sha: 'a91f2c4', pipe: 1479, commits: [{ sha: '9b07d3e', msg: 'feat: keep attempts on the order, return to the hub after the third failure', ago: 5 * 36e5, ok: true }, { sha: 'a91f2c4', msg: 'chore: expose the attempt count for the support tool', ago: 40 * 6e4 }], desc: 'Keeps the attempt count on the order, offers up to two re-attempts and returns the parcel to the hub after the third failure.', files: [
    { path: 'delivery-api/src/orders/reattempt.ts', at: 1, lines: [['+', 'const MAX_ATTEMPTS = 3;'], ['+', ''], ['+', 'export function nextAction(order: Order): "reattempt" | "return" {'], ['+', '  return order.attempts >= MAX_ATTEMPTS ? "return" : "reattempt";'], ['+', '}'], ['+', ''], ['+', 'export function onAddressChange(order: Order): Order {'], ['+', '  return { ...order, attempts: 0 };'], ['+', '}']] },
    { path: 'delivery-api/src/orders/serialize.ts', commit: 'a91f2c4', at: 18, lines: [[' ', 'export const toPublicOrder = (o: Order) => ({'], [' ', '  id: o.id,'], [' ', '  status: o.status,'], [' ', '  eta: o.eta,'], ['+', '  attemptCount: o.attempts,', 'f1'], [' ', '});']] }],
    findings: [{ id: 'f1', ref: 'Constraint', rule: 'Out of scope', kind: 'scope', commit: 'a91f2c4', file: 'delivery-api/src/orders/serialize.ts', title: 'New commit left the plan, no drift logged', text: 'Commit `a91f2c4` changes `serialize.ts`, which the approved plan does not list, and adds `attemptCount` to the public Order response. Nothing was logged as a drift on the task before the push.',
      plan: 'Do not change the public `Order` response shape. The seller dashboards depend on it.', code: ['attemptCount: o.attempts,'], fix: [['-', '  attemptCount: o.attempts,']] }] },
  'policy-api#12': { sha: 'e3d1b70', pipe: 1495, noplan: true, trivialOk: true, desc: 'Retries the renewal reminder SMS up to three times with backoff when the gateway times out. Hotfix for the failures support saw this morning.', files: [
    { path: 'policy-api/src/reminders/sms.ts', at: 22, lines: [[' ', 'export async function sendReminder(p: Policy) {'], ['-', '  return gateway.send(p.phone, reminderText(p));'], ['+', '  return withRetry(() => gateway.send(p.phone, reminderText(p)), {'], ['+', '    attempts: 3,'], ['+', '    backoffMs: 2_000,'], ['+', '    retryOn: (e) => e.code === "ETIMEDOUT",'], ['+', '  });'], [' ', '}']] },
    { path: 'policy-api/src/lib/retry.ts', at: 1, lines: [['+', 'export async function withRetry<T>(fn: () => Promise<T>, o: RetryOptions): Promise<T> {'], ['+', '  for (let i = 1; ; i++) {'], ['+', '    try { return await fn(); }'], ['+', '    catch (e) { if (i >= o.attempts || !o.retryOn(e)) throw e; await sleep(o.backoffMs * i); }'], ['+', '  }'], ['+', '}']] }],
    findings: [] },
  'payments-api#318': { sha: 'c51f80a', pipe: 1490, desc: 'Token bucket per merchant on the payment status endpoint. Overflow gets a 429 with Retry-After.', files: [
    { path: 'payments-api/src/status/limiter.ts', at: 1, lines: [['+', 'import { TokenBucket } from "../lib/bucket";'], ['+', ''], ['+', 'const buckets = new Map<string, TokenBucket>();'], ['+', 'const RATE = { tokens: 50, perMs: 10_000 };'], ['+', ''], ['+', 'export function limit(merchantId: string) {'], ['+', '  if (!buckets.has(merchantId)) buckets.set(merchantId, new TokenBucket(RATE));'], ['+', '  const b = buckets.get(merchantId)!;'], ['+', '  return b.take() ? { ok: true } : { ok: false, retryAfter: b.secondsUntilNext() };'], ['+', '}']] },
    { path: 'payments-api/src/status/handler.ts', at: 12, lines: [[' ', 'router.get("/status/:txn", async (req, res) => {'], ['+', '  const r = limit(req.merchant.id);'], ['+', '  if (!r.ok) return res.status(429).set("Retry-After", String(Math.ceil(r.retryAfter))).end();'], [' ', '  res.json(await statusOf(req.params.txn));'], [' ', '});']] }],
    findings: [] }
};
/* Finding states. [label, badge kind, blocks the merge] */
const GFS = { unplanned: ['Not in the design', 'rejected', true], revert: ['Revert requested', 'rejected', true], delta: ['Delta awaiting approval', 'pending', true], accepted: ['Delta approved', 'approved', false], fixed: ['Fixed', 'approved', false], match: ['Matches', 'approved', false] };
const GSEC = { unplanned: ['Drifted', 'rejected'], revert: ['Revert requested', 'rejected'], delta: ['Delta pending', 'pending'], accepted: ['Delta approved', 'approved'], fixed: ['Fixed', 'approved'], match: ['Matches', 'approved'] };
const GORDER = ['unplanned', 'revert', 'delta', 'accepted', 'fixed', 'match'];
const glPrs = () => S.prs.filter((p) => GL_MR[p.id]);
const glNum = (pr) => pr.id.split('#')[1];
const glKey = (pr, f) => pr.id + '/' + f.id;
const glAuthor = (pr) => S.me === pr.author || U(S.me).role === 'Admin';
const glDesigner = (t) => S.me === t.reviewer || S.me === t.creator || U(S.me).role === 'Admin';
function glSt(pr, f) {
  const g = glOf(), t = TK(pr.task);
  if (g.fixed[glKey(pr, f)]) return 'fixed';
  const did = g.raised[glKey(pr, f)] || f.drift, d = did && t && driftOf(t).find((x) => x.id === did);
  if (!d) return 'unplanned';
  return d.status === 'accepted' ? 'accepted' : d.status === 'revert' ? 'revert' : 'delta';
}
/* A merge request has a plan when it links a task whose solution is approved. Without one the check only warns. */
const glPlanned = (pr) => { const t = TK(pr.task); return !!t && ['approved', 'inprogress', 'done'].includes(t.status); };
const glBlocking = (pr) => glPlanned(pr) ? GL_MR[pr.id].findings.filter((f) => f.sev !== 'advisory' && GFS[glSt(pr, f)][2]) : [];
const glCheck = (pr) => ui.gl.running === pr.id ? 'running' : !glPlanned(pr) ? (glOf().trivial[pr.id] ? 'passed' : 'warn') : glBlocking(pr).length ? 'failed' : 'passed';
const glSync = (pr) => { if (pr.status === 'merged') return; const n = glBlocking(pr).length, w = glCheck(pr) === 'warn'; pr.status = n ? 'failed' : pr.status === 'failed' ? 'open' : pr.status; pr.checks = n ? '1 failing' : w ? '1 warning' : 'passing'; };
/* Finding label and tone: the same state reads differently for a scope drift, a contradiction and an advisory gap */
const glLbl = (f, st) => st !== 'unplanned' ? GFS[st][0] : f.kind === 'scope' ? 'Drift not logged' : f.sev === 'advisory' ? 'Advisory' : 'Differs from plan';
const glTone = (f, st) => st === 'unplanned' && f.sev === 'advisory' ? 'pending' : GFS[st][1];
function glOf() {
  if (!S.gl) { S.gl = { fixed: {}, raised: {}, runs: {}, trivial: {} }; glPrs().forEach((p) => { S.gl.runs[p.id] = p.at; glSync(p); }); }
  S.gl.trivial = S.gl.trivial || {};
  return S.gl;
}
const glCur = () => { const ps = glPrs(); return ps.find((p) => p.id === ui.gl.pr) || ps.find((p) => p.status !== 'merged' && glBlocking(p).length) || ps.find((p) => p.status !== 'merged') || ps[0]; };
const glIcon = (st) => st === 'warn' ? `<span class="gl-st gl-st--warn" title="Passed with a warning">!</span>` : st === 'passed' ? `<span class="gl-st gl-st--ok" title="Passed">${ic('check')}</span>` : st === 'failed' ? `<span class="gl-st gl-st--bad" title="Failed">${ic('x')}</span>` : st === 'running' ? '<span class="gl-st gl-st--run" title="Running"></span>' : '<span class="gl-st" title="Skipped"></span>';
function glRows(file) { let o = file.at, n = file.at; return file.lines.map(([s, code, fid]) => ({ s, code, fid, o: s === '+' ? '' : o++, n: s === '-' ? '' : n++ })); }
const glLine = (pr, f) => { const file = GL_MR[pr.id].files.find((x) => x.path === f.file); const r = file && glRows(file).find((x) => x.fid === f.id); return r ? r.n : ''; };
function glFindingActs(pr, t, f) {
  const st = glSt(pr, f), a = glAuthor(pr), d = glDesigner(t), merged = pr.status === 'merged';
  if (merged) return '';
  const dis = (ok, who) => ok ? '' : ` disabled title="Only ${who} can do this. Switch person in the sidebar."`;
  const scope = f.kind === 'scope';
  const fix = `<button class="pc-btn pc-btn--sm" data-act="glFix" data-f="${f.id}"${dis(a, 'the author')}>${ic('branch')}${scope ? 'Revert the commit' : 'Push a fix'}</button>`;
  const sug = f.fix ? `<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="glSuggest" data-f="${f.id}">${ic('sparkle')}Suggest fix</button>` : '';
  if (st === 'unplanned') return `${fix}<button class="pc-btn pc-btn--sm" data-act="glRaise" data-f="${f.id}"${dis(a, 'the author')}>${ic('flag')}${scope ? 'Log as drift now' : 'Raise Circuit Breaker delta'}</button>${sug}`;
  if (st === 'delta') return `<button class="pc-btn pc-btn--sm" data-act="glDelta" data-f="${f.id}" data-v="accepted"${dis(d, 'the design reviewer')}>${ic('check')}Approve delta</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="glDelta" data-f="${f.id}" data-v="revert"${dis(d, 'the design reviewer')}>Revert to design</button>`;
  if (st === 'revert') return fix + sug;
  return '';
}
/* Plan says / Code does: the approved sentence next to the lines that contradict it */
function glSplit(t, f) {
  if (!f.plan) return '';
  const b = t && t.solution.blocks.find((x) => x.title === f.ref);
  return `<div class="gl-split"><div class="gl-split__col"><div class="label pc-muted">PLAN SAYS${b ? ` · <a href="#task-${esc(t.id)}">${esc(f.ref)}</a>` : ''}</div><blockquote>${rich(f.plan)}</blockquote></div>
    <div class="gl-split__col"><div class="label pc-muted">CODE DOES${f.file ? ` · <span class="pc-mono">${esc(f.file.split('/').pop())}</span>` : ''}</div>${f.code ? `<pre class="gl-split__code">${f.code.map((l) => esc(l)).join('\n')}</pre>` : '<div class="small pc-muted gl-split__none">Not found anywhere in this change.</div>'}</div></div>`;
}
function glFinding(pr, t, f, inDiff) {
  const st = glSt(pr, f), l = glLbl(f, st), k = glTone(f, st), g = glOf();
  const did = g.raised[glKey(pr, f)] || f.drift, d = did && driftOf(t).find((x) => x.id === did);
  const sub = st === 'fixed' ? `${f.kind === 'scope' ? 'Reverted' : 'Fixed'} in <span class="pc-mono">${esc(g.fixed[glKey(pr, f)])}</span>.` : d ? `${d.late ? 'Logged after the check caught it' : 'Delta'} by ${esc(first(d.by))}: “${rich(d.text)}”` : '';
  const acts = glFindingActs(pr, t, f), open = !['fixed', 'accepted', 'match'].includes(st);
  return `<div class="gl-find gl-find--${k}">
    <div class="pc-row-flex" style="flex-wrap:wrap;gap:6px">${badge(l, k)}<b class="small">${esc(f.title)}</b>${inDiff || !f.file ? '' : `<a class="pc-mono small" href="#gitlab" data-act="glTab" data-k="changes">${esc(f.file.split('/').pop())}:${glLine(pr, f)}</a>`}<span class="pc-spacer"></span>${f.rule ? `<span class="pc-chip">${esc(f.rule)}</span>` : `<span class="pc-chip">${esc(f.ref)}</span>`}${f.sev === 'advisory' ? '<span class="pc-chip">Does not block</span>' : ''}</div>
    <div class="small">${rich(f.text)}</div>${open && !inDiff ? glSplit(t, f) : ''}${sub ? `<div class="small pc-muted">${sub}</div>` : ''}
    ${acts ? `<div class="pc-row-flex" style="flex-wrap:wrap">${acts}</div>` : ''}</div>`;
}
function glSections(pr, t) {
  const fs = GL_MR[pr.id].findings;
  return t.solution.blocks.filter((b) => b.t !== 'media').map((b) => {
    const sts = fs.filter((f) => f.ref === b.title).map((f) => glSt(pr, f));
    const st = sts.sort((x, y) => GORDER.indexOf(x) - GORDER.indexOf(y))[0] || 'match';
    return `<li class="gl-sec"><span class="pc-chip">${esc(SEC[b.t] ? SEC[b.t][0] : b.t)}</span><span style="flex:1;min-width:0">${esc(b.title)}</span>${sts.length > 1 ? `<span class="small pc-muted">${sts.length} findings</span>` : ''}${badge(...GSEC[st])}</li>`;
  }).join('');
}
/* Commits on the merge request, each with the check result it got */
function glCommits(pr, mr) {
  if (!mr.commits) return '';
  const st = glCheck(pr);
  return `<section class="gl-box" aria-label="Commits"><div class="gl-box__head">${ic('git')}<b>Commits</b><span class="pc-count">${mr.commits.length}</span><span class="pc-spacer"></span><span class="small pc-muted">Every push re-runs the design check</span></div>
    <ul class="gl-jobs">${mr.commits.map((c, i) => { const last = i === mr.commits.length - 1, s = last ? st : 'passed';
      return `<li>${glIcon(s)}<span class="pc-mono">${esc(c.sha)}</span><span class="small" style="flex:1;min-width:0">${esc(c.msg)}</span>${last && s === 'failed' ? badge('New since the last pass', 'pending') : ''}<span class="small pc-muted">${esc(first(pr.author))} · ${ago(Date.now() - c.ago)}</span></li>`; }).join('')}</ul></section>`;
}
/* Coverage: each statement in the plan, and whether the code covers it, drifts from it, or skips it */
function glCoverage(pr, mr) {
  if (!mr.coverage) return '';
  const fOf = (id) => mr.findings.find((f) => f.id === id);
  const items = mr.coverage.map((c) => { if (c.manual) return [c, 'manual']; const f = c.f && fOf(c.f); if (!f) return [c, 'covered']; const st = glSt(pr, f); return [c, ['fixed', 'accepted', 'match'].includes(st) ? 'covered' : f.sev === 'advisory' ? 'missing' : 'drifted']; });
  const n = (k) => items.filter((x) => x[1] === k).length, tot = items.length;
  const CV = { covered: ['Covered', 'approved', 'check'], drifted: ['Drifted', 'rejected', 'x'], missing: ['Not implemented', 'pending', 'warn'], manual: ['Check by hand', '', 'q'] };
  return `<div class="gl-cov"><div class="pc-row-flex" style="flex-wrap:wrap"><b class="small">${n('covered')} of ${tot} plan items covered</b><span class="small pc-muted">${[['drifted', 'drifted'], ['missing', 'not implemented'], ['manual', 'to check by hand']].filter(([k]) => n(k)).map(([k, w]) => `${n(k)} ${w}`).join(' · ')}</span></div>
    <div class="gl-cov__bar" role="img" aria-label="${n('covered')} covered, ${n('drifted')} drifted, ${n('missing')} not implemented, ${n('manual')} to check by hand">${['covered', 'drifted', 'missing', 'manual'].filter((k) => n(k)).map((k) => `<span class="gl-cov__seg gl-cov__seg--${k}" style="flex:${n(k)}"></span>`).join('')}</div>
    <ul class="gl-cov__list">${items.map(([c, k]) => `<li class="gl-cov__item gl-cov__item--${k}">${ic(CV[k][2])}<span style="flex:1;min-width:0">${rich(c.text)}</span><span class="small pc-muted">${CV[k][0]}</span></li>`).join('')}</ul></div>`;
}
/* Plan scope: files the plan lists, and files a commit touched outside it */
function glScope(pr, t, mr) {
  const sf = mr.findings.filter((f) => f.kind === 'scope'); if (!sf.length) return '';
  const touched = mr.files.map((x) => x.path), planned = t.files;
  const outside = touched.filter((x) => !planned.includes(x));
  return `<div class="gl-scope"><div class="gl-scope__col"><div class="label pc-muted">IN THE PLAN</div>${planned.map((x) => `<div class="gl-scope__f">${touched.includes(x) ? ic('check') : '<i></i>'}<span class="pc-mono">${esc(x)}</span></div>`).join('')}</div>
    <div class="gl-scope__col gl-scope__col--out"><div class="label pc-muted">TOUCHED OUTSIDE THE PLAN</div>${outside.map((x) => { const fl = mr.files.find((y) => y.path === x), f = sf.find((q) => q.file === x), st = f ? glSt(pr, f) : 'match';
      return `<div class="gl-scope__f">${['fixed', 'accepted'].includes(st) ? ic('check') : ic('warn')}<span class="pc-mono">${esc(x)}</span>${fl && fl.commit ? `<span class="small pc-muted">in ${esc(fl.commit)}</span>` : ''}${badge(glLbl(f || {}, st), glTone(f || {}, st))}</div>`; }).join('') || '<span class="small pc-muted">None</span>'}</div></div>`;
}
/* No plan: the commit links no approved task. The check warns, never blocks, and offers three ways out. */
function glNoPlan(pr, t, h) {
  const mr = GL_MR[pr.id], g = glOf(), st = glCheck(pr), triv = g.trivial[pr.id], au = glAuthor(pr), p = P(pr.project);
  const dis = au ? '' : ' disabled title="Only the author can do this. Switch person in the sidebar."';
  const why = triv ? `Marked as trivial by ${esc(U(triv).name)}. Leads still see it in the team report.` : t ? `Linked to <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a>, but its plan is ${esc(ST[t.status][0].toLowerCase())}, not approved. The check passes once ${esc(U(t.reviewer).name)} approves it.` : `Branch <span class="pc-mono">${esc(pr.branch)}</span> and commit <span class="pc-mono">${esc(mr.sha)}</span> don't reference a PreCode task.`;
  const jobs = [['build', 'build', '58s', 'passed'], ['test', 'test', '2m 05s', 'passed'], ['precode/design-check', h.tag, st === 'running' ? 'running' : '4s', st]];
  return `<div class="gl-desc">${rich(mr.desc)}<p class="small pc-muted" style="margin:8px 0 0">No linked task</p></div>
    <section class="gl-box" aria-label="${h.pipe}">
      <div class="gl-box__head">${glIcon(st)}<b>${h.pipe} #${mr.pipe} ${st === 'running' ? 'running' : st === 'warn' ? 'passed with warnings' : 'passed'}</b><span class="small pc-muted">for <span class="pc-mono">${esc(mr.sha)}</span> · ${ago(g.runs[pr.id] || pr.at)}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="glRun"${st === 'running' ? ' disabled' : ''}>${ic('refresh')}Re-run design check</button></div>
      <ul class="gl-jobs">${jobs.map(([n, stage, dur, s]) => `<li>${glIcon(s)}<span class="pc-mono">${esc(n)}</span><span class="small pc-muted">${esc(stage)}</span>${n.startsWith('precode') ? badge('Warn only', 'plain') : ''}<span class="pc-spacer"></span><span class="small pc-muted">${dur}</span></li>`).join('')}</ul>
    </section>
    ${pr.status === 'merged' ? `<div class="gl-merge gl-merge--done">${glIcon('passed')}<div style="flex:1"><b>Merged</b><div class="small pc-muted">by ${esc(U(pr.mergedBy || pr.author).name)} ${pr.mergedAt ? ago(pr.mergedAt) : ''}${st === 'warn' ? ' · without a plan, shown to leads' : ''}</div></div></div>`
      : `<div class="gl-merge${st === 'warn' ? ' gl-merge--warn' : ' gl-merge--ok'}">${glIcon(st === 'warn' ? 'warn' : 'passed')}<div style="flex:1"><b>${st === 'warn' ? 'Ready to merge, with a warning' : 'Ready to merge'}</b><div class="small pc-muted">${st === 'warn' ? 'Unplanned work never blocks the merge. It shows up for leads in the team report.' : 'The warning is resolved.'}</div></div><button class="pc-btn pc-btn--primary" data-act="glMerge">${h.merge}</button></div>`}
    <div class="gl-thread"><div class="gl-note"><span class="gl-bot" aria-hidden="true"><span class="pc-nav__mark"></span></span><div class="gl-note__main">
      <div class="gl-note__head"><b>PreCode</b>${badge('Bot', 'plain')}<span class="small pc-muted">commented · edited ${ago(g.runs[pr.id] || pr.at)}</span></div>
      <div class="gl-note__body">
        <p>${st === 'warn' ? badge('Warning', 'pending') + ' This commit isn’t linked to an approved PreCode plan.' : badge('Resolved', 'approved') + ' The warning is resolved.'}</p>
        <p class="small">${why}</p>
        ${st === 'warn' && pr.status !== 'merged' ? `<div class="gl-ways">
          <div class="gl-way"><b class="small">Link to an existing task</b><span class="small pc-muted">If a plan in ${esc(p.name)} already covers this.</span><button class="pc-btn pc-btn--sm" data-act="glLink"${dis}>${ic('tasks')}Link a task</button></div>
          <div class="gl-way"><b class="small">Create a plan from this commit</b><span class="small pc-muted">Drafts a task from the diff for ${esc(U(leadsOf(p)[0]).name)} to review.</span><button class="pc-btn pc-btn--sm" data-act="glPlan"${dis}${t ? ' disabled title="Already linked to a task"' : ''}>${ic('plus')}Draft a plan</button></div>
          <div class="gl-way"><b class="small">Mark as trivial</b><span class="small pc-muted">${mr.trivialOk ? `Allowed: ${esc(pr.diff)}, no API or schema files.` : 'Not allowed: this touches an API or schema file.'}</span><button class="pc-btn pc-btn--sm" data-act="glTrivial"${mr.trivialOk ? dis : ' disabled'}>${ic('check')}Mark trivial</button></div></div>` : ''}
        <p class="hint" style="margin:0">Policy: unplanned commits warn and never block the merge. Leads see every one in the team report.</p>
      </div></div></div></div>`;
}
function glOverview(pr, t, h) {
  const mr = GL_MR[pr.id], st = glCheck(pr), block = glBlocking(pr), merged = pr.status === 'merged';
  const pipeSt = st === 'running' ? 'running' : st;
  const jobs = [['build', 'build', '1m 12s', 'passed'], ['test', 'test', '3m 40s', 'passed'], ['precode/design-check', h.tag, st === 'running' ? 'running' : '9s', st]];
  const accepted = mr.findings.filter((f) => glSt(pr, f) === 'accepted').length;
  const mergeBox = merged ? `<div class="gl-merge gl-merge--done">${glIcon('passed')}<div style="flex:1"><b>Merged</b><div class="small pc-muted">by ${esc(U(pr.mergedBy || pr.author).name)} ${pr.mergedAt ? ago(pr.mergedAt) : ''} · ${esc(t.id)} is done</div></div></div>`
    : st === 'running' ? `<div class="gl-merge">${glIcon('running')}<div style="flex:1"><b>Checking the change against the design</b><div class="small pc-muted">Merge is blocked until the required check finishes.</div></div><button class="pc-btn pc-btn--primary" disabled>${h.merge}</button></div>`
    : block.length ? `<div class="gl-merge gl-merge--bad">${glIcon('failed')}<div style="flex:1"><b>Merge blocked: the design check failed</b><div class="small pc-muted">${plural(block.length, 'finding')} need${block.length === 1 ? 's' : ''} a fix, or a Circuit Breaker delta the design reviewer approves.</div></div><button class="pc-btn pc-btn--primary" disabled>${h.merge}</button></div>`
    : `<div class="gl-merge gl-merge--ok">${glIcon('passed')}<div style="flex:1"><b>Ready to merge</b><div class="small pc-muted">The change matches the approved design${accepted ? `, with ${plural(accepted, 'approved delta')}` : ''}.</div></div><button class="pc-btn pc-btn--primary" data-act="glMerge">${h.merge}</button></div>`;
  return `<div class="gl-desc">${rich(mr.desc)}<p class="small" style="margin:8px 0 0">Implements <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a> · ${esc(t.title)}</p></div>
    ${glCommits(pr, mr)}
    <section class="gl-box" aria-label="${h.pipe}">
      <div class="gl-box__head">${glIcon(pipeSt)}<b>${h.pipe} #${mr.pipe} ${pipeSt === 'running' ? 'running' : pipeSt}</b><span class="small pc-muted">for <span class="pc-mono">${esc(mr.sha)}</span> · ${ago(glOf().runs[pr.id] || pr.at)}</span><span class="pc-spacer"></span>${merged ? '' : `<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="glRun"${st === 'running' ? ' disabled' : ''}>${ic('refresh')}Re-run design check</button>`}</div>
      <ul class="gl-jobs">${jobs.map(([n, stage, dur, s]) => `<li>${glIcon(s)}<span class="pc-mono">${esc(n)}</span><span class="small pc-muted">${esc(stage)}</span>${n.startsWith('precode') ? badge('Required', 'plain') : ''}<span class="pc-spacer"></span><span class="small pc-muted">${dur}</span></li>`).join('')}</ul>
      <div class="gl-box__sub"><div class="label pc-muted">COMPARED WITH THE APPROVED DESIGN</div>${glCoverage(pr, mr)}<ul class="gl-secs">${glSections(pr, t)}</ul>${glScope(pr, t, mr)}<div class="hint">${esc(h.req)}. Runs on every push and whenever a delta is approved or rejected.</div></div>
    </section>
    ${mergeBox}
    <div class="gl-thread">
      <div class="gl-note"><span class="gl-bot" aria-hidden="true"><span class="pc-nav__mark"></span></span><div class="gl-note__main">
        <div class="gl-note__head"><b>PreCode</b>${badge('Bot', 'plain')}<span class="small pc-muted">commented · edited ${ago(glOf().runs[pr.id] || pr.at)}</span></div>
        <div class="gl-note__body">
          <p>Compared this ${h.mr} with the approved design for <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a>, approved by ${esc(U(t.approvedBy || t.reviewer).name.replace(/\.$/, ''))}.</p>
          <p>${st === 'running' ? badge('Running', 'pending') + ' Checking again…' : block.length ? `${badge('Failed', 'rejected')} ${plural(block.length, 'finding')} block${block.length === 1 ? 's' : ''} the merge.` : `${badge('Passed', 'approved')} Everything matches the design${accepted ? `, including ${plural(accepted, 'approved delta')}` : ''}.`}</p>
          ${mr.findings.length ? mr.findings.map((f) => glFinding(pr, t, f)).join('') : '<p class="small pc-muted">No findings. Every changed file sits inside the design and follows its constraints.</p>'}
          <p class="hint" style="margin:0">Fix the code and push, or raise a Circuit Breaker delta so the design reviewer can change the plan. Reply <span class="pc-mono">@precode why</span> on a line to see the reasoning behind it.</p>
        </div></div></div>
      ${(pr.notes || []).map((n) => `<div class="gl-note">${av(n.by)}<div class="gl-note__main"><div class="gl-note__head"><b>${esc(U(n.by).name)}</b><span class="small pc-muted">${ago(n.at)}</span></div><div class="gl-note__body">${rich(n.text)}</div></div></div>`).join('')}
    </div>`;
}
function glChanges(pr, t) {
  const mr = GL_MR[pr.id];
  return mr.files.map((file) => {
    const rows = glRows(file), add = rows.filter((r) => r.s === '+').length, del = rows.filter((r) => r.s === '-').length;
    const flagged = rows.some((r) => r.fid);
    return `<section class="gl-file"><div class="gl-file__head"><span class="pc-mono">${esc(file.path)}</span><span class="small" style="color:var(--approved)">+${add}</span><span class="small" style="color:var(--rejected)">−${del}</span><span class="pc-spacer"></span>${!glPlanned(pr) ? badge('No plan', 'pending') : flagged ? badge(file.commit ? 'Outside the plan' : 'PreCode finding', 'pending') : badge('In design', 'approved')}</div>
      <div class="gl-diff" role="table" aria-label="Diff of ${esc(file.path)}"><div class="gl-hunk" role="row">@@ -${file.at} +${file.at} @@</div>${rows.map((r) => {
        const f = r.fid && mr.findings.find((x) => x.id === r.fid);
        return `<div class="gl-ln gl-ln--${r.s === '+' ? 'add' : r.s === '-' ? 'del' : 'ctx'}${f ? ' gl-ln--flag gl-ln--' + glTone(f, glSt(pr, f)) : ''}" role="row"><span>${r.o}</span><span>${r.n}</span><code>${r.s === ' ' ? ' ' : r.s} ${esc(r.code)}</code></div>${f ? `<div class="gl-inline">${glFinding(pr, t, f, true)}</div>` : ''}`;
      }).join('')}</div></section>`;
  }).join('');
}
function vGitlab() {
  const pr = glCur(), h = GLH[ui.gl.host];
  if (!pr) return `<div class="pc-pagehead"><h1>${h.name} app</h1></div><div class="empty">No pull requests linked to tasks.</div>`;
  ui.gl.pr = pr.id;
  const t = TK(pr.task), planned = glPlanned(pr), mr = GL_MR[pr.id], p = P(pr.project || t.project), repo = pr.repo, ref = `${h.sig}${glNum(pr)}`;
  const files = mr.files.length, nf = glBlocking(pr).length, merged = pr.status === 'merged';
  const openDeltas = planned ? driftOf(t).filter((d) => d.kind === 'drift' && d.status === 'open').length : 0;
  const people = [[pr.author, `Author of this ${h.mr}`], planned ? [t.reviewer, 'Design reviewer'] : [leadsOf(p)[0], 'Project lead']].filter(([u], i, a) => a.findIndex(([v]) => v === u) === i);
  return `<div class="pc-pagehead"><h1>${h.name} app</h1>${badge('Demo')}<span class="pc-spacer"></span>
      <div class="seg" role="group" aria-label="Git host">${Object.entries(GLH).map(([k, x]) => `<button aria-pressed="${ui.gl.host === k}" data-act="glHost" data-k="${k}">${x.name}</button>`).join('')}</div>
      <a class="pc-btn" href="#surfaces">${ic('layout')}All surfaces</a>
    <p class="sub">How the app looks inside ${h.name}. A required status check compares each ${h.mr} with the approved design, comments on it, and blocks the merge on drift. Developers fix or raise a Circuit Breaker delta. The design reviewer approves the delta, here or in the web app.</p></div>
  ${glScenarios(pr)}
  <div class="pc-row-flex" style="flex-wrap:wrap"><label class="small pc-muted" for="glpr">${h.MR}</label><select id="glpr" class="pc-select pc-select--md" data-bind="glpr">${glPrs().map((x) => opt(x.id, `${x.repo} ${h.sig}${glNum(x)} · ${x.title} · ${x.status === 'merged' ? 'merged' : { passed: 'check passing', warn: 'warning: no plan', failed: 'check failing', running: 'running' }[glCheck(x)]}`, x.id === pr.id)).join('')}</select>
    <span class="pc-spacer"></span><span class="small pc-muted">Viewing as ${esc(U(S.me).name)}${S.me === pr.author ? ' (author)' : t && glDesigner(t) ? ' (design reviewer)' : ''}</span></div>
  <div class="gl-wrap"><div class="gl">
    <div class="gl__crumbs">${esc(p.client || p.name)} / <b>${esc(repo)}</b> / ${h.MR}s / ${ref}</div>
    <div class="gl__head">
      <h2 class="gl__title">${esc(pr.title)} <span class="pc-muted" style="font-weight:400">${ref}</span></h2>
      <div class="pc-row-flex" style="flex-wrap:wrap">${merged ? badge('Merged', 'approved') : badge('Open', 'review')}<span class="small pc-muted">${esc(U(pr.author).name)} requested to merge <span class="pc-mono gl-br">${esc(pr.branch || (t && (t.branch || branchFor(t))))}</span> into <span class="pc-mono gl-br">main</span> · ${ago(pr.at)}</span></div>
    </div>
    <div class="pc-tabs gl__tabs" role="tablist">${[['overview', h.ov, 0], ['changes', h.ch, files]].map(([k, l, n]) => `<button class="pc-tab" role="tab" aria-selected="${ui.gl.tab === k}" data-act="glTab" data-k="${k}">${l}${n ? `<span class="pc-count">${n}</span>` : ''}${k === 'changes' && nf && !merged ? `<span class="pc-count gl-warn" title="${plural(nf, 'blocking finding')}">${nf}</span>` : ''}</button>`).join('')}</div>
    <div class="gl__body">
      <div class="gl__main">${ui.gl.tab === 'changes' ? glChanges(pr, t) : planned ? glOverview(pr, t, h) : glNoPlan(pr, t, h)}</div>
      <aside class="gl__side" aria-label="${h.MR} details">
        ${planned ? `<div class="gl-side__sec"><div class="gl-side__head">Approved design</div>
          <a href="#task-${esc(t.id)}" class="pc-mono small">${esc(t.id)}</a><div class="small" style="font-weight:500">${esc(t.title)}</div>
          <div class="small pc-muted">Approved by ${esc(U(t.approvedBy || t.reviewer).name)}${t.approvedAt ? ' · ' + ago(t.approvedAt) : ''}</div>
          <div class="pc-row-flex" style="flex-wrap:wrap;gap:4px;margin-top:4px"><span class="pc-chip">${plural(t.solution.blocks.length, 'section')}</span>${openDeltas ? badge(plural(openDeltas, 'open delta'), 'pending') : badge('No open deltas', 'approved')}</div></div>`
        : `<div class="gl-side__sec"><div class="gl-side__head">Approved design</div>${t ? `<a href="#task-${esc(t.id)}" class="pc-mono small">${esc(t.id)}</a><div class="small" style="font-weight:500">${esc(t.title)}</div><div>${sb(t.status)}</div>` : `<div class="small">None linked</div>`}<div class="small pc-muted">${t ? 'Not approved yet' : 'No PreCode task references this branch or commit.'}</div></div>`}
        <div class="gl-side__sec"><div class="gl-side__head">People</div>${people.map(([u, r]) => `<div class="pc-row-flex" style="gap:8px">${av(u, true)}<div style="flex:1;min-width:0"><div class="small">${esc(U(u).name)}</div><div class="small pc-muted">${r}</div></div>${S.me === u ? '<span class="small pc-muted">you</span>' : `<button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="glAs" data-u="${u}">View as</button>`}</div>`).join('')}</div>
        <div class="gl-side__sec"><div class="gl-side__head">Merge rule</div><div class="small"><span class="pc-mono">precode/design-check</span> must pass.</div><div class="small pc-muted">${esc(h.req)}. Commits without a plan only warn.</div></div>
        <div class="gl-side__sec"><div class="gl-side__head">Labels</div><div class="pc-row-flex" style="flex-wrap:wrap;gap:4px">${(t ? t.labels : []).map((l) => `<span class="pc-chip">${esc(l)}</span>`).join('') || '<span class="small pc-muted">None</span>'}<span class="pc-chip">precode::${merged ? 'merged' : glCheck(pr) === 'warn' ? 'no-plan' : glCheck(pr)}</span></div></div>
      </aside>
    </div>
  </div></div>
  <div class="ide-notes">
    <div class="pc-stat"><div class="pc-stat__label">Checks</div><div class="pc-stat__value">Every push against the design</div><div class="pc-stat__note">Files outside the design, broken constraints and changed values, as one required status.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Comments</div><div class="pc-stat__value">One bot note, kept current</div><div class="pc-stat__note">Edited on each run instead of piling up. Findings also sit on the lines in ${h.ch}.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Blocks</div><div class="pc-stat__value">Merges that drift</div><div class="pc-stat__note">Until the author fixes it, or a Circuit Breaker delta is approved by the design reviewer.</div></div>
  </div>`;
}
ui.gl = { pr: null, tab: 'overview', host: 'gitlab', running: null };
/* The demo's four stories, in the order a presenter walks them */
const GL_SCN = [['policy-api#12', 'No plan', 'A hotfix pushed with no PreCode task'], ['delivery-api#44', 'Drift not logged', 'A new commit leaves the plan quietly'], ['rider-api#57', 'Differs from plan', 'The code contradicts the approved design'], ['payments-api#318', 'On plan', 'Everything matches']];
function glScenarios(pr) {
  return `<div class="gl-scn" role="group" aria-label="Demo scenarios">${GL_SCN.map(([id, l, d], i) => { const x = S.prs.find((q) => q.id === id); if (!x) return ''; const st = x.status === 'merged' ? 'passed' : glCheck(x);
    return `<button class="gl-scn__b" aria-pressed="${pr.id === id}" data-act="glScn" data-id="${esc(id)}"><span class="gl-scn__n">${i + 1}</span><span class="gl-scn__t"><b>${esc(l)}</b><span class="small pc-muted">${esc(d)}</span></span>${glIcon(st)}</button>`; }).join('')}
    <button class="pc-btn pc-btn--ghost pc-btn--sm gl-scn__replay" data-act="glReplay" title="Put this ${esc(GLH[ui.gl.host].mr)} back to its starting state and run the check again">${ic('reset')}Replay the push</button></div>`;
}
/* Check history: every run is recorded, and the lead's team report reads it */
const CK_RANK = { clean: 0, delta: 1, drift: 2, unlogged: 3, noplan: 4 };
function glResult(pr) {
  if (!glPlanned(pr)) return 'noplan';
  const sts = GL_MR[pr.id].findings.map((f) => [f, glSt(pr, f)]);
  if (sts.some(([f, st]) => f.kind === 'scope' && st === 'unplanned')) return 'unlogged';
  if (sts.some(([f, st]) => f.sev !== 'advisory' && ['unplanned', 'revert'].includes(st))) return 'drift';
  if (sts.some(([, st]) => ['delta', 'accepted'].includes(st))) return 'delta';
  return 'clean';
}
function recordCheck(pr, extra = {}) {
  const t = TK(pr.task), result = glResult(pr);
  const kinds = result === 'noplan' ? [] : GL_MR[pr.id].findings.filter((f) => f.rule && !['fixed', 'match'].includes(glSt(pr, f))).map((f) => f.rule);
  S.checks = S.checks || [];
  S.checks.push({ id: uid(), at: Date.now(), ref: pr.id, repo: pr.repo, project: pr.project || (t && t.project), author: pr.author, task: pr.task || null, result, kinds, resolution: result === 'noplan' ? null : extra.resolution || null, ...extra, live: true });
  if (t && result !== 'noplan') t.activity.push({ at: Date.now(), kind: 'check', text: `precode/design-check ${result === 'clean' || result === 'delta' && !glBlocking(pr).length ? 'passed' : 'failed'} on ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} · ${{ clean: 'matches the plan', delta: 'drift logged as a delta', drift: 'code differs from the plan', unlogged: 'drift not logged' }[result]}` });
}
const glRerun = (pr, msg, extra) => {
  ui.gl.running = pr.id; render();
  setTimeout(() => {
    ui.gl.running = null; glOf().runs[pr.id] = Date.now(); glSync(pr); recordCheck(pr, extra); commit();
    const n = glBlocking(pr).length;
    toast(msg || (glCheck(pr) === 'warn' ? 'Design check passed with a warning: no approved plan.' : n ? `Design check failed: ${plural(n, 'finding')} still block${n === 1 ? 's' : ''} the merge.` : 'Design check passed. The merge is unblocked.'));
  }, fast ? 60 : 900);
};
const glFind = (d) => { const pr = glCur(); return [pr, TK(pr.task), GL_MR[pr.id].findings.find((f) => f.id === d.f)]; };
/* Put one scenario back to how it starts, so a presenter can run it again */
function glResetScn(pr) {
  const g = glOf(), mr = GL_MR[pr.id], t = TK(pr.task), seed = window.PC_SEED().prs.find((x) => x.id === pr.id);
  mr.findings.forEach((f) => { const k = glKey(pr, f); const rid = g.raised[k]; if (rid && t) t.drift = driftOf(t).filter((x) => x.id !== rid); delete g.fixed[k]; delete g.raised[k]; if (f.drift && t) { const x = driftOf(t).find((q) => q.id === f.drift); if (x) x.status = 'open'; } });
  delete g.trivial[pr.id];
  if (seed) Object.assign(pr, { task: seed.task, status: seed.status === 'merged' ? 'open' : seed.status, checks: seed.checks, mergedBy: undefined, mergedAt: undefined });
  if (mr.commits) mr.sha = mr.commits[mr.commits.length - 1].sha;
}
Object.assign(A, {
  sfJump: (d) => { const el = document.getElementById('sf-' + d.id); if (el) { el.scrollIntoView({ block: 'center', behavior: fast ? 'auto' : 'smooth' }); el.classList.add('is-hl'); setTimeout(() => el.classList.remove('is-hl'), 1400); } },
  rulesPreview: () => rulesModal(),
  rulesFile: (d) => { ui.rules.file = d.f; rulesModal(); },
  glTab: (d) => { ui.gl.tab = d.k; render(); },
  glHost: (d) => { ui.gl.host = d.k; render(); },
  glAs: (d) => A.viewas({ u: d.u }),
  glRun: () => glRerun(glCur()),
  glScn: (d) => { ui.gl.pr = d.id; ui.gl.tab = 'overview'; render(); },
  glReplay: () => { const pr = glCur(); glResetScn(pr); save(); glRerun(pr, `Replayed the push on <span class="pc-mono">${esc(pr.id)}</span>. The design check ran again.`); },
  glSuggest: (d) => {
    const [pr, t, f] = glFind(d); if (!f || !f.fix) return;
    modal('Suggested fix', `<div class="pc-card__body stack-sm"><p class="small pc-muted" style="margin:0">PreCode wrote this patch from the approved plan for <span class="pc-mono">${esc(t.id)}</span>. It brings <span class="pc-mono">${esc(f.file)}</span> back in line with:</p>
      <div class="gl-find gl-find--approved"><div class="small">${rich(f.plan)}</div></div>
      <div class="gl-diff gl-patch">${f.fix.map(([sg, code]) => `<div class="gl-ln gl-ln--${sg === '+' ? 'add' : 'del'}"><span></span><span></span><code>${sg} ${esc(code)}</code></div>`).join('')}</div></div>`,
      `<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Close</button><button class="pc-btn pc-btn--primary" data-act="glFix" data-f="${esc(f.id)}"${glAuthor(pr) ? '' : ' disabled title="Only the author can push"'}>${ic('branch')}Apply and push</button>`);
  },
  glLink: () => {
    const pr = glCur(), p = P(pr.project), list = S.tasks.filter((t) => t.project === p.id && t.status !== 'done').sort(byUrgency);
    modal('Link to a task', `<form id="gll" data-form="glLink" class="pc-card__body stack-sm"><p class="small pc-muted" style="margin:0">Tasks in ${esc(p.name)}. The check compares the change with the task's approved plan.</p>
      <div class="gl-pick">${list.map((t, i) => `<label class="gl-pick__row"><input type="radio" name="task" value="${esc(t.id)}"${i === 0 ? ' required' : ''}><span class="pc-mono small">${esc(t.id)}</span><span style="flex:1;min-width:0">${esc(t.title)}</span>${sb(t.status)}</label>`).join('')}</div></form>`,
      `<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="gll">Link task</button>`);
  },
  glPlan: () => {
    const pr = glCur(), mr = GL_MR[pr.id], p = P(pr.project), lead = leadsOf(p)[0];
    const t = createTask({ title: 'Retry renewal reminder SMS on gateway timeouts', desc: `Drafted from ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} (${mr.sha}), pushed without a plan.\n\n${mr.desc}`, project: p.id, assignee: pr.author, reviewer: lead, due: Date.now() + 2 * 864e5, labels: ['from-commit'], repos: [pr.repo], files: mr.files.map((x) => x.path) }, `${GLH[ui.gl.host].name} ${GLH[ui.gl.host].mr} ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)}`);
    t.status = 'draft'; t.solution.blocks.push(newSection('text')); Object.assign(t.solution.blocks[0], { title: 'What the commit does', v: `Wraps \`gateway.send\` in \`withRetry\`: up to 3 attempts, 2 s backoff per attempt, only on ETIMEDOUT.\n\nFiles: ${mr.files.map((x) => '`' + x.path + '`').join(', ')}` }); t.solution.savedAt = Date.now();
    pr.task = t.id; glRerun(pr, `Drafted <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a> from the commit. The warning clears when ${esc(U(lead).name)} approves it.`, { resolution: 'planned' });
  },
  glTrivial: () => { const pr = glCur(); if (!GL_MR[pr.id].trivialOk) return; glOf().trivial[pr.id] = S.me; glRerun(pr, 'Marked as trivial. The warning is resolved, and leads still see it in the team report.', { resolution: 'trivial' }); },
  glFix: (d) => {
    const [pr, t, f] = glFind(d); if (!glAuthor(pr)) return;
    const sha = uid().slice(0, 7); glOf().fixed[glKey(pr, f)] = sha; GL_MR[pr.id].sha = sha;
    log(t, f.kind === 'scope' ? `reverted ${f.commit} on ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} with ${sha}, back inside the plan` : `pushed ${sha} to ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} to fix “${f.title}”`, 'edit');
    closeOverlay(); glRerun(pr, `Pushed <span class="pc-mono">${sha}</span>. The design check ran again.`, { resolution: 'fixed' });
  },
  glRaise: (d) => {
    const [pr, t, f] = glFind(d); if (!glAuthor(pr)) return;
    const late = f.kind === 'scope';
    modal(late ? 'Log this drift on the plan' : 'Raise a Circuit Breaker delta', `<form id="glr" data-form="glRaise" data-f="${esc(f.id)}" class="pc-card__body stack-sm">
      <p class="small pc-muted" style="margin:0">${late ? `Commit <span class="pc-mono">${esc(f.commit)}</span> left the plan for <span class="pc-mono">${esc(t.id)}</span> without a drift. Log it now so ${esc(U(t.reviewer).name)} can accept it or ask for a revert. It is recorded as logged after the check caught it.` : `The build has to leave the approved design for <span class="pc-mono">${esc(t.id)}</span>. Say what changes and why. ${esc(U(t.reviewer).name)} approves or rejects it; the merge stays blocked until then.`}</p>
      <div class="gl-find gl-find--rejected"><b class="small">${esc(f.title)}</b><div class="small">${rich(f.text)}</div></div>
      <label class="field"><span>What changes in the design, and why</span><textarea class="pc-textarea" name="text" rows="4" required>${esc(f.title)}. Why: </textarea></label></form>`,
      `<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost" data-act="close">Cancel</button><button class="pc-btn pc-btn--primary" type="submit" form="glr">${ic('flag')}${late ? 'Log drift' : 'Raise delta'}</button>`);
  },
  glDelta: (d) => {
    const [pr, t, f] = glFind(d); if (!glDesigner(t)) return;
    const x = driftOf(t).find((q) => q.id === (glOf().raised[glKey(pr, f)] || f.drift)); if (!x) return;
    x.status = d.v; x.by2 = S.me; const decided = { v: d.v === 'accepted' ? 'accepted' : 'reverted', h: Math.max(0.1, (Date.now() - x.at) / 36e5) };
    log(t, d.v === 'accepted' ? `approved a Circuit Breaker delta from ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)}: “${f.title}”. The design now follows the build.` : `asked to revert “${f.title}” in ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} back to the design`, 'drift');
    glRerun(pr, d.v === 'accepted' ? 'Delta approved. The design check ran again.' : `Revert requested. ${esc(U(pr.author).name)} sees it on the ${GLH[ui.gl.host].mr}.`, { decided });
  },
  glMerge: () => {
    const pr = glCur(), t = TK(pr.task), st = glCheck(pr); if (st !== 'passed' && st !== 'warn') return;
    pr.status = 'merged'; pr.mergedBy = S.me; pr.mergedAt = Date.now();
    if (!glPlanned(pr)) { pr.checks = st === 'warn' ? '1 warning' : 'passing'; commit(); toast(st === 'warn' ? `Merged with a warning. It shows as unplanned work in the team report.` : 'Merged.'); return; }
    pr.checks = 'passing';
    if (['approved', 'inprogress'].includes(t.status)) t.status = 'done';
    log(t, `merged ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} after the PreCode design check passed`, 'done');
    commit(); toast(`Merged. <span class="pc-mono">${esc(t.id)}</span> is done.`);
  }
});
Object.assign(F, {
  glLink: (fd) => { const pr = glCur(), t = TK(fd.get('task')); if (!t) return; pr.task = t.id; closeOverlay(); log(t, `linked ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} to this task`, 'edit'); glRerun(pr, glPlanned(pr) ? `Linked to <span class="pc-mono">${esc(t.id)}</span>. The check now compares it with the approved plan.` : `Linked to <span class="pc-mono">${esc(t.id)}</span>. Its plan is not approved yet, so the warning stays.`, { resolution: 'linked' }); },
  glRaise: (fd, form) => {
    const [pr, t, f] = glFind({ f: form.dataset.f }), text = String(fd.get('text') || '').trim(); if (!text) return;
    const b = t.solution.blocks.find((x) => x.title === f.ref), id = uid();
    driftOf(t).push({ id, kind: 'drift', ref: b ? b.id : 'task', by: S.me, agent: `${first(S.me)} via ${GLH[ui.gl.host].name}`, at: Date.now(), status: 'open', text, late: f.kind === 'scope' || undefined });
    glOf().raised[glKey(pr, f)] = id;
    log(t, `raised a Circuit Breaker delta from ${pr.repo}${GLH[ui.gl.host].sig}${glNum(pr)} on “${f.ref}”`, 'drift');
    closeOverlay(); glRerun(pr, `${f.kind === 'scope' ? 'Drift logged' : 'Delta raised'}. ${esc(U(t.reviewer).name)} can approve it here or on the task page.`);
  }
});
Object.assign(B, {
  glpr: (el) => { ui.gl.pr = el.value; render(); },
  rulestask: (el) => { ui.rules.task = el.value; rulesModal(); }
});

/* =====================================================================
   Linked repos, tracker sync, auto documentation, review agent, issue views, AI workflow builder
   ===================================================================== */
const ntRepos = (pid) => { const rs = P(pid).repos; return rs.length ? rs.map((r) => `<label><input type="checkbox" name="repos" value="${esc(r)}"${rs.length === 1 ? ' checked' : ''}>${esc(r)}</label>`).join('') : `<span class="small pc-muted">No repos are linked to this project yet. <a href="#project-${esc(pid)}/settings" data-act="close">Link one in the project settings.</a></span>`; };
const setPath = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.forEach((k) => { o = o[k] = o[k] || {}; }); o[last] = v; };

const TRACKERS = [['github', 'GitHub Issues', 'Repository', 'owner/repo'], ['gitlab', 'GitLab Issues', 'Project path', 'group/project'], ['azure', 'Azure DevOps Boards', 'Organization/Project', 'Contoso/Delivery'], ['jira', 'Jira', 'Project key', 'PC'], ['linear', 'Linear', 'Team key', 'PLAT']];
const SYNC_KEYS = [['open', 'Open'], ['review', 'In review'], ['approved', 'Ready for agents'], ['inprogress', 'In progress'], ['done', 'Done']];
const SYNC_DEF = { github: ['Open', 'Open', 'Open', 'Open', 'Closed'], gitlab: ['Open', 'Open', 'Open', 'Open', 'Closed'], azure: ['New', 'Active', 'Approved', 'Committed', 'Done'], jira: ['To Do', 'In Review', 'Ready', 'In Progress', 'Done'], linear: ['Todo', 'In Review', 'Ready', 'In Progress', 'Done'] };
const syncMap = (tk) => Object.fromEntries(SYNC_KEYS.map(([k], i) => [k, (SYNC_DEF[tk] || SYNC_DEF.github)[i]]));
const REVIEW_CHECKS = [['design', 'Matches the approved solution', 'Flags code that drifts from the sections a reviewer approved'], ['tests', 'Tests added or updated', 'Every behaviour change needs a test'], ['security', 'Security basics', 'Secrets, auth checks, injection and unsafe input'], ['conventions', 'Project conventions', 'Follows the skill files in Context & skills'], ['docs', 'Documentation is current', 'Needs the doc update from Auto documentation']];
const SYNC_POOL = ['Customers see a blank screen after the session expires', 'Typo in the empty state copy', 'Slow first load on 3G devices', 'Export fails for names with accents', 'Dark mode contrast on disabled buttons'];
const fill = (o, d) => { o = o || {}; Object.keys(d).forEach((k) => { if (o[k] === undefined) o[k] = d[k]; }); return o; };
function cfgOf(p) {
  const c = (p.cfg = p.cfg || {});
  c.sync = fill(c.sync, { tracker: '', ref: '', dir: 'both', auto: true, labels: true, comments: false, last: null, n: 0, log: [], map: null });
  if (!c.sync.map) c.sync.map = syncMap(c.sync.tracker);
  c.docs = fill(c.docs, { on: false, repo: '', path: 'docs/', when: 'merge', prNote: true });
  if (!p.repos.includes(c.docs.repo)) c.docs.repo = p.repos[0] || '';
  c.review = fill(c.review, { on: false, when: 'open', block: false, human: true });
  if (!Array.isArray(c.review.checks)) c.review.checks = ['design', 'tests', 'conventions'];
  return c;
}

/* ---- issue view: how tasks look on the board, cards and task page ---- */
const SIDE = [['assignee', 'Assignee'], ['reviewer', 'Reviewer'], ['labels', 'Labels'], ['project', 'Project'], ['due', 'Due date'], ['repos', 'Repos'], ['branch', 'Development branch'], ['prs', 'Linked pull requests'], ['handoff', 'Agent handoff'], ['people', 'Participants']];
const CARDF = [['id', 'Task id'], ['due', 'Due date'], ['desc', 'Description'], ['assignee', 'Assignee'], ['labels', 'Labels'], ['repos', 'Repos']];
const FIELD_PRESETS = { priority: { name: 'Priority', type: 'select', options: ['Low', 'Medium', 'High', 'Urgent'] }, points: { name: 'Story points', type: 'number', options: [] }, env: { name: 'Environment', type: 'select', options: ['Dev', 'Staging', 'Production'] }, ticket: { name: 'Client ticket', type: 'text', options: [] } };
function viewOf(p) {
  const v = (p.view = p.view || {});
  v.fields = v.fields || [];
  v.group = v.group || 'status';
  if (v.group.startsWith('f:') && !v.fields.some((f) => 'f:' + f.id === v.group)) v.group = 'status';
  v.sort = v.sort || 'urgency';
  v.card = Object.assign({ id: true, due: true, desc: true, assignee: true, labels: false, repos: false }, v.card);
  v.side = Object.assign(Object.fromEntries(SIDE.map(([k]) => [k, true])), v.side);
  v.order = (v.order || []).filter((k) => SIDE.some((x) => x[0] === k));
  SIDE.forEach(([k]) => { if (!v.order.includes(k)) v.order.push(k); });
  return v;
}
const sortFn = (p) => { const s = p ? viewOf(p).sort : 'urgency'; return s === 'due' ? (a, b) => a.due - b.due : s === 'created' ? (a, b) => b.created - a.created : byUrgency; };

const pcCk = (id, k, label, on, bind = 'pcfg') => `<label class="switch"><input type="checkbox" data-bind="${bind}" data-id="${esc(id)}" data-k="${k}"${on ? ' checked' : ''}>${label}</label>`;
const pcSel = (id, k, label, opts, cur, bind = 'pcfg') => `<label class="field"><span>${label}</span><select class="pc-select pc-select--md" data-bind="${bind}" data-id="${esc(id)}" data-k="${k}">${opts.map(([v, l]) => opt(v, l, cur === v)).join('')}</select></label>`;
const pcIn = (id, k, label, val, ph, bind = 'pcfgt') => `<label class="field"><span>${label}</span><input class="pc-input" data-bind="${bind}" data-id="${esc(id)}" data-k="${k}" value="${esc(val)}" placeholder="${esc(ph || '')}"></label>`;
const connectBanner = (x, why) => `<div class="pc-approval">${badge(...INS[x.status])}<div style="flex:1" class="small pc-muted">${esc(x.name)} ${x.status === 'reconnect' ? 'needs reconnecting' : 'is not connected'}. ${why}</div><button class="pc-btn pc-btn--primary pc-btn--sm" data-act="connect" data-id="${esc(x.id)}"${x.status === 'connecting' ? ' disabled' : ''}>${x.status === 'reconnect' ? 'Reconnect' : 'Connect'}</button></div>`;

function vProjSettings(p) {
  const c = cfgOf(p), sy = c.sync, tr = TRACKERS.find((x) => x[0] === sy.tracker), app = tr && I(tr[0]);
  const hostOk = ['github', 'gitlab', 'azure'].some((id) => I(id) && I(id).status === 'connected');
  const skills = ctxOf(p).files.filter((f) => f.kind === 'skill' && f.on !== false).length;
  const pr = S.prs.find((x) => p.repos.includes(x.repo) && x.status !== 'merged') || S.prs.find((x) => p.repos.includes(x.repo));
  const pt = pr && TK(pr.task), docFile = `${c.docs.path.replace(/\/?$/, '/')}${fileSlug(pt ? pt.title : p.name)}.md`;
  const hostBanner = hostOk ? '' : connectBanner(I('github'), 'The bot needs a connected code host to comment on pull requests.');
  const repos = `<section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Linked repos</h2><span class="pc-count">${p.repos.length}</span></div><div class="pc-card__body stack-sm">
      <p class="small pc-muted">New tasks in this project can only pick from these repos. Documentation and the review agent run against them too.</p>
      <div class="pc-row-flex" style="flex-wrap:wrap">${p.repos.map((r) => `<span class="pc-chip">${esc(r)}<button data-act="repoRm" data-id="${esc(p.id)}" data-r="${esc(r)}" aria-label="Unlink ${esc(r)}">×</button></span>`).join('') || '<span class="small pc-muted">None linked yet.</span>'}</div>
      <form data-form="repoAdd" data-id="${esc(p.id)}" class="pc-row-flex"><input class="pc-input" name="repo" placeholder="repo-name" required aria-label="Repo to link" style="max-width:260px"><button class="pc-btn pc-btn--sm">${ic('plus')}Link repo</button></form></div></section>`;
  const sync = `<section class="pc-card"><div class="pc-card__head">${ic('refresh')}<h2 class="pc-card__title">Issue tracker sync</h2><span class="pc-spacer"></span>${tr ? badge(...INS[app.status]) : badge('Off')}</div><div class="pc-card__body stack-sm">
      <p class="small pc-muted">Keep this project's tasks and the issues in your tracker in step, so the team can stay in the tool they already use.</p>
      <div class="field-row">${pcSel(p.id, 'sync.tracker', 'Tracker', [['', 'Not synced'], ...TRACKERS.map((x) => [x[0], x[1]])], sy.tracker)}${tr ? pcIn(p.id, 'sync.ref', tr[2], sy.ref, tr[3]) : '<div></div>'}</div>
      ${tr && app.status !== 'connected' ? connectBanner(app, 'Syncing is paused until it is connected.') : ''}
      ${tr ? `<div class="field-row">${pcSel(p.id, 'sync.dir', 'Direction', [['both', 'Two-way: stay in step'], ['import', 'Import issues as tasks'], ['export', 'Push tasks out as issues']], sy.dir)}<div class="field"><span>Options</span><div>${pcCk(p.id, 'sync.auto', 'Sync automatically on every change', sy.auto)}${pcCk(p.id, 'sync.labels', 'Sync labels', sy.labels)}${pcCk(p.id, 'sync.comments', 'Sync comments', sy.comments)}</div></div></div>
      <div class="field"><span>Status mapping · PreCode status to ${esc(tr[1])} state</span><div class="map-grid">${SYNC_KEYS.map(([k, l]) => `<label><span class="small pc-muted">${l}</span><input class="pc-input" data-bind="pcfgt" data-id="${esc(p.id)}" data-k="sync.map.${k}" value="${esc(sy.map[k])}" aria-label="State for ${l}"></label>`).join('')}</div></div>
      ${sy.log.length ? `<div class="field"><span>Recent syncs</span><ul class="pc-list">${sy.log.map((l) => `<li class="pc-list__row static" style="min-height:34px;padding:4px 0"><div class="pc-list__main small">${esc(l.text)}</div><span class="small pc-muted">${ago(l.at)}</span></li>`).join('')}</ul></div>` : ''}` : ''}</div>
      ${tr ? `<div class="pc-composer__foot"><span class="small pc-muted">${sy.last ? 'Last synced ' + ago(sy.last) : 'Never synced'}${sy.auto ? ' · webhooks keep it live' : ' · manual only'}</span><span class="pc-spacer"></span><button class="pc-btn pc-btn--primary" data-act="syncNow" data-id="${esc(p.id)}"${app.status !== 'connected' || ui.syncing === p.id ? ' disabled' : ''}>${ic('refresh')}${ui.syncing === p.id ? 'Syncing' : 'Sync now'}</button></div>` : ''}</section>`;
  const dc = c.docs;
  const docs = `<section class="pc-card"><div class="pc-card__head">${ic('book')}<h2 class="pc-card__title">Auto documentation</h2><span class="pc-spacer"></span>${pcCk(p.id, 'docs.on', dc.on ? 'On' : 'Off', dc.on)}</div><div class="pc-card__body stack-sm">
      <p class="small pc-muted">An agent updates the docs whenever code ships, using the approved solution and the change as its source, and writes the result back to the repo.</p>
      ${dc.on ? `${hostBanner}<div class="field-row">${pcSel(p.id, 'docs.repo', 'Write docs to', p.repos.map((r) => [r, r]), dc.repo)}${pcIn(p.id, 'docs.path', 'Folder', dc.path, 'docs/')}</div>
      <div class="field-row">${pcSel(p.id, 'docs.when', 'Update docs', [['merge', 'After a PR is merged'], ['open', 'When a PR is opened'], ['approved', 'When a solution is approved']], dc.when)}<div class="field"><span>In the pull request</span><div>${pcCk(p.id, 'docs.prNote', 'Show the documentation update in the PR', dc.prNote)}</div></div></div>
      ${dc.prNote ? `<div class="field"><span>What reviewers see on ${pr ? `<span class="pc-mono">${esc(pr.id)}</span>` : 'a PR'}</span><div class="botmsg"><div class="small"><b>PreCode docs</b> <span class="pc-muted">BOT · updated ${esc(dc.when === 'merge' ? 'after merge' : 'on this PR')}</span></div><div>Documentation changed for <b>${esc(pt ? pt.title : p.name)}</b>${pt ? ` <span class="pc-mono small">${esc(pt.id)}</span>` : ''}</div><pre class="code-view">${esc(`${docFile}\n+ ## ${pt ? pt.title : p.name}\n+ ${pt ? clip((pt.solution.blocks.find((b) => b.t === 'text' && b.v.trim()) || { v: pt.desc }).v, 110) : 'What changed and why.'}\n+ See the approved solution for the acceptance criteria.`)}</pre><div class="pc-row-flex"><span class="pc-btn pc-btn--sm">Accept update</span><span class="pc-btn pc-btn--sm">Edit docs</span></div></div></div>` : ''}` : '<div class="small pc-muted">Turn it on to choose the repo, folder and when the docs refresh.</div>'}</div></section>`;
  const rv = c.review;
  const review = `<section class="pc-card"><div class="pc-card__head">${ic('check')}<h2 class="pc-card__title">Review agent</h2><span class="pc-spacer"></span>${pcCk(p.id, 'review.on', rv.on ? 'On' : 'Off', rv.on)}</div><div class="pc-card__body stack-sm">
      <p class="small pc-muted">An AI reviewer reads every pull request against the approved solution and your project rules, then comments before a person looks.</p>
      ${rv.on ? `${hostBanner}<div class="field-row">${pcSel(p.id, 'review.when', 'Review when', [['open', 'A PR is opened'], ['push', 'Every push to a PR'], ['ready', 'A PR is marked ready']], rv.when)}${pcSel(p.id, 'review.block', 'Findings', [['', 'Advisory: comment only'], ['1', 'Blocking: hold the merge until resolved']].map(([v, l]) => [v, l]), rv.block ? '1' : '', 'rvblock')}</div>
      <div class="field"><span>What it checks</span><div class="check-list">${REVIEW_CHECKS.map(([k, l, d]) => `<label class="switch"><input type="checkbox" data-bind="pcheck" data-id="${esc(p.id)}" data-v="${k}"${rv.checks.includes(k) ? ' checked' : ''}><span>${l}<span class="small pc-muted"> · ${d}${k === 'conventions' ? ` (${plural(skills, 'skill file')} on)` : ''}</span></span></label>`).join('')}</div></div>
      ${pcCk(p.id, 'review.human', `Still ask ${esc(leadsOf(p).map((u) => first(u)).join(' and '))} for a human review`, rv.human)}
      <div class="field"><span>Example comment</span><div class="botmsg"><div class="small"><b>PreCode review</b> <span class="pc-muted">BOT · ${rv.block ? 'blocking' : 'advisory'}</span></div><div>${pr ? `<span class="pc-mono small">${esc(pr.id)}</span> ` : ''}${esc(pr ? pr.title : 'Pull request')}</div><ul class="spec__q">${rv.checks.map((k) => { const x = REVIEW_CHECKS.find((q) => q[0] === k); return `<li><b>${x[1]}</b> ${k === 'design' ? '· 1 deviation from the approved solution' : k === 'tests' ? '· 2 new tests found' : k === 'security' ? '· no issues found' : k === 'conventions' ? '· follows ' + plural(skills, 'skill file') : '· docs update is attached'}</li>`; }).join('') || '<li class="pc-muted">No checks selected.</li>'}</ul></div></div>` : '<div class="small pc-muted">Turn it on to pick when it runs, what it checks and whether it can block a merge.</div>'}</div></section>`;
  return `<div class="stack">${repos}${sync}${docs}${review}</div>`;
}

function vProjView(p) {
  const v = viewOf(p), ts = projTasks(p.id), sample = ts.find((t) => t.status === 'approved') || ts[0];
  const groups = [['status', 'Status'], ['assignee', 'Assignee'], ['label', 'Label'], ...v.fields.filter((f) => f.type === 'select').map((f) => ['f:' + f.id, f.name])];
  const sideRows = v.order.map((k, i) => `<li class="vrow">${pcCk(p.id, 'side.' + k, SIDE.find((x) => x[0] === k)[1], v.side[k], 'vcfg')}<span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="vMove" data-id="${esc(p.id)}" data-k="${k}" data-d="-1"${i === 0 ? ' disabled' : ''} aria-label="Move up">${ic('up')}</button><button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="vMove" data-id="${esc(p.id)}" data-k="${k}" data-d="1"${i === v.order.length - 1 ? ' disabled' : ''} aria-label="Move down">${ic('down')}</button></li>`).join('');
  const fields = v.fields.map((f) => `<li class="vfield"><input class="pc-input" data-bind="vfname" data-id="${esc(p.id)}" data-f="${esc(f.id)}" value="${esc(f.name)}" aria-label="Field name"><span class="pc-chip">${f.type}</span>${f.type === 'select' ? `<input class="pc-input" data-bind="vfopts" data-id="${esc(p.id)}" data-f="${esc(f.id)}" value="${esc(f.options.join(', '))}" placeholder="Options, comma separated" aria-label="Options for ${esc(f.name)}">` : ''}<label class="switch" style="padding:0"><input type="checkbox" data-bind="vfcard" data-id="${esc(p.id)}" data-f="${esc(f.id)}"${f.card ? ' checked' : ''}>On cards</label><button class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="vfRm" data-id="${esc(p.id)}" data-f="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">${ic('trash')}</button></li>`).join('');
  const left = `<div class="stack">
    <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Board</h2></div><div class="pc-card__body stack-sm"><div class="field-row">${pcSel(p.id, 'group', 'Group columns by', groups, v.group, 'vcfg')}${pcSel(p.id, 'sort', 'Sort cards by', [['urgency', 'Most urgent first'], ['due', 'Due date'], ['created', 'Newest first']], v.sort, 'vcfg')}</div>
      <div class="field"><span>Show on each card</span><div class="checks">${CARDF.map(([k, l]) => `<label><input type="checkbox" data-bind="vcfg" data-id="${esc(p.id)}" data-k="card.${k}"${v.card[k] ? ' checked' : ''}>${l}</label>`).join('')}</div></div></div></section>
    <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Task page sidebar</h2></div><div class="pc-card__body stack-sm"><p class="small pc-muted">Choose what shows and in which order.</p><ul class="pc-list">${sideRows}</ul></div></section>
    <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Custom fields</h2><span class="pc-count">${v.fields.length}</span></div><div class="pc-card__body stack-sm">
      <p class="small pc-muted">Extra fields every task in this project carries. They show on the task page, and on cards if you ask.</p>
      ${fields ? `<ul class="vfields">${fields}</ul>` : ''}
      <div class="pc-row-flex" style="flex-wrap:wrap"><span class="small pc-muted">Quick add</span>${Object.entries(FIELD_PRESETS).map(([k, f]) => `<button class="pc-btn pc-btn--sm" data-act="vPreset" data-id="${esc(p.id)}" data-k="${k}">${ic('plus')}${esc(f.name)}</button>`).join('')}</div>
      <form data-form="vfAdd" data-id="${esc(p.id)}" class="vfadd"><input class="pc-input" name="name" placeholder="Field name" required aria-label="New field name"><select class="pc-select" name="type" aria-label="Field type"><option value="text">Text</option><option value="select">Choice</option><option value="number">Number</option></select><input class="pc-input" name="options" placeholder="Choices, comma separated" aria-label="Choices"><button class="pc-btn pc-btn--sm">Add field</button></form></div></section>
    <div class="pc-row-flex"><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="vReset" data-id="${esc(p.id)}">${ic('reset')}Reset to the default view</button></div></div>`;
  const cols = boardCols(ts, p);
  const right = `<div class="stack"><section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Preview</h2></div><div class="pc-card__body stack-sm">
      ${sample ? `<div class="small pc-muted">A card from ${esc(p.name)}</div><div style="max-width:320px">${taskCard(sample)}</div>` : '<div class="small pc-muted">Create a task to see a card preview.</div>'}
      <div class="small pc-muted">Columns on the board</div><div class="pc-row-flex" style="flex-wrap:wrap">${cols.map(([, l, t]) => `<span class="pc-chip">${esc(l)} · ${t.length}</span>`).join('')}</div></div></section></div>`;
  return `<div class="cols">${left}${right}</div>`;
}

/* ---- AI workflow builder (rules in the browser; no model is called) ---- */
const WF_EG = ['When a solution is approved and labelled agent-ready, post to #flipkart-delivery and create a branch in delivery-web', 'Every weekday at 9am, call sentry list issues and create a task in UPI Checkout SDK', 'When a PR is merged that links a task, set the task to Done', 'If an assignee is over capacity when a task is created, DM the reviewer'];
const WF_STEPS = ['Reading your description', 'Matching events and apps in this workspace', 'Checking which apps are connected', 'Drafting the workflow'];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
function schedVal(lc) {
  const m = lc.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || lc.match(/\bat (\d{1,2})(?::(\d{2}))?\b/);
  let h = m ? +m[1] : /night/.test(lc) ? 2 : 9; const mi = m && m[2] ? +m[2] : 0;
  if (m && m[3] === 'pm' && h < 12) h += 12; if (m && m[3] === 'am' && h === 12) h = 0;
  const day = DAYS.find((d) => lc.includes(d));
  return `Every ${/weekday/.test(lc) ? 'weekday' : day ? day[0].toUpperCase() + day.slice(1) : /weekly|every week/.test(lc) ? 'Monday' : 'day'} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}
function aiPlan(text) {
  const raw = String(text).replace(/\s+/g, ' ').trim(), lc = raw.toLowerCase(), notes = [];
  const idx = (re) => { const m = lc.match(re); return m ? m.index : -1; };
  const mk = (kind, type, value) => ({ id: uid(), kind, type, value });
  const proj = S.projects.find((p) => lc.includes(p.name.toLowerCase()) || (p.client && lc.includes(p.client.toLowerCase())) || lc.includes(p.id));
  const repo = [...new Set(S.projects.flatMap((p) => p.repos))].find((r) => lc.includes(r));
  const WHEN = [['pr.merged', /\bmerge[sd]?\b/], ['schedule', /\b(every|daily|nightly|weekly|weekdays?|each (day|morning|night)|cron)\b|\bat \d{1,2}(:\d\d)?\s*(am|pm)?\b/], ['changes.requested', /changes (are |get )?requested|request(s|ed)? changes|sent back|rejected/], ['solution.submitted', /\bsubmit(s|ted)?\b/], ['solution.approved', /\bapprov(e|es|ed|al)\b/], ['task.created', /(task|issue) (is |gets )?(created|opened|added)|\bnew task\b/]];
  const hit = WHEN.map(([t, re]) => [t, idx(re)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1])[0];
  const type = hit ? hit[0] : 'task.created', tc = CAT('when', type);
  if (!hit) notes.push({ text: `I could not tell what should start it, so I used “${tc.label}”. Change it in the builder.` });
  let val = tc.def;
  if (tc.field === 'Project') { val = proj ? proj.name : 'Any project'; if (!proj) notes.push({ text: 'No project was named, so it runs for any project.' }); }
  if (tc.field === 'Repo') val = repo || 'Any repo';
  if (type === 'schedule') val = schedVal(lc);
  const steps = [mk('when', type, val)];
  const lab = lc.match(/(?:label(?:l?ed)?|tagged)\s+["'`]?([a-z0-9][a-z0-9-]*)/);
  if (lab && !['the', 'a', 'as'].includes(lab[1])) steps.push(mk('if', 'label', lab[1])); else if (/\bagent-ready\b/.test(lc)) steps.push(mk('if', 'label', 'agent-ready'));
  if (/over[- ]capacity|overloaded|at capacity/.test(lc)) steps.push(mk('if', 'over'));
  if (type === 'pr.merged' && /links?\s+(to\s+)?(a\s+|the\s+)?(precode\s+)?task|linked (to )?(a )?task/.test(lc)) steps.push(mk('if', 'pr.links'));
  if (proj && tc.field !== 'Project' && type !== 'schedule') steps.push(mk('if', 'project', proj.name));
  const acts = [], chan = (raw.match(/#[\w-]+/) || [])[0];
  const add = (re, fn) => { const m = lc.match(re); if (m) { const s = fn(m); if (s && !acts.some((a) => a[1].type === s.type)) acts.push([m.index, s]); } };
  const dm = /\b(dm|direct message)\b|\b(ping|message|notify|tell)\b[^.,;]{0,24}\b(reviewer|assignee|author|lead)\b/.test(lc);
  add(/\b(dm|direct message)\b|\b(ping|message|notify|tell)\b[^.,;]{0,24}\b(reviewer|assignee|author|lead)\b/, (m) => mk('then', 'slack.dm', /assignee|author/.test(m[0]) ? 'the assignee' : 'the reviewer'));
  add(/#[\w-]+|\b(post|announce|send|notify)\b[^.,;]{0,24}\bslack\b|\bpost(s)?\s+(to|in)\b|\bslack\s+channel\b/, () => {
    if (dm && !chan && !/\bpost/.test(lc)) return null;
    const v = chan || (proj && S.slack.channels[proj.id]) || CAT('then', 'slack.post').def;
    if (!chan) notes.push({ text: `No channel was named, so it posts to ${v}.` });
    return mk('then', 'slack.post', v);
  });
  add(/\b(create|make|open|cut)\b[^.,;]{0,12}\bbranch\b/, () => mk('then', 'github.branch', repo || (proj && proj.repos[0]) || CAT('then', 'github.branch').def));
  add(/\b(request|ask)\w*\b[^.,;]{0,20}\breview\b/, () => /\b(pr|pull request)\b/.test(lc) ? mk('then', 'github.review', 'the task reviewer') : mk('then', 'slack.dm', 'the reviewer'));
  add(/\blinear\b/, () => mk('then', 'linear.issue', (raw.match(/\bteam\s+([A-Z]{2,6})\b/) || [])[1] || 'PLAT'));
  add(/\bjira\b/, () => mk('then', 'jira.issue', (raw.match(/\b(?:project|key)\s+([A-Z]{2,6})\b/) || [])[1] || 'PC'));
  add(/\b(sentry|figma|postgres)\b|\bmcp\b/, (m) => { const k = m[1] || 'sentry'; return mk('then', 'mcp.call', k === 'figma' ? 'figma: get_frame' : k === 'postgres' ? 'postgres: query' : /trace/.test(lc) ? 'sentry: get_trace' : 'sentry: list_issues'); });
  add(/\b(create|open|file|add)\b\s+(a\s+|an\s+)?(triage\s+|follow-?up\s+)?(new\s+)?(task|ticket)\b/, () => mk('then', 'task.create', proj ? proj.name : CAT('then', 'task.create').def));
  add(/\b(mark|set|move|change)\b[^.,;]{0,24}\b(done|complete|completed|closed|in progress)\b|\bclose\b[^.,;]{0,12}\btask\b/, (m) => mk('then', 'task.status', /progress/.test(m[0]) ? 'In progress' : 'Done'));
  if (!acts.length) return { err: 'I could not find an action in that. Say what should happen, for example “post to #channel”, “create a branch in a repo”, “DM the reviewer” or “create a task in a project”.' };
  acts.sort((a, b) => a[0] - b[0]).forEach((a) => steps.push(a[1]));
  steps.forEach((s) => { const c = CAT(s.kind, s.type); if (c.needs && !needsOk(c)) { const app = I(c.needs); notes.push({ warn: true, text: `${app ? app.name : c.needs} is not connected, so “${c.label}” will fail until you connect it in Integrations.` }); } });
  const name = raw.replace(/[.\s]+$/, ''); 
  return { name: (name.length > 56 ? name.slice(0, 55).trimEnd() + '…' : name).replace(/^./, (x) => x.toUpperCase()), steps, notes };
}
function wfAiBox() {
  const a = ui.ai; let body;
  if (a.busy) body = `<div class="spec__busy" role="status" aria-live="polite"><ul>${WF_STEPS.map((s, i) => `<li class="${i < a.step ? 'is-done' : i === a.step ? 'is-now' : ''}">${i < a.step ? ic('check') : '<span class="spin"></span>'}${s}</li>`).join('')}</ul></div>`;
  else if (a.draft) {
    const d = a.draft;
    body = `<div class="stack-sm"><label class="field"><span>Workflow name</span><input class="pc-input" data-bind="wfainame" value="${esc(d.name)}" aria-label="Workflow name"></label>
      <div class="pc-flow">${d.steps.map((s, i) => `${i ? '<div class="pc-connector"></div>' : ''}<div class="pc-node${s.kind === 'when' ? ' pc-node--trigger' : ''}"><div class="pc-node__icon">${ic(stepIcon(s))}</div><div class="pc-node__body"><div class="pc-node__kind">${s.kind === 'when' ? 'When' : s.kind === 'if' ? 'If' : 'Then'}</div><div class="pc-node__title">${stepTitle(s)}</div></div></div>`).join('')}</div>
      ${d.notes.length ? `<ul class="ai-notes">${d.notes.map((n) => `<li class="${n.warn ? 'is-warn' : ''}">${ic(n.warn ? 'warn' : 'callout')}<span>${esc(n.text)}</span></li>`).join('')}</ul>` : ''}
      <div class="pc-row-flex" style="flex-wrap:wrap"><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="wfAiDiscard">Discard</button><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="wfAiEdit">${ic('edit')}Change my description</button><span class="pc-spacer"></span><button class="pc-btn" data-act="wfAiCreate" data-on="">Create, paused</button><button class="pc-btn pc-btn--primary" data-act="wfAiCreate" data-on="1">${ic('check')}Create and turn on</button></div>
      <div class="hint">You can edit every step in the builder afterwards.</div></div>`;
  } else body = `<form data-form="wfAi" class="stack-sm"><textarea class="pc-textarea auto" id="wfai-in" name="text" rows="2" data-bind="wfai" placeholder="Describe it in plain words, e.g. When a solution is approved, post to #flipkart-delivery and create a branch in delivery-web" aria-label="Describe the automation">${esc(a.text)}</textarea>
      ${a.err ? `<ul class="ai-notes"><li class="is-warn">${ic('warn')}<span>${esc(a.err)}</span></li></ul>` : ''}
      <div class="pc-row-flex" style="flex-wrap:wrap"><span class="small pc-muted">Try</span>${WF_EG.map((x, i) => `<button type="button" class="pc-chip add" data-act="wfEg" data-i="${i}">${esc(clip(x, 46))}</button>`).join('')}<span class="pc-spacer"></span><button class="pc-btn pc-btn--primary">${ic('spark')}Build with AI</button></div>
      <div class="hint">The AI drafts the When → If → Then steps and tells you which apps still need connecting. Nothing runs until you create the workflow. This demo drafts it with rules in your browser; no model is called.</div></form>`;
  return `<section class="pc-card ai-box" aria-label="Build a workflow with AI"><div class="pc-card__head">${ic('sparkle')}<h2 class="pc-card__title">Ask AI to set it up</h2></div><div class="pc-card__body">${body}</div></section>`;
}
function wfAiRun(text) {
  text = String(text || '').trim(); if (!text) { toast('Describe what should happen first.'); return; } if (ui.ai.busy) return;
  ui.ai = { text, busy: true, step: 0, draft: null, err: null }; render();
  const tick = () => {
    if (!ui.ai.busy) return;
    if (ui.ai.step >= WF_STEPS.length) { const r = aiPlan(text); ui.ai = { text, busy: false, step: 0, draft: r.err ? null : r, err: r.err || null }; if (/^#workflows?(-.*)?$/.test(location.hash)) render(); return; }
    setTimeout(() => { ui.ai.step++; if (/^#workflows?(-.*)?$/.test(location.hash)) render(); tick(); }, fast ? 60 : 520);
  };
  tick();
}

/* ---- actions, forms and bindings for the blocks above ---- */
Object.assign(A, {
  repoRm: (d) => { const p = P(d.id); p.repos = p.repos.filter((r) => r !== d.r); commit(); toast(`Unlinked <span class="pc-mono">${esc(d.r)}</span> from ${esc(p.name)}.`); },
  syncNow: (d) => {
    const p = P(d.id), c = cfgOf(p).sync, tr = TRACKERS.find((x) => x[0] === c.tracker); if (!tr || ui.syncing) return;
    ui.syncing = p.id; render();
    setTimeout(() => {
      const team = S.teams.find((x) => x.id === p.team), dev = (team ? team.members : []).find((u) => U(u).role === 'Developer') || S.me, lead = leadsOf(p)[0];
      const imp = c.dir === 'export' ? 0 : Math.min(2, Math.max(0, SYNC_POOL.length - c.n));
      for (let i = 0; i < imp; i++) {
        const n = 200 + Math.floor(Math.random() * 700), ref = (c.ref || '').toUpperCase();
        const key = c.tracker === 'azure' ? `AB#${n}` : c.tracker === 'jira' ? `${ref || 'PC'}-${n}` : c.tracker === 'linear' ? `${ref || 'PLAT'}-${n}` : `#${n}`;
        const t = { id: `PRE-${++S.seq}`, title: SYNC_POOL[c.n++], desc: `Imported from ${tr[1]} ${key}. Add the details the tracker issue is missing.`, project: p.id, creator: lead, assignee: dev, reviewer: lead, status: 'open', due: Date.now() + 5 * 864e5, created: Date.now(), labels: c.labels ? ['synced'] : [], repos: p.repos.slice(0, 1), files: [], comments: [], solution: { blocks: [], savedAt: null }, branch: null, ext: { tracker: c.tracker, key }, activity: [{ at: Date.now(), text: `Imported from ${tr[1]} ${key}` }] };
        normTask(t); S.tasks.unshift(t);
      }
      let out = 0;
      if (c.dir !== 'import') projTasks(p.id).filter((t) => !t.ext).forEach((t) => { const n = 100 + Math.floor(Math.random() * 100); t.ext = { tracker: c.tracker, key: c.tracker === 'azure' ? `AB#${n}` : c.tracker === 'jira' || c.tracker === 'linear' ? `${(c.ref || (c.tracker === 'jira' ? 'PC' : 'PLAT')).toUpperCase()}-${n}` : `#${n}` }; out++; });
      const text = `Imported ${plural(imp, 'issue')}, pushed ${plural(out, 'task')} to ${tr[1]}`;
      c.last = Date.now(); c.log.unshift({ at: c.last, text }); c.log = c.log.slice(0, 5); ui.syncing = null; commit(); toast(`Synced with ${esc(tr[1])}. ${esc(text)}.`);
    }, fast ? 60 : 1100);
  },
  vMove: (d) => { const v = viewOf(P(d.id)), i = v.order.indexOf(d.k), j = i + +d.d; if (j < 0 || j >= v.order.length) return; [v.order[i], v.order[j]] = [v.order[j], v.order[i]]; commit(); },
  vPreset: (d) => { const p = P(d.id), v = viewOf(p), f = FIELD_PRESETS[d.k]; if (v.fields.some((x) => x.name === f.name)) { toast(`${esc(f.name)} is already a field.`); return; } v.fields.push({ id: uid(), name: f.name, type: f.type, options: [...f.options], card: false }); commit(); },
  vfRm: (d) => { const p = P(d.id), v = viewOf(p); v.fields = v.fields.filter((f) => f.id !== d.f); projTasks(p.id).forEach((t) => { if (t.custom) delete t.custom[d.f]; }); commit(); },
  vReset: (d) => { const p = P(d.id); delete p.view; commit(); toast('Issue view reset to the default.'); },
  wfEg: (d) => { ui.ai.text = WF_EG[+d.i]; ui.ai.err = null; render(); const x = $('#wfai-in'); if (x) { x.focus(); autosize(x); } },
  wfAiDiscard: () => { ui.ai = { text: '', busy: false, step: 0, draft: null, err: null }; render(); },
  wfAiEdit: () => { ui.ai.draft = null; render(); const x = $('#wfai-in'); if (x) { x.focus(); autosize(x); } },
  wfAiCreate: (d) => {
    const dr = ui.ai.draft; if (!dr) return;
    const name = (dr.name || '').trim() || 'New workflow', w = { id: slug(name) + '-' + uid().slice(0, 3), name, on: !!d.on, steps: dr.steps, runs: [] };
    S.workflows.unshift(w); ui.wfSel = w.id; ui.ai = { text: '', busy: false, step: 0, draft: null, err: null }; save(); location.hash = 'workflow-' + w.id;
    toast(`Created <b>${esc(name)}</b>${w.on ? ' and turned it on' : ', paused. Test it, then turn it on'}.`);
  }
});
Object.assign(F, {
  repoAdd: (fd, form) => { const p = P(form.dataset.id), r = String(fd.get('repo')).trim().toLowerCase().replace(/\s+/g, '-'); if (!r) return; if (p.repos.includes(r)) { toast(`${esc(r)} is already linked.`); return; } p.repos.push(r); commit(); toast(`Linked <span class="pc-mono">${esc(r)}</span> to ${esc(p.name)}.`); },
  vfAdd: (fd, form) => { const p = P(form.dataset.id), v = viewOf(p), type = fd.get('type'); v.fields.push({ id: uid(), name: String(fd.get('name')).trim(), type, options: type === 'select' ? String(fd.get('options')).split(',').map((x) => x.trim()).filter(Boolean) : [], card: false }); commit(); },
  wfAi: (fd) => wfAiRun(fd.get('text'))
});
Object.assign(B, {
  ntproject: (el) => { const x = $('#nt-repos'); if (x) x.innerHTML = ntRepos(el.value); },
  pcfg: (el) => {
    const p = P(el.dataset.id), c = cfgOf(p), k = el.dataset.k, v = el.type === 'checkbox' ? el.checked : el.value;
    setPath(c, k, v);
    if (k === 'sync.tracker') { c.sync.map = syncMap(v); c.sync.ref = ''; }
    commit();
    if (k === 'docs.on') toast(`Auto documentation is ${v ? 'on' : 'off'} for ${esc(p.name)}.`);
    if (k === 'review.on') toast(`The review agent is ${v ? 'on' : 'off'} for ${esc(p.name)}.`);
    if (k === 'sync.tracker') toast(v ? `${esc(TRACKERS.find((x) => x[0] === v)[1])} selected. Connect it and press Sync now.` : 'Tracker sync is off.');
  },
  pcfgt: (el) => { const p = P(el.dataset.id); setPath(cfgOf(p), el.dataset.k, el.value); save(); },
  rvblock: (el) => { const p = P(el.dataset.id); cfgOf(p).review.block = el.value === '1'; commit(); },
  pcheck: (el) => { const p = P(el.dataset.id), r = cfgOf(p).review; r.checks = el.checked ? [...new Set([...r.checks, el.dataset.v])] : r.checks.filter((x) => x !== el.dataset.v); commit(); },
  vcfg: (el) => { const p = P(el.dataset.id), v = viewOf(p); setPath(v, el.dataset.k, el.type === 'checkbox' ? el.checked : el.value); commit(); },
  vfname: (el) => { const f = viewOf(P(el.dataset.id)).fields.find((x) => x.id === el.dataset.f); if (f) { f.name = el.value; save(); } },
  vfopts: (el) => { const f = viewOf(P(el.dataset.id)).fields.find((x) => x.id === el.dataset.f); if (f) { f.options = el.value.split(',').map((x) => x.trim()).filter(Boolean); save(); } },
  vfcard: (el) => { const f = viewOf(P(el.dataset.id)).fields.find((x) => x.id === el.dataset.f); if (f) { f.card = el.checked; commit(); } },
  cfield: (el) => { const t = curTask(); if (!t) return; const f = viewOf(P(t.project)).fields.find((x) => x.id === el.dataset.f); (t.custom = t.custom || {})[f.id] = el.value; log(t, `set ${f.name} to ${el.value || 'Not set'}`, 'field'); commit(); },
  cfieldt: (el) => { const t = curTask(); if (!t) return; (t.custom = t.custom || {})[el.dataset.f] = el.value; save(); },
  wfai: (el) => { ui.ai.text = el.value; autosize(el); },
  wfainame: (el) => { if (ui.ai.draft) ui.ai.draft.name = el.value; }
});
['pcfgt', 'vfname', 'vfopts', 'cfieldt', 'wfai', 'wfainame'].forEach((k) => INPUT_ONLY.add(k));
document.addEventListener('keydown', (event) => {
  const isWorkflowSubmit = event.target.id === 'wfai-in'
    && event.key === 'Enter'
    && !event.shiftKey
    && !event.isComposing;

  if (!isWorkflowSubmit) return;
  event.preventDefault();
  wfAiRun(event.target.value);
});


/* ---------- Architecture docs: after the code is written, offer a doc diff or accept a description ---------- */
const docsReady = (t) => t.status === 'done' || S.prs.some((x) => x.task === t.id);
const docTarget = (p) => ctxOf(p).files.find((f) => f.kind === 'doc' && /architect/i.test(f.name)) || ctxOf(p).files.find((f) => f.kind === 'doc');
function docSection(t, desc) {
  const bl = t.solution.blocks, flows = bl.filter((b) => b.t === 'diagram').map((b) => `- ${b.caption || b.title}: ${parseDiagram(b.v).edges.slice(0, 4).map(([a, c]) => `${a} -> ${c}`).join('; ')}`);
  const warn = bl.filter((b) => b.t === 'callout' && b.tone === 'warning' && b.v.trim()).map((b) => `- ${sentence(b.v)}`);
  return [`## ${t.title} (${t.id})`, desc || `${sentence(t.desc)} Changes ${t.repos.join(', ')}.`, ...(flows.length ? ['', '### Flows', ...flows] : []), ...(warn.length ? ['', '### Constraints', ...warn] : [])];
}
const defDesc = (t) => { const b = t.solution.blocks.find((x) => x.t === 'text' && x.v.trim()); return `${sentence(t.desc)} ${b ? clip(b.v, 200) : ''}`.trim(); };
function docsCard(t) {
  const p = P(t.project), d = t.docs = t.docs || {}, tg = docTarget(p), pr = S.prs.find((x) => x.task === t.id);
  const head = `<div class="spec__top"><div class="pc-row-flex">${ic('book')}<h2 class="pc-card__title">Architecture docs</h2>${d.applied ? badge('Docs updated', 'approved') : badge('Not updated', 'pending')}</div></div>`;
  let body;
  if (d.applied) body = `<div class="spec__body"><p class="small pc-muted">Applied to <span class="pc-mono">${esc(d.file)}</span> ${ago(d.at)}. <a href="#project-${esc(p.id)}/context" data-act="cxSel" data-pid="${esc(p.id)}" data-id="${esc(d.fid)}">Open it</a></p></div>`;
  else if (d.diff) body = `<div class="spec__body"><div class="spec__head">${badge('AI draft', 'review')}<span class="small pc-muted">diff for <span class="pc-mono">${esc(d.diff.file)}</span></span><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="docDiscard">Discard</button><button class="pc-btn pc-btn--primary pc-btn--sm" data-act="docApply">${ic('check')}Apply to docs</button></div><pre class="code-view dd">${d.diff.lines.map((l) => `<span class="${l[0] === '+' ? 'dd-add' : ''}">${esc(l)}</span>`).join('\n')}</pre></div>`;
  else body = `<div class="spec__body"><div class="spec__cta"><div><div class="heading">The code is written. Keep the architecture docs current.</div><p class="small pc-muted">${pr ? `<span class="pc-mono">${esc(pr.id)}</span> is ${esc(PRS[pr.status][0].toLowerCase())}. ` : ''}Let the AI write a diff against ${tg ? `<span class="pc-mono">${esc(tg.name)}</span>` : 'a new architecture doc'}, or accept a description and let it rewrite the docs from that.</p></div><button class="pc-btn pc-btn--primary" data-act="docWrite">${ic('spark')}Write doc diff</button></div>
    <label class="field"><span>Or accept a description</span><textarea class="pc-textarea" rows="3" data-bind="docdesc" aria-label="Description for the docs update">${esc(d.desc != null ? d.desc : defDesc(t))}</textarea></label><div class="pc-row-flex"><span class="hint" style="flex:1">Starts from the PR description. Edit it, then accept.</span><button class="pc-btn" data-act="docAccept">${ic('check')}Accept description</button></div></div>`;
  return `<section class="spec pc-card" aria-label="Architecture docs">${head}${body}</section>`;
}
function docApplyText(t, lines) {
  const p = P(t.project), c = ctxOf(p); let tg = docTarget(p);
  if (!tg) { tg = { id: uid(), kind: 'doc', name: 'architecture.md', on: true, at: Date.now(), body: `# ${p.name}: architecture\n` }; c.files.push(tg); }
  tg.body = tg.body.replace(/\s+$/, '') + '\n\n' + lines.join('\n') + '\n'; tg.at = Date.now();
  t.docs = { applied: true, file: tg.name, fid: tg.id, at: Date.now() };
  log(t, `updated ${tg.name} with the docs update`, 'spec'); commit(); toast(`Architecture docs updated: <span class="pc-mono">${esc(tg.name)}</span>.`);
}
Object.assign(A, {
  docWrite: () => { const t = curTask(), tg = docTarget(P(t.project)), lines = docSection(t, t.docs && t.docs.desc);
    const ctx = tg ? tg.body.split('\n').filter((l) => /^#{1,3} /.test(l)).slice(-1) : []; t.docs = { ...(t.docs || {}), diff: { file: tg ? tg.name : 'architecture.md', lines: [...(tg ? ctx.map((l) => '  ' + l) : []), ...lines.map((l) => '+ ' + l)] } }; commit(); },
  docDiscard: () => { const t = curTask(); delete t.docs.diff; commit(); },
  docApply: () => { const t = curTask(); docApplyText(t, t.docs.diff.lines.filter((l) => l[0] === '+').map((l) => l.slice(2))); },
  docAccept: () => { const t = curTask(), d = (t.docs && t.docs.desc != null ? t.docs.desc : defDesc(t)).trim(); if (!d) { toast('Write a description first.'); return; } docApplyText(t, docSection(t, d)); }
});
Object.assign(B, { docdesc: (el) => { const t = curTask(); t.docs = t.docs || {}; t.docs.desc = el.value; save(); } });
INPUT_ONLY.add('docdesc');

/* =====================================================================
   Demo flows: tickets from Slack and the IDE, and the lead's drift report
   ===================================================================== */

/* ---------- shared: create a task from a draft, and draft one from a chat message (rules, no model) ---------- */
function createTask(d, via) {
  const id = `PRE-${++S.seq}`, now = Date.now();
  const t = { id, title: d.title, desc: d.desc || 'No description yet.', project: d.project, creator: S.me, assignee: d.assignee, reviewer: d.reviewer, status: 'open', due: d.due, created: now,
    labels: d.labels || [], repos: d.repos && d.repos.length ? d.repos : P(d.project).repos.slice(0, 1), files: d.files || [], comments: [], solution: { blocks: [], savedAt: null }, branch: null, via, code: d.code || null,
    activity: [{ at: now, by: S.me, kind: 'created', text: `${U(S.me).name} created the task from ${via} and assigned ${U(d.assignee).name}` }] };
  normTask(t); S.tasks.unshift(t); fire('task.created', t);
  return t;
}
const TICKET_RX = /\b(make|create|log|file|open|raise|add|track|turn)\b[^.?!]*\b(ticket|task|issue|bug)\b|\b(ticket|task|issue) (for|from) (this|that)\b/i;
const MENTION_RX = /(^|\s)@precode\b[,:]?/gi;
const wantsTicket = (text) => TICKET_RX.test(text.replace(MENTION_RX, ' '));
function teamDevs(pid) {
  const p = P(pid), team = S.teams.find((x) => x.id === p.team);
  const devs = (team ? team.members : []).filter((u) => U(u).role === 'Developer');
  return devs.length ? devs : S.users.filter((u) => u.role === 'Developer').map((u) => u.id);
}
const lightest = (pid) => teamDevs(pid).slice().sort((a, b) => openCount(a) / U(a).cap - openCount(b) / U(b).cap)[0];
/* Turns "KYC upload fails on Android 12 when the photo is over 5 MB. @PreCode make a ticket for this" into a ticket draft */
function draftFrom(src, o) {
  const clean = src.replace(MENTION_RX, ' ').replace(/\s+/g, ' ').trim().replace(/^(please\s+)?(log|create|make|file|open|raise|add)\s+(a|an)\s+(ticket|task|issue|bug)\s*(for|about|that)?\s*[:,-]?\s*/i, '');
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((x) => !TICKET_RX.test(x) && !/^(can|could|would) you\b/i.test(x) && x.replace(/[^a-z]/gi, '').length > 3);
  const body = sentences.join(' ').trim() || clean;
  let title = (sentences[0] || clean).replace(/[.!?]+$/, '').replace(/^(hey|hi)( team| all)?[,!]?\s*/i, '').replace(/^(seeing|noticed|looks like|i think|fyi[,:]?|so)\s+/i, '').replace(/,\s*(looking into it|any ideas|thoughts|can someone).*$/i, '').replace(/^the\s+/i, '');
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 72) title = title.slice(0, 72).replace(/\s+\S*$/, '') + '…';
  const all = body + ' ' + title;
  const bug = /\b(fail|fails|failed|failing|error|crash|crashes|broken|times? out|timeout|spam|no rate limit|doesn'?t work|throws|500)\b/i.test(all);
  const high = /\b(fail|fails|crash|blocked|blocking|urgent|down|outage|beta|spam)\b/i.test(all);
  const labels = [...new Set([bug ? 'bug' : 'improvement', ...(/android/i.test(all) ? ['android'] : []), ...(/\bios|iphone\b/i.test(all) ? ['ios'] : []), ...(/\b(slow|lag|freeze|fps|spam|load|rate limit)\b/i.test(all) ? ['performance'] : []), o.tag])].filter(Boolean);
  const p = P(o.project);
  return { title, desc: `${body}\n\n${o.where}`, project: p.id, assignee: o.assignee || lightest(p.id), reviewer: p.lead || leadsOf(p)[0], due: Date.now() + (high ? 3 : 7) * 864e5, priority: high ? 'High' : 'Normal', labels, code: o.code || null, repos: o.repos || null, files: o.files || null };
}
const loadOf = (u) => `${openCount(u)} of ${U(u).cap} open`;

/* ---------- Slack: a mock workspace where @PreCode turns a message into a ticket ---------- */
ui.sk = { conv: 'c:zomato', draft: '', typing: null, edit: null };
function skSeed() {
  const now = Date.now(), m = 6e4, h = 36e5;
  const msg = (by, ago, text, o = {}) => ({ id: 'k' + Math.random().toString(36).slice(2, 8), by, at: now - ago, text, ...o });
  return { unread: {}, conv: {
    'c:zomato': [msg('bot', 20 * h, 'Morning digest for *Rider Onboarding App*: PRE-162 Payout status notifications was approved yesterday. PRE-142 is waiting on review from Lina M.'), msg('lm', 2 * h, 'Beta with 500 riders is next week. Flag anything that blocks sign-ups here and I\'ll get it planned.'), msg('mr', 42 * m, 'Seeing KYC uploads time out on a few Android phones in the test hub, looking into it.')],
    'c:flipkart': [msg('jp', 5 * h, 'Pilot cities are confirmed: Bengaluru, Pune and Jaipur.'), msg('bot', 9 * h, 'PRE-133 Re-attempt flow for failed deliveries was approved by Neha S. It is ready for agents.'), msg('ak', 3 * h, 'Re-attempt flow is up as `delivery-api#44`.')],
    'c:paytm': [msg('rd', 6 * h, 'The rate limiter for status polling is in review as `payments-api#318`.')],
    'c:hdfc': [msg('pv', 4 * h, 'Autopay mandate screens are in progress.'), msg('dk', 50 * m, 'Support says renewal SMS reminders failed this morning with gateway timeouts. Pushing a quick retry.')]
  } };
}
const skOf = () => (S.sk = S.sk || skSeed());
const skConv = (k) => (skOf().conv[k] = skOf().conv[k] || []);
const skChName = (pid) => (S.slack.channels[pid] || '#' + pid).replace(/^#/, '');
const skDmKey = (u) => 'd:' + [S.me, u].sort().join('-');
function skTitle(k) {
  if (k.startsWith('c:')) return ['#', skChName(k.slice(2))];
  if (k.startsWith('a:')) return ['app', 'PreCode'];
  const [x, y] = k.slice(2).split('-'); return ['dm', U(x === S.me ? y : x).name];
}
const skProject = (k) => k.startsWith('c:') ? k.slice(2) : (S.projects.find((p) => (S.teams.find((t) => t.id === p.team) || { members: [] }).members.includes(S.me)) || S.projects[0]).id;
const skText = (s) => rich(s).replace(/\*([^*]+)\*/g, '<b>$1</b>').replace(/\b(PRE-\d+)\b/g, (x) => TK(x) ? `<a href="#task-${x}">${x}</a>` : x).replace(/\n/g, '<br>');
const SK_TRY = {
  'c:zomato': ['KYC upload fails on Android 12 when the photo is over 5 MB. @PreCode make a ticket for this', '@PreCode make a ticket for this', '@PreCode status PRE-136'],
  'c:hdfc': ['@PreCode make a ticket for this', '@PreCode status PRE-173'],
  'c:flipkart': ['Customers can\'t pick a re-attempt slot after 9 pm. @PreCode create a ticket', '@PreCode status PRE-133']
};
function skReply(k, text) {
  const now = Date.now(), list = skConv(k), bot = (o) => ({ id: uid(), by: 'bot', at: now, ...o });
  const st = text.match(/\bstatus\b\s*(PRE-\d+)/i);
  if (st) { const t = TK(st[1].toUpperCase()); return bot({ text: t ? `*${t.id} ${t.title}*\n${ST[t.status][0]} · assigned to ${U(t.assignee).name} · reviewer ${U(t.reviewer).name} · ${dueStr(t.due)}${openDrift(t) ? ` · ${plural(openDrift(t), 'open drift')}` : ''}` : `I couldn't find ${st[1]}.` }); }
  if (!wantsTicket(text)) return bot({ text: 'Hi! Here is what I can do:\n• Make a ticket from a message: `@PreCode make a ticket for this`\n• Check a task: `@PreCode status PRE-136`' });
  let src = text, from = null;
  const rest = text.replace(MENTION_RX, ' ').split(/(?<=[.!?])\s+/).filter((x) => !TICKET_RX.test(x)).join(' ').trim();
  if (rest.replace(/[^a-z]/gi, '').length < 12) { const prev = list.slice(0, -1).reverse().find((m) => m.by !== 'bot' && !wantsTicket(m.text)); if (prev) { src = prev.text; from = prev.by; } }
  const reporter = from || S.me, where = k.startsWith('c:') ? `#${skChName(k.slice(2))}` : 'a direct message';
  const d = draftFrom(src, { project: skProject(k), where: `Reported in ${where} by ${U(reporter).name}.`, tag: 'from-slack' });
  return bot({ text: from ? `Here's a ticket draft from ${first(from)}'s message above. Check it, then create it.` : 'Here\'s a ticket draft from your message. Check it, then create it.', card: { state: 'draft', d, where } });
}
function skSend(text) {
  text = String(text || '').trim(); if (!text) return;
  const k = ui.sk.conv, list = skConv(k);
  list.push({ id: uid(), by: S.me, at: Date.now(), text }); ui.sk.draft = '';
  const toBot = k.startsWith('a:') || /@precode\b/i.test(text);
  if (!toBot) { save(); skRefresh(true); return; }
  if (I('slack').status !== 'connected') { list.push({ id: uid(), by: 'bot', at: Date.now(), eph: true, text: 'PreCode can\'t reply: the app\'s Slack token expired. Reconnect it from the banner at the top of the channel.' }); save(); skRefresh(true); return; }
  ui.sk.typing = k; save(); skRefresh(true);
  setTimeout(() => { ui.sk.typing = null; list.push(skReply(k, text)); save(); skRefresh(true); }, fast ? 60 : 1000);
}
const skFind = (id) => { for (const [k, l] of Object.entries(skOf().conv)) { const m = l.find((x) => x.id === id); if (m) return [k, m]; } return []; };
function skCard(m) {
  const c = m.card, d = c.d, p = P(d.project);
  if (c.state === 'created') { const t = TK(c.taskId);
    return `<div class="sk-card sk-card--done"><div class="sk-card__kicker">${ic('check')}Ticket created</div><div class="sk-card__title"><a href="#task-${esc(c.taskId)}">${esc(c.taskId)} ${esc(t ? t.title : d.title)}</a></div>
      <div class="small">${esc(p.name)} · assigned to ${esc(U(d.assignee).name)} · reviewer ${esc(U(d.reviewer).name)} · ${esc(dueStr(d.due))}</div>
      <div class="sk-btns"><a class="sk-btn sk-btn--primary" href="#task-${esc(c.taskId)}">Open in PreCode</a></div></div>`; }
  if (c.state === 'cancelled') return `<div class="sk-card sk-card--muted"><div class="small pc-muted">Draft discarded by ${esc(first(c.by || S.me))}.</div></div>`;
  const f = (l, v) => `<div class="sk-field"><div class="sk-field__l">${l}</div><div>${v}</div></div>`;
  return `<div class="sk-card"><div class="sk-card__kicker">${ic('tasks')}New ticket · draft</div><div class="sk-card__title">${esc(d.title)}</div>
    <div class="sk-card__desc">${skText(d.desc.split('\n\n')[0])}</div>
    <div class="sk-fields">${f('Project', esc(p.name))}${f('Priority', esc(d.priority))}${f('Assignee', `${esc(U(d.assignee).name)} <span class="pc-muted">· ${loadOf(d.assignee)}</span>`)}${f('Reviewer', esc(U(d.reviewer).name))}${f('Due', esc(dueStr(d.due)))}${f('Labels', d.labels.map((x) => `<span class="sk-tag">${esc(x)}</span>`).join(' '))}</div>
    <div class="sk-card__ctx small pc-muted">Project from the channel · assignee has the lightest load on the team · reviewer is the project lead</div>
    <div class="sk-btns"><button class="sk-btn sk-btn--primary" data-act="skCreate" data-m="${esc(m.id)}">Create ticket</button><button class="sk-btn" data-act="skEdit" data-m="${esc(m.id)}">Edit fields</button><button class="sk-btn sk-btn--danger" data-act="skCancel" data-m="${esc(m.id)}">Cancel</button></div></div>`;
}
function skMsgs(k) {
  const list = skConv(k); let prev = null;
  const rows = list.map((m) => {
    const bot = m.by === 'bot', same = prev && prev.by === m.by && m.at - prev.at < 5 * 6e4 && !m.card && !m.eph; prev = m;
    const who = bot ? 'PreCode' : U(m.by).name, avatar = bot ? '<span class="sk-av sk-av--bot"><span class="pc-nav__mark"></span></span>' : `<span class="sk-av">${esc(U(m.by).initials)}</span>`;
    return `<div class="sk-msg${same ? ' sk-msg--cont' : ''}${m.eph ? ' sk-msg--eph' : ''}">${same ? `<span class="sk-msg__time">${clock(m.at)}</span>` : avatar}<div class="sk-msg__main">${same ? '' : `<div class="sk-msg__head"><b>${esc(who)}</b>${bot ? '<span class="sk-app">APP</span>' : ''}<span class="sk-msg__t">${clock(m.at)}</span></div>`}${m.eph ? '<div class="sk-eph">Only visible to you</div>' : ''}<div class="sk-msg__text">${skText(m.text)}</div>${m.card ? skCard(m) : ''}</div></div>`;
  }).join('');
  const [kind, name] = skTitle(k);
  const intro = `<div class="sk-intro"><div class="sk-intro__t">${kind === '#' ? '#' + esc(name) : esc(name)}</div><div class="small pc-muted">${kind === '#' ? `This channel is for ${esc(P(k.slice(2)).name)}. PreCode posts digests and approvals here.` : kind === 'app' ? 'Messages from the PreCode app. Ask it to make a ticket, or check a task.' : `This is the start of your conversation with ${esc(name)}.`}</div></div>`;
  return intro + rows + (ui.sk.typing === k ? '<div class="sk-typing"><span></span><span></span><span></span> PreCode is typing</div>' : '');
}
function skSide() {
  const un = skOf().unread, row = (k, label, icon, extra = '') => `<button class="sk-ch${ui.sk.conv === k ? ' is-on' : ''}${un[k] ? ' is-unread' : ''}" data-act="skGo" data-k="${esc(k)}">${icon}<span>${esc(label)}</span>${un[k] ? `<span class="sk-badge">${un[k]}</span>` : ''}${extra}</button>`;
  const mates = S.users.filter((u) => u.id !== S.me && u.role !== 'Guest').slice(0, 6);
  return `<div class="sk-ws"><b>PreCode Studio</b><span class="small">${esc(U(S.me).name)}</span></div>
    <div class="sk-sec">Channels</div>${S.projects.map((p) => row('c:' + p.id, skChName(p.id), '<span class="sk-hash">#</span>')).join('')}
    <div class="sk-sec">Direct messages</div>${mates.map((u) => row(skDmKey(u.id), u.name, `<span class="sk-av sk-av--xs">${esc(u.initials)}</span>`)).join('')}
    <div class="sk-sec">Apps</div>${row('a:' + S.me, 'PreCode', '<span class="sk-av sk-av--xs sk-av--bot"><span class="pc-nav__mark"></span></span>')}`;
}
function skAtPop() {
  const m = ui.sk.draft.match(/(^|\s)@(\w*)$/); if (!m) return '';
  const q = m[2].toLowerCase(), opts = [['PreCode', 'App · makes tickets, checks tasks', true], ...S.users.filter((u) => u.id !== S.me).map((u) => [first(u.id), u.name, false])].filter(([n]) => n.toLowerCase().startsWith(q)).slice(0, 5);
  return opts.length ? `<div class="sk-at" role="listbox">${opts.map(([n, d, b], i) => `<button role="option" class="sk-at__o${i === 0 ? ' is-on' : ''}" data-act="skAt" data-n="${esc(n)}">${b ? '<span class="sk-av sk-av--xs sk-av--bot"><span class="pc-nav__mark"></span></span>' : ''}<b>${esc(n)}</b><span class="small pc-muted">${esc(d)}</span></button>`).join('')}</div>` : '';
}
function vSlack() {
  const k = ui.sk.conv, [kind, name] = skTitle(k), x = I('slack'), tries = SK_TRY[k] || ['@PreCode make a ticket for this'];
  const members = k.startsWith('c:') ? (S.teams.find((t) => t.id === P(k.slice(2)).team) || { members: [] }).members : [];
  skOf().unread[k] = 0;
  return `<div class="pc-pagehead"><h1>Slack app</h1>${badge('Demo')}<span class="pc-spacer"></span>${S.me !== 'mr' ? '<button class="pc-btn" data-act="viewas" data-u="mr">Post as Meera R.</button>' : ''}<button class="pc-btn" data-act="configure" data-id="slack">${ic('gear')}Bot settings</button>
    <p class="sub">Mention <b>@PreCode</b> in a project channel and it drafts a ticket from the message: project from the channel, the lightest-loaded developer as assignee, the project lead as reviewer. Create it with one click.</p></div>
  <div class="sk-wrap"><div class="sk">
    <div class="sk-top"><span class="sk-top__nav">‹ ›</span><div class="sk-search">${ic('search')}Search PreCode Studio</div><span class="sk-av sk-av--xs">${esc(U(S.me).initials)}</span></div>
    <div class="sk-body">
      <nav class="sk-rail" aria-label="Workspace"><span class="sk-rail__ws">PS</span><span class="sk-rail__i is-on">${ic('dash')}<small>Home</small></span><span class="sk-rail__i">${ic('chat')}<small>DMs</small></span><span class="sk-rail__i">${ic('bolt')}<small>Activity</small></span></nav>
      <aside class="sk-side" aria-label="Channels">${skSide()}</aside>
      <section class="sk-main">
        <header class="sk-head"><b>${kind === '#' ? '# ' : ''}${esc(name)}</b>${members.length ? `<span class="sk-head__m">${members.slice(0, 3).map((u) => `<span class="sk-av sk-av--xs">${esc(U(u).initials)}</span>`).join('')}<span class="small">${members.length}</span></span>` : ''}<span class="pc-spacer"></span>${k.startsWith('c:') ? `<span class="small pc-muted sk-head__topic">${esc(P(k.slice(2)).name)} · ${esc(P(k.slice(2)).client || '')}</span>` : ''}</header>
        ${x.status !== 'connected' ? `<div class="sk-banner">${ic('warn')}<span style="flex:1">The PreCode app is disconnected: ${esc(x.note || 'its token expired')}. It can't reply to mentions until it's reconnected.</span><button class="sk-btn sk-btn--primary" data-act="connect" data-id="slack"${x.status === 'connecting' ? ' disabled' : ''}>${x.status === 'connecting' ? 'Connecting…' : 'Reconnect'}</button></div>` : ''}
        <div class="sk-msgs" id="sk-msgs" aria-live="polite">${skMsgs(k)}</div>
        <form class="sk-compose" data-form="skSend"><div class="sk-at-wrap" id="sk-at">${skAtPop()}</div>
          <textarea id="sk-in" class="sk-in" name="text" rows="1" data-bind="skdraft" placeholder="Message ${kind === '#' ? '#' + esc(name) : esc(name)}" aria-label="Message">${esc(ui.sk.draft)}</textarea>
          <div class="sk-compose__bar"><span class="small pc-muted">Type <b>@</b> to mention · <b>Enter</b> to send</span><span class="pc-spacer"></span><button class="sk-send" aria-label="Send">${ic('send')}</button></div></form>
        <div class="sk-try"><span class="small pc-muted">Try</span>${tries.map((s, i) => `<button class="pc-chip" data-act="skTry" data-i="${i}">${esc(s.length > 64 ? s.slice(0, 62) + '…' : s)}</button>`).join('')}</div>
      </section>
    </div></div></div>
  <div class="ide-notes">
    <div class="pc-stat"><div class="pc-stat__label">Reads</div><div class="pc-stat__value">The message, or the one above</div><div class="pc-stat__note">"Make a ticket for this" picks up the message it replies to.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Fills in</div><div class="pc-stat__value">Project, people and due date</div><div class="pc-stat__note">Channel to project, lightest-loaded developer, project lead as reviewer.</div></div>
    <div class="pc-stat"><div class="pc-stat__label">Creates</div><div class="pc-stat__value">A task in PreCode</div><div class="pc-stat__note">With a link back to the channel. The assignee gets a DM from the app.</div></div>
  </div>`;
}
function skRefresh(focusIn) {
  if (location.hash !== '#slack') return;
  render();
  const box = $('#sk-msgs'); if (box) box.scrollTop = box.scrollHeight;
  if (focusIn) { const n = $('#sk-in'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
}
function skEditModal(m) {
  const d = m.card.d, devs = S.users.filter((u) => u.role !== 'Guest'), revs = S.users.filter((u) => canReviewRole(u.id));
  overlay(`<div class="pc-card modal sk-modal" role="dialog" aria-modal="true" aria-label="Edit ticket"><form id="ske" data-form="skEdit" data-m="${esc(m.id)}">
    <div class="sk-modal__head"><span class="sk-av sk-av--xs sk-av--bot"><span class="pc-nav__mark"></span></span><b>Edit ticket</b><span class="pc-spacer"></span><button type="button" class="pc-btn pc-btn--ghost pc-btn--sm icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="pc-card__body stack-sm">
      <label class="field"><span>Title</span><input class="pc-input" name="title" required value="${esc(d.title)}"></label>
      <label class="field"><span>Description</span><textarea class="pc-textarea" name="desc" rows="4">${esc(d.desc)}</textarea></label>
      <div class="field-row"><label class="field"><span>Project</span><select class="pc-select pc-select--md" name="project">${S.projects.map((p) => opt(p.id, p.name, p.id === d.project)).join('')}</select></label>
        <label class="field"><span>Priority</span><select class="pc-select pc-select--md" name="priority">${['High', 'Normal', 'Low'].map((x) => opt(x, x, x === d.priority)).join('')}</select></label></div>
      <div class="field-row"><label class="field"><span>Assignee</span><select class="pc-select pc-select--md" name="assignee">${devs.map((u) => opt(u.id, `${u.name} · ${loadOf(u.id)}`, u.id === d.assignee)).join('')}</select></label>
        <label class="field"><span>Reviewer</span><select class="pc-select pc-select--md" name="reviewer">${revs.map((u) => opt(u.id, u.name, u.id === d.reviewer)).join('')}</select></label></div>
      <label class="field"><span>Due</span><input class="pc-input" type="date" name="due" value="${isoDate(d.due)}"></label>
    </div>
    <div class="pc-card__foot pc-row-flex"><span class="pc-spacer"></span><button type="button" class="sk-btn" data-act="close">Cancel</button><button class="sk-btn sk-btn--primary">Save</button></div></form></div>`);
}
Object.assign(A, {
  skGo: (d) => { ui.sk.conv = d.k; ui.sk.draft = ''; skRefresh(true); },
  skTry: (d) => { const s = (SK_TRY[ui.sk.conv] || ['@PreCode make a ticket for this'])[+d.i]; ui.sk.draft = s; skRefresh(true); },
  skAt: (d) => { ui.sk.draft = ui.sk.draft.replace(/@(\w*)$/, '@' + d.n + ' '); skRefresh(true); },
  skEdit: (d) => { const [, m] = skFind(d.m); if (m) skEditModal(m); },
  skCancel: (d) => { const [, m] = skFind(d.m); if (!m) return; m.card.state = 'cancelled'; m.card.by = S.me; save(); skRefresh(); },
  skCreate: (d) => {
    const [, m] = skFind(d.m); if (!m || m.card.state !== 'draft') return;
    const c = m.card, x = c.d, labels = [...x.labels, ...(x.priority === 'High' ? ['high-priority'] : [])];
    const t = createTask({ ...x, labels }, `Slack ${c.where}`);
    c.state = 'created'; c.taskId = t.id;
    const ak = 'a:' + x.assignee;
    skConv(ak).push({ id: uid(), by: 'bot', at: Date.now(), text: `${U(S.me).name} assigned you *${t.id} ${t.title}* from ${c.where}. Write the solution in PreCode; ${U(x.reviewer).name} reviews it.` });
    if (ak !== 'a:' + S.me || ui.sk.conv !== ak) skOf().unread[ak] = (skOf().unread[ak] || 0) + 1;
    save(); skRefresh(); toast(`Created <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a> from Slack and assigned ${esc(U(x.assignee).name)}.`);
  }
});
Object.assign(F, {
  skSend: (fd) => skSend(fd.get('text')),
  skEdit: (fd, form) => {
    const [, m] = skFind(form.dataset.m); if (!m) return; const d = m.card.d;
    Object.assign(d, { title: String(fd.get('title')).trim() || d.title, desc: String(fd.get('desc')).trim(), project: fd.get('project'), priority: fd.get('priority'), assignee: fd.get('assignee'), reviewer: fd.get('reviewer'), due: fd.get('due') ? new Date(fd.get('due') + 'T12:00:00').getTime() : d.due });
    closeOverlay(); save(); skRefresh();
  }
});
Object.assign(B, { skdraft: (el) => { ui.sk.draft = el.value; autosize(el); const a = $('#sk-at'); if (a) a.innerHTML = skAtPop(); } });
INPUT_ONLY.add('skdraft');

/* ---------- IDE: ask the assistant to log a ticket while you work ---------- */
ui.ide.chat = { msgs: [], draft: '', busy: false };
const ideCtx = (t) => ({ file: t.files[0] || 'README.md', lines: '8-14', repo: t.repos[0], branch: t.branch || branchFor(t) });
const ideTries = (t) => t.id === 'PRE-136' ? ['The nearby endpoint has no rate limit and riders spam refresh. Can you log this as a ticket?', 'Log a ticket: the cursor decoder throws on a malformed cursor instead of returning a 400.']
  : [`Log a ticket: ${ideCtx(t).file.split('/').pop()} has no tests for the error path.`, 'Can you create a ticket for adding request metrics to this endpoint?'];
function ideChatCard(t, m, i) {
  const c = m.card, d = c.d, created = c.state === 'created', p = P(d.project);
  if (c.state === 'discarded') return '<div class="ide-card ide-card--muted small">Draft discarded.</div>';
  if (created) return `<div class="ide-card ide-card--done"><div class="ide-card__k">${ic('check')}Created in PreCode</div><div><a href="#task-${esc(c.taskId)}" class="pc-mono">${esc(c.taskId)}</a> ${esc(d.title)}</div><div class="small pc-muted">${esc(p.name)} · ${esc(U(d.assignee).name)} · ${c.rel === 'blocker' ? `blocks ${esc(t.id)}` : c.rel === 'followup' ? `follow-up to ${esc(t.id)}` : 'not linked'}</div></div>`;
  const devs = S.users.filter((u) => u.role !== 'Guest'), revs = S.users.filter((u) => canReviewRole(u.id));
  const bind = (k) => `data-bind="idecard" data-i="${i}" data-k="${k}"`;
  return `<div class="ide-card"><div class="ide-card__k">${ic('tasks')}New PreCode ticket · draft</div>
    <input class="pc-input ide-card__title" ${bind('title')} value="${esc(d.title)}" aria-label="Title">
    <div class="ide-card__grid"><label><span>Project</span><b>${esc(p.name)}</b></label><label><span>Priority</span><select class="pc-select" ${bind('priority')}>${['High', 'Normal', 'Low'].map((x) => opt(x, x, x === d.priority)).join('')}</select></label>
      <label><span>Assignee</span><select class="pc-select" ${bind('assignee')}>${devs.map((u) => opt(u.id, `${u.name} · ${loadOf(u.id)}`, u.id === d.assignee)).join('')}</select></label><label><span>Reviewer</span><select class="pc-select" ${bind('reviewer')}>${revs.map((u) => opt(u.id, u.name, u.id === d.reviewer)).join('')}</select></label></div>
    <div class="pc-row-flex" style="flex-wrap:wrap;gap:6px"><span class="small pc-muted">Linked code</span><span class="pc-chip pc-mono">${esc(d.code.file.split('/').pop())}:${esc(d.code.lines)}</span><span class="pc-chip">${esc(d.code.branch)}</span></div>
    <div class="pc-row-flex" style="flex-wrap:wrap;gap:6px"><span class="small pc-muted">Relation to ${esc(t.id)}</span><div class="seg seg--sm" role="group">${[['followup', 'Follow-up'], ['blocker', 'Blocker'], ['none', 'Not linked']].map(([v, l]) => `<button aria-pressed="${c.rel === v}" data-act="ideRel" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="pc-row-flex"><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="ideDiscard" data-i="${i}">Discard</button><button class="pc-btn pc-btn--primary pc-btn--sm" data-act="ideCreate" data-i="${i}">${ic('plus')}Create ticket</button></div></div>`;
}
function ideChat(t) {
  const ch = ui.ide.chat, cx = ideCtx(t);
  const msgs = ch.msgs.filter((m) => m.task === t.id);
  return `<div class="ide__view ide-chat"><div class="ide-chat__log" id="ide-chat-log">
      ${msgs.length ? '' : `<div class="ide-chat__empty"><b>Claude Code</b><span class="small pc-muted">Connected to PreCode over MCP. Ask it to log anything that's outside the plan for ${esc(t.id)} as a ticket, without leaving the editor.</span></div>`}
      ${msgs.map((m) => { const i = ch.msgs.indexOf(m); return `<div class="ide-msg ide-msg--${m.by}"><div class="ide-msg__who">${m.by === 'me' ? esc(U(S.me).name) : 'Claude Code'}</div><div class="ide-msg__text">${rich(m.text)}</div>${m.card ? ideChatCard(t, m, i) : ''}</div>`; }).join('')}
      ${ch.busy ? '<div class="ide-msg ide-msg--ai"><div class="ide-msg__who">Claude Code</div><div class="sk-typing"><span></span><span></span><span></span> Thinking</div></div>' : ''}
    </div>
    <div class="ide-chat__try">${ideTries(t).map((s, i) => `<button class="pc-chip" data-act="ideTry" data-i="${i}">${esc(s.length > 58 ? s.slice(0, 56) + '…' : s)}</button>`).join('')}</div>
    <form class="ide-chat__in" data-form="ideChat"><div class="pc-row-flex" style="flex-wrap:wrap;gap:4px"><span class="pc-chip pc-mono">${ic('files').replace('<svg', '<svg style="width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2"')}${esc(cx.file.split('/').pop())}:${cx.lines} selected</span><span class="pc-chip">${esc(cx.branch)}</span><span class="pc-chip">${esc(t.id)}</span></div>
      <textarea id="ide-chat-in" class="pc-textarea" name="text" rows="2" data-bind="idechat" placeholder="Ask Claude Code, or say “log this as a ticket”" aria-label="Message Claude Code">${esc(ch.draft)}</textarea>
      <div class="pc-row-flex"><span class="hint" style="flex:1">Enter to send · the open file and selection go with the message</span><button class="pc-btn pc-btn--primary pc-btn--sm"${ch.busy ? ' disabled' : ''}>${ic('send')}Send</button></div></form></div>`;
}
function ideChatSend(text) {
  text = String(text || '').trim(); const t = TK(ui.ide.sel), ch = ui.ide.chat; if (!text || !t || ch.busy) return;
  ch.msgs.push({ by: 'me', text, task: t.id }); ch.draft = ''; ch.busy = true; ideRefresh(); ideChatScroll(true);
  setTimeout(() => {
    ch.busy = false; const cx = ideCtx(t);
    if (wantsTicket(text)) {
      const p = S.projects.find((x) => x.repos.includes(cx.repo)) || P(t.project);
      const d = draftFrom(text, { project: p.id, where: `Logged from the IDE while working on ${t.id} (${cx.branch}).\n\nLinked code: \`${cx.file}:${cx.lines}\``, tag: 'from-ide', code: { ...cx }, repos: [cx.repo], files: [cx.file] });
      ch.msgs.push({ by: 'ai', task: t.id, text: `That's outside the approved plan for \`${t.id}\`, so I won't change it on this branch. I drafted a PreCode ticket with the code you have selected attached. Check it and create it:`, card: { state: 'draft', d, rel: 'followup' } });
    } else ch.msgs.push({ by: 'ai', task: t.id, text: `I'm working from the approved plan for \`${t.id}\`. If you spot something outside it, say “log this as a ticket” and I'll draft one in PreCode with the code you have selected.` });
    ideRefresh(); ideChatScroll(true);
  }, fast ? 60 : 800);
}
function ideChatScroll(focusIn) { const l = $('#ide-chat-log'); if (l) l.scrollTop = l.scrollHeight; if (focusIn) { const n = $('#ide-chat-in'); if (n) n.focus(); } }
const taskLinks = (t) => (t.links || []).map((l) => { const x = TK(l.task); return x ? `<a class="pc-chip" href="#task-${esc(x.id)}">${{ 'blocked-by': 'Blocked by', blocks: 'Blocks', 'followed-by': 'Follow-up', follows: 'Follows up' }[l.rel]} <span class="pc-mono">${esc(x.id)}</span></a>` : ''; }).join('');
Object.assign(A, {
  ideTry: (d) => { const t = TK(ui.ide.sel); ui.ide.chat.draft = ideTries(t)[+d.i]; ideRefresh(); ideChatScroll(true); },
  ideRel: (d) => { ui.ide.chat.msgs[+d.i].card.rel = d.v; ideRefresh(); ideChatScroll(); },
  ideDiscard: (d) => { ui.ide.chat.msgs[+d.i].card.state = 'discarded'; ideRefresh(); },
  ideCreate: (d) => {
    const m = ui.ide.chat.msgs[+d.i], c = m.card, cur = TK(m.task); if (!c || c.state !== 'draft') return;
    const x = c.d, labels = [...x.labels, ...(x.priority === 'High' ? ['high-priority'] : [])];
    const t = createTask({ ...x, labels }, 'the IDE (Claude Code)');
    c.state = 'created'; c.taskId = t.id;
    if (c.rel !== 'none') {
      const blk = c.rel === 'blocker';
      t.links = [{ rel: blk ? 'blocks' : 'follows', task: cur.id }]; (cur.links = cur.links || []).push({ rel: blk ? 'blocked-by' : 'followed-by', task: t.id });
      cur.activity.push({ at: Date.now(), by: S.me, kind: 'field', text: `${U(S.me).name} logged ${t.id} from the IDE as ${blk ? 'a blocker' : 'a follow-up'}` });
    }
    ui.ide.panel = true;
    ui.ide.term.push(['mu', `› precode.create_task({ title: "${x.title}", project: "${x.project}", assignee: "${x.assignee}", code: "${x.code.file}:${x.code.lines}"${c.rel !== 'none' ? `, ${c.rel === 'blocker' ? 'blocks' : 'follows'}: "${cur.id}"` : ''} })`], ['ok', `PreCode  ${t.id} created · assigned to ${U(x.assignee).name} · reviewer ${U(x.reviewer).name}`]);
    ui.ide.chat.msgs.push({ by: 'ai', task: cur.id, text: `Created \`${t.id}\` and assigned ${U(x.assignee).name.replace(/\.$/, '')}. ${c.rel === 'blocker' ? `\`${cur.id}\` now shows it as a blocker.` : c.rel === 'followup' ? `It's linked as a follow-up to \`${cur.id}\`.` : ''} I haven't changed any code for it on this branch.` });
    save(); ideRefresh(); ideChatScroll(); toast(`Created <a href="#task-${esc(t.id)}" class="pc-mono">${esc(t.id)}</a> from the IDE.`);
  }
});
Object.assign(F, { ideChat: (fd) => ideChatSend(fd.get('text')) });
Object.assign(B, {
  idechat: (el) => { ui.ide.chat.draft = el.value; },
  idecard: (el) => { const c = ui.ide.chat.msgs[+el.dataset.i].card; c.d[el.dataset.k] = el.value; }
});
INPUT_ONLY.add('idechat');
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  if (e.target.id === 'sk-in') {
    e.preventDefault();
    const o = document.querySelector('#sk-at .sk-at__o'); if (o) { o.click(); return; }
    skSend(e.target.value);
  } else if (e.target.id === 'ide-chat-in') { e.preventDefault(); ideChatSend(e.target.value); }
});

/* ---------- Check history seed: 16 weeks of merge requests, so the lead report has a story ---------- */
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/* Each developer drifts in their own way: Aarav rarely logs drift, Meera drifts often but logs it, Dev pushes hotfixes without a plan */
const DEV_PROFILES = {
  ak: { project: 'flipkart', repos: ['delivery-api', 'delivery-web'], mrs: 3, p: { noplan: 0.04, unlogged: 0.2, drift: 0.07, delta: 0.05 }, kinds: ['Out of scope', 'Out of scope', 'Constraint', 'API contract'] },
  mr: { project: 'zomato', repos: ['rider-api', 'rider-app'], mrs: 3, p: { noplan: 0.02, unlogged: 0.03, drift: 0.05, delta: 0.2 }, kinds: ['API contract', 'API contract', 'Acceptance criteria', 'Constraint'] },
  rd: { project: 'paytm', repos: ['payments-api', 'checkout-sdk'], mrs: 3, p: { noplan: 0.09, unlogged: 0.08, drift: 0.08, delta: 0.06 }, kinds: ['Constraint', 'API contract', 'Out of scope'] },
  pv: { project: 'hdfc', repos: ['renewals-web', 'policy-api'], mrs: 2.6, p: { noplan: 0, unlogged: 0.02, drift: 0.03, delta: 0.05 }, kinds: ['Acceptance criteria', 'API contract'] },
  dk: { project: 'hdfc', repos: ['policy-api', 'renewals-web'], mrs: 2, p: { noplan: 0.2, unlogged: 0.07, drift: 0.06, delta: 0.04 }, kinds: ['Out of scope', 'Constraint'] }
};
function seedChecks() {
  const r = rng(11), out = [], now = Date.now(), D = 864e5, H = 36e5, WEEKS = 16; let n = 200, tk = 40;
  Object.entries(DEV_PROFILES).forEach(([u, pf]) => {
    for (let w = WEEKS - 1; w >= 0; w--) {
      const count = Math.max(1, Math.round(pf.mrs + r() * 2 - 1)), ease = 1 + 0.8 * (w / (WEEKS - 1));
      for (let i = 0; i < count; i++) {
        const at = now - w * 7 * D - (0.6 + r() * 6.2) * D, repo = pf.repos[Math.floor(r() * pf.repos.length)], ref = `${repo}#${n++}`, task = `PRE-${tk++}`;
        const x = r(); let acc = 0, cls = 'clean';
        for (const c of ['noplan', 'unlogged', 'drift', 'delta']) { acc += pf.p[c] * ease * 0.72; if (x < acc) { cls = c; break; } }
        const kind = () => pf.kinds[Math.floor(r() * pf.kinds.length)];
        const base = { ref, repo, project: pf.project, author: u, task: cls === 'noplan' ? null : task };
        const run = (dt, o) => { if (at + dt < now) out.push({ id: 'h' + out.length, at: at + dt, kinds: [], ...base, ...o }); };
        if (cls === 'clean') run(0, { result: 'clean' });
        else if (cls === 'noplan') { const y = r(); run(0, { result: 'noplan', resolution: y < 0.45 ? 'linked' : y < 0.7 ? 'trivial' : y < 0.85 ? 'planned' : w === 0 ? null : 'linked' }); }
        else if (cls === 'delta') { const kk = [kind()], ok = r() < 0.78; run(0, { result: 'delta', kinds: kk }); run(H * (2 + r() * 20), { result: ok ? 'delta' : 'drift', kinds: kk, decided: { v: ok ? 'accepted' : 'reverted', h: 1 + r() * 26 } }); if (!ok) run(H * 30, { result: 'clean', resolution: 'fixed' }); }
        else {
          const kk = cls === 'unlogged' ? ['Out of scope'] : [kind()]; run(0, { result: cls, kinds: kk });
          if (r() < 0.6) run(H * (1 + r() * 10), { result: 'clean', resolution: 'fixed' });
          else { run(H * (1 + r() * 6), { result: 'delta', kinds: kk, late: true }); run(H * (8 + r() * 12), { result: 'delta', kinds: kk, decided: { v: r() < 0.7 ? 'accepted' : 'reverted', h: 2 + r() * 30 } }); }
        }
      }
    }
  });
  /* The merge requests open in the GitLab demo, as their first runs */
  const L = (id, ago, ref, repo, project, author, task, result, kinds) => out.push({ id, at: now - ago, ref, repo, project, author, task, result, kinds, resolution: null });
  L('l1', 3 * H, 'payments-api#318', 'payments-api', 'paytm', 'rd', 'PRE-129', 'clean', []);
  L('l2', 5 * H, 'delivery-api#44', 'delivery-api', 'flipkart', 'ak', 'PRE-133', 'clean', []);
  L('l3', 40 * 6e4, 'delivery-api#44', 'delivery-api', 'flipkart', 'ak', 'PRE-133', 'unlogged', ['Out of scope']);
  L('l4', 26 * H, 'rider-api#57', 'rider-api', 'zomato', 'mr', 'PRE-136', 'drift', ['API contract', 'API contract', 'Acceptance criteria']);
  L('l5', 35 * 6e4, 'policy-api#12', 'policy-api', 'hdfc', 'dk', null, 'noplan', []);
  return out.sort((a, b) => a.at - b.at);
}
function ensureFlows() { if (!S.checks) S.checks = seedChecks(); skOf(); }

/* ---------- Lead report: plan drift across the team, and a work summary per person ---------- */
ui.rp = { days: 30, project: 'all', table: false };
const isLead = (u = S.me) => U(u).role === 'Admin' || S.projects.some((p) => leadsOf(p).includes(u));
const rpProjects = () => (U(S.me).role === 'Admin' ? S.projects : S.projects.filter((p) => leadsOf(p).includes(S.me)));
/* Roll a merge request's runs into one outcome: the worst thing the check found before any decision */
function mrRollup(recs) {
  const m = new Map();
  recs.forEach((c) => {
    let x = m.get(c.ref);
    if (!x) m.set(c.ref, x = { ref: c.ref, repo: c.repo, project: c.project, author: c.author, task: c.task, at: c.at, last: c.at, runs: 0, cls: 'clean', kinds: new Set(), resolution: null, decided: [], late: false });
    x.runs++; x.last = Math.max(x.last, c.at); if (c.task) x.task = c.task;
    if (!c.decided && CK_RANK[c.result] > CK_RANK[x.cls]) x.cls = c.result;
    (c.kinds || []).forEach((k) => x.kinds.add(k)); if (c.resolution) x.resolution = c.resolution; if (c.decided) x.decided.push(c.decided); if (c.late) x.late = true;
  });
  return [...m.values()];
}
function rpStats(mrs) {
  const planned = mrs.filter((x) => x.cls !== 'noplan'), drifted = planned.filter((x) => x.cls !== 'clean');
  const c = (k) => mrs.filter((x) => x.cls === k).length, dec = mrs.flatMap((x) => x.decided);
  const hs = dec.map((x) => x.h).sort((a, b) => a - b);
  return { mrs: mrs.length, planned: planned.length, drifted: drifted.length, rate: planned.length ? drifted.length / planned.length : null,
    clean: c('clean'), logged: c('delta'), drift: c('drift'), unlogged: c('unlogged'), noplan: c('noplan'), noplanOpen: mrs.filter((x) => x.cls === 'noplan' && !x.resolution).length,
    loggedFirst: drifted.length ? c('delta') / drifted.length : null, accepted: dec.filter((x) => x.v === 'accepted').length, reverted: dec.filter((x) => x.v === 'reverted').length,
    medianH: hs.length ? hs[Math.floor(hs.length / 2)] : null, tasks: new Set(planned.map((x) => x.task).filter(Boolean)).size };
}
function rpData() {
  const projs = rpProjects(), ids = (ui.rp.project === 'all' ? projs : projs.filter((p) => p.id === ui.rp.project)).map((p) => p.id);
  const D = 864e5, now = Date.now(), from = now - ui.rp.days * D, prevFrom = from - ui.rp.days * D;
  const all = mrRollup((S.checks || []).filter((c) => ids.includes(c.project)));
  const cur = all.filter((x) => x.at >= from), prev = all.filter((x) => x.at >= prevFrom && x.at < from);
  const members = [...new Set([...ids.flatMap((pid) => teamDevs(pid)), ...cur.map((x) => x.author)])].filter((u) => S.users.some((y) => y.id === u)).sort((a, b) => U(a).name.localeCompare(U(b).name));
  const weeks = Array.from({ length: 8 }, (_, i) => { const end = now - (7 - i) * 7 * D, start = end - 7 * D; return { start, end, mrs: all.filter((x) => x.at >= start && x.at < end) }; });
  return { ids, cur, prev, all, members, weeks, team: rpStats(cur), before: rpStats(prev) };
}
const pct = (v) => v == null ? '—' : Math.round(v * 100) + '%';
const shortDate = (ts) => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/* Outcome categories, in the fixed slot order of the validated categorical palette */
const RP_CATS = [['clean', 'On plan', 1], ['delta', 'Drift logged first', 2], ['drift', 'Differs, not logged', 3], ['unlogged', 'Out of scope, not logged', 4], ['noplan', 'No plan', 5]];
function rpTrend(weeks, avg) {
  const W = 640, H = 196, L = 40, R = 92, T = 14, B = 28, pw = W - L - R, ph = H - T - B;
  const pts = weeks.map((w) => { const s = rpStats(w.mrs); return { ...w, s, v: s.rate }; });
  const maxV = Math.max(0.2, ...pts.map((p) => p.v || 0), avg || 0), top = Math.ceil(maxV * 10) / 10;
  const x = (i) => L + (pw * i) / (pts.length - 1), y = (v) => T + ph - (ph * v) / top;
  const grid = [0, top / 2, top].map((g) => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="viz-grid"/><text x="${L - 8}" y="${y(g) + 4}" class="viz-tick" text-anchor="end">${Math.round(g * 100)}%</text>`).join('');
  const line = pts.filter((p) => p.v != null).map((p, i) => `${i ? 'L' : 'M'}${x(pts.indexOf(p)).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const lastI = pts.length - 1, last = pts[lastI];
  const hits = pts.map((p, i) => `<g class="viz-hit" data-tip="${esc(`Week of ${shortDate(p.start)}: ${pct(p.v)} drift · ${p.s.drifted} of ${p.s.planned} planned merge requests${p.s.noplan ? ` · ${p.s.noplan} without a plan` : ''}`)}"><rect x="${x(i) - pw / 14}" y="${T}" width="${pw / 7}" height="${ph}" fill="transparent"/><line class="viz-cross" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${T + ph}"/>${p.v != null ? `<circle class="viz-hdot" cx="${x(i)}" cy="${y(p.v)}" r="5"/>` : ''}</g>`).join('');
  const labels = pts.map((p, i) => i % 2 === lastI % 2 ? `<text x="${x(i)}" y="${H - 8}" class="viz-tick" text-anchor="middle">${shortDate(p.start)}</text>` : '').join('');
  return `<svg class="viz-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly team drift rate over the last 8 weeks, from ${pct(pts[0].v)} to ${pct(last.v)}. Team average for the period ${pct(avg)}.">
    ${grid}${avg != null ? `<line x1="${L}" x2="${W - R}" y1="${y(avg)}" y2="${y(avg)}" class="viz-ref"/><text x="${W - R + 6}" y="${y(avg) + 4}" class="viz-reflabel">Team avg ${pct(avg)}</text>` : ''}
    <path d="${line}" class="viz-line"/>${last.v != null ? `<circle cx="${x(lastI)}" cy="${y(last.v)}" r="4.5" class="viz-dot"/><text x="${x(lastI) - 8}" y="${y(last.v) + (last.v > (avg || 0) ? -10 : 18)}" class="viz-label" text-anchor="end">${pct(last.v)}</text>` : ''}
    ${labels}${hits}</svg>`;
}
function rpBreakdown(s) {
  const tot = s.mrs || 1, segs = RP_CATS.map(([k, l, slot]) => [k, l, slot, s[k === 'delta' ? 'logged' : k]]).filter((x) => x[3]);
  return `<div class="viz-stack" role="img" aria-label="${segs.map(([, l, , n]) => `${l}: ${n}`).join(', ')}">${segs.map(([k, l, slot, n]) => `<span class="viz-seg" style="flex:${n};background:var(--series-${slot})" data-tip="${esc(`${l}: ${n} of ${s.mrs} merge requests (${pct(n / tot)})`)}"></span>`).join('')}</div>
    <ul class="viz-legend">${RP_CATS.map(([k, l, slot]) => { const n = s[k === 'delta' ? 'logged' : k]; return `<li><span class="viz-key" style="background:var(--series-${slot})"></span>${esc(l)}<b>${n}</b><span class="pc-muted">${pct(n / tot)}</span></li>`; }).join('')}</ul>`;
}
function rpSpark(weeks, u) {
  const vs = weeks.map((w) => rpStats(w.mrs.filter((x) => x.author === u)).rate), W = 84, H = 26, max = Math.max(0.3, ...vs.map((v) => v || 0));
  const x = (i) => 2 + ((W - 4) * i) / (vs.length - 1), y = (v) => H - 3 - ((H - 6) * v) / max;
  const d = vs.map((v, i) => v == null ? null : [x(i), y(v)]).filter(Boolean).map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
  return `<svg class="viz-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly drift rate: ${vs.map(pct).join(', ')}" data-tip="${esc('Last 8 weeks: ' + vs.map(pct).join(' · '))}"><path d="${d}" class="viz-line viz-line--thin"/></svg>`;
}
function rpRateBar(v, avg) {
  const scale = 0.6, w = v == null ? 0 : Math.min(1, v / scale) * 100, a = Math.min(1, (avg || 0) / scale) * 100;
  return `<div class="viz-rate" data-tip="${esc(`${pct(v)} drift · team average ${pct(avg)}`)}"><span class="viz-rate__fill" style="width:${w}%"></span>${avg != null ? `<span class="viz-rate__avg" style="left:${a}%"></span>` : ''}</div>`;
}
function coachNote(s, team) {
  if (!s.mrs) return 'No merge requests in this period.';
  const notes = [];
  if (s.unlogged + s.drift >= 2 && s.unlogged + s.drift > s.logged) notes.push(`${s.unlogged + s.drift} of ${s.drifted} drifts were found by the check, not logged first. Logging a drift from the IDE when the plan stops fitting keeps the merge unblocked.`);
  if (s.logged >= 2 && s.logged >= s.unlogged + s.drift) notes.push(`Logs drift before pushing: ${pct(s.loggedFirst)} of drifts were raised as deltas first.`);
  if (s.noplan >= 2) notes.push(`${s.noplan} merge requests had no plan. A one-line ticket from Slack or the IDE takes a minute and links the work.`);
  if (s.rate != null && team.rate != null && s.rate <= team.rate * 0.5 && s.planned >= 3) notes.push('Stays close to the plan.');
  return notes.join(' ') || 'Drift in line with the team.';
}
function vReport() {
  if (!isLead()) return `<div class="pc-pagehead"><h1>Team report</h1></div><div class="pc-card"><div class="empty"><div class="heading">For leads and admins</div><p>The team report shows plan drift for the projects you lead.</p><p style="margin-top:12px"><button class="pc-btn" data-act="viewas" data-u="ns">View as Neha S. · Lead</button></p></div></div>`;
  const R = rpData(), s = R.team, b = R.before, projs = rpProjects();
  const delta = s.rate != null && b.rate != null ? Math.round((s.rate - b.rate) * 100) : null;
  const open = R.cur.filter((x) => x.cls === 'noplan' && !x.resolution).sort((a, b2) => b2.at - a.at);
  const rows = R.members.map((u) => { const ms = R.cur.filter((x) => x.author === u), st = rpStats(ms); return { u, st }; });
  const kinds = {}; R.cur.forEach((x) => x.kinds.forEach((k) => { kinds[k] = (kinds[k] || 0) + 1; }));
  const tile = (label, value, note, tip) => `<div class="pc-stat"${tip ? ` data-tip="${esc(tip)}"` : ''}><div class="pc-stat__label">${label}</div><div class="pc-stat__value">${value}</div><div class="pc-stat__note">${note}</div></div>`;
  return `<div class="pc-pagehead"><h1>Team report</h1><span class="pc-spacer"></span><button class="pc-btn" data-act="rpCsv">${ic('down')}Export CSV</button>
    <p class="sub">How closely merge requests followed their approved plans, from every <span class="pc-mono">precode/design-check</span> run in ${projs.length === S.projects.length ? 'all projects' : esc(projs.map((p) => p.name).join(', '))}. People are listed by name, not ranked.</p></div>
  <div class="rp-filters"><div class="seg" role="group" aria-label="Period">${[[14, '2 weeks'], [30, '30 days'], [56, '8 weeks']].map(([d, l]) => `<button aria-pressed="${ui.rp.days === d}" data-act="rpDays" data-d="${d}">${l}</button>`).join('')}</div>
    <select class="pc-select pc-select--md" data-bind="rpproject" aria-label="Project">${opt('all', 'All my projects', ui.rp.project === 'all')}${projs.map((p) => opt(p.id, p.name, ui.rp.project === p.id)).join('')}</select>
    <span class="small pc-muted">${s.mrs} merge requests · ${shortDate(Date.now() - ui.rp.days * 864e5)} to today</span></div>
  <div class="pc-stats pc-stats--5">
    ${tile('Team drift rate', pct(s.rate), delta == null ? 'no earlier data' : `${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${Math.abs(delta)} pts vs previous ${ui.rp.days} days`, 'Planned merge requests where the code left the plan ÷ all planned merge requests')}
    ${tile('Drift logged first', pct(s.loggedFirst), `${s.logged} of ${s.drifted} drifts raised before the check`, 'Drifts the developer logged as a delta before the check found them')}
    ${tile('Drift not logged', s.unlogged + s.drift, `${s.unlogged} out of scope · ${s.drift} contradict the plan`)}
    ${tile('Without a plan', s.noplan, s.noplanOpen ? `${s.noplanOpen} still unlinked` : 'all linked or marked trivial')}
    ${tile('Deltas decided', s.accepted + s.reverted, `${s.accepted} accepted · ${s.reverted} reverted${s.medianH != null ? ` · median ${s.medianH < 1 ? '<1' : Math.round(s.medianH)} h` : ''}`)}
  </div>
  <div class="cols rp-cols">
    <section class="pc-card viz"><div class="pc-card__head"><h2 class="pc-card__title">Drift rate by week</h2><span class="pc-spacer"></span><button class="pc-btn pc-btn--ghost pc-btn--sm" data-act="rpTable" aria-pressed="${ui.rp.table}">${ic(ui.rp.table ? 'chart' : 'list')}${ui.rp.table ? 'Chart' : 'Table'}</button></div>
      <div class="pc-card__body">${ui.rp.table ? `<table class="rp-table rp-table--sm"><thead><tr><th>Week of</th><th>Planned</th><th>Drifted</th><th>Rate</th><th>No plan</th></tr></thead><tbody>${R.weeks.map((w) => { const x = rpStats(w.mrs); return `<tr><td>${shortDate(w.start)}</td><td>${x.planned}</td><td>${x.drifted}</td><td>${pct(x.rate)}</td><td>${x.noplan}</td></tr>`; }).join('')}</tbody></table>` : rpTrend(R.weeks, s.rate)}
      <div class="hint">Last 8 weeks, all members. The dashed line is the team average for the selected period.</div></div></section>
    <div class="stack">
      <section class="pc-card viz"><div class="pc-card__head"><h2 class="pc-card__title">Outcomes</h2><span class="pc-spacer"></span><span class="small pc-muted">${s.mrs} merge requests</span></div><div class="pc-card__body">${rpBreakdown(s)}</div></section>
      <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">What drifted</h2></div><ul class="pc-list">${Object.entries(kinds).sort((a, c) => c[1] - a[1]).map(([k, n]) => `<li class="pc-list__row static"><div class="pc-list__main"><div class="pc-list__title">${esc(k)}</div></div><b>${n}</b></li>`).join('') || '<li class="pc-list__row static pc-muted">Nothing drifted.</li>'}</ul></section>
    </div>
  </div>
  <section class="pc-card viz"><div class="pc-card__head"><h2 class="pc-card__title">Team members</h2><span class="pc-spacer"></span><span class="small pc-muted">Click a row for the work summary</span></div>
    <div class="rp-scroll"><table class="rp-table"><thead><tr><th scope="col">Member</th><th scope="col">Tasks</th><th scope="col">Merge requests</th><th scope="col">Drift rate <span class="pc-muted">· vs team ${pct(s.rate)}</span></th><th scope="col">Logged first</th><th scope="col">Not logged</th><th scope="col">No plan</th><th scope="col">Deltas</th><th scope="col">8 weeks</th></tr></thead>
    <tbody>${rows.map(({ u, st }) => `<tr data-act="rpMember" data-u="${esc(u)}"><th scope="row"><span class="pc-row-flex">${av(u, true)}${esc(U(u).name)}</span></th><td>${st.tasks}</td><td>${st.mrs}</td><td><div class="rp-rate"><span>${pct(st.rate)}</span>${rpRateBar(st.rate, s.rate)}</div></td><td>${st.logged}</td><td>${st.unlogged + st.drift ? `<b>${st.unlogged + st.drift}</b>` : 0}</td><td>${st.noplan}</td><td>${st.accepted} ✓ · ${st.reverted} ↺</td><td>${rpSpark(R.weeks, u)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">Team</th><td>${s.tasks}</td><td>${s.mrs}</td><td>${pct(s.rate)}</td><td>${s.logged}</td><td>${s.unlogged + s.drift}</td><td>${s.noplan}</td><td>${s.accepted} ✓ · ${s.reverted} ↺</td><td></td></tr></tfoot></table></div>
    <div class="pc-card__foot small pc-muted">Tasks: distinct tasks with merge requests. ✓ accepted, ↺ reverted. The bar's tick marks the team average.</div></section>
  <section class="pc-card"><div class="pc-card__head"><h2 class="pc-card__title">Unplanned work</h2>${open.length ? badge(plural(open.length, 'open'), 'pending') : badge('All linked', 'approved')}<span class="pc-spacer"></span><span class="small pc-muted">Commits with no approved plan. They warn, never block.</span></div>
    <ul class="pc-list">${open.map((x) => `<li class="pc-list__row static">${badge('No plan', 'pending')}<div class="pc-list__main"><div class="pc-list__title pc-mono">${esc(x.ref)}</div><div class="pc-list__meta">${esc(U(x.author).name)} · ${esc(P(x.project).name)} · ${ago(x.at)}</div></div>${GL_MR[x.ref] ? `<button class="pc-btn pc-btn--sm" data-act="rpOpenMr" data-id="${esc(x.ref)}">Open in GitLab</button>` : ''}</li>`).join('') || '<li class="pc-list__row static pc-muted">Every commit in this period links a plan or was marked trivial.</li>'}</ul></section>`;
}
function rpMemberDrawer(u) {
  const R = rpData(), ms = R.cur.filter((x) => x.author === u).sort((a, b) => b.at - a.at), st = rpStats(ms);
  const kinds = {}; ms.forEach((x) => x.kinds.forEach((k) => { kinds[k] = (kinds[k] || 0) + 1; }));
  const CL = { clean: ['On plan', 'approved'], delta: ['Drift logged first', 'review'], drift: ['Differs, not logged', 'rejected'], unlogged: ['Out of scope, not logged', 'rejected'], noplan: ['No plan', 'pending'] };
  const shipped = S.tasks.filter((t) => t.assignee === u && t.status === 'done');
  drawer(U(u).name, `<div class="pc-stats rp-mini">
      <div class="pc-stat"><div class="pc-stat__label">Drift rate</div><div class="pc-stat__value">${pct(st.rate)}</div><div class="pc-stat__note">team ${pct(R.team.rate)}</div></div>
      <div class="pc-stat"><div class="pc-stat__label">Logged first</div><div class="pc-stat__value">${pct(st.loggedFirst)}</div><div class="pc-stat__note">${st.logged} of ${st.drifted} drifts</div></div>
      <div class="pc-stat"><div class="pc-stat__label">Merge requests</div><div class="pc-stat__value">${st.mrs}</div><div class="pc-stat__note">${st.tasks} tasks · ${st.noplan} without a plan</div></div></div>
    <div class="pc-card"><div class="pc-card__body small">${esc(coachNote(st, R.team))}</div></div>
    <div class="field"><span>Weekly drift rate</span><div class="viz">${rpSpark(R.weeks, u).replace('class="viz-spark"', 'class="viz-spark viz-spark--lg"')}</div></div>
    ${Object.keys(kinds).length ? `<div class="field"><span>Most common drift</span><div class="pc-row-flex" style="flex-wrap:wrap">${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="pc-chip">${esc(k)} ×${n}</span>`).join('')}</div></div>` : ''}
    ${shipped.length ? `<div class="field"><span>Done in PreCode</span><div class="pc-row-flex" style="flex-wrap:wrap">${shipped.map((t) => `<a class="pc-chip" href="#task-${esc(t.id)}" data-act="close">${esc(t.id)} ${esc(t.title)}</a>`).join('')}</div></div>` : ''}
    <div class="field"><span>Merge requests in the last ${ui.rp.days} days</span><div class="pc-card"><ul class="pc-list">${ms.map((x) => `<li class="pc-list__row static">${badge(...CL[x.cls])}<div class="pc-list__main"><div class="pc-list__title pc-mono">${esc(x.ref)}</div><div class="pc-list__meta">${x.task ? esc(x.task) + ' · ' : ''}${plural(x.runs, 'check run')} · ${ago(x.at)}${x.resolution ? ' · ' + esc(x.resolution) : ''}${x.kinds.size ? ' · ' + esc([...x.kinds].join(', ')) : ''}</div></div>${GL_MR[x.ref] ? `<button class="pc-btn pc-btn--sm" data-act="rpOpenMr" data-id="${esc(x.ref)}">Open</button>` : ''}</li>`).join('') || '<li class="pc-list__row static pc-muted">None.</li>'}</ul></div></div>`, `<span class="pc-badge">${esc(U(u).role)}</span>`);
}
function rpCsv() {
  const R = rpData(), q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [['Member', 'Tasks', 'Merge requests', 'Planned', 'Drifted', 'Drift rate', 'Logged first', 'Out of scope not logged', 'Differs not logged', 'No plan', 'Accepted', 'Reverted'].join(',')];
  R.members.forEach((u) => { const s = rpStats(R.cur.filter((x) => x.author === u)); lines.push([q(U(u).name), s.tasks, s.mrs, s.planned, s.drifted, pct(s.rate), s.logged, s.unlogged, s.drift, s.noplan, s.accepted, s.reverted].join(',')); });
  const s = R.team; lines.push([q('Team'), s.tasks, s.mrs, s.planned, s.drifted, pct(s.rate), s.logged, s.unlogged, s.drift, s.noplan, s.accepted, s.reverted].join(','));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = `precode-drift-${isoDate(Date.now())}.csv`; document.body.appendChild(a); a.click(); a.remove();
}
/* Small dashboard card for leads */
function rpDashCard() {
  if (!isLead()) return '';
  const keep = ui.rp; ui.rp = { ...keep, days: 30, project: 'all' }; const R = rpData(); ui.rp = keep;
  const s = R.team;
  return `<div class="pc-card"><div class="pc-card__head">${ic('chart')}<h2 class="pc-card__title">Plan drift · 30 days</h2><span class="pc-spacer"></span><a class="small" href="#report">Team report</a></div>
    <div class="pc-card__body stack-sm"><div class="pc-row-flex"><span class="rp-big">${pct(s.rate)}</span><span class="small pc-muted">of planned merge requests left the plan · ${pct(s.loggedFirst)} logged first</span></div>
    ${s.noplanOpen ? `<div class="small">${badge(plural(s.noplanOpen, 'commit'), 'pending')} without a plan, still unlinked</div>` : ''}</div></div>`;
}
Object.assign(A, {
  rpDays: (d) => { ui.rp.days = +d.d; render(); },
  rpTable: () => { ui.rp.table = !ui.rp.table; render(); },
  rpMember: (d) => rpMemberDrawer(d.u),
  rpCsv: () => { rpCsv(); toast('Exported the team report as CSV.'); },
  rpOpenMr: (d) => { closeOverlay(); ui.gl.pr = d.id; ui.gl.tab = 'overview'; location.hash = 'gitlab'; }
});
Object.assign(B, { rpproject: (el) => { ui.rp.project = el.value; render(); } });

/* Tooltip for any element with data-tip: charts, bars, segments and stat tiles */
(() => {
  let tip = null;
  const hide = () => { if (tip) { tip.remove(); tip = null; } };
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest('[data-tip]'); if (!el) { hide(); return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'viz-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.textContent = el.getAttribute('data-tip');
  });
  document.addEventListener('mousemove', (e) => { if (!tip) return; const w = tip.offsetWidth; tip.style.left = Math.min(window.innerWidth - w - 8, e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 16) + 'px'; });
  document.addEventListener('scroll', hide, true);
  window.addEventListener('hashchange', hide);
})();

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('scrim')) { closeOverlay(); return; }
  const el = e.target.closest('[data-act]');
  const formControl = e.target.closest('select, input, textarea');
  if (el && el !== e.target && formControl && el.contains(formControl)) return;
  if (el && A[el.dataset.act]) {
    if (el.tagName !== 'A' || !el.getAttribute('href')) e.preventDefault();
    A[el.dataset.act](el.dataset, el, e);
    if (el.tagName === 'A' && el.getAttribute('href') === location.hash) render();
    return;
  }
  const go = e.target.closest('[data-go]');
  if (go && !e.target.closest('a, button, select, input, textarea')) { closeOverlay(); location.hash = go.dataset.go; }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#overlay').innerHTML) closeOverlay();
  const isKeyboardActivation = e.key === 'Enter' || e.key === ' ';
  const isClickableTarget = e.target.matches(
    '[data-go], li[data-act], tr[data-act], .pc-ide__row, .pc-ide__section[data-act], .pc-media__add'
  );
  if (isKeyboardActivation && isClickableTarget) {
    e.preventDefault();
    e.target.click();
  }
});
document.addEventListener('input', (event) => {
  const binding = event.target.dataset && event.target.dataset.bind;
  if (binding && B[binding] && INPUT_ONLY.has(binding)) B[binding](event.target);
});
document.addEventListener('change', (e) => {
  const el = e.target, k = el.dataset && el.dataset.bind;
  if (k && B[k] && !INPUT_ONLY.has(k)) { B[k](el); return; }
  if (el.dataset && el.dataset.media != null) {
    const t = curTask(), b = t.solution.blocks[+el.dataset.media];
    const files = [...el.files]; let pending = files.length;
    const doneOne = () => { if (--pending === 0) { touch(t); commit(); } };
    files.forEach((f) => {
      const m = { id: uid(), name: f.name, type: f.type }; b.items.push(m);
      if (/^image\//.test(f.type) && f.size < 1.5e6) { const r = new FileReader(); r.onload = () => { m.src = r.result; doneOne(); }; r.onerror = doneOne; r.readAsDataURL(f); }
      else { blobs[m.id] = URL.createObjectURL(f); doneOne(); }
    });
  }
});
document.addEventListener('submit', (event) => {
  const form = event.target;
  const handler = form.dataset.form && F[form.dataset.form];
  if (!handler) return;

  event.preventDefault();
  handler(new FormData(form), form);
});
window.addEventListener('hashchange', () => { closeOverlay(); render(); });

/* ---------- boot ---------- */
S = migrate(load());
ensureFlows();
const root = document.documentElement;
if (S.theme) root.dataset.theme = S.theme;
else if (!root.dataset.theme && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) root.dataset.theme = 'dark';
render();
}
