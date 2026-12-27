const $ = (s) => document.querySelector(s);
const categories = {
  transit: {
    label: 'Transit only',
    color: '#aca693',
    copy: 'Only for qualifying onward journeys.',
  },
  held: {
    label: 'Visa held',
    color: '#328b86',
    copy: 'Use your existing visa within its permitted dates, territory and purpose.',
  },
  free: {
    label: 'Visa-free',
    color: '#81b9a4',
    copy: 'No visa application in this snapshot. Check arrival forms and entry conditions before you go.',
  },
  arrival: {
    label: 'Visa on arrival',
    color: '#8eb9d5',
    copy: 'Apply for your visa when you arrive. Supporting documents and fees may still be required.',
  },
  evisa: {
    label: 'e-Visa',
    color: '#dbb578',
    copy: 'Apply online and receive approval before departure. Processing times and fees vary.',
  },
  eta: {
    label: 'eTA',
    color: '#b4a3cb',
    copy: 'An electronic travel authorization is needed before departure. This is separate from an e-Visa.',
  },
  required: {
    label: 'Visa required',
    color: '#d6a4a0',
    copy: 'Arrange a visa before departure. Check the destination’s embassy for the application process.',
  },
  home: {
    label: 'Your passport',
    color: '#426e66',
    copy: 'This is the country that issued your selected passport.',
  },
  unknown: {
    label: 'No data',
    color: '#c3cfcf',
    copy: 'This destination is not covered by the available data.',
  },
  conditional: {
    label: 'Conditional access',
    color: '#be986a',
    copy: 'Additional qualifications apply. Check the official conditions before travel.',
  },
  restricted: {
    label: 'No admission',
    color: '#ad888b',
    copy: 'The snapshot records an admission restriction. Verify the current policy with the destination’s authorities.',
  },
};
let countries = [],
  matrix = {},
  features = [],
  passport = 'India',
  destination = 'Thailand',
  filter = 'all',
  rotation = [-66, -15, 0],
  zoom = 1,
  view = 'globe',
  modalMode = '',
  rankings = [];
const projection = d3.geoOrthographic().clipAngle(90).precision(0.8),
  atlasProjection = d3.geoEqualEarth().precision(0.6),
  graticule = d3.geoGraticule().step([30, 30])();
let lowFeatures = [],
  countryIndex = new Map();
