const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// Tanıyıcının "Hunter"ı farklı yazabildiği biçimler
const WAKE = /(?:^|\s)(?:(?:hey|hei|hay|ey|hi)[\s,]*)?(?:h[aueo]nt[ıiea]?r|hantör|ant[ıe]r|hand[ıe]r)(?![a-zçğıöşü])[\s,.!?]*/i;
const lower = t => t.toLocaleLowerCase('tr-TR');
let rec = null, on = false, mode = 'wake', busy = false, waitTimer, idleTimer, talk = 0, errors = 0, utterance;

const status = t => { $('status').textContent = t; };
const show = t => { $('answer').textContent = t; $('answer').scrollTop = 0; };
const idle = () => status(on ? '“Hey Hunter” bekleniyor' : 'Hazır');

/* ---------- Dinleme ---------- */
function stopRec() {
  const r = rec;
  rec = null;
  try { r?.abort(); } catch { }
}

function startRec() {
  if (!SR || !on || busy || rec || document.hidden) return;
  const r = rec = new SR();
  r.lang = 'tr-TR';
  r.continuous = false;
  r.interimResults = false;
  r.maxAlternatives = 5;
  r.onresult = e => {
    errors = 0;
    const alts = [...e.results[e.results.length - 1]].map(a => a.transcript.trim()).filter(Boolean);
    // Tahminler arasından uyandırma sözünü ya da anlaşılan komutu seç
    const best = alts.find(t => mode === 'question' ? answerFor(t) : WAKE.test(lower(t))) || alts[0];
    if (best) heard(best);
  };
  r.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fail('Mikrofon izni verilmedi');
    else if (e.error === 'audio-capture') fail('Mikrofon bulunamadı');
    else if (e.error === 'network' && ++errors > 2) fail('Ses tanıma çalışmıyor. İnterneti kontrol edin veya Chrome deneyin');
  };
  r.onend = () => {
    if (rec === r) rec = null;
    setTimeout(startRec, 150);
  };
  try { r.start(); } catch { rec = null; setTimeout(startRec, 800); }
}

/* ---------- Konuşma ---------- */
function say(text, done) {
  busy = true;
  stopRec();
  clearTimeout(idleTimer);
  status('Konuşuyor');
  const id = ++talk;
  let guard;
  const finish = () => {
    if (id !== talk) return;
    talk++;
    clearTimeout(guard);
    busy = false;
    if (done) done(); else idle();
    setTimeout(startRec, 150);
  };
  if (!window.speechSynthesis) return finish();
  speechSynthesis.cancel();
  utterance = new SpeechSynthesisUtterance(text); // değişkende tutulmazsa Chrome onend'i atlayabiliyor
  utterance.lang = 'tr-TR';
  const voice = speechSynthesis.getVoices().find(v => v.lang.startsWith('tr'));
  if (voice) utterance.voice = voice;
  utterance.onend = utterance.onerror = finish;
  guard = setTimeout(finish, Math.max(3000, text.length * 110));
  speechSynthesis.speak(utterance);
}
const speak = text => say(text);

/* ---------- Cevaplar ---------- */
const VAKIT = [['Fajr', /imsak|sahur|sabah/], ['Sunrise', /güneş (doğ|vakt)/], ['Dhuhr', /öğle/],
['Asr', /ikindi/], ['Maghrib', /akşam|iftar/], ['Isha', /yats[ıi]/]];

function weatherAnswer(q) {
  const w = window.weatherCache;
  const sky = code => lower(SKY[code] || 'değişken');
  if (/yarın/.test(q)) {
    const d = w?.daily;
    const i = d?.time?.indexOf(dayKey(new Date(trNow().getTime() + 864e5))) ?? -1;
    return i < 0 ? 'Yarınki hava bilgisi henüz gelmedi.'
      : `Yarın Bursa'da hava en yüksek ${Math.round(d.temperature_2m_max[i])}, en düşük ${Math.round(d.temperature_2m_min[i])} derece ve ${sky(d.weather_code[i])}.`;
  }
  const c = w?.current;
  return c ? `Bugün Bursa'da hava ${Math.round(c.temperature_2m)} derece ve ${sky(c.weather_code)}.`
    : 'Hava bilgisi henüz gelmedi.';
}

function prayerAnswer(q) {
  let key = VAKIT.find(([, re]) => re.test(q))?.[0];
  if (!/ezan|namaz|vakit|vakt|iftar|sahur|imsak/.test(q) && !(key && /ne kadar|kaçta|ne zaman/.test(q))) return null;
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
  const what = key === 'Sunrise' ? 'Güneşin doğmasına' : `${name} ${/ezan/.test(q) ? 'ezanına' : 'namazına'}`;
  return `${day}${what} ${formatDiff(left)} kaldı. Saat ${time}.`;
}

function answerFor(text) {
  const q = lower(text);
  if (/hava|derece|sıcaklık|yağmur|kar yağ/.test(q)) return weatherAnswer(q);
  const p = prayerAnswer(q);
  if (p) return p;
  if (/saat.*kaç/.test(q)) return `Saat ${trNow().toISOString().slice(11, 16)}.`;
  return null;
}

/* ---------- Akış ---------- */
function handleQuestion(text) {
  clearTimeout(waitTimer);
  mode = 'wake';
  const reply = answerFor(text) || 'Bunu anlayamadım. Saati, namaz vaktini ya da hava durumunu sorabilirsin.';
  show(`${text}\n\n${reply}`);
  say(reply);
}

function listenForQuestion() {
  mode = 'question';
  status('Sizi dinliyorum');
  clearTimeout(waitTimer);
  waitTimer = setTimeout(() => { mode = 'wake'; idle(); }, 12000);
}

function heard(text) {
  const m = lower(text).match(WAKE);
  const rest = m ? text.slice(m.index + m[0].length).trim() : '';
  if (mode === 'question') {
    const question = m ? rest : text;
    if (question) return handleQuestion(question);
  } else {
    // "Saat kaç" ve ezan soruları "Hey Hunter" demeden de çalışır
    if (!m && !/saat.*kaç|(ezan|namaz|iftar|sahur|imsak).*(kaç|ne zaman|ne kadar)/.test(lower(text))) {
      status(`Duyuldu: "${text}"`);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(idle, 2500);
      return;
    }
    if (!m) return handleQuestion(text);
    if (rest) return handleQuestion(rest);
  }
  show('Efendim');
  say('Efendim', listenForQuestion);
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
