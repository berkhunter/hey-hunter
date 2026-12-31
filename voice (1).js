const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const WAKE = /(?:^|\s)(?:hey|hei|hay|ey|hi)?[\s,]*(?:hunter|hunt[ae]r|hant[ıiea]r|hantör|antır|handır|hanter|huntır|hander|anter)(?![a-zçğıöşü])[\s,.!?]*/i;
let rec = null, on = false, mode = 'wake', busy = false, waitTimer, talk = 0, errors = 0;

const status = t => { $('status').textContent = t; };
const show = t => { $('answer').textContent = t; $('answer').scrollTop = 0; };
const idle = () => status(on ? '“Hey Hunter” bekleniyor' : 'Hazır');

function stopRec() {
  const r = rec;
  rec = null;
  try { r?.abort(); } catch {}
}

function startRec() {
  if (!SR || !on || busy || rec || document.hidden) return;
  const r = rec = new SR();
  r.lang = 'tr-TR';
  r.continuous = false;
  r.interimResults = false;
  r.onresult = e => {
    errors = 0;
    const t = e.results[e.results.length - 1][0].transcript.trim();
    if (t) heard(t);
  };
  r.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fail('Mikrofon izni verilmedi');
    else if (e.error === 'audio-capture') fail('Mikrofon bulunamadı');
    else if (e.error === 'network' && ++errors > 2) fail('Bu tarayıcıda ses tanıma çalışmıyor, Chrome deneyin');
  };
  r.onend = () => {
    if (rec === r) rec = null;
    if (on && !busy) setTimeout(startRec, 350);
  };
  try { r.start(); } catch { rec = null; }
}

function speak(text) {
  return say(text);
}

function say(text, done) {
  busy = true;
  stopRec();
  status('Konuşuyor');
  const id = ++talk;
  let guard;
  const finish = () => {
    if (id !== talk) return;
    clearTimeout(guard);
    busy = false;
    if (done) done(); else idle();
    setTimeout(startRec, 350);
  };
  if (!window.speechSynthesis) return finish();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'tr-TR';
  u.onend = u.onerror = finish;
  guard = setTimeout(finish, Math.max(3000, text.length * 95));
  speechSynthesis.speak(u);
}

// Sesli komut anlama: vakit, saat, hava
const komutCevabi = (() => {
  const lower = t => t.toLocaleLowerCase('tr-TR');
  const VAKIT = [['Fajr', /imsak|sahur|sabah/], ['Sunrise', /güneş/], ['Dhuhr', /öğle/],
    ['Asr', /ikindi/], ['Maghrib', /akşam|iftar/], ['Isha', /yats[ıi]/]];

  function weather(q) {
    const w = window.weatherCache;
    if (/yarın/.test(q)) {
      const d = w?.daily;
      const i = d?.time?.indexOf(dayKey(new Date(trNow().getTime() + 864e5))) ?? -1;
      return i < 0 ? 'Yarınki hava bilgisi henüz gelmedi.'
        : `Yarın Bursa ${SKY[d.weather_code[i]] || 'değişken'}, en düşük ${Math.round(d.temperature_2m_min[i])}, en yüksek ${Math.round(d.temperature_2m_max[i])} derece.`;
    }
    const c = w?.current;
    return c ? `Bursa'da hava ${SKY[c.weather_code] || 'değişken'}, ${Math.round(c.temperature_2m)} derece.`
      : 'Hava bilgisi henüz gelmedi.';
  }

  function prayer(q) {
    let key = VAKIT.find(([, re]) => re.test(q))?.[0];
    const general = /ezan|namaz|vakit|vakt/.test(q);
    if (!general && !(key && /ne kadar|kaç|ne zaman/.test(q))) return null;
    const s = window.latestSchedule;
    if (!s) return 'Namaz vakitleri henüz yüklenmedi.';
    const now = trNow();
    const nowSec = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
    key = key || ORDER.find(k => k !== 'Sunrise' && toMin(s.list[k]) * 60 > nowSec) || 'Fajr';
    let time = s.list[key], left = toMin(time) * 60 - nowSec, day = '';
    if (left <= 0) {
      time = (s.nextList || s.list)[key];
      left = 86400 - nowSec + toMin(time) * 60;
      day = 'Yarınki ';
    }
    const name = key === 'Fajr' ? 'Sabah' : NAMES[key];
    return `${day}${name} vaktine ${formatDiff(left)} var. Saat ${time}.`;
  }

  function answer(text) {
    const q = lower(text);
    if (/hava|derece|sıcaklık|yağmur|kar yağ|güneşli/.test(q)) return weather(q);
    const p = prayer(q);
    if (p) return p;
    if (/saat.*kaç/.test(q)) return `Saat ${trNow().toISOString().slice(11, 16)}.`;
    return null;
  }

  return answer;
})();

function localCommand(raw) {
  return komutCevabi(raw);
}

function handleQuestion(text) {
  clearTimeout(waitTimer);
  mode = 'wake';
  const reply = komutCevabi(text) || localCommand(text) || 'Bunu anlayamadım. Saati, namaz vaktini ya da hava durumunu sorabilirsin.';
  show(`${text}\n\n${reply}`);
  say(reply);
}

function heard(text) {
  status(`Duyuldu: "${text}"`);
  if (mode === 'question') return handleQuestion(text);
  const m = text.toLocaleLowerCase('tr-TR').match(WAKE);
  if (!m) return;
  const rest = text.slice(m.index + m[0].length).trim();
  if (rest) return handleQuestion(rest);
  mode = 'question';
  show('Efendim');
  say('Efendim', () => {
    status('Sizi dinliyorum');
    waitTimer = setTimeout(() => { mode = 'wake'; idle(); }, 9000);
  });
}

function setRunning(v) {
  on = v;
  mode = 'wake';
  $('start').textContent = v ? 'Durdur' : 'Başlat';
}

function fail(reason) {
  setRunning(false);
  stopRec();
  status(reason);
  show(reason);
}

$('start').onclick = () => {
  if (on) {
    setRunning(false);
    clearTimeout(waitTimer);
    talk++;
    busy = false;
    stopRec();
    window.speechSynthesis?.cancel();
    return idle();
  }
  if (!SR) return fail('Bu tarayıcıda ses tanıma yok, Chrome deneyin');
  errors = 0;
  setRunning(true);
  say('Hazırım');
};
$('type').onclick = () => {
  $('form').hidden = !$('form').hidden;
  if (!$('form').hidden) $('q').focus();
};
$('form').onsubmit = e => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (q) { $('q').value = ''; handleQuestion(q); }
};
$('key').onclick = () => show('Saat, hava ve namaz soruları için anahtar gerekmiyor.');
document.addEventListener('visibilitychange', () => (document.hidden ? stopRec() : startRec()));