function flag(code) {
  // flag-icons groups Bonaire, Saba and Sint Eustatius under Caribbean Netherlands.
  const id = ['BON', 'SAB', 'EUX'].includes(code) ? 'bq' : code.toLowerCase();
  return `<img class="rank-flag" alt="" width="32" height="24" src="/assets/flags/${id}.svg">`;
}
const meta = (name) => countryIndex.get(name);
const selectedVisas = new Set();
const visaRoutes = new Map();
let rules = defaultRoutes;
const extraPlaces = Object.entries(territories).map(([code, name]) => ({
  code,
  name,
  region: 'Territory · List only',
}));
function destinationsForSearch() {
  return countries
    .concat(extraPlaces.filter((p) => visaRoutes.has(p.name)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const preference = [
  'held',
  'free',
  'arrival',
  'eta',
  'evisa',
  'conditional',
  'required',
  'transit',
];
function baseAccess(name, from = passport) {
  if (apiMode && name !== from)
    return currentRow?.destinations[meta(name)?.code]?.status ?? 'unknown';
  if (name === from) return 'home';
  const v = matrix[from]?.[name];
  if (!v) return 'unknown';
  if (v === 'visa free' || +v > 0) return 'free';
  return (
    {
      'visa on arrival': 'arrival',
      'e-visa': 'evisa',
      eta: 'eta',
      'visa required': 'required',
      'no admission': 'restricted',
    }[v] || 'unknown'
  );
}
function access(name, from = passport) {
  const base = baseAccess(name, from);
  const route = from === 'India' && visaRoutes.get(name);
  if (!route || base === 'restricted') return base;
  if (
    ['free', 'arrival', 'eta', 'evisa'].includes(base) &&
    preference.indexOf(base) < preference.indexOf(route.status)
  )
    return base;
  return route.status;
}
function matchesFilter(name) {
  return filter === 'all' || (filter === 'visa' ? visaRoutes.has(name) : access(name) === filter);
}
function updateVisaRoutes() {
  visaRoutes.clear();
  const enabled =
    manifest?.mode !== 'public' &&
    passport === 'India' &&
    (!apiMode || currentRow?.origin === 'IN') &&
    rules;
  $('#visa-panel').hidden = !enabled;
  if (enabled)
    for (const rule of rules.values()) {
      if (!selectedVisas.has(rule.visa)) continue;
      const name = byCode.get(rule.dest)?.name || territories[rule.dest];
      if (!name || baseAccess(name) === 'restricted') continue;
      const options = visaRoutes.get(name)?.options || [];
      options.push(rule);
      options.sort((a, b) => preference.indexOf(a.status) - preference.indexOf(b.status));
      visaRoutes.set(name, {
        ...options[0],
        options,
      });
    }
  if (!meta(destination) && !visaRoutes.has(destination)) destination = 'Thailand';
  $('#visa-summary').hidden = !visaRoutes.size;
  $('#visa-results').textContent = 'View ' + visaRoutes.size + ' visa routes →';
  if (!visaRoutes.size && ['visa', 'held'].includes(filter)) setFilter('all');
}
for (const [id, label] of Object.entries(visaLabels)) {
  const button = document.createElement('button');
  button.dataset.visa = id;
  button.textContent = label;
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    if (selectedVisas.has(id)) selectedVisas.delete(id);
    else selectedVisas.add(id);
    button.setAttribute('aria-pressed', selectedVisas.has(id));
    if (filter !== 'visa') setFilter('all');
    updatePassport(passport);
  };
  $('#visa-options').append(button);
}
$('#visa-clear').onclick = () => {
  selectedVisas.clear();
  document
    .querySelectorAll('[data-visa]')
    .forEach((button) => button.setAttribute('aria-pressed', 'false'));
  setFilter('all');
  updatePassport(passport);
};
$('#visa-results').onclick = () => {
  $('#inline-search').value = '';
  if (filter !== 'visa') setFilter('visa');
  setView('list');
  $('.world-stage').scrollIntoView({ block: 'nearest' });
};
function counts(from = passport, classify = access) {
  const out = {
    free: 0,
    arrival: 0,
    evisa: 0,
    eta: 0,
    required: 0,
    restricted: 0,
    unknown: 0,
    conditional: 0,
    held: 0,
    transit: 0,
  };
  countries.forEach((c) => {
    const type = classify(c.name, from);
    if (type in out) out[type]++;
  });
  return out;
}
function score(from = passport) {
  const c = counts(from);
  return c.free + c.arrival + c.eta + c.held;
}
let manifest, currentRow, selection, details, rankingRequest;
const byCode = new Map();
function notice(element, message, retry) {
  element.textContent = message;
  element.hidden = !message;
  if (retry) {
    const button = document.createElement('button');
    button.textContent = 'Retry';
    button.onclick = () => retry();
    element.append(' ', button);
  }
}

async function selectPassport(name, rotate = true, refresh = false) {
  selection?.abort();
  const controller = new AbortController();
  selection = controller;
  const { signal } = controller;
  const status = $('#policy-status');
  if (apiMode) {
    notice(status, 'Loading ' + name + '…');
    try {
      const next = (!refresh && manifest) || (await readPolicy('manifest', null, signal));
      const codes = new Set(next.countryCodes);
      if (
        !next.release ||
        codes.size !== countries.length ||
        countries.some((c) => !codes.has(c.code))
      )
        throw new Error('Country list mismatch');
      const code = meta(name).code;
      const row = await readPolicy('passports/' + code, next.release, signal);
      if (signal.aborted) return;
      if (
        row.origin !== code ||
        countries.some(
          (c) => c.code !== code && !Object.hasOwn(categories, row.destinations[c.code]?.status),
        )
      )
        throw new Error('Invalid passport result');
      if (next.mode === 'public') rules = new Map();
      else if (code === 'IN') {
        try {
          const edits = await readPolicy('visa-routes', null, signal);
          if (signal.aborted) return;
          rules = resolveRoutes(edits);
        } catch {
          if (signal.aborted) return;
          rules = null;
        }
      }
      $('#route-warning').hidden = code !== 'IN' || !!rules;
      manifest = next;
      currentRow = row;
      const profile = document.documentElement.dataset.passport;
      if (profile) {
        $('#route-list').hidden = profile !== code;
        $('h1').textContent = name + ' Passport Visa Requirements';
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 410 && !refresh) return selectPassport(name, rotate, true);
      notice(status, 'Couldn’t load ' + name + '.', () => selectPassport(name, rotate, true));
      if (!$('#rankings').hidden && !manifest) showRankingStatus();
      return;
    }
    notice(status, '');
    const label =
      manifest.mode === 'archive'
        ? 'Reviewed · 24 Dec 2026'
        : 'Published routes · ' + currentRow.known + '/' + currentRow.total;
    $('#passport-open small')?.remove();
    $('#data-info').lastChild.textContent = ' ' + label;
    $('.snapshot-note').textContent = label + ' · Verify before travel';
    if (!$('#rankings').hidden) loadRankings(refresh);
  }
  updatePassport(name, refresh);
  if (rotate) {
    const c = meta(name);
    animateRotation([-c.latlng[1], -c.latlng[0] + 8, 0]);
  }
}

async function loadDetail(refreshed = false) {
  details?.abort();
  if (!currentRow || destination === passport) return;
  const controller = new AbortController();
  details = controller;
  const fee = $('#destination-fee');
  const path = 'passports/' + currentRow.origin + '/destinations/' + meta(destination).code;
  try {
    const data = await readPolicy(path, manifest.release, controller.signal);
    if (controller.signal.aborted) return;
    fee.textContent = data.fee ? data.fee.amount + ' ' + data.fee.currency : 'Not available';
    if (
      data.version !== currentRow.destinations[meta(destination).code]?.version &&
      !refreshed &&
      $('#policy-status').hidden
    ) {
      return selectPassport(passport, false, true);
    }
    if (data.sourceUrl && new URL(data.sourceUrl).protocol === 'https:') {
      const link = document.createElement('a');
      link.href = data.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Source';
      $('#destination-copy').append(' ', link);
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    if (error.status === 410 && $('#policy-status').hidden && !refreshed)
      selectPassport(passport, false, true);
    else notice(fee, 'Unavailable', loadDetail);
  }
}

async function loadRankings(refreshed = false) {
  rankingRequest?.abort();
  const controller = new AbortController();
  rankingRequest = controller;
  const body = $('#ranking-results');
  if (apiMode) {
    if (!$('#rank-list')) notice(body, 'Loading rankings…');
    try {
      if (!manifest) throw new Error();
      const data = await readPolicy('rankings', manifest.release, controller.signal);
      if (controller.signal.aborted) return;
      if (!data.available) return notice(body, 'Rankings require complete coverage.');
      rankings = data.items
        .map(({ code, score, rank }) => {
          if (!byCode.has(code) || !Number.isInteger(score) || !Number.isInteger(rank))
            throw new Error();
          return { ...byCode.get(code), score, rank };
        })
        .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 410 && !refreshed && $('#policy-status').hidden) {
        await selectPassport(passport, false, true);
        if (controller.signal.aborted) return;
      }
      return notice(body, 'Rankings unavailable.', loadRankings);
    }
  }
  renderRankings();
}

let coverCredits = {};
function creditLine(country, tag) {
  const entry = coverCredits[country.code];
  const line = document.createElement(tag);
  function link(label, url) {
    const a = document.createElement('a');
    a.textContent = label;
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  line.append(
    link(country.name + (entry.illustrated ? ' · Emblem' : ' · Cover'), entry.source),
    ' — ',
    entry.author,
    ' · ',
    entry.licenseUrl ? link(entry.license, entry.licenseUrl) : entry.license,
  );
  return line;
}
function createCover(country) {
  const entry = coverCredits[country.code];
  const visual = document.createElement('span');
  visual.className = 'cover-art';
  const image = new Image();
  image.alt = country.name + (entry.illustrated ? ' passport illustration' : ' passport cover');
  image.decoding = 'async';
  image.src = '/assets/passports/' + entry.file;
  if (entry.illustrated) {
    visual.classList.add('illustrated');
    visual.style.setProperty('--binding', entry.color);
    for (const item of [entry.heading, image, entry.caption]) {
      if (item === image) visual.append(image);
      else {
        const label = document.createElement('span');
        label.textContent = item;
        visual.append(label);
      }
    }
  } else visual.append(image);
  return visual;
}
function renderCover(country) {
  const book = $('#passport-book'),
    entry = coverCredits[country.code];
  if (book.dataset.code === country.code) return;
  book.dataset.code = country.code;
  const visual = createCover(country);
  book.replaceChildren(visual);
  if (entry.illustrated) {
    const note = document.createElement('small');
    note.textContent = 'Illustration';
    book.append(note);
  }
  book.setAttribute('aria-label', 'Enlarge ' + visual.querySelector('img').alt);
  book.onclick = () => {
    $('#modal-eyebrow').textContent = entry.illustrated
      ? 'PASSPORT CLARITY ILLUSTRATION'
      : 'PASSPORT COVER';
    $('#modal-title').textContent = country.name;
    const preview = document.createElement('div');
    preview.className = 'cover-preview';
    const note = document.createElement('p');
    note.textContent = entry.illustrated
      ? 'Illustrated cover using the national emblem.'
      : 'Reference edition. Current designs may differ.';
    preview.append(visual.cloneNode(true), note, creditLine(country, 'p'));
    $('#modal-body').replaceChildren(preview);
    $('#modal').showModal();
  };
}
$('#cover-credits').ontoggle = () => {
  const list = $('#cover-credits ul');
  if (!list.children.length) list.append(...countries.map((c) => creditLine(c, 'li')));
};
function updatePassport(name, refreshed = false) {
  passport = name;
  updateVisaRoutes();
  const personal = visaRoutes.size > 0;
  $('#score-caption').textContent = personal ? 'potential destinations' : 'destinations accessible';
  const c = meta(name),
    numbers = apiMode && !personal ? (currentRow?.counts ?? {}) : counts();
  $('#passport-name').textContent = name;
  $('#passport-flag').innerHTML = flag(c.code);
  renderCover(c);
  if (!$('#about').hidden) renderAbout();
  const total = apiMode && !personal ? currentRow?.score : score();
  $('#score-number').textContent = total ?? '—';
  $('#coverage-value').textContent =
    total == null ? '—' : Math.round((total / (countries.length - 1)) * 100) + '%';
  $('#mobility-track').innerHTML = Object.entries(numbers)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `<span style="flex:${n};background:${categories[k].color}"></span>`)
    .join('');
  $('#stats-grid').innerHTML = Object.keys(categories)
    .filter(
      (k) =>
        k in numbers &&
        k !== 'restricted' &&
        (!['unknown', 'held', 'conditional', 'transit'].includes(k) || numbers[k]),
    )
    .map(
      (k) =>
        `<button class="stat" data-stat="${k}" aria-pressed="${filter === k}"><i class="dot ${k}"></i><span>${categories[k].label}</span><strong>${numbers[k]}</strong></button>`,
    )
    .join('');
  document.querySelectorAll('[data-stat]').forEach(
    (el) =>
      (el.onclick = () => {
        setFilter(el.dataset.stat);
        if (innerWidth <= 800)
          $('.world-stage').scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          });
      }),
  );
  if (destination === passport)
    destination =
      countries.find((c) => c.name !== passport && access(c.name) === 'free')?.name ||
      countries.find((c) => c.name !== passport).name;
  updateDestination(refreshed);
  colorCountries();
  if (view === 'list') renderInline();
  (() => {
    try {
      if (!document.documentElement.dataset.passport)
        localStorage.setItem('atlas-passport', passport);
    } catch {}
  })();
}
function colorCountries() {
  scheduleRender();
}
function updateDestination(refreshed = false) {
  const c = meta(destination) || extraPlaces.find((p) => p.name === destination);
  if (!c) return;
  const type = access(destination),
    config = categories[type],
    raw = apiMode ? currentRow?.destinations[c.code]?.stayDays : matrix[passport]?.[destination];
  $('#destination-card').hidden = false;
  $('#destination-name').textContent = destination;
  $('#destination-flag').innerHTML = flag(c.code);
  $('#destination-region').textContent = c.subregion || c.region;
  $('#destination-status').textContent = config.label;
  $('#destination-status').className = 'status-badge ' + type;
  $('#destination-copy').textContent = config.copy;
  const route = visaRoutes.get(destination);
  $('.snapshot-note').textContent = 'Guide only · Verify before travel';
  if (route) {
    details?.abort();
    const copy = $('#destination-copy');
    copy.replaceChildren();
    for (const option of route.options) {
      const block = document.createElement('span');
      block.className = 'route-line';
      const heading = document.createElement('strong');
      heading.textContent = [visaLabels[option.visa], routeTypes[option.status], option.stay].join(
        ' · ',
      );
      block.append(heading, option.conditions + ' ');
      if (option.source && !Object.values(routeSources).some(([, url]) => url === option.source)) {
        const source = document.createElement('a');
        source.href = option.source;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = option.manual ? 'Admin source ↗' : 'Official guide ↗';
        block.append(source);
      } else if (!option.source) block.append('Manual entry');
      copy.append(block);
    }
    if (type !== route.status) copy.prepend('Passport alone · ' + categories[type].label + '. ');
    $('#destination-status').textContent = routeTypes[route.status];
    $('#destination-status').className = 'status-badge ' + route.status;
    $('.snapshot-note').textContent = 'Guide only · Confirm current requirements before booking';
  } else if (apiMode && currentRow && type !== 'home') {
    const policy = currentRow.destinations[c.code];
    $('.snapshot-note').textContent =
      policy.verification === 'dataset'
        ? 'Reviewed · 24 Dec 2026' + ' · Verify before travel'
        : 'Confirm with the destination authority before travel';
    $('#destination-copy').textContent = [
      policy.conditions || config.copy,
      policy.checkedAt && 'Checked ' + policy.checkedAt,
      policy.validFrom && 'Effective ' + policy.validFrom,
      policy.authorization && 'Required authorization · ' + policy.authorization,
      policy.validTo && 'Through ' + policy.validTo,
    ]
      .filter(Boolean)
      .join(' ');
  }
  $('#destination-stay').textContent = route
    ? new Set(route.options.map((o) => o.stay)).size > 1
      ? 'Varies by visa'
      : route.stay
    : +raw > 0
      ? raw + ' days'
      : type === 'home'
        ? 'Home country'
        : 'Check current policy';
  $('#destination-fee').textContent = apiMode ? 'Not available' : 'Not in dataset';
  if (apiMode && !route) loadDetail(refreshed);
  if (typeof offerCheck === 'function')
    offerCheck(currentRow?.origin, c.code, currentRow?.destinations[c.code], route);
  $('#use-passport').disabled = passport === destination || !meta(destination);
  colorCountries();
  scheduleRender();
}
window.addEventListener('focus', () => {
  if (apiMode && currentRow && $('#policy-status').hidden) selectPassport(passport, false, true);
});
function selectDestination(name, focus = true) {
  destination = name;
  updateDestination();
  document
    .querySelectorAll('#inline-results [data-country]')
    .forEach((el) => el.classList.toggle('selected', el.dataset.country === name));
  requestAnimationFrame(() =>
    $('#destination-card').scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'center',
    }),
  );
  if (focus && meta(name)) {
    const c = meta(name);
    animateRotation([-c.latlng[1], -c.latlng[0] + 7, 0]);
  }
}
function setFilter(value) {
  filter = filter === value ? 'all' : value;
  document
    .querySelectorAll('[data-stat]')
    .forEach((el) => el.setAttribute('aria-pressed', el.dataset.stat === filter));
  $('#visa-results').setAttribute('aria-pressed', filter === 'visa');
  document.querySelectorAll('[data-filter]').forEach((el) => {
    const active = el.dataset.filter === filter;
    el.classList.toggle('active', active);
    el.setAttribute('aria-pressed', active);
  });
  colorCountries();
  if (view === 'list') renderInline();
}
let width = 900,
  height = 600,
  radius = 260,
  dpr = 1,
  renderFrame = 0,
  animationId = 0,
  inertiaId = 0,
  settleTimer = 0,
  interacting = false;
