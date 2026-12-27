// Optional explicit checks. Never overwrite the saved static row or scores.
let liveCheck;
function offerCheck(from, to, policy, route) {
  liveCheck?.abort();
  const area = document.getElementById('live-area');
  area.replaceChildren();
  const base = document.documentElement.dataset.live;
  if (!base || !policy || route || from === to) return;
  const check = document.createElement('button');
  check.type = 'button';
  check.textContent = 'Check latest record';
  area.append(check);
  if (policy.guide) {
    const link = document.createElement('a');
    link.href = policy.guide;
    link.textContent = 'Travel guide';
    area.append(' · ', link);
  }
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  area.append(message);
  check.onclick = async () => {
    const controller = new AbortController();
    liveCheck = controller;
    check.disabled = true;
    message.textContent = 'Checking…';
    try {
      const res = await fetch(base + '/api/visa/' + policy.livePath, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
        credentials: 'omit',
        redirect: 'error',
      });
      if (!res.ok && res.status !== 404) throw Error();
      const data = res.ok ? await res.json() : { status: 'unknown' };
      if (controller.signal.aborted) return;
      if (res.ok && (data.origin !== from || data.destination !== to))
        throw Error('Route mismatch');
      const uncertain = data.expired || data.status === 'unknown' || !categories[data.status];
      document.getElementById('destination-status').textContent = uncertain
        ? 'Unconfirmed'
        : categories[data.status].label;
      document.getElementById('destination-stay').textContent =
        !uncertain && data.stayDays ? data.stayDays + ' days' : 'Unconfirmed';
      const copy = document.getElementById('destination-copy');
      copy.textContent = uncertain
        ? 'No active answer. Confirm with the destination authority.'
        : [
            data.conditions,
            data.authorization,
            data.validFrom && 'From ' + data.validFrom,
            data.validTo && 'Through ' + data.validTo,
          ]
            .filter(Boolean)
            .join(' · ');
      if (data.sourceUrl?.startsWith('https://')) {
        const a = document.createElement('a');
        a.href = data.sourceUrl;
        a.textContent = 'Source';
        copy.append(' ', a);
      }
      message.textContent = uncertain
        ? 'Earlier snapshot answer withdrawn or unavailable.'
        : data.verification === 'dataset'
          ? 'Historical snapshot · ' + data.asOf
          : data.checkedAt
            ? 'Checked ' + data.checkedAt + (data.reviewDue ? ' · review due' : '')
            : 'Manual update · review date unrecorded';
    } catch {
      if (!controller.signal.aborted)
        message.textContent =
          'Live checks unavailable. Snapshot dated 12 January 2025. Confirm before travel.';
    } finally {
      check.disabled = false;
    }
  };
}
