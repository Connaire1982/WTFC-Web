// Shared live countdowns. Kick-off and puzzle times are Europe/London wall clocks.
(() => {
const watches = [];
let timer = 0;

function londonInstant(date, time) {
  const day = String(date || '').slice(0, 10);
  const clock = String(time || '15:00').slice(0, 8);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
  const hhmmss = clock.length === 5 ? clock + ':00' : clock;
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm, ss] = hhmmss.split(':').map(Number);
  let utc = Date.UTC(y, m - 1, d, hh || 0, mm || 0, ss || 0);
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(utc));
    const get = type => Number(parts.find(p => p.type === type).value);
    const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    const wanted = Date.UTC(y, m - 1, d, hh || 0, mm || 0, ss || 0);
    utc += wanted - shown;
  }
  return utc;
}

function parseTarget(value) {
  const raw = String(value || '');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(raw)) {
    return londonInstant(raw.slice(0, 10), raw.slice(11, 19));
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : NaN;
}

function format(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const clock = [hours, mins, secs].map(n => String(n).padStart(2, '0')).join(':');
  return days ? `${days}d ${clock}` : clock;
}

function urgency(ms) {
  if (ms <= 0) return 'done';
  if (ms <= 3600000) return 'last';
  if (ms <= 3 * 3600000) return 'soon';
  if (ms <= 24 * 3600000) return 'today';
  return 'later';
}

function paint(watch, now) {
  const left = watch.at - now;
  const state = urgency(left);
  const text = left <= 0 ? watch.zero : (watch.label ? watch.label(format(left), state, left) : format(left));
  if (watch.el.textContent !== text) watch.el.textContent = text;
  watch.el.dataset.urgency = state;
  watch.el.classList.toggle('is-soon', state === 'soon');
  watch.el.classList.toggle('is-last', state === 'last');
  if (left <= 0 && !watch.fired) {
    watch.fired = true;
    if (watch.onZero) watch.onZero();
  }
}

function tick() {
  if (document.hidden) return;
  const now = Date.now();
  watches.forEach(watch => paint(watch, now));
}

function arm() {
  clearInterval(timer);
  timer = 0;
  if (document.hidden) return;
  tick();
  timer = setInterval(tick, 1000);
}

function watch(el, target, opts = {}) {
  if (!el) return;
  const at = typeof target === 'number' ? target : parseTarget(target);
  const item = { el, at, zero: opts.zero || 'Locked', label: opts.label, onZero: opts.onZero, fired: false };
  const existing = watches.findIndex(w => w.el === el);
  if (existing >= 0) watches.splice(existing, 1);
  watches.push(item);
  el.classList.add('clock');
  if (!document.hidden) paint(item, Date.now());
  arm();
}

document.addEventListener('visibilitychange', arm);

window.WTFCCount = { londonInstant, parseTarget, format, urgency, watch, tick };
})();
