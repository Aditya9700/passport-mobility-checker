const $ = (id) => document.getElementById(id);
const form = $('editor');
const names = {
  free: 'Visa-free',
  arrival: 'Visa on arrival',
  eta: 'eTA',
  evisa: 'e-Visa',
  required: 'Visa required',
  conditional: 'Conditional access',
  restricted: 'No admission',
  unknown: 'Unknown',
};
for (const [key, name] of Object.entries(names)) form.elements.status.add(new Option(name, key));
let policies = [],
  selected,
  screen = 0;
function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function action(label, handler) {
  const button = element('button', label);
  button.type = 'button';
  button.onclick = handler;
  return button;
}
function link(url) {
  const a = element('a', 'Source ↗');
  if (url?.startsWith('https://')) a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
async function request(path, data, method = 'POST') {
  const response = await fetch(
    '/admin/' + path,
    data
      ? {
          method,
          headers: { 'Content-Type': 'application/json', 'X-Atlas-Editor': '1' },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await response.json();
  if (response.status === 401) showLogin();
  if (!response.ok) throw new Error(result.message || 'Request failed');
  return result;
}
window.onunhandledrejection = (e) => {
  e.preventDefault();
  $('message').textContent = e.reason.message;
};
function showLogin() {
  $('login').hidden = false;
  $('desk').hidden = $('tabs').hidden = $('logout').hidden = true;
  $('password').value = '';
}
$('login').onsubmit = async (event) => {
  event.preventDefault();
  await request('login', { password: $('password').value });
  $('password').value = '';
  await view('policies');
};
$('logout').onclick = async () => {
  await request('logout', {});
  if (document.documentElement.hasAttribute('data-access'))
    location.assign('/cdn-cgi/access/logout');
  else location.reload();
};
function edit(row, candidate) {
  form.reset();
  form.dataset.candidate = candidate || '';
  $('verification').open = false;
  selected = row;
  $('destination').textContent = row.name;
  $('error').textContent = '';
  form.elements.status.value = row.status;
  form.elements.stay.value = row.stay ?? '';
  form.elements.conditions.value = [row.auth_type, row.conditions].filter(Boolean).join(' · ');
  $('sheet').showModal();
}
$('cancel').onclick = () => $('sheet').close();
form.elements.status.onchange = () => {
  form.elements.stay.value = '';
};
form.onsubmit = async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.stay = Number(data.stay) || null;
  for (const key of ['verified', 'evidence', 'starts', 'ends']) data[key] ||= null;
  if (data.verified || data.evidence || data.confirmed) {
    if (!data.confirmed || !data.verified || !data.evidence || !data.conditions.trim()) {
      $('verification').open = true;
      $('error').textContent =
        'Enter the conditions, source and verification date, then confirm your review.';
      return;
    }
    data.confirmed = true;
  }
  $('publish').disabled = true;
  try {
    const saved = await request(
      'policies/' + selected.dest,
      {
        ...data,
        candidate: form.dataset.candidate || undefined,
        base: selected.base,
        auth_type: '',
        note: data.verified ? 'Verified tourist entry' : 'Manual edit',
      },
      'PUT',
    );
    $('sheet').close();
    await view('policies');
    $('message').textContent =
      selected.name + ' updated.' + (data.verified ? ' Version ' + saved.version : '');
  } catch (error) {
    if (!$('login').hidden) {
      $('sheet').close();
      $('message').textContent = error.message;
    } else $('error').textContent = error.message;
  } finally {
    $('publish').disabled = false;
  }
};
function entry(title, subtitle) {
  const item = element('article', '');
  const text = element('span', title);
  text.append(element('small', subtitle));
  item.append(text);
  return item;
}
function destinations() {
  const list = $('list');
  list.replaceChildren();
  for (const row of policies) {
    if (!(row.name + ' ' + row.dest).toLowerCase().includes($('search').value.toLowerCase().trim()))
      continue;
    const item = entry(
      row.name,
      [
        row.verification === 'manual'
          ? 'Manual'
          : row.verification === 'verified'
            ? 'Verified'
            : row.verification === 'dataset'
              ? 'Dataset'
              : 'Unknown',
        row.stay && row.stay + ' days',
      ]
        .filter(Boolean)
        .join(' · '),
    );
    const badge = element('span', names[row.status]);
    badge.className = 'status-badge ' + row.status;
    item.append(
      badge,
      action('Edit', () => edit(row)),
    );
    if (row.base)
      item.append(
        action('History', async () => {
          const versions = await request('policies/' + row.dest);
          for (const past of versions) {
            const version = entry(names[past.status], date(past.published) + ' · ' + past.note);
            version.append(
              action('Review copy', () =>
                edit({
                  ...row,
                  status: past.status,
                  stay: past.stay,
                  auth_type: past.auth_type,
                  conditions: past.conditions,
                }),
              ),
            );
            list.append(version);
          }
        }),
      );
    list.append(item);
  }
  if (!list.children.length) list.append(element('p', 'No matching destinations.'));
}
const routeForm = $('route-form');
const visaSelect = $('visa-select');
let changes = [],
  catalog = new Map(),
  places = [];
for (const [id, label] of Object.entries(visaLabels)) visaSelect.add(new Option(label, id));
for (const [id, label] of Object.entries(routeTypes))
  routeForm.elements.status.add(new Option(label, id));
function showRoutes() {
  const visa = visaSelect.value;
  const query = $('search').value.trim().toLowerCase();
  const list = $('list');
  list.replaceChildren();
  const available = places.filter((p) => catalog.has(visa + '/' + p.dest));
  $('add-route').disabled = available.length === places.length;
  list.append(
    element(
      'p',
      visaLabels[visa] + ' · ' + available.length + ' destinations · Changes publish on save.',
    ),
  );
  for (const { name, dest } of available) {
    if (!(name + ' ' + dest).toLowerCase().includes(query)) continue;
    const row = catalog.get(visa + '/' + dest);
    const item = entry(
      name,
      [routeTypes[row.status], row.stay, row.manual ? 'Manual' : 'Guide'].join(' · '),
    );
    item.firstChild.append(element('small', row.conditions));
    if (row.source) item.append(link(row.source));
    item.append(
      action('Edit', () => openRoute(row)),
      action('Remove', async () => {
        if (
          confirm(
            'Remove ' +
              name +
              ' for ' +
              visaLabels[visa] +
              '? Other visas and the passport policy will stay unchanged.',
          )
        )
          await saveRoute(visa, dest, null);
      }),
    );
    list.append(item);
  }
  if (list.children.length === 1) list.append(element('p', 'No matching routes.'));
}
function openRoute(row) {
  const visa = visaSelect.value;
  const f = routeForm.elements;
  $('route-visa').textContent = 'INDIA + ' + visaLabels[visa];
  $('route-title').textContent = row ? 'Edit route' : 'Add destination';
  $('route-error').textContent = '';
  f.dest.replaceChildren(new Option('Choose a destination', ''));
  for (const { dest, name } of places)
    if (row ? dest === row.dest : !catalog.has(visa + '/' + dest))
      f.dest.add(new Option(name, dest));
  f.dest.value = row?.dest || '';
  f.dest.disabled = !!row;
  f.status.value = row?.status || 'free';
  for (const field of ['stay', 'conditions', 'source']) f[field].value = row?.[field] || '';
  $('route-sheet').showModal();
}
async function saveRoute(visa, dest, rule) {
  const revision = changes.find((r) => r.visa === visa && r.dest === dest)?.revision || 0;
  await request('visa-routes', { visa, dest, revision, rule }, 'PUT');
  $('route-sheet').close();
  await view('routes');
  $('message').textContent =
    visaLabels[visa] +
    ' · ' +
    places.find((p) => p.dest === dest).name +
    (rule ? ' saved.' : ' removed.');
}
routeForm.onsubmit = async (e) => {
  e.preventDefault();
  const f = routeForm.elements;
  $('route-save').disabled = true;
  try {
    await saveRoute(visaSelect.value, f.dest.value, {
      status: f.status.value,
      stay: f.stay.value.trim(),
      conditions: f.conditions.value.trim(),
      source: f.source.value.trim() || null,
    });
  } catch (error) {
    if (!$('login').hidden) $('route-sheet').close();
    ($('route-sheet').open ? $('route-error') : $('message')).textContent = error.message;
  } finally {
    $('route-save').disabled = false;
  }
};
$('route-cancel').onclick = () => $('route-sheet').close();
$('add-route').onclick = () => openRoute();
visaSelect.onchange = () => {
  $('search').value = '';
  $('message').textContent = '';
  showRoutes();
};
$('search').oninput = () => ($('route-controls').hidden ? destinations() : showRoutes());
const date = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function monitor(data, changes) {
  const list = $('list');
  const busy = ['running', 'queued'].includes(data.runs[0]?.state);
  $('check').disabled = busy;
  $('check').textContent = busy ? 'Checking…' : 'Check now';
  const next = new Date();
  next.setUTCHours(data.hour, data.minute || 0, 0, 0);
  if (next <= new Date()) next.setUTCDate(next.getUTCDate() + 1);
  list.append(element('p', 'Next daily check · ' + date(next)));
  if (data.release)
    list.append(
      element(
        'p',
        'Release ' +
          data.release.revision +
          ' · deployed ' +
          data.release.published +
          ' · ' +
          (data.release.failure || data.release.last_success || 'Waiting for publication'),
      ),
    );
  for (const source of data.sources) {
    const label =
      {
        travelnow: 'TravelNow',
        'uk-list': 'GOV.UK · Visa national list',
        'uk-carrier': 'GOV.UK · Carrier guidance',
      }[source.id] || source.id;
    const item = entry(
      label,
      source.error || (source.checked ? 'Checked ' + date(source.checked) : 'Awaiting first check'),
    );
    item.append(
      link(source.url),
      action(source.enabled ? 'Pause' : 'Enable', async () => {
        await request('source', { id: source.id, enabled: !source.enabled });
        await view('monitor');
      }),
    );
    list.append(item);
  }
  list.append(element('h2', 'Recent changes'));
  for (const change of changes) {
    const row = policies.find((r) => r.dest === change.dest);
    if (!row) continue;
    const item = entry(row.name, date(change.detected) + ' · ' + change.proposal);
    if (change.evidence) item.append(link(change.evidence));
    item.append(
      action('Edit', () => edit(row, change.id)),
      action('Dismiss', async () => {
        await request('reject', { id: change.id, reason: 'Dismissed' });
        await view('monitor');
      }),
    );
    list.append(item);
  }
  if (!changes.length) list.append(element('p', 'No new changes.'));
  list.append(
    element(
      'p',
      'TravelNow and Wikipedia contributors · CC BY-SA 4.0. GOV.UK · Open Government Licence v3.0.',
    ),
  );
}
let refresh;
async function view(mode) {
  clearTimeout(refresh);
  const token = ++screen;
  $('message').textContent = '';
  const rows = await request('policies');
  const monitoring = mode === 'monitor';
  const routing = mode === 'routes';
  const overrides = routing
    ? await fetch('/api/v1/visa-routes', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error('Could not load visa routes.');
        return r.json();
      })
    : [];
  const updates = monitoring ? await Promise.all([request('runs'), request('changes')]) : null;
  if (token !== screen) return;
  policies = rows;
  $('login').hidden = true;
  $('desk').hidden = $('tabs').hidden = $('logout').hidden = false;
  $('check').hidden = !monitoring;
  $('search').hidden = monitoring;
  if ($('route-controls').hidden === routing) $('search').value = '';
  $('route-controls').hidden = !routing;
  for (const button of document.querySelectorAll('nav button'))
    button.classList.toggle('active', button.id === mode);
  $('title').replaceChildren(
    monitoring ? 'Source ' : 'Visa ',
    element('em', monitoring ? 'monitoring' : routing ? 'routes' : 'policies'),
  );
  $('list').replaceChildren();
  if (routing) {
    changes = overrides;
    catalog = resolveRoutes(changes);
    places = [
      ...policies,
      ...Object.entries(territories).map(([dest, name]) => ({ dest, name })),
    ].sort((a, b) => a.name.localeCompare(b.name));
    return showRoutes();
  }
  if (!monitoring) return destinations();
  monitor(...updates);
  refresh = setTimeout(() => view('monitor'), $('check').disabled ? 5000 : 60000);
}
$('check').onclick = async () => {
  await request('run', {});
  await view('monitor');
};
for (const button of document.querySelectorAll('nav button'))
  button.onclick = () => view(button.id);
view('policies').catch((error) => {
  if ($('login').hidden) $('message').textContent = error.message;
});
