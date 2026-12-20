(function () {
  'use strict';
  const STATUSES = ['Saved', 'Applied', 'Test', 'Interview', 'Offer', 'Rejected'];
  const $ = (id) => document.getElementById(id);
  const state = { token: null, user: null, mode: 'login', editingId: null, query: { q: '', status: '', jobType: '', sort: 'updated', order: 'desc', page: 1, pageSize: 8 } };

  // Tiny DOM helper. Text is always added with createTextNode / textContent, never innerHTML,
  // so text typed by a user (or copied from a job post) can never run as code (XSS-safe).
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const clear = (el) => el.replaceChildren();

  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  async function api(method, url, body, raw) {
    const res = await fetch(url, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && state.token) { logout(); toast('Session expired, please sign in again'); throw new Error('unauthorised'); }
    if (raw) return res;
    const data = res.status === 204 ? null : await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.details = data.details; throw e; }
    return data;
  }

  // ---------- session ----------
  function saveSession() { try { sessionStorage.setItem('ct', JSON.stringify({ token: state.token, user: state.user })); } catch { /* storage may be blocked */ } }
  function loadSession() { try { const s = JSON.parse(sessionStorage.getItem('ct')); if (s && s.token) { state.token = s.token; state.user = s.user; } } catch { /* ignore */ } }
  function logout() {
    state.token = null; state.user = null;
    try { sessionStorage.removeItem('ct'); } catch { /* ignore */ }
    showView();
  }
  function showView() {
    const signedIn = !!state.token;
    $('auth-view').hidden = signedIn; $('app-view').hidden = !signedIn; $('user-box').hidden = !signedIn;
    if (signedIn) { $('user-name').textContent = state.user.name; refresh(); }
  }

  // ---------- auth form ----------
  function setMode(mode) {
    state.mode = mode;
    $('tab-login').classList.toggle('active', mode === 'login'); $('tab-register').classList.toggle('active', mode === 'register');
    $('tab-login').setAttribute('aria-selected', String(mode === 'login')); $('tab-register').setAttribute('aria-selected', String(mode === 'register'));
    $('name-row').hidden = mode === 'login';
    $('auth-submit').textContent = mode === 'login' ? 'Sign in' : 'Create account';
    $('f-password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    $('auth-error').hidden = true;
  }
  $('tab-login').addEventListener('click', () => setMode('login'));
  $('tab-register').addEventListener('click', () => setMode('register'));
  $('auth-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const err = $('auth-error'); err.hidden = true;
    const body = { email: $('f-email').value, password: $('f-password').value };
    if (state.mode === 'register') body.name = $('f-name').value;
    try {
      const data = await api('POST', state.mode === 'login' ? '/api/auth/login' : '/api/auth/register', body);
      state.token = data.token; state.user = data.user; saveSession();
      $('f-password').value = '';
      showView();
    } catch (e) {
      err.textContent = e.details ? Object.values(e.details).join('. ') : e.message; err.hidden = false;
    }
  });
  $('btn-logout').addEventListener('click', logout);

  // ---------- dashboard ----------
  function statCard(n, label) { return h('div', { class: 'card' }, h('div', { class: 'n' }, n), h('div', { class: 'l' }, label)); }

  function renderChart(byStatus) {
    const NS = 'http://www.w3.org/2000/svg';
    const max = Math.max(1, ...STATUSES.map((s) => byStatus[s]));
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 420 ' + (STATUSES.length * 32 + 8)); svg.setAttribute('class', 'chart');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Applications per stage: ' + STATUSES.map((s) => s + ' ' + byStatus[s]).join(', '));
    STATUSES.forEach((s, i) => {
      const y = i * 32 + 6, w = Math.round((byStatus[s] / max) * 270);
      const label = document.createElementNS(NS, 'text'); label.setAttribute('x', '0'); label.setAttribute('y', String(y + 16)); label.textContent = s;
      const bar = document.createElementNS(NS, 'rect'); bar.setAttribute('x', '80'); bar.setAttribute('y', String(y)); bar.setAttribute('height', '22'); bar.setAttribute('rx', '5');
      bar.setAttribute('width', String(Math.max(byStatus[s] ? w : 2, 2))); bar.setAttribute('class', 'bar-' + s);
      const val = document.createElementNS(NS, 'text'); val.setAttribute('x', String(80 + Math.max(w, 2) + 8)); val.setAttribute('y', String(y + 16)); val.textContent = String(byStatus[s]);
      svg.append(label, bar, val);
    });
    const box = $('chart'); clear(box); box.append(svg);
  }

  async function loadStats() {
    const s = await api('GET', '/api/stats');
    const cards = $('stat-cards'); clear(cards);
    cards.append(statCard(s.total, 'Total tracked'), statCard(s.applied, 'Applied'), statCard(s.responseRate + '%', 'Response rate'),
      statCard(s.offerRate + '%', 'Offer rate'), statCard(s.byStatus.Interview, 'In interview'));
    const alerts = $('alerts'); clear(alerts);
    if (s.overdueDeadlines) alerts.append(h('div', { class: 'notice warn' }, s.overdueDeadlines + ' saved listing(s) are past their apply-before date.'));
    if (s.feeWarnings) alerts.append(h('div', { class: 'notice warn' }, s.feeWarnings + ' listing(s) are flagged as asking for a fee. Genuine employers do not charge candidates to apply.'));
    renderChart(s.byStatus);
    const list = $('deadline-list'); clear(list);
    if (!s.upcomingDeadlines.length) list.append(h('li', { class: 'muted' }, 'Nothing due soon.'));
    for (const d of s.upcomingDeadlines) list.append(h('li', {}, h('span', {}, d.company + ' - ' + d.role), h('strong', {}, d.deadline)));
  }

  // ---------- list ----------
  const today = () => new Date().toISOString().slice(0, 10);
  function safeHref(u) { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; } }

  function rowFor(a) {
    const link = a.sourceUrl && safeHref(a.sourceUrl);
    const sel = h('select', { 'aria-label': 'Change status of ' + a.company, onchange: async (ev) => {
      try { await api('PUT', '/api/applications/' + a.id, { status: ev.target.value }); toast('Moved to ' + ev.target.value); refresh(); } catch (e) { toast(e.message); }
    } }, STATUSES.map((s) => h('option', { value: s, selected: s === a.status }, s)));
    const overdue = a.status === 'Saved' && a.deadline && a.deadline < today();
    return h('tr', {},
      h('td', {}, h('strong', {}, a.company), a.feeWarning ? h('span', { class: 'badge', title: 'Asks for an application fee' }, 'FEE') : '', h('div', { class: 'sub' }, a.role + (a.location ? ' - ' + a.location : '')),
        link ? h('div', { class: 'sub' }, h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, 'Official listing')) : ''),
      h('td', {}, a.jobType), h('td', {}, sel),
      h('td', { class: overdue ? 'overdue' : '' }, a.deadline || '-'), h('td', {}, a.appliedOn || '-'),
      h('td', {}, h('div', { class: 'row-actions' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => openForm(a.id) }, 'Edit'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => remove(a) }, 'Delete'))));
  }

  async function loadList() {
    const q = state.query;
    const params = new URLSearchParams({ sort: q.sort, order: q.order, page: q.page, pageSize: q.pageSize });
    for (const k of ['q', 'status', 'jobType']) if (q[k]) params.set(k, q[k]);
    const r = await api('GET', '/api/applications?' + params);
    if (r.page > r.pages) { state.query.page = r.pages; return loadList(); }
    const body = $('rows'); clear(body);
    r.items.forEach((a) => body.append(rowFor(a)));
    $('empty').hidden = r.items.length > 0;
    $('page-info').textContent = 'Page ' + r.page + ' of ' + r.pages + ' (' + r.total + ' total)';
    $('prev').disabled = r.page <= 1; $('next').disabled = r.page >= r.pages;
    return r;
  }
  async function refresh() { try { await Promise.all([loadStats(), loadList()]); } catch (e) { if (e.message !== 'unauthorised') toast(e.message); } }

  async function remove(a) {
    if (!window.confirm('Delete the application to ' + a.company + '? This cannot be undone.')) return;
    try { await api('DELETE', '/api/applications/' + a.id); toast('Deleted'); refresh(); } catch (e) { toast(e.message); }
  }

  // toolbar
  let debounce;
  $('q').addEventListener('input', (e) => { clearTimeout(debounce); debounce = setTimeout(() => { state.query.q = e.target.value; state.query.page = 1; loadList(); }, 250); });
  $('f-status').addEventListener('change', (e) => { state.query.status = e.target.value; state.query.page = 1; loadList(); });
  $('f-type').addEventListener('change', (e) => { state.query.jobType = e.target.value; state.query.page = 1; loadList(); });
  $('f-sort').addEventListener('change', (e) => { state.query.sort = e.target.value; state.query.order = e.target.value === 'company' || e.target.value === 'deadline' ? 'asc' : 'desc'; $('btn-order').textContent = state.query.order === 'asc' ? '\u2191' : '\u2193'; loadList(); });
  $('btn-order').addEventListener('click', () => { state.query.order = state.query.order === 'asc' ? 'desc' : 'asc'; $('btn-order').textContent = state.query.order === 'asc' ? '\u2191' : '\u2193'; loadList(); });
  $('prev').addEventListener('click', () => { state.query.page -= 1; loadList(); });
  $('next').addEventListener('click', () => { state.query.page += 1; loadList(); });
  for (const s of STATUSES) { $('f-status').append(h('option', { value: s }, s)); document.querySelector('#app-form [name=status]').append(h('option', { value: s }, s)); }

  // ---------- form ----------
  const form = $('app-form');
  async function openForm(id) {
    state.editingId = id || null; form.reset(); $('form-error').hidden = true; $('history').hidden = true;
    $('dlg-title').textContent = id ? 'Edit application' : 'Add application';
    if (id) {
      try {
        const a = await api('GET', '/api/applications/' + id);
        for (const [k, v] of Object.entries(a)) { const f = form.elements[k]; if (!f) continue; if (f.type === 'checkbox') f.checked = !!v; else f.value = v == null ? '' : v; }
        const list = $('history-list'); clear(list);
        a.history.forEach((x) => list.append(h('li', {}, new Date(x.changedAt).toLocaleDateString() + ': ' + x.status)));
        $('history').hidden = false;
      } catch (e) { toast(e.message); return; }
    }
    $('dlg').showModal();
  }
  $('btn-add').addEventListener('click', () => openForm());
  $('dlg-cancel').addEventListener('click', () => $('dlg').close());
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = form.elements; const err = $('form-error'); err.hidden = true;
    const body = { company: f.company.value, role: f.role.value, location: f.location.value, jobType: f.jobType.value, status: f.status.value,
      salaryText: f.salaryText.value, deadline: f.deadline.value, appliedOn: f.appliedOn.value, sourceUrl: f.sourceUrl.value, notes: f.notes.value, feeWarning: f.feeWarning.checked };
    try {
      if (state.editingId) await api('PUT', '/api/applications/' + state.editingId, body); else await api('POST', '/api/applications', body);
      $('dlg').close(); toast('Saved'); refresh();
    } catch (e) { err.textContent = e.details ? Object.values(e.details).join('. ') : e.message; err.hidden = false; }
  });

  // ---------- CSV export ----------
  $('btn-export').addEventListener('click', async () => {
    try {
      const res = await api('GET', '/api/applications/export.csv', null, true);
      const url = URL.createObjectURL(await res.blob());
      const a = h('a', { href: url, download: 'careertrack-applications.csv' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (e) { toast(e.message); }
  });

  loadSession(); showView();
})();
