import { S, bus, commit, trace, phoneNow, online } from '../state.js';
import { h, clear, uid, DAYS_SHORT, cap, DAYS, pad } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, searchBar, group, row, emptyState } from '../ui/components.js';
import { WEATHER } from '../data/phone.js';
import { sfx } from '../sfx.js';

function codeInfo(code, isDay = 1) {
  if (code === 0) return { cond: isDay ? 'Ясно' : 'Ясная ночь', icon: isDay ? 'Sun' : 'Moon', theme: isDay ? 'clear' : 'night' };
  if (code === 1 || code === 2) return { cond: 'Переменная облачность', icon: isDay ? 'CloudSun' : 'Cloud', theme: isDay ? 'partly' : 'night' };
  if (code === 3) return { cond: 'Пасмурно', icon: 'Cloud', theme: isDay ? 'cloudy' : 'night' };
  if (code === 45 || code === 48) return { cond: 'Туман', icon: 'CloudFog', theme: 'cloudy' };
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { cond: 'Дождь', icon: 'CloudRain', theme: 'rain' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { cond: 'Снег', icon: 'CloudSnow', theme: 'snow' };
  if ([95, 96, 99].includes(code)) return { cond: 'Гроза', icon: 'CloudLightning', theme: 'rain' };
  return { cond: 'Облачно с прояснениями', icon: 'CloudSun', theme: 'partly' };
}

function buildFallbackData(city) {
  const now = new Date(phoneNow());
  const hrNow = now.getHours();
  const isDay = hrNow >= 7 && hrNow < 19 ? 1 : 0;
  const seedBase = city.id === 'istanbul' ? 14 : city.id === 'spb' ? 2 : city.id === 'karelia' ? -1 : 4;
  const hourly = [];
  for (let i = 0; i < 24; i++) {
    const hTime = (hrNow + i) % 24;
    const t = Math.round(seedBase + Math.sin(((hTime - 6) / 24) * Math.PI * 2) * 3.2);
    const dFlag = hTime >= 7 && hTime < 19 ? 1 : 0;
    const c = i % 7 === 4 ? 3 : i % 5 === 0 ? 1 : 2;
    hourly.push({ label: i === 0 ? 'Сейчас' : `${pad(hTime)}:00`, temp: t, ...codeInfo(c, dFlag) });
  }
  const daily = [];
  for (let d = 0; d < 10; d++) {
    const dt = new Date(phoneNow() + d * 864e5);
    const lo = Math.round(seedBase - 3 + Math.sin(d * 0.9) * 2);
    const hi = Math.round(seedBase + 3 + Math.cos(d * 0.7) * 2.5);
    const codes = [2, 1, 61, 3, 0, 2, 1, 3, 61, 2];
    daily.push({
      label: d === 0 ? 'Сегодня' : cap(DAYS_SHORT[dt.getDay()]),
      lo,
      hi,
      pop: codes[d] === 61 ? 65 : 15,
      ...codeInfo(codes[d], 1),
    });
  }
  const info = codeInfo(2, isDay);
  return {
    city: city.name,
    temp: seedBase,
    feels: seedBase - 2,
    hi: daily[0].hi,
    lo: daily[0].lo,
    humidity: 72,
    wind: 3.4,
    pressure: 749,
    uv: isDay ? 2 : 0,
    sunrise: '08:18',
    sunset: '16:24',
    ...info,
    hourly,
    daily,
  };
}

const weatherCache = new Map();

async function fetchCityWeather(city) {
  if (!online()) return weatherCache.get(city.id) || buildFallbackData(city);
  try {
    const directUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(city.lat)}&longitude=${encodeURIComponent(city.lon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,surface_pressure,is_day&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max&timezone=auto&forecast_days=10`;
    let r = await fetch(directUrl).catch(() => null);
    if (!r?.ok) throw new Error('status');
    const d = await r.json();
    const cur = d.current;
    const isDay = cur.is_day ?? 1;
    const info = codeInfo(cur.weather_code, isDay);
    const nowHourIdx = Math.max(0, (d.hourly?.time || []).findIndex((t) => new Date(t).getTime() >= Date.now() - 3600e3));
    const hourly = [];
    for (let i = 0; i < 24; i++) {
      const idx = nowHourIdx + i;
      if (!d.hourly?.time?.[idx]) break;
      const dt = new Date(d.hourly.time[idx]);
      const hNum = dt.getHours();
      hourly.push({
        label: i === 0 ? 'Сейчас' : `${pad(hNum)}:00`,
        temp: Math.round(d.hourly.temperature_2m[idx]),
        ...codeInfo(d.hourly.weather_code[idx], hNum >= 7 && hNum < 19 ? 1 : 0),
      });
    }
    const daily = (d.daily?.time || []).slice(0, 10).map((t, i) => {
      const dt = new Date(t + 'T12:00:00');
      return {
        label: i === 0 ? 'Сегодня' : cap(DAYS_SHORT[dt.getDay()]),
        lo: Math.round(d.daily.temperature_2m_min[i]),
        hi: Math.round(d.daily.temperature_2m_max[i]),
        pop: d.daily.precipitation_probability_max?.[i] || 0,
        ...codeInfo(d.daily.weather_code[i], 1),
      };
    });
    const out = {
      city: city.name,
      temp: Math.round(cur.temperature_2m),
      feels: Math.round(cur.apparent_temperature),
      hi: daily[0]?.hi ?? Math.round(cur.temperature_2m + 2),
      lo: daily[0]?.lo ?? Math.round(cur.temperature_2m - 2),
      humidity: Math.round(cur.relative_humidity_2m || 68),
      wind: +(cur.wind_speed_10m ? (cur.wind_speed_10m / 3.6).toFixed(1) : 3.2),
      pressure: Math.round((cur.surface_pressure || 1000) * 0.75006),
      uv: Math.round(d.daily?.uv_index_max?.[0] || 1),
      sunrise: d.daily?.sunrise?.[0]?.split('T')[1]?.slice(0, 5) || '08:12',
      sunset: d.daily?.sunset?.[0]?.split('T')[1]?.slice(0, 5) || '16:35',
      ...info,
      hourly: hourly.length ? hourly : buildFallbackData(city).hourly,
      daily: daily.length ? daily : buildFallbackData(city).daily,
      live: true,
    };
    weatherCache.set(city.id, out);
    return out;
  } catch {
    return weatherCache.get(city.id) || buildFallbackData(city);
  }
}

export default {
  id: 'weather',
  name: 'Погода',
  glyph: 'CloudSun',
  bg: 'linear-gradient(180deg,#56abff,#1d6ee3)',
  statusBar: 'light',
  drain: 1,
  shortcuts: [{ title: 'Список городов', icon: 'LayoutGrid', intent: { list: true } }],

  mount(root, ctx) {
    root.classList.add('weather-app');
    let activeIdx = 0;
    const cities = () => S.weatherCities || [{ id: 'moscow', name: 'Москва', lat: 55.7558, lon: 37.6173, primary: true }];

    const sky = h('div.wx-sky', {}, h('div.wx-orb'), h('div.wx-cloud.c1'), h('div.wx-cloud.c2'));
    const scroll = h('div.wx-scroll');
    const dotsWrap = h('div.wx-dots');
    const bottomBar = h('div.wx-bar', {},
      h('button.wx-bar-btn.press', { type: 'button', 'aria-label': 'Карта', html: icon('Map', 20, 2), onClick: () => ctx.os.open('maps') }),
      dotsWrap,
      h('button.wx-bar-btn.press', { type: 'button', 'aria-label': 'Города', html: icon('LayoutGrid', 20, 2), onClick: () => openCitiesSheet() }),
    );
    root.append(sky, scroll, bottomBar);

    async function loadCurrent() {
      const list = cities();
      activeIdx = Math.min(activeIdx, list.length - 1);
      const city = list[activeIdx];
      const fallback = weatherCache.get(city.id) || buildFallbackData(city);
      paint(fallback, list);
      const fresh = await fetchCityWeather(city);
      if (cities()[activeIdx]?.id === city.id) paint(fresh, cities());
      if (activeIdx === 0) {
        WEATHER.city = fresh.city;
        WEATHER.temp = fresh.temp;
        WEATHER.cond = fresh.cond;
        WEATHER.hi = fresh.hi;
        WEATHER.lo = fresh.lo;
        WEATHER.icon = fresh.icon;
        bus.emit('weather');
      }
    }

    function paint(w, list) {
      root.dataset.wx = w.theme || 'partly';
      clear(dotsWrap);
      list.forEach((c, i) => {
        dotsWrap.append(h('button.wx-dot' + (i === activeIdx ? '.on' : ''), {
          type: 'button',
          html: i === 0 ? icon('Navigation', 10, 2.8, 'fill') : '',
          onClick: () => { activeIdx = i; sfx('tick'); loadCurrent(); },
        }));
      });

      const allLo = Math.min(...w.daily.map((d) => d.lo));
      const allHi = Math.max(...w.daily.map((d) => d.hi));
      const span = Math.max(1, allHi - allLo);

      clear(scroll);
      scroll.append(
        h('div.wx-hero', {},
          activeIdx === 0 ? h('div.wx-loc-tag', { html: `${icon('Navigation', 11, 2.6, 'fill')} <span>ТЕКУЩЕЕ МЕСТО</span>` }) : null,
          h('h1.wx-city', {}, w.city),
          h('div.wx-temp', {}, `${w.temp}°`),
          h('div.wx-cond', {}, w.cond),
          h('div.wx-hl', {}, `Макс.: ${w.hi}°, мин.: ${w.lo}°`),
          !online() ? h('div.wx-offline', { html: `${icon('WifiOff', 12, 2.4)} Кэшированный прогноз` }) : null,
        ),

        // Почасовой прогноз
        h('section.wx-card', {},
          h('div.wx-card-hd', { html: `${icon('Clock', 14, 2.3)} <span>Почасовой прогноз</span>` }),
          h('div.wx-hourly', {},
            ...w.hourly.map((hr) => h('div.wx-hr', {},
              h('span', {}, hr.label),
              h('i', { html: icon(hr.icon, 22, 2) }),
              h('b', {}, `${hr.temp}°`),
            )),
          ),
        ),

        // Прогноз на 10 дней
        h('section.wx-card', {},
          h('div.wx-card-hd', { html: `${icon('Calendar', 14, 2.3)} <span>Прогноз на 10 дней</span>` }),
          h('div.wx-daily', {},
            ...w.daily.map((d) => {
              const left = ((d.lo - allLo) / span) * 100;
              const width = Math.max(12, ((d.hi - d.lo) / span) * 100);
              return h('div.wx-day-row', {},
                h('b.wx-day-name', {}, d.label),
                h('div.wx-day-ic', {},
                  h('span', { html: icon(d.icon, 20, 2) }),
                  d.pop >= 30 ? h('small', {}, `${d.pop}%`) : null,
                ),
                h('span.wx-t-lo', {}, `${d.lo}°`),
                h('div.wx-t-track', {}, h('i', { style: { left: `${left}%`, width: `${width}%` } })),
                h('span.wx-t-hi', {}, `${d.hi}°`),
              );
            }),
          ),
        ),

        // Плитки показателей
        h('div.wx-metrics', {},
          metricTile('Thermometer', 'Ощущается как', `${w.feels}°`, w.feels < w.temp ? 'Из-за ветра прохладнее' : 'Комфортная температура'),
          metricTile('Wind', 'Ветер', `${w.wind} м/с`, 'Умеренный ветер'),
          metricTile('Droplets', 'Влажность', `${w.humidity}%`, `Точка росы ${w.temp - 4}°`),
          metricTile('Gauge', 'Давление', `${w.pressure} мм`, 'Нормальное атм. давление'),
          metricTile('Sun', 'УФ-индекс', `${w.uv}`, w.uv <= 2 ? 'Низкий уровень' : 'Средний уровень'),
          metricTile('Sunset', 'Закат', w.sunset, `Восход: ${w.sunrise}`),
        ),
      );
    }

    function metricTile(ic, title, val, sub) {
      return h('div.wx-metric', {},
        h('div.wx-card-hd', { html: `${icon(ic, 14, 2.3)} <span>${title}</span>` }),
        h('div.wx-m-val', {}, val),
        h('div.wx-m-sub', {}, sub),
      );
    }

    function openCitiesSheet() {
      openSheet({
        host: root,
        title: 'Погода · Города',
        full: true,
        build(body, ctl) {
          let q = '';
          const resultsBox = h('div');
          const listBox = h('div.wx-cities-list');
          const sb = searchBar({
            placeholder: 'Найти город или аэропорт',
            onInput: async (val) => {
              q = val.trim();
              if (q.length < 2) { clear(resultsBox); return; }
              if (!online()) {
                clear(resultsBox);
                resultsBox.append(emptyState('WifiOff', 'Нет сети', 'Поиск новых городов требует интернета.'));
                return;
              }
              const query = q;
              try {
                const directGeo = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=ru&format=json`;
                const r = await fetch(directGeo, { signal: AbortSignal.timeout(5000) });
                if (query !== q) return;
                if (!r.ok) throw new Error('status');
                const d = await r.json();
                if (query !== q) return;
                clear(resultsBox);
                const items = d.results || [];
                if (!items.length) {
                  resultsBox.append(emptyState('Search', 'Город не найден'));
                  return;
                }
                resultsBox.append(group(items.map((it) => row({
                  ic: 'MapPin',
                  bg: '#0a84ff',
                  title: it.name,
                  sub: [it.admin1, it.country].filter(Boolean).join(', '),
                  onClick: () => {
                    const existing = cities().findIndex((c) => Math.abs(c.lat - it.latitude) < 0.1 && Math.abs(c.lon - it.longitude) < 0.1);
                    if (existing >= 0) activeIdx = existing;
                    else {
                      S.weatherCities.push({ id: uid(), name: it.name, lat: it.latitude, lon: it.longitude });
                      activeIdx = S.weatherCities.length - 1;
                      commit();
                    }
                    trace('addWeatherCity', { city: it.name });
                    ctl.close();
                    loadCurrent();
                  },
                })), { header: 'Результаты поиска' }));
              } catch {
                if (query !== q) return;
                clear(resultsBox);
                resultsBox.append(emptyState('WifiOff', 'Поиск недоступен', 'Попробуйте ещё раз позже.'));
              }
            },
          });

          const renderSaved = () => {
            clear(listBox);
            listBox.append(...cities().map((c, idx) => {
              const cached = weatherCache.get(c.id) || buildFallbackData(c);
              return h('div.wx-city-card.press', {
                onClick: () => { activeIdx = idx; ctl.close(); loadCurrent(); },
              },
                h('div', {},
                  h('b', {}, c.name),
                  h('span', {}, idx === 0 ? 'Текущее место · ' + cached.cond : cached.cond),
                ),
                h('div.wx-cc-right', {},
                  h('em', {}, `${cached.temp}°`),
                  idx > 0 ? h('button.wx-cc-del', {
                    type: 'button',
                    html: icon('Trash2', 16, 2.2),
                    onClick: (e) => {
                      e.stopPropagation();
                      S.weatherCities.splice(idx, 1);
                      if (activeIdx >= S.weatherCities.length) activeIdx = 0;
                      commit();
                      renderSaved();
                      loadCurrent();
                    },
                  }) : null,
                ),
              );
            }));
          };

          renderSaved();
          body.append(h('div.pad-x', {}, sb), resultsBox, listBox);
        },
      });
    }

    let lastLoadedAt = Date.now();
    loadCurrent();

    return {
      onShow({ intent }) {
        trace('openWeather');
        if (Date.now() - lastLoadedAt > 120000) {
          lastLoadedAt = Date.now();
          loadCurrent();
        }
        if (intent?.list) setTimeout(() => openCitiesSheet(), 240);
      },
    };
  },
};
