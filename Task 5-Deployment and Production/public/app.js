(function () {
  'use strict';
  const list = document.getElementById('task-list');
  const form = document.getElementById('task-form');
  const input = document.getElementById('task-title');
  const errorBox = document.getElementById('error');

  function showError(msg) {
    errorBox.textContent = msg || '';
    errorBox.hidden = !msg;
  }

  async function call(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function load() {
    try {
      const tasks = await call('GET', '/api/tasks');
      list.replaceChildren(...tasks.map(render));
      showError('');
    } catch (e) {
      showError(e.message);
    }
  }

  function render(task) {
    const li = document.createElement('li');
    if (task.done) li.className = 'done';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = task.done;
    box.setAttribute('aria-label', 'Mark done');
    box.addEventListener('change', () => call('PUT', '/api/tasks/' + task.id, { done: box.checked }).then(load).catch((e) => showError(e.message)));
    const label = document.createElement('span');
    label.textContent = task.title; // textContent, never innerHTML: prevents XSS
    const del = document.createElement('button');
    del.className = 'ghost';
    del.type = 'button';
    del.textContent = 'Delete';
    del.addEventListener('click', () => call('DELETE', '/api/tasks/' + task.id).then(load).catch((e) => showError(e.message)));
    li.append(box, label, del);
    return li;
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await call('POST', '/api/tasks', { title: input.value });
      input.value = '';
      await load();
    } catch (e) {
      showError(e.message);
    }
  });

  fetch('/version').then((r) => r.json()).then((v) => {
    const badge = document.getElementById('env-badge');
    badge.textContent = v.environment;
    badge.classList.add(v.environment);
    document.getElementById('version').textContent = 'v' + v.version;
  }).catch(() => {});

  load();
})();
