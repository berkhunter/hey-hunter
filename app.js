const $ = id => document.getElementById(id);
const LAT = 40.1826, LON = 29.0665, TR = 3 * 36e5; // Bursa (UTC+3)
const NAMES = { Fajr:'İmsak', Sunrise:'Güneş', Dhuhr:'Öğle', Asr:'İkindi', Maghrib:'Akşam', Isha:'Yatsı' };
const ORDER = Object.keys(NAMES);
const SKY = {
  0: 'Açık', 1: 'Az bulutlu', 2: 'Parçalı bulutlu', 3: 'Kapalı',
  45: 'Sisli', 48: 'Kırağılı sis', 51: 'Hafif çisenti', 53: 'Çisenti',
  55: 'Yoğun çisenti', 61: 'Hafif yağmur', 63: 'Yağmurlu', 65: 'Kuvvetli yağmur',
  71: 'Hafif kar', 73: 'Karlı', 75: 'Yoğun kar', 80: 'Sağanak', 95: 'Gök gürültülü'
};

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const trNow = () => new Date(Date.now() + TR);
const dayKey = d => d.toISOString().slice(0, 10);
const fmt = (d, o) => new Intl.DateTimeFormat('tr-TR', { ...o, timeZone: 'UTC' }).format(d);
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

const warnings = {};
function warn(key, msg) {
  if (msg) warnings[key] = msg;
  else delete warnings[key];
  $('warn').textContent = Object.values(warnings).join(' · ');
  $('warn').hidden = !Object.keys(warnings).length;
}

async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout?.(8000) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

// Namaz vakitleri
let days = load('days') || {}, fetching = false, lastTry = 0;
window.latestSchedule = null;

async function loadPrayers() {
  if (fetching || Date.now() - lastTry < 30000) return;
  fetching = true;
  lastTry = Date.now();
  try {
    const fresh = {};
    for (const offset of [0, 1]) {
      const key = dayKey(new Date(trNow().getTime() + offset * 864e5));
      const date = key.split('-').reverse().join('-');
      const j = await getJSON(`https://api.aladhan.com/v1/timings/${date}?latitude=${LAT}&longitude=${LON}&method=13&timezonestring=Europe/Istanbul`);
      fresh[key] = Object.fromEntries(ORDER.map(n => [n, j.data.timings[n].slice(0, 5)]));
    }
    days = fresh;
    save('days', days);
    warn('p');
  } catch {
    warn('p', 'Vakit servisine ulaşılamadı, kayıtlı vakitler gösteriliyor');
  }
  fetching = false;
}

function formatDiff(diffSec) {
  const s = Math.max(0, Math.floor(diffSec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts = [];
  if (h) parts.push(`${h} saat`);
  if (m) parts.push(`${m} dakika`);
  if (!h && !m) parts.push(`${sec} saniye`);
  return parts.join(' ');
}

function tick() {
  const now = trNow();
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getTime() + 864e5));
  const nowSec = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();

  $('clock').textContent = now.toISOString().slice(11, 16);
  $('date').textContent = fmt(now, { day: 'numeric', month: 'long', weekday: 'long' });

  if (!days[today] || !days[tomorrow]) loadPrayers();
  const list = days[today], nextList = days[tomorrow];
  if (!list) return;

  const nextKey = ORDER.find(k => toMin(list[k]) * 60 > nowSec);
  const activeKey = nextKey ? ORDER[(ORDER.indexOf(nextKey) + 5) % 6] : 'Isha';
  $('prayers').innerHTML = ORDER.map(k =>
    `<li class="${k === activeKey ? 'active' : ''}"><span>${NAMES[k]}</span><b>${list[k]}</b></li>`
  ).join('');

  let targetName, targetSec;
  if (nextKey) {
    targetName = NAMES[nextKey];
    targetSec = toMin(list[nextKey]) * 60 - nowSec;
  } else if (nextList) {
    targetName = 'İmsak';
    targetSec = 86400 - nowSec + toMin(nextList.Fajr) * 60;
  } else {
    $('countdown').textContent = 'Yarının imsakı bekleniyor';
    return;
  }

  window.latestSchedule = { today, tomorrow, list, nextList, nowSec };
  const hhmmss = new Date(targetSec * 1000).toISOString().slice(11, 19);
  $('countdown').innerHTML = `${targetName} vaktine<b>${hhmmss}</b>`;
}

// Hava durumu (şu an + yarın)
window.weatherCache = load('weather');

function showWeather(w) {
  if (!w?.current) return;
  window.weatherCache = w;
  $('temp').textContent = Math.round(w.current.temperature_2m) + '°';
  $('sky').textContent = SKY[w.current.weather_code] || 'Bilinmiyor';
}

async function loadWeather() {
  try {
    const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=2&timezone=Europe%2FIstanbul`);
    showWeather(j);
    save('weather', j);
    warn('w');
  } catch {
    warn('w', 'Hava güncellenemedi');
  }
}

// Ekran açık tutma (Wake Lock)
let lock;
async function keepAwake() {
  if (lock && !lock.released) return;
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    keepAwake();
    loadWeather();
  }
});

document.addEventListener('click', () => {
  keepAwake();
  if (!matchMedia('(display-mode: fullscreen)').matches) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
}, { once: true });

showWeather(window.weatherCache);
tick();
setInterval(tick, 1000);
loadWeather();
setInterval(loadWeather, 15 * 60000);
keepAwake();
