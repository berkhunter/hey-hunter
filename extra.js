// Selamlama (Bursa saati) ve güneş/ay figürü
const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="#ffc53d"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" stroke="#ffc53d" stroke-width="2" stroke-linecap="round"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 019.500 4a8.500 8.500 0 1010.500 10.500z" fill="#cfd8ff"/></svg>';
function greet() {
  const d = trNow(), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const [text, icon] = m < 360 ? ['İyi geceler', MOON]
    : m < 630 ? ['Günaydın', SUN]
      : m < 960 ? ['Tünaydın', SUN]
        : ['İyi akşamlar', MOON];
  const el = $('greet');
  if (el.dataset.text === text) return;
  el.dataset.text = text;
  el.innerHTML = `<span class="hello">${text}${icon}</span>`;
}
greet();
setInterval(greet, 1000);

// Noktalar ve buton durumları
new MutationObserver(() => {
  const s = $('status').textContent;
  document.querySelector('.assistant').classList.toggle('listening', s === 'Sizi dinliyorum');
  if (s.includes('bekleniyor') && $('answer').textContent === 'Efendim') $('answer').textContent = '';
}).observe($('status'), { childList: true });
new MutationObserver(() => $('start').setAttribute('aria-pressed', $('start').textContent === 'Durdur'))
  .observe($('start'), { childList: true });
new MutationObserver(() => $('type').setAttribute('aria-pressed', !$('form').hidden))
  .observe($('form'), { attributes: true });

// Soru butonları: cevap ekranda ve sesli
function sayAnswer(msg) {
  show(msg);
  say(msg);
}
$('askPrayer').onclick = () => {
  const key = $('vakit').value;
  if (!key) return sayAnswer('Önce bir vakit seçin.');
  const name = key === 'Fajr' ? 'sabah' : lower(NAMES[key]);
  sayAnswer(prayerAnswer(`${name} namazı`));
};
$('askWeather').onclick = () => sayAnswer(weatherAnswer('yarın'));
$('toast').onclick = () => { $('toast').hidden = true; };
