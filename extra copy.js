// Selamlama: cihaz saatine göre, kendiliğinden değişir
function greet() {
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  $('greet').textContent = m >= 360 && m < 720 ? 'Günaydın'
    : m >= 720 && m < 1080 ? 'Tünaydın'
    : m >= 1080 && m < 1350 ? 'İyi akşamlar' : 'İyi geceler';
}
greet();
setInterval(greet, 1000);

// Eller doluyken: "Saat kaç" uyandırma sözü olmadan da çalışır
const originalHeard = window.heard;
if (originalHeard) window.heard = text => {
  const low = text.toLocaleLowerCase('tr-TR');
  if (mode === 'wake' && !WAKE.test(low) && /saat(\s+şu an)?\s+kaç(?![a-zçğıöşü])/.test(low)) return handleQuestion(text);
  originalHeard(text);
};

// Noktalar ve buton durumları
new MutationObserver(() => {
  const s = $('status').textContent;
  document.querySelector('.assistant').classList.toggle('listening', s === 'Sizi dinliyorum' || s === 'Düşünüyor');
  if (s.includes('bekleniyor') && $('answer').textContent === 'Efendim') $('answer').textContent = '';
}).observe($('status'), { childList: true });
new MutationObserver(() => $('start').setAttribute('aria-pressed', $('start').textContent === 'Durdur'))
  .observe($('start'), { childList: true });
new MutationObserver(() => $('type').setAttribute('aria-pressed', !$('form').hidden))
  .observe($('form'), { attributes: true });

// Yarın hava: ekranda bildirim
let toastTimer;
function showTomorrow() {
  const d = window.weatherCache?.daily;
  const key = dayKey(new Date(trNow().getTime() + 864e5));
  const i = d?.time ? d.time.indexOf(key) : 1;
  $('toast').textContent = i >= 0 && d?.temperature_2m_max?.[i] != null
    ? `Yarın Bursa: ${SKY[d.weather_code[i]] || 'Değişken'}, en düşük ${Math.round(d.temperature_2m_min[i])}°, en yüksek ${Math.round(d.temperature_2m_max[i])}°`
    : 'Yarınki hava bilgisi henüz gelmedi. İnterneti kontrol edin.';
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 8000);
}
$('toast').onclick = () => { $('toast').hidden = true; };

// "Öğle ezanı kaçta" → saati ve kalan süreyi göster
const PRAYER_WORDS = [['Fajr', /imsak|sahur|sabah (ezan|namaz|vakt)/], ['Sunrise', /güneş/], ['Dhuhr', /öğle/],
  ['Asr', /ikindi/], ['Maghrib', /akşam|iftar/], ['Isha', /yatsı/]];
const PRAYER_Q = /((öğle|ikindi|akşam|yatsı|sabah) (ezan|namaz|vakt)|imsak|iftar|sahur|ezan).*(kaçta|ne zaman|ne kadar)/;
function prayerAnswer(text) {
  const q = text.toLocaleLowerCase('tr-TR');
  const s = window.latestSchedule;
  if (!s || !/ezan|namaz|vakit|vakt|imsak|iftar|sahur/.test(q)) return null;
  const key = PRAYER_WORDS.find(([, re]) => re.test(q))?.[0]
    || ORDER.find(k => k !== 'Sunrise' && toMin(s.list[k]) * 60 > s.nowSec) || 'Fajr';
  let time = s.list[key], left = toMin(time) * 60 - s.nowSec, day = '';
  if (left <= 0) {
    time = (s.nextList || s.list)[key];
    left = 86400 - s.nowSec + toMin(time) * 60;
    day = 'Yarın ';
  }
  const label = key === 'Sunrise' ? 'Güneş doğuşu' : `${NAMES[key]} ezanı`;
  return `${day}${label} saat ${time}. Kalan süre: ${formatDiff(left)}.`;
}
const originalLocal = window.localCommand;
if (originalLocal) window.localCommand = raw => {
  const q = raw.toLocaleLowerCase('tr-TR');
  if (/yarın.*hava|hava.*yarın/.test(q)) showTomorrow();
  return prayerAnswer(raw) || originalLocal(raw);
};
const heardBefore = window.heard;
if (heardBefore) window.heard = text => {
  const low = text.toLocaleLowerCase('tr-TR');
  if (mode === 'wake' && !WAKE.test(low) && PRAYER_Q.test(low)) return handleQuestion(text);
  heardBefore(text);
};

// Soru butonları: cevap ekranda ve sesli
function sayAnswer(msg) {
  $('answer').textContent = msg;
  $('answer').scrollTop = 0;
  if (window.speak) return window.speak(msg);
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(msg);
  u.lang = 'tr-TR';
  speechSynthesis.speak(u);
}
$('askPrayer').onclick = () => {
  const key = $('vakit').value, s = window.latestSchedule;
  if (!key) return sayAnswer('Önce bir vakit seçin.');
  if (!s) return sayAnswer('Namaz vakitleri henüz yüklenmedi.');
  const name = key === 'Fajr' ? 'Sabah' : NAMES[key];
  let time = s.list[key], left = toMin(time) * 60 - s.nowSec, day = '';
  if (left <= 0) {
    time = (s.nextList || s.list)[key];
    left = 86400 - s.nowSec + toMin(time) * 60;
    day = 'Yarınki ';
  }
  sayAnswer(`${day}${name} vaktine ${formatDiff(left)} var. Saat ${time}.`);
};
$('askWeather').onclick = () => {
  showTomorrow();
  sayAnswer($('toast').textContent.replace(/°/g, ' derece'));
};
