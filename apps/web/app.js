const $ = (s) => document.querySelector(s);
const categories = {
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
const flag = (code) =>
  code ? [...code].map((c) => String.fromCodePoint(127397 + c.charCodeAt())).join('') : '🌐';
const meta = (name) => countryIndex.get(name);
function access(name, from = passport) {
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
function counts(from = passport) {
  const out = { free: 0, arrival: 0, evisa: 0, eta: 0, required: 0, restricted: 0 };
  countries.forEach((c) => {
    const type = access(c.name, from);
    if (type in out) out[type]++;
  });
  return out;
}
function score(from = passport) {
  const c = counts(from);
  return c.free + c.arrival + c.eta;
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
      manifest = next;
      currentRow = row;
    } catch (error) {
      if (signal.aborted) return;
      if (error.status === 410 && !refresh) return selectPassport(name, rotate, true);
      notice(status, 'Couldn’t load ' + name + '.', () => selectPassport(name, rotate, true));
      return;
    }
    notice(status, '');
    const label =
      manifest.mode === 'archive'
        ? 'Archive · ' + manifest.asOf
        : 'Verified routes · ' + currentRow.known + '/' + currentRow.total;
    $('#passport-open small').textContent = label;
    $('#data-info').lastChild.textContent = ' ' + label;
    $('.snapshot-note').textContent = label + ' · Verify before travel';
    if ($('#modal').open && modalMode === 'rankings') loadRankings(refresh);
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
    if (data.conditions) $('#destination-copy').textContent = data.conditions;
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
  const body = $('#modal-body');
  if (apiMode) {
    notice(body, 'Loading rankings…');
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
  if (apiMode)
    body.querySelector('.modal-note').textContent =
      'Archive · ' + manifest.asOf + ' · Ties share the same rank.';
}

function updatePassport(name, refreshed = false) {
  passport = name;
  const c = meta(name),
    numbers = apiMode ? (currentRow?.counts ?? {}) : counts();
  $('#passport-name').textContent = name;
  $('#passport-flag').textContent = flag(c.code);
  $('#book-name').textContent = name === 'India' ? 'REPUBLIC OF INDIA' : name.toUpperCase();
  $('#passport-book').style.background = [
    'United Kingdom',
    'Singapore',
    'Germany',
    'France',
  ].includes(name)
    ? 'linear-gradient(105deg,#482334,#6c3347 10%,#512639 95%)'
    : '';
  const total = apiMode ? currentRow?.score : score();
  $('#score-number').textContent = total ?? '—';
  $('#coverage-value').textContent =
    total == null ? '—' : Math.round((total / (countries.length - 1)) * 100) + '%';
  $('#mobility-track').innerHTML = Object.entries(numbers)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `<span style="flex:${n};background:${categories[k].color}"></span>`)
    .join('');
  $('#stats-grid').innerHTML = Object.keys(categories)
    .filter((k) => k in numbers && k !== 'restricted' && (k !== 'unknown' || numbers[k]))
    .map(
      (k) =>
        `<button class="stat" data-stat="${k}"><i class="dot ${k}"></i><span>${categories[k].label}</span><strong>${numbers[k]}</strong></button>`,
    )
    .join('');
  document
    .querySelectorAll('[data-stat]')
    .forEach((el) => (el.onclick = () => setFilter(el.dataset.stat)));
  if (destination === passport)
    destination =
      countries.find((c) => c.name !== passport && access(c.name) === 'free')?.name ||
      countries.find((c) => c.name !== passport).name;
  updateDestination(refreshed);
  colorCountries();
  if (view === 'list') renderInline();
  (() => {
    try {
      localStorage.setItem('atlas-passport', passport);
    } catch {}
  })();
}
function colorCountries() {
  scheduleRender();
}
function updateDestination(refreshed = false) {
  const c = meta(destination);
  if (!c) return;
  const type = access(destination),
    config = categories[type],
    raw = apiMode ? currentRow?.destinations[c.code]?.stayDays : matrix[passport]?.[destination];
  $('#destination-card').hidden = false;
  $('#destination-name').textContent = destination;
  $('#destination-flag').textContent = flag(c.code);
  $('#destination-region').textContent = c.subregion || c.region;
  $('#destination-status').textContent = config.label;
  $('#destination-status').className = 'status-badge ' + type;
  $('#destination-copy').textContent = config.copy;
  $('#destination-stay').textContent =
    +raw > 0 ? raw + ' days' : type === 'home' ? 'Home country' : 'Check current policy';
  $('#destination-fee').textContent = apiMode ? 'Not available' : 'Not in dataset';
  if (apiMode) loadDetail(refreshed);
  $('#use-passport').disabled = passport === destination;
  colorCountries();
  scheduleRender();
}
function selectDestination(name, focus = true) {
  destination = name;
  updateDestination();
  document
    .querySelectorAll('#inline-results [data-country]')
    .forEach((el) => el.classList.toggle('selected', el.dataset.country === name));
  if (view === 'list' && innerWidth < 801)
    $('#destination-card').scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'nearest',
    });
  if (focus) {
    const c = meta(name);
    animateRotation([-c.latlng[1], -c.latlng[0] + 7, 0]);
  }
}
function setFilter(value) {
  filter = filter === value ? 'all' : value;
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
    ctx.globalAlpha = filter === 'all' || type === filter || name === passport ? 1 : 0.16;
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
  canvas.addEventListener(
    'wheel',
    (e) => {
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
  const type = access(c.name),
    config = categories[type];
  return `<button class="country-row ${mode !== 'passport' && c.name === destination ? 'selected' : ''}" data-country="${c.name}" data-mode="${mode}"><span class="row-flag">${flag(c.code)}</span><span class="row-main"><strong>${c.name}</strong><small>${c.subregion || c.region}</small></span>${mode === 'passport' ? (c.name === passport ? '<svg><use href="#check-icon"/></svg>' : '<svg><use href="#chevron-icon"/></svg>') : `<span class="status-badge ${type}">${config.label}</span>`}</button>`;
}
function bindRows(container) {
  container.querySelectorAll('[data-country]').forEach(
    (el) =>
      (el.onclick = () => {
        const name = el.dataset.country;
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
  const list = countries.filter(
    (c) =>
      c.name !== passport &&
      c.name.toLowerCase().includes(query) &&
      (filter === 'all' || access(c.name) === filter),
  );
  $('#list-summary').textContent =
    `${list.length} destination${list.length === 1 ? '' : 's'} · ${passport} passport`;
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
      ? 'Drag to pan <span>·</span> Pinch or scroll to zoom <span>·</span> Select a country'
      : matchMedia('(pointer: coarse)').matches
        ? 'Swipe to rotate <span>·</span> Pinch to zoom <span>·</span> Tap a country'
        : 'Drag to rotate <span>·</span> Scroll to zoom <span>·</span> Select a country';
  if (next === 'list') renderInline();
  else resize();
}
function renderRankings() {
  $('#modal-body').innerHTML =
    `<p class="modal-note">Prototype rankings calculated from the January 2025 dataset. These are not current Henley or Passport Index rankings. Ties share the same rank.</p><div class="country-results">${rankings.map((c) => `<button class="country-row" data-country="${c.name}" data-mode="passport"><span class="row-rank">${c.rank}</span><span class="row-flag">${flag(c.code)}</span><span class="row-main"><strong>${c.name}</strong><small>Accessible destinations</small></span><span class="row-score">${c.score}</span></button>`).join('')}</div>`;
  bindRows($('#modal-body'));
}
function openModal(mode) {
  rankingRequest?.abort();
  modalMode = mode;
  $('#modal-eyebrow').textContent = mode === 'rankings' ? 'A WORLD OF ACCESS' : 'EXPLORE ATLAS';
  $('#modal-title').textContent = {
    passport: 'Choose your passport',
    destination: 'Where to next?',
    rankings: 'Passport rankings',
    about: 'A world, made more open.',
    score: 'Understanding your access',
  }[mode];
  if (['passport', 'destination'].includes(mode)) {
    $('#modal-body').innerHTML =
      `<input class="modal-input" id="country-search" aria-label="Search countries" placeholder="Search ${mode === 'passport' ? 'passports' : 'destinations'}…" autocomplete="off"><div class="country-results" id="country-results"></div>`;
    renderResults();
    $('#country-search').oninput = (e) => renderResults(e.target.value);
  } else if (mode === 'rankings') {
    loadRankings();
  } else if (mode === 'score') {
    $('#modal-body').innerHTML =
      `<div class="explanation"><p>Your <strong>access score</strong> adds visa-free, visa-on-arrival and eTA destinations. e-Visas are shown separately, because they require a visa application before departure.</p>${Object.entries(
        categories,
      )
        .filter(([k]) => ['free', 'arrival', 'evisa', 'eta', 'required'].includes(k))
        .map(
          ([k, v]) =>
            `<div class="category-definition"><i class="dot ${k}"></i><div><strong>${v.label}</strong><br>${v.copy}</div></div>`,
        )
        .join(
          '',
        )}<p class="modal-note">The percentage uses the ${countries.length - 1} other destinations in this dataset. Home country is excluded. Henley and Passport Index have different destination coverage and scoring rules, so their published scores may differ.</p></div>`;
  } else {
    $('#modal-body').innerHTML =
      `<div class="explanation"><p>Atlas is a space to explore how a passport connects you to the world. Turn the globe, follow your curiosity, and find a new possibility.</p><p><strong>Historical data.</strong> This version covers ${countries.length} passports. It has no live visa feed. Fees, processing times and individual eligibility conditions are not included.</p><p>Entry conditions can depend on trip purpose, residence, existing visas and passport validity. Confirm with the destination’s embassy before travel.</p><p><strong>Our references</strong><br><a href="https://www.henleyglobal.com/passport-index/methodology" target="_blank" rel="noopener">Henley Passport Index methodology</a><br><a href="https://www.passportindex.org/faq/" target="_blank" rel="noopener">Passport Index visa categories</a><br><a href="https://github.com/ilyankou/passport-index-dataset" target="_blank" rel="noopener">Ilya Ilyankou’s open passport dataset (MIT)</a><br><a href="https://github.com/topojson/world-atlas" target="_blank" rel="noopener">World Atlas / Natural Earth map geometry</a></p><p class="modal-note">Atlas is independent of Henley, Arton Capital and Apple.</p></div>`;
  }
  $('#modal').showModal();
  if (['passport', 'destination'].includes(mode))
    setTimeout(() => $('#country-search').focus(), 30);
}
$('#passport-open').onclick = () => openModal('passport');
$('#search-open').onclick = () => openModal('destination');
$('#destinations-open').onclick = () => {
  setView('list');
  if (innerWidth < 800) $('.world-stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
};
$('#rankings-nav').onclick = () => openModal('rankings');
$('#about-nav').onclick = $('#data-info').onclick = () => openModal('about');
$('#score-help').onclick = () => openModal('score');
$('#explore-nav').onclick = () => {
  setView('globe');
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
    openModal('destination');
  }
});
window.addEventListener('resize', resize);
async function init() {
  try {
    const [world, lowWorld, data, metadata, boundaryOverrides] = await Promise.all([
      d3.json('assets/world.json'),
      d3.json('assets/world-low.json'),
      apiMode ? [] : d3.csv('assets/matrix.csv'),
      d3.json('assets/metadata.json'),
      d3.json('assets/india-boundary.json'),
    ]);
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
    features = prepare(world, boundaryOverrides.high);
    lowFeatures = prepare(lowWorld, boundaryOverrides.low);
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
    const initial = meta(saved) ? saved : (byCode.get(saved)?.name ?? 'India');
    resize();
    if (apiMode) {
      updatePassport(initial);
      $('#passport-open small').textContent = 'Policy unavailable';
      $('#data-info').lastChild.textContent = ' Data information';
    }
    selectPassport(initial, false);
    setView('globe');
    $('#loading').style.opacity = 0;
    setTimeout(() => $('#loading').remove(), 350);
  } catch (error) {
    console.error(error);
    $('#loading').textContent = 'We couldn’t load the map. Please refresh to try again.';
    $('#loading').style.pointerEvents = 'auto';
  }
}
init();