let atlasPan = [0, 0],
  atlasZoom = 1,
  hovered = null;
const canvas = $('#world'),
  ctx = canvas.getContext('2d', { alpha: true });
function activeProjection() {
  return view === 'atlas' ? atlasProjection : projection;
}
function scheduleRender() {
  if (!renderFrame && view !== 'list')
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      renderGlobe();
    });
}
function resize() {
  if ($('main').hidden) return;
  const rect = $('.world-stage').getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  dpr = Math.min(devicePixelRatio || 1, innerWidth < 801 ? 1.5 : 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  radius = Math.min(width * 0.44, (height - 120) * 0.47);
  projection.translate([width / 2, (height + 35) / 2]);
  atlasProjection.fitExtent(
    [
      [22, 100],
      [width - 22, height - 65],
    ],
    { type: 'Sphere' },
  );
  scheduleRender();
}
function renderGlobe() {
  if (!features.length || view === 'list') return;
  const flat = view === 'atlas';
  const p = activeProjection();
  if (!flat) p.rotate(rotation).scale(radius * zoom);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  if (flat) {
    ctx.translate(width / 2 + atlasPan[0], height / 2 + atlasPan[1]);
    ctx.scale(atlasZoom, atlasZoom);
    ctx.translate(-width / 2, -height / 2);
  }
  const draw = d3.geoPath(p, ctx);
  ctx.beginPath();
  draw({ type: 'Sphere' });
  if (flat) {
    ctx.fillStyle = '#e0edef';
  } else {
    const [cx, cy] = p.translate(),
      r = p.scale();
    const ocean = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.12, cx, cy, r);
    ocean.addColorStop(0, '#eefaff');
    ocean.addColorStop(0.7, '#d8eaf0');
    ocean.addColorStop(1, '#a9cbd7');
    ctx.fillStyle = ocean;
    ctx.shadowColor = '#547f8b30';
    ctx.shadowBlur = 25;
    ctx.shadowOffsetY = 12;
  }
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.save();
  ctx.beginPath();
  draw({ type: 'Sphere' });
  ctx.clip();
  ctx.beginPath();
  draw(graticule);
  ctx.strokeStyle = '#89adbb35';
  ctx.lineWidth = 0.55;
  ctx.stroke();
  const geometry = interacting || (!flat && zoom < 1.35) ? lowFeatures : features;
  const baseScale = flat ? atlasZoom : 1;
  for (const f of geometry) {
    const name = f.properties.atlasName,
      type = access(name);
    ctx.globalAlpha = matchesFilter(name) || name === passport ? 1 : 0.16;
    ctx.beginPath();
    draw(f);
    ctx.fillStyle = categories[type].color;
    ctx.fill();
    ctx.strokeStyle = name === destination || name === hovered ? '#ffffff' : '#eff5ef';
    ctx.lineWidth = (name === destination || name === hovered ? 1.5 : 0.55) / baseScale;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const center = [-rotation[0], -rotation[1]],
    visible = (c) => flat || d3.geoDistance([c.latlng[1], c.latlng[0]], center) < 1.25;
  if (!interacting && (!flat || width > 600 || atlasZoom >= 1.8)) {
    ctx.font = `600 ${innerWidth < 801 ? 10 : 11}px Manrope, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const name of [
      'India',
      'China',
      'Russia',
      'Australia',
      'Brazil',
      'Canada',
      'United States',
      'South Africa',
    ]) {
      const c = meta(name);
      if (!c || !visible(c)) continue;
      const pt = p([c.latlng[1], c.latlng[0]]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#f2f6edbb';
      ctx.strokeText(c.name.toUpperCase(), pt[0], pt[1]);
      ctx.fillStyle = '#48686a';
      ctx.fillText(c.name.toUpperCase(), pt[0], pt[1]);
    }
  }
  const c = meta(destination);
  if (c && visible(c)) {
    const pt = p([c.latlng[1], c.latlng[0]]);
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], 6 / baseScale, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffffaa';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pt[0], pt[1], 3 / baseScale, 0, Math.PI * 2);
    ctx.fillStyle = '#356e61';
    ctx.fill();
  }
  if (!flat) {
    const [cx, cy] = p.translate(),
      r = p.scale(),
      shade = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.2, cx, cy, r);
    shade.addColorStop(0.4, '#294f6600');
    shade.addColorStop(0.85, '#294f6610');
    shade.addColorStop(1, '#294f6638');
    ctx.beginPath();
    draw({ type: 'Sphere' });
    ctx.fillStyle = shade;
    ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  draw({ type: 'Sphere' });
  ctx.strokeStyle = '#ffffffbb';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}
function stopMovement() {
  cancelAnimationFrame(animationId);
  cancelAnimationFrame(inertiaId);
  clearTimeout(settleTimer);
}
function finishInteraction() {
  interacting = false;
  $('.world-stage').classList.remove('is-interacting');
  scheduleRender();
}
function animateRotation(to) {
  stopMovement();
  if (view !== 'globe') {
    scheduleRender();
    return;
  }
  const start = rotation.slice(),
    startTime = performance.now();
  let delta = ((to[0] - start[0] + 540) % 360) - 180;
  interacting = true;
  function step(now) {
    const t = Math.min(1, (now - startTime) / 600),
      e = d3.easeCubicOut(t);
    rotation = [start[0] + delta * e, start[1] + (to[1] - start[1]) * e, 0];
    scheduleRender();
    if (t < 1) animationId = requestAnimationFrame(step);
    else finishInteraction();
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    rotation = to;
    finishInteraction();
  } else animationId = requestAnimationFrame(step);
}
function setZoom(value) {
  if (view === 'atlas') atlasZoom = Math.max(1, Math.min(5, value));
  else zoom = Math.max(0.7, Math.min(1.8, value));
  interacting = true;
  scheduleRender();
  clearTimeout(settleTimer);
  settleTimer = setTimeout(finishInteraction, 140);
}
function countryAt(x, y) {
  const flat = view === 'atlas';
  if (flat) {
    x = (x - width / 2 - atlasPan[0]) / atlasZoom + width / 2;
    y = (y - height / 2 - atlasPan[1]) / atlasZoom + height / 2;
  } else {
    const [cx, cy] = projection.translate();
    if (Math.hypot(x - cx, y - cy) > projection.scale()) return null;
  }
  const point = activeProjection().invert([x, y]);
  return point && lowFeatures.find((f) => d3.geoContains(f, point));
}
function setupGestures() {
  const pointers = new Map();
  let last = null,
    down = null,
    pinchDistance = 0,
    velocity = [0, 0],
    lastMove = 0,
    moved = false,
    hoverTime = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stopMovement();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    last = [e.clientX, e.clientY];
    down = last.slice();
    moved = false;
    velocity = [0, 0];
    lastMove = performance.now();
    interacting = true;
    $('.world-stage').classList.add('is-interacting');
    $('#tooltip').style.display = 'none';
    if (pointers.size === 2) {
      const a = [...pointers.values()];
      pinchDistance = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType !== 'mouse' || performance.now() - hoverTime < 70 || interacting) return;
      hoverTime = performance.now();
      const b = canvas.getBoundingClientRect(),
        f = countryAt(e.clientX - b.left, e.clientY - b.top),
        name = f?.properties.atlasName;
      hovered = name;
      if (name) {
        const c = meta(name);
        $('#tooltip').style.display = 'block';
        $('#tooltip').style.left =
          Math.max(10, Math.min(width - 170, e.clientX - b.left + 12)) + 'px';
        $('#tooltip').style.top = Math.max(75, e.clientY - b.top - 40) + 'px';
        $('#tooltip').innerHTML =
          `${c ? flag(c.code) : ''} ${name}<small>${categories[access(name)].label}</small>`;
        if (visaRoutes.has(name))
          $('#tooltip small').textContent = visaRoutes
            .get(name)
            .options.map((o) => visaLabels[o.visa] + ' · ' + routeTypes[o.status] + ' · ' + o.stay)
            .join(' / ');
      } else $('#tooltip').style.display = 'none';
      scheduleRender();
      return;
    }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const a = [...pointers.values()],
        distance = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
      const ratio = distance / Math.max(pinchDistance, 1);
      if (view === 'atlas') atlasZoom = Math.max(1, Math.min(5, atlasZoom * ratio));
      else zoom = Math.max(0.7, Math.min(1.8, zoom * ratio));
      pinchDistance = distance;
      velocity = [0, 0];
      moved = true;
      last = [e.clientX, e.clientY];
      scheduleRender();
      return;
    }
    const now = performance.now(),
      dt = Math.max(8, now - lastMove),
      dx = e.clientX - last[0],
      dy = e.clientY - last[1];
    if (
      e.pointerType === 'touch' &&
      !moved &&
      Math.abs(e.clientY - down[1]) > Math.abs(e.clientX - down[0])
    )
      return;
    velocity = [dx / dt, dy / dt];
    if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) moved = true;
    if (view === 'atlas') {
      atlasPan[0] += dx;
      atlasPan[1] += dy;
      clampPan();
    } else {
      rotation[0] += (dx * 0.36) / zoom;
      rotation[1] = Math.max(-85, Math.min(85, rotation[1] - (dy * 0.36) / zoom));
    }
    last = [e.clientX, e.clientY];
    lastMove = now;
    scheduleRender();
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size) {
      last = [...pointers.values()][0];
      moved = true;
      return;
    }
    if (e.type === 'pointercancel') {
      finishInteraction();
      return;
    }
    if (!moved) {
      const b = canvas.getBoundingClientRect(),
        f = countryAt(e.clientX - b.left, e.clientY - b.top);
      finishInteraction();
      if (meta(f?.properties.atlasName)) selectDestination(f.properties.atlasName);
      return;
    }
    if (
      performance.now() - lastMove > 100 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      finishInteraction();
      return;
    }
    let then = performance.now();
    function coast(now) {
      const dt = Math.min(32, now - then);
      then = now;
      const damping = Math.pow(0.92, dt / 16.67);
      velocity = velocity.map((v) => v * damping);
      if (view === 'atlas') {
        atlasPan[0] += velocity[0] * dt;
        atlasPan[1] += velocity[1] * dt;
        clampPan();
      } else {
        rotation[0] += (velocity[0] * dt * 0.36) / zoom;
        rotation[1] = Math.max(-85, Math.min(85, rotation[1] - (velocity[1] * dt * 0.36) / zoom));
      }
      scheduleRender();
      if (Math.hypot(...velocity) > 0.012) inertiaId = requestAnimationFrame(coast);
      else finishInteraction();
    }
    inertiaId = requestAnimationFrame(coast);
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    $('#tooltip').style.display = 'none';
    scheduleRender();
  });
  // Safari exposes trackpad pinches as gesture events instead of Ctrl+wheel.
  let gestureZoom;
  canvas.addEventListener('gesturestart', (e) => {
    if (pointers.size) return;
    e.preventDefault();
    stopMovement();
    gestureZoom = view === 'atlas' ? atlasZoom : zoom;
  });
  canvas.addEventListener('gesturechange', (e) => {
    if (gestureZoom == null) return;
    e.preventDefault();
    setZoom(gestureZoom * e.scale);
  });
  canvas.addEventListener('gestureend', () => {
    gestureZoom = undefined;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      stopMovement();
      setZoom((view === 'atlas' ? atlasZoom : zoom) * Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
  canvas.addEventListener('keydown', (e) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    stopMovement();
    if (e.key === '+' || e.key === '-')
      setZoom((view === 'atlas' ? atlasZoom : zoom) + (e.key === '+' ? 0.15 : -0.15));
    else if (view === 'atlas') {
      atlasPan[0] += e.key === 'ArrowLeft' ? 30 : e.key === 'ArrowRight' ? -30 : 0;
      atlasPan[1] += e.key === 'ArrowUp' ? 30 : e.key === 'ArrowDown' ? -30 : 0;
      clampPan();
      scheduleRender();
    } else {
      rotation[0] += e.key === 'ArrowLeft' ? -12 : e.key === 'ArrowRight' ? 12 : 0;
      rotation[1] = Math.max(
        -85,
        Math.min(85, rotation[1] + (e.key === 'ArrowUp' ? 12 : e.key === 'ArrowDown' ? -12 : 0)),
      );
      scheduleRender();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopMovement();
      finishInteraction();
    }
  });
}
function clampPan() {
  atlasPan[0] = Math.max(
    -width * atlasZoom * 0.45,
    Math.min(width * atlasZoom * 0.45, atlasPan[0]),
  );
  atlasPan[1] = Math.max(
    -height * atlasZoom * 0.35,
    Math.min(height * atlasZoom * 0.35, atlasPan[1]),
  );
}
function countryRow(c, mode) {
  const route = mode !== 'passport' && visaRoutes.get(c.name);
  const type = route ? route.status : access(c.name),
    config = categories[type];
  const subtitle = route
    ? route.options
        .map(
          (o) =>
            visaLabels[o.visa] +
            ' · ' +
            (route.options.length > 1 ? routeTypes[o.status] + ' · ' : '') +
            o.stay,
        )
        .join(' / ')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
    : c.subregion || c.region;
  return `<button class="country-row ${mode !== 'passport' && c.name === destination ? 'selected' : ''}" data-country="${c.name}" data-mode="${mode}"><span class="row-flag">${flag(c.code)}</span><span class="row-main"><strong>${c.name}</strong><small>${subtitle}</small></span>${mode === 'passport' ? (c.name === passport ? '<svg><use href="#check-icon"/></svg>' : '<svg><use href="#chevron-icon"/></svg>') : `<span class="status-badge ${type}">${route ? routeTypes[type] : config.label}</span>`}</button>`;
}
function bindRows(container) {
  container.querySelectorAll('[data-country]').forEach(
    (el) =>
      (el.onclick = () => {
        const name = el.dataset.country;
        if (searchPanel.matches(':popover-open')) searchPanel.hidePopover();
        if ($('main').hidden) navigate('explore');
        if (el.dataset.mode === 'passport') {
          selectPassport(name);
        } else selectDestination(name);
        if ($('#modal').open) $('#modal').close();
      }),
  );
}
function renderResults(query = '') {
  const list = countries.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()));
  $('#country-results').innerHTML = list.length
    ? list.map((c) => countryRow(c, modalMode)).join('')
    : '<div class="empty">No matching countries. Try another name.</div>';
  bindRows($('#country-results'));
}
function renderInline() {
  const query = $('#inline-search').value.toLowerCase();
  const list = destinationsForSearch().filter(
    (c) =>
      c.name !== passport &&
      (c.name.toLowerCase().includes(query) || (c.code === 'AE' && 'dubai'.includes(query))) &&
      matchesFilter(c.name),
  );
  $('#list-summary').textContent =
    `${list.length} destination${list.length === 1 ? '' : 's'} · ${filter === 'visa' ? 'Selected visas' : passport + ' passport'}`;
  $('#inline-results').innerHTML = list.length
    ? list.map((c) => countryRow(c, 'destination')).join('')
    : '<div class="empty">No destinations match this filter.</div>';
  bindRows($('#inline-results'));
}
function setView(next) {
  stopMovement();
  interacting = false;
  view = next;
  document.querySelector('main').dataset.view = next;
  $('#inline-list').hidden = next !== 'list';
  canvas.hidden = next === 'list';
  $('.world-halo').hidden = next === 'list';
  $('.globe-controls').hidden = next === 'list';
  $('#map-hint').hidden = next === 'list';
  $('#tooltip').style.display = 'none';
  for (const mode of ['globe', 'atlas', 'list']) {
    const el = $('#' + mode + '-view');
    el.classList.toggle('active', next === mode);
    el.setAttribute('aria-pressed', next === mode);
  }
  $('#map-hint').innerHTML =
    next === 'atlas'
      ? 'Drag to pan <span>·</span> Pinch or Ctrl + scroll to zoom <span>·</span> Select a country'
      : matchMedia('(pointer: coarse)').matches
        ? 'Swipe to rotate <span>·</span> Pinch to zoom <span>·</span> Tap a country'
        : 'Drag to rotate <span>·</span> Ctrl + scroll or pinch to zoom <span>·</span> Select a country';
  if (next === 'list') renderInline();
  else resize();
}
const rankState = { pair: [], origin: null, sort: 'rank', direction: 1 };
let comparisonRequest;

function renderBreakdown(types, data, total) {
  const keys = ['free', 'arrival', 'eta'];
  if (keys.reduce((n, k) => n + data[k], 0) !== total) throw new Error();
  types.innerHTML =
    '<div class="compare-bar">' +
    keys
      .map((k) => `<i class="${k}" style="width:${(100 * data[k]) / (countries.length - 1)}%"></i>`)
      .join('') +
    '</div>' +
    keys
      .map((k) => `<span><i class="dot ${k}"></i>${categories[k].label} <b>${data[k]}</b></span>`)
      .join('');
}
function renderAbout() {
  if (!$('#about-land').hasChildNodes()) {
    const projection = d3.geoOrthographic().translate([264, 215]).scale(192).rotate([-41, -22, 0]);
    const path = d3.geoPath(projection);
    $('#about-grid').setAttribute('d', path(d3.geoGraticule().step([15, 15])()));
    const palette = ['#69a89a', '#8bbfb1', '#99c7bc', '#83b6ae', '#78afa2'];
    d3.select('#about-land')
      .selectAll('path')
      .data(lowFeatures)
      .join('path')
      .attr('d', path)
      .attr('fill', (_, i) => palette[i % palette.length]);
  }
  const country = meta(passport);
  const data = apiMode ? currentRow?.counts : counts(passport, baseAccess);
  const total = apiMode ? currentRow?.score : data.free + data.arrival + data.eta;
  $('#about-score').hidden = total == null;
  if (total == null) return;
  $('#example-book').replaceChildren(createCover(country));
  $('#example-country').textContent = country.name;
  $('#example-total').textContent = total;
  renderBreakdown($('#example-types'), data, total);
}
$('#about-explore').onclick = () => $('#explore-nav').click();
$('#about-compare').onclick = () => navigate('rankings');
function comparisonDropdown(card, index, pair) {
  const trigger = card.querySelector('.compare-identity');
  const menu = card.querySelector('.compare-menu');
  const input = menu.querySelector('input');
  const list = menu.querySelector('.compare-options');
  const close = () => {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  };
  function filterOptions() {
    const term = input.value.trim().toLowerCase();
    const matches = countries.filter(
      (c) =>
        c.code !== pair[1 - index].code &&
        (c.name.toLowerCase().includes(term) || c.code.toLowerCase() === term),
    );
    list.innerHTML =
      matches
        .map((c) => {
          const current = c.code === pair[index].code;
          return `<button data-choice="${c.code}" aria-current="${current}">${flag(c.code)}<span>${c.name}</span>${current ? '<svg><use href="#check-icon"/></svg>' : ''}</button>`;
        })
        .join('') || '<p>No matching passports</p>';
    list.scrollTop = 0;
  }
  trigger.onclick = () => {
    if (!menu.hidden) return close();
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    input.value = '';
    filterOptions();
    input.focus({ preventScroll: true });
    menu.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  input.oninput = filterOptions;
  list.onclick = (event) => {
    const choice = event.target.closest('[data-choice]');
    if (!choice) return;
    rankState.pair[index] = choice.dataset.choice;
    updateComparison();
    renderRankList();
    $('.compare-grid')
      .children[index].querySelector('.compare-identity')
      .focus({ preventScroll: true });
  };
  menu.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      close();
      trigger.focus();
    } else if (event.key === 'Enter' && event.target === input) {
      list.querySelector('button')?.click();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'ArrowDown'
          ? event.target === input
            ? list.querySelector('button')
            : event.target.nextElementSibling
          : event.target === input
            ? list.querySelector('button:last-child')
            : event.target.previousElementSibling || input;
      next?.focus();
    }
  };
}
function dismissComparisonMenu(event) {
  const open = $('.compare-identity[aria-expanded="true"]');
  if (open && !open.parentElement.contains(event.target)) open.click();
}
document.addEventListener('pointerdown', dismissComparisonMenu);
document.addEventListener('focusin', dismissComparisonMenu);
function updateComparison() {
  comparisonRequest?.abort();
  comparisonRequest = new AbortController();
  const { signal } = comparisonRequest;
  const pair = rankState.pair.map((code) => rankings.find((c) => c.code === code));
  const grid = $('.compare-grid');
  grid.replaceChildren();
  pair.forEach((c, index) => {
    const card = document.createElement('article');
    card.className = 'compare-card glass';
    card.innerHTML = `<div class="compare-book"></div><div class="compare-info">
 <div class="compare-picker">
 <button class="compare-identity" aria-expanded="false" aria-controls="compare-menu-${index}" aria-label="${index ? 'Second' : 'First'} passport, ${c.name}">${flag(c.code)}<strong>${c.name}</strong><svg><use href="#chevron-icon"/></svg></button>
 <div class="compare-menu" id="compare-menu-${index}" hidden>
 <label><svg><use href="#search-icon"/></svg><input type="search" autocomplete="off" placeholder="Find a passport" aria-label="Search passports"/></label>
 <div class="compare-options"></div></div></div>
 <div class="compare-numbers"><span><b>#${c.rank}</b> Global rank</span><span><b>${c.score}</b> Destinations</span></div>
 </div><div class="compare-types">Loading breakdown…</div>`;
    const book = card.querySelector('.compare-book');
    book.append(createCover(c));
    if (coverCredits[c.code].illustrated) book.append('Illustration');
    comparisonDropdown(card, index, pair);
    grid.append(card);
    const types = card.querySelector('.compare-types');
    const breakdown = !apiMode
      ? Promise.resolve(counts(c.name, baseAccess))
      : c.code === currentRow?.origin
        ? Promise.resolve(currentRow.counts)
        : readPolicy('passports/' + c.code, manifest.release, signal).then((row) => row.counts);
    breakdown
      .then((data) => {
        if (signal.aborted) return;
        renderBreakdown(types, data, c.score);
      })
      .catch(() => {
        if (!signal.aborted) types.textContent = 'Breakdown unavailable';
      });
  });
  const [a, b] = [...pair].sort((a, b) => b.score - a.score);
  const gap = a.score - b.score;
  $('#compare-summary').textContent = gap
    ? `${a.name} leads ${b.name} by ${gap} destination${gap === 1 ? '' : 's'}.`
    : `${a.name} and ${b.name} share rank #${a.rank} with ${a.score} destinations each.`;
}
function renderRankList() {
  const query = $('#rank-search').value.toLowerCase().trim();
  const region = $('#rank-region').value;
  const { sort, direction, pair } = rankState;
  const rows = rankings
    .filter(
      (c) =>
        (!region || c.region === region) &&
        (!query || c.name.toLowerCase().includes(query) || c.code.toLowerCase() === query),
    )
    .sort(
      (a, b) =>
        direction * (sort === 'name' ? a.name.localeCompare(b.name) : a[sort] - b[sort]) ||
        a.name.localeCompare(b.name),
    );
  $('#rank-count').textContent = rows.length;
  $('#rank-empty').hidden = rows.length !== 0;
  document.querySelectorAll('[data-order]').forEach((btn) => {
    const key = btn.dataset.order;
    btn.dataset.arrow = key === sort ? (direction === 1 ? '↑' : '↓') : '';
    btn.setAttribute(
      'aria-label',
      btn.textContent +
        (key === sort ? (direction === 1 ? ', ascending' : ', descending') : '') +
        '. Sort ' +
        ((key === sort ? direction === 1 : key === 'score') ? 'descending' : 'ascending'),
    );
  });
  const list = $('#rank-list');
  list.innerHTML = rows
    .map((c) => {
      const percent = Math.round((100 * c.score) / (countries.length - 1));
      const active = pair.includes(c.code);
      return `<div class="rank-entry ${active ? 'in-comparison' : ''}">
 <button class="rank-open" data-country="${c.name}" data-mode="passport" aria-label="Explore ${c.name}, rank ${c.rank}, ${c.score} destinations">
 <span class="row-rank">${c.rank}</span><span class="rank-identity">${flag(c.code)}<span>${c.name}</span></span>
 <span class="rank-reach"><span><i style="width:${percent}%"></i></span>${percent}%</span>
 <strong>${c.score}</strong></button>
 <button class="rank-add" data-compare="${c.code}" aria-label="${active ? c.name + ' in comparison' : 'Compare ' + c.name + ' with ' + pair[0]}" title="${active ? 'In comparison' : 'Compare with ' + byCode.get(pair[0]).name}" ${active ? 'disabled' : ''}><svg><use href="#${active ? 'check-icon' : 'rank-plus'}"/></svg></button>
 </div>`;
    })
    .join('');
  bindRows(list);
}
function renderRankings() {
  const origin = currentRow?.origin || meta(passport).code;
  if (rankState.origin !== origin) {
    rankState.origin = origin;
    rankState.pair = [origin, rankings.find((c) => c.code !== origin).code];
  }
  if (!$('#rank-list')) {
    $('#ranking-results').replaceChildren($('#rank-template').content.cloneNode(true));
    for (const region of [...new Set(rankings.map((c) => c.region))].sort())
      $('#rank-region').add(new Option(region, region));
    $('#rank-search').oninput = renderRankList;
    $('#rank-region').onchange = renderRankList;
    $('#rank-empty button').onclick = () => {
      $('#rank-search').value = $('#rank-region').value = '';
      renderRankList();
      $('#rank-search').focus();
    };
    document.querySelectorAll('[data-order]').forEach(
      (btn) =>
        (btn.onclick = () => {
          const key = btn.dataset.order;
          rankState.direction =
            rankState.sort === key ? -rankState.direction : key === 'score' ? -1 : 1;
          rankState.sort = key;
          renderRankList();
        }),
    );
    $('#rank-list').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-compare]');
      if (!btn || btn.disabled) return;
      rankState.pair[1] = btn.dataset.compare;
      updateComparison();
      renderRankList();
      $('.compare-grid article:last-child .compare-identity').focus({ preventScroll: true });
      $('#comparison').scrollIntoView({
        block: 'center',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });
  }
  updateComparison();
  renderRankList();
}
$('#rank-help').onclick = () => {
  $('#modal-eyebrow').textContent = 'PASSPORT CLARITY METHODOLOGY';
  $('#modal-title').textContent = 'How rankings work';
  $('#modal-body').innerHTML =
    `<div class="explanation"><p>Each passport earns one point for every destination accessible visa-free, with a visa on arrival or with an eTA. The maximum is ${countries.length - 1}, excluding the issuing country.</p><p>Equal scores share a global rank. Region filters keep that rank. Coverage is the percentage of destinations included in the score. Extra visas, e-Visas and conditional routes are excluded.</p><p>Choose either passport above the list to change it. The plus button compares a row against the first passport. Select the country name to explore it on the map.</p><p class="modal-note">Owner review completed on 24 December 2026. Entry rules may have changed.</p></div>`;
  $('#modal').showModal();
};
function openModal(mode) {
  modalMode = mode;
  $('#modal-eyebrow').textContent = 'EXPLORE PASSPORT CLARITY';
  $('#modal-title').textContent = {
    passport: 'Choose your passport',
    score: 'Understanding your access',
  }[mode];
  if (mode === 'passport') {
    $('#modal-body').innerHTML =
      `<input class="modal-input" id="country-search" aria-label="Search countries" placeholder="Search passports…" autocomplete="off"><div class="country-results" id="country-results"></div>`;
    renderResults();
    $('#country-search').oninput = (e) => renderResults(e.target.value);
  } else {
    $('#modal-body').innerHTML =
      `<div class="explanation"><p>Your <strong>access score</strong> adds visa-free, visa-on-arrival and eTA destinations. e-Visas are shown separately, because they require a visa application before departure.</p>${visaRoutes.size ? '<p>Selected visas add possible exemptions, arrival visas and destinations covered by a visa you hold. Each country counts once. The map and score retain easier passport access. Transit alone adds no points. List-only territories are excluded. Rankings use the passport alone.</p>' : ''}${Object.entries(
        categories,
      )
        .filter(
          ([k]) =>
            ['free', 'arrival', 'evisa', 'eta', 'required'].includes(k) ||
            (visaRoutes.size && k === 'held') ||
            (apiMode && k === 'conditional'),
        )
        .map(
          ([k, v]) =>
            `<div class="category-definition"><i class="dot ${k}"></i><div><strong>${v.label}</strong><br>${v.copy}</div></div>`,
        )
        .join(
          '',
        )}<p class="modal-note">The percentage uses the ${countries.length - 1} other destinations in this dataset. Home country is excluded. Henley and Passport Index have different destination coverage and scoring rules, so their published scores may differ.</p></div>`;
  }
  $('#modal').showModal();
  if (mode === 'passport') $('#country-search').focus();
}
$('#passport-open').onclick = () => openModal('passport');

const searchPanel = $('#destination-search');
const query = $('#destination-query');
function suggest() {
  const term = query.value.trim().toLowerCase();
  const matches = destinationsForSearch()
    .filter(
      (c) => c.name.toLowerCase().includes(term) || (c.code === 'AE' && 'dubai'.includes(term)),
    )
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase().startsWith(term)) -
        Number(a.name.toLowerCase().startsWith(term)),
    );
  const results = $('#suggestions');
  results.innerHTML =
    matches
      .slice(0, 8)
      .map((c) => countryRow(c, 'destination'))
      .join('') || '<div class="empty">No matching destinations</div>';
  results.scrollTop = 0;
  bindRows(results);
}
searchPanel.onbeforetoggle = (e) => {
  if (e.newState === 'open') {
    query.value = '';
    suggest();
  }
};
query.oninput = suggest;
query.onkeydown = (e) => {
  const first = $('#suggestions button');
  if (e.key === 'Enter' && !e.isComposing) first?.click();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    first?.focus();
  }
};
const homeTitle = document.title;
function showRankingStatus() {
  const retry = $('#policy-status button');
  notice(
    $('#ranking-results'),
    retry ? 'Rankings unavailable.' : 'Loading rankings…',
    retry
      ? () => {
          retry.click();
          showRankingStatus();
        }
      : undefined,
  );
}
function showPage() {
  comparisonRequest?.abort();
  const page = ['#rankings', '#about'].includes(location.hash) ? location.hash.slice(1) : 'explore';
  rankingRequest?.abort();
  searchPanel.hidePopover();
  $('main').hidden = page !== 'explore';
  for (const id of ['rankings', 'about']) $('#' + id).hidden = id !== page;
  for (const item of document.querySelectorAll('.nav-item')) {
    const active = item.id === page + '-nav';
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  document.title =
    page === 'explore' ? homeTitle : $('#' + page + ' h1').textContent + ' · Passport Clarity';
  if (page === 'rankings') {
    if (apiMode && !manifest) showRankingStatus();
    else loadRankings();
  }
  if (page === 'about') renderAbout();
  if (page === 'explore') resize();
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function navigate(page) {
  if (location.hash !== '#' + page) history.pushState(null, '', '#' + page);
  showPage();
}

$('#destinations-open').onclick = () => {
  setFilter('all');
  $('#inline-search').value = '';
  setView('list');
  if (innerWidth < 800) $('.world-stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
$('#rankings-nav').onclick = () => navigate('rankings');
$('#about-nav').onclick = $('#data-info').onclick = () => navigate('about');
$('#score-help').onclick = () => openModal('score');
$('#explore-nav').onclick = () => {
  setView('globe');
  navigate('explore');
};
$('#modal-close').onclick = () => $('#modal').close();
$('#modal').onclick = (e) => {
  if (e.target === $('#modal')) {
    const b = $('#modal').getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      $('#modal').close();
  }
};
$('#globe-view').onclick = () => setView('globe');
$('#atlas-view').onclick = () => setView('atlas');
$('#list-view').onclick = () => setView('list');
$('#inline-search').oninput = renderInline;
$('#use-passport').onclick = () => {
  selectPassport(destination);
};
$('#close-destination').onclick = () => ($('#destination-card').hidden = true);
document
  .querySelectorAll('[data-filter]')
  .forEach((el) => (el.onclick = () => setFilter(el.dataset.filter)));
$('#zoom-in').onclick = () => setZoom((view === 'atlas' ? atlasZoom : zoom) + 0.2);
$('#zoom-out').onclick = () => setZoom((view === 'atlas' ? atlasZoom : zoom) - 0.2);
$('#reset-globe').onclick = () => {
  stopMovement();
  zoom = 1;
  atlasZoom = 1;
  atlasPan = [0, 0];
  const c = meta(passport);
  animateRotation([-c.latlng[1], -c.latlng[0] + 8, 0]);
  finishInteraction();
};
document.addEventListener('keydown', (e) => {
  if (
    e.key === '/' &&
    !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) &&
    !$('#modal').open
  ) {
    e.preventDefault();
    searchPanel.showPopover();
    query.focus();
  }
});
window.addEventListener('resize', resize);
async function init() {
  try {
    const [world, lowWorld, data, metadata, boundaryOverrides, credits] = await Promise.all([
      d3.json('/assets/world.json').catch(() => null),
      d3.json('/assets/world-low.json').catch(() => null),
      [],
      d3.json('/assets/metadata.json'),
      d3.json('/assets/india-boundary.json'),
      d3.json('/assets/passport-credits.json'),
    ]);
    coverCredits = credits;
    countries = metadata.sort((a, b) => a.name.localeCompare(b.name));
    countryIndex = new Map(countries.map((c) => [c.name, c]));
    countries.forEach((c) => byCode.set(c.code, c));
    data.forEach((r) => {
      matrix[r.Passport] = r;
    });
    const byId = new Map(countries.filter((c) => c.id).map((c) => [+c.id, c]));
    function prepare(world, overrides) {
      return topojson
        .feature(world, world.objects.countries)
        .features.filter((f) => f.id !== '010' && overrides[f.properties.name] !== null)
        .map((f) => {
          if (overrides[f.properties.name]) f.geometry = overrides[f.properties.name];
          f.properties.atlasName = byId.get(+f.id)?.name || f.properties.name;
          return f;
        });
    }
    features = world ? prepare(world, boundaryOverrides.high) : [];
    lowFeatures = lowWorld ? prepare(lowWorld, boundaryOverrides.low) : features;
    if (!world) features = lowFeatures;
    setupGestures();
    if (!apiMode) {
      rankings = countries
        .map((c) => ({ ...c, score: score(c.name) }))
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
      let rank = 0,
        lastScore = -1;
      rankings.forEach((c) => {
        if (c.score !== lastScore) {
          rank++;
          lastScore = c.score;
        }
        c.rank = rank;
      });
    }
    let saved;
    try {
      saved = localStorage.getItem('atlas-passport');
    } catch {}
    const requested =
      document.documentElement.dataset.passport ||
      new URLSearchParams(location.search).get('passport');
    const initial =
      byCode.get(requested)?.name ?? (meta(saved) ? saved : (byCode.get(saved)?.name ?? 'India'));
    resize();
    if (apiMode) {
      updatePassport(initial);
      $('#passport-open small').textContent = 'Policy unavailable';
      $('#data-info').lastChild.textContent = ' Data information';
    }
    $('#passport-count').textContent = countries.length;
    window.addEventListener('hashchange', showPage);
    showPage();
    selectPassport(initial, false);
    setView(features.length ? 'globe' : 'list');
    $('#loading').style.opacity = 0;
    setTimeout(() => $('#loading').remove(), 350);
  } catch (error) {
    console.error(error);
    $('#loading').textContent = 'We couldn’t load the map. Please refresh to try again.';
    $('#loading').style.pointerEvents = 'auto';
  }
}
init();
