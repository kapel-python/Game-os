// ═════════════════════════════════════════════════════════════════════════
//  СОДЕРЖИМОЕ ТЕЛЕФОНА (демо-данные для бета-версии ОС).
//  Это НЕ сюжет: нейтральные заглушки, чтобы все приложения были живыми.
//  Когда появится сюжет — заменяем данные здесь и в scenario.js.
// ═════════════════════════════════════════════════════════════════════════

export const OWNER = { name: 'Алекс', fullName: 'Алекс Воронов', phone: '+7 (900) 111-22-33', deviceName: 'iPhone Алекса' };

export const CONTACTS = [
  { id: 'anna', name: 'Анна Лебедева', phone: '+7 (916) 204-18-33', color: '#ff6b81', email: 'anna.l@mail.example', fav: true },
  { id: 'maxim', name: 'Максим Орлов', phone: '+7 (925) 771-04-52', color: '#4dabf7', email: 'max.orlov@mail.example', fav: true },
  { id: 'kira', name: 'Кира', phone: '+7 (903) 556-90-17', color: '#b197fc', email: '', fav: true },
  { id: 'dima', name: 'Дима Сергеев', phone: '+7 (926) 310-66-08', color: '#51cf66', email: 'dima.s@mail.example' },
  { id: 'delivery', name: 'Доставка', phone: '+7 (495) 000-12-12', color: '#ffa94d', email: '' },
  { id: 'bank', name: 'Банк', phone: '900', color: '#339af0', email: '' },
  { id: 'unknown', name: '+7 (999) 000-00-00', phone: '+7 (999) 000-00-00', color: '#868e96', email: '', hidden: true },
];
export const contactById = (id) => CONTACTS.find((c) => c.id === id);

/** Состав домашнего экрана. 'w:…' — виджеты (span 2×2) */
export const HOME_LAYOUT = {
  pages: [
    ['w:calendar', 'w:weather', 'photos', 'maps', 'calendar', 'health', 'wallet', 'voice', 'calculator', 'settings'],
    ['w:health', 'w:notes', 'w:battery', 'weather'],
  ],
  dock: ['phone', 'safari', 'messages', 'notes'],
};

export const WEATHER = { city: 'Москва', temp: 4, cond: 'Облачно с прояснениями', hi: 7, lo: 1, icon: 'CloudSun' };

// ───────────────────────────── Фотографии
export const PHOTOS_STATIC = [
  { id: 'p1', kind: 'sea', seed: 3, daysAgo: 0, hm: [9, 41], place: 'Набережная, Центр', ll: [55.7478, 37.6285], map: [640, 800], cam: 'Основная камера 24 мм', fav: true },
  { id: 'p2', kind: 'city', seed: 11, daysAgo: 1, hm: [19, 12], place: 'Смотровая, Северный', ll: [55.8012, 37.5977], map: [1180, 440], cam: 'Основная камера 24 мм', hidden: [{ x: 586, y: 713, text: 'Cafe «Nord» · 24ч', size: 9, bg: '#1c1838', fg: '#8f86c9' }] },
  { id: 'p3', kind: 'food', seed: 5, daysAgo: 1, hm: [14, 3], place: 'Кафе «Тёплый хлеб»', ll: [55.7561, 37.6173], map: [900, 920], cam: 'Широкоугольная 13 мм' },
  { id: 'p4', kind: 'forest', seed: 8, daysAgo: 3, hm: [11, 27], place: 'Парк, Юго-Запад', ll: [55.7101, 37.5532], map: [700, 1250], cam: 'Телефото 77 мм', fav: true },
  { id: 'p5', kind: 'room', seed: 2, daysAgo: 3, hm: [8, 15], place: 'Дом', ll: [55.7387, 37.6032], map: [820, 1000], cam: 'Основная камера 24 мм', hidden: [{ x: 218, y: 612, text: 'пароль от wi-fi: см. заметки', size: 7, bg: '#fff', fg: '#778' }] },
  { id: 'p6', kind: 'night', seed: 21, daysAgo: 5, hm: [23, 48], place: 'Набережная, Центр', ll: [55.7478, 37.6285], map: [640, 800], cam: 'Основная камера 24 мм · Ночной режим' },
  { id: 'p7', kind: 'sea', seed: 17, daysAgo: 8, hm: [7, 58], place: 'Пирс, Набережная', ll: [55.7471, 37.6301], map: [600, 770], cam: 'Основная камера 24 мм' },
  { id: 'p8', kind: 'city', seed: 33, daysAgo: 12, hm: [18, 22], place: 'Центр', ll: [55.7558, 37.6176], map: [980, 900], cam: 'Широкоугольная 13 мм' },
  { id: 'p9', kind: 'forest', seed: 44, daysAgo: 20, hm: [13, 5], place: 'Парк, Юго-Запад', ll: [55.7101, 37.5532], map: [700, 1250], cam: 'Основная камера 24 мм' },
  // Недавно удалённые
  { id: 'd1', kind: 'night', seed: 77, daysAgo: 2, hm: [2, 37], place: 'Нет данных о месте', ll: null, map: null, cam: 'Основная камера 24 мм · Ночной режим', deleted: true, deletedDaysAgo: 1, hidden: [{ x: 300, y: 470, text: 'демо-деталь: видно при зуме', size: 7, bg: '#06101f', fg: '#6a8bb5' }] },
  { id: 'd2', kind: 'room', seed: 9, daysAgo: 6, hm: [21, 10], place: 'Дом', ll: [55.7387, 37.6032], map: [820, 1000], cam: 'Основная камера 24 мм', deleted: true, deletedDaysAgo: 3 },
];

// ───────────────────────────── Карта: места и история локаций
export const PLACES = [
  { id: 'home', name: 'Дом', addr: 'ул. Липовая, 14', x: 820, y: 1000, icon: 'House', color: '#ff9f0a' },
  { id: 'work', name: 'Студия «Лофт»', addr: 'Пр. Мира, 7', x: 1060, y: 760, icon: 'Briefcase', color: '#0a84ff' },
  { id: 'embank', name: 'Набережная', addr: 'Речная наб.', x: 640, y: 800, icon: 'Navigation', color: '#30d158' },
  { id: 'cafe', name: 'Кафе «Тёплый хлеб»', addr: 'Старая ул., 3', x: 900, y: 920, icon: 'Coffee', color: '#ff375f' },
  { id: 'park', name: 'Юго-Западный парк', addr: 'Парковая аллея', x: 700, y: 1250, icon: 'Trees', color: '#34c759' },
  { id: 'gym', name: 'Фитнес «Атлант»', addr: 'ул. Спортивная, 21', x: 1300, y: 1050, icon: 'Dumbbell', color: '#bf5af2' },
  { id: 'north', name: 'Смотровая площадка', addr: 'Северный р-н', x: 1180, y: 440, icon: 'Mountain', color: '#64d2ff' },
];
/** История локаций по дням: [ [часы_от, часы_до, placeId] ] */
export const LOC_DAYS = [
  [[0, 8.2, 'home'], [8.7, 9.7, 'embank'], [10, 14, 'work'], [14.2, 14.9, 'cafe'], [15.3, 18.5, 'work'], [19, 20, 'gym'], [20.6, 24, 'home']],
  [[0, 9, 'home'], [9.5, 13.5, 'work'], [14, 14.8, 'cafe'], [15.4, 18.2, 'work'], [18.8, 19.8, 'north'], [20.5, 24, 'home']],
  [[0, 10.5, 'home'], [11, 12.5, 'park'], [13, 15, 'cafe'], [15.5, 17, 'embank'], [17.8, 24, 'home']],
];

// ───────────────────────────── Браузер: «интернет» внутри телефона
export const SITES = {
  'start': { title: 'Избранное', kind: 'start' },
  'news.example': {
    title: 'Новости дня — news.example',
    html: `<h1>Новости дня</h1><p class="meta">Сегодня · Город</p>
    <h2>В городе открылась новая набережная</h2><p>После двух лет реконструкции для горожан открыли обновлённую набережную с велодорожками и летними верандами.</p>
    <h2>Метеорологи обещают потепление</h2><p>К выходным температура вырастет до +9. Синоптики напоминают о гололёде на мостах.</p>
    <h2>Тестовый материал</h2><p>Эта страница — заглушка. В сюжетных эпизодах здесь появятся статьи, связанные с расследованием.</p>`,
  },
  'forum.example': {
    title: 'Форум «Разговоры» — forum.example',
    html: `<h1>Форум «Разговоры»</h1><p class="meta">Разделы: Общее · Техника · Город</p>
    <div class="post"><b>user_4412</b><span>вчера, 22:14</span><p>Кто-нибудь знает, как восстановить удалённые фото на телефоне?</p></div>
    <div class="post"><b>admin</b><span>вчера, 22:31</span><p>Загляните в «Недавно удалённые» — там фото хранятся 30 дней.</p></div>
    <div class="post"><b>night_owl</b><span>сегодня, 01:02</span><p>Спасибо, помогло!</p></div>`,
  },
  'weather.example': {
    title: 'Погода — weather.example',
    html: `<h1>Погода</h1><p class="meta">Москва</p><h2>+4°, облачно с прояснениями</h2><p>Ветер 3 м/с · Влажность 71% · Давление 748 мм</p><p>Завтра: +6° · Послезавтра: +7°</p>`,
  },
  'wiki.example': {
    title: 'Энциклопедия — wiki.example',
    html: `<h1>Энциклопедия</h1><p class="meta">Свободная заглушка</p><p>Страница-пример для тестирования браузера: заголовки, абзацы, внутренние ссылки на <a data-go="news.example">новости</a> и <a data-go="forum.example">форум</a>.</p>`,
  },
};
export const FAVORITES = [
  { url: 'https://ya.ru', title: 'Яндекс', color: '#fc3f1d', glyph: 'Я' },
  { url: 'https://ru.m.wikipedia.org', title: 'Википедия', color: '#2b2d33', glyph: 'W' },
  { url: 'https://habr.com/ru/feed/', title: 'Хабр', color: '#4c8da6', glyph: 'H' },
  { url: 'news.example', title: 'Новости', color: '#ff453a', glyph: 'Н' },
  { url: 'forum.example', title: 'Форум', color: '#5e5ce6', glyph: 'Ф' },
  { url: 'wiki.example', title: 'Справка', color: '#30d158', glyph: 'Э' },
];
export const SEARCH_INDEX = [
  { url: 'news.example', title: 'Новости дня', snippet: 'Главные события города сегодня.', kw: ['новости', 'город', 'сегодня'] },
  { url: 'forum.example', title: 'Форум «Разговоры»', snippet: 'Обсуждения: техника, город, общее.', kw: ['форум', 'удалённые', 'удаленные', 'фото', 'восстановить', 'разговоры'] },
  { url: 'weather.example', title: 'Погода в Москве', snippet: '+4°, облачно с прояснениями.', kw: ['погода', 'москва', 'температура'] },
  { url: 'wiki.example', title: 'Энциклопедия', snippet: 'Свободная энциклопедия-заглушка.', kw: ['википедия', 'энциклопедия', 'вики', 'что такое'] },
];

// ───────────────────────────── Здоровье
export const HEALTH_EVENTS = [{ daysAgo: 1, hour: 18.7, bpm: 156, label: 'Тренировка' }];

// ───────────────────────────── Диктофон
export const VOICE_VOICES = {
  f: { pitch: 1.15, rate: 0.98 },
  m: { pitch: 0.85, rate: 0.95 },
};

// ═════════════════════════════════════════════════════════════════════════
//  Стартовое состояние (создаётся один раз при первом запуске)
// ═════════════════════════════════════════════════════════════════════════
export function buildSeed(now) {
  const min = (m) => now - m * 60000;
  const day = (d, h, m = 0) => {
    const t = new Date(now);
    t.setDate(t.getDate() + d);
    t.setHours(h, m, 0, 0);
    return t.getTime();
  };
  let n = 0;
  const M = (from, text, ago, status = 'read', extra = {}) => ({ id: `m${++n}`, from, text, t: min(ago), status, ...extra });

  const chats = {
    anna: { id: 'anna', pinned: true, unread: 0, messages: [
      M('anna', 'Ты завтра в студии с утра?', 1500),
      M('me', 'Да, к десяти буду', 1490),
      M('anna', 'Отлично, тогда возьми макеты, которые мы печатали', 1485),
      M('me', 'Не забуду 👍', 1480),
      M('anna', 'Кстати, скинь фотки с набережной, если получились', 190),
      M('me', 'Сейчас найду', 185),
    ] },
    maxim: { id: 'maxim', pinned: true, unread: 1, messages: [
      M('me', 'Ты идёшь в субботу?', 3000),
      M('maxim', 'Скорее всего. Напишу ближе к дате', 2990),
      M('maxim', 'Кстати, смотрел вчерашний матч?', 75, 'delivered'),
    ] },
    kira: { id: 'kira', unread: 0, messages: [
      M('kira', 'Спасибо за вчера ❤️', 4400),
      M('me', 'Было здорово!', 4390),
    ] },
    dima: { id: 'dima', unread: 0, messages: [
      M('dima', 'Скинул тебе смету на почту', 8000),
      M('me', 'Получил, посмотрю вечером', 7990),
    ] },
    delivery: { id: 'delivery', unread: 1, service: true, messages: [
      M('delivery', 'Ваш заказ №48213 передан курьеру. Ожидайте доставку сегодня с 18:00 до 20:00.', 120, 'delivered'),
    ] },
    bank: { id: 'bank', unread: 0, service: true, messages: [
      M('bank', 'Покупка 389 ₽, «Тёплый хлеб». Баланс 84 250 ₽', 1900),
      M('bank', 'Списание 599 ₽, подписка «Музыка+»', 2900),
    ] },
  };

  const notes = [
    { id: 'n1', title: 'Список покупок', body: 'Список покупок\n\n— молоко\n— хлеб цельнозерновой\n— кофе в зёрнах\n— яблоки\n— батарейки AAA', t: min(200), folder: 'personal', pinned: true },
    { id: 'n2', title: 'Идеи для отпуска', body: 'Идеи для отпуска\n\nКарелия — озёра, сапы, баня\nСтамбул — город, где можно гулять вечность\nКавказ — горы в сентябре', t: min(4000), folder: 'personal' },
    { id: 'n3', title: 'Мысли на вечер', body: 'Мысли на вечер\n\nНадо позвонить Диме про смету. Не забыть про макеты для Анны. Разобраться с подписками — слишком много всего списывается.', t: min(9000), folder: 'personal' },
    { id: 'n4', title: 'Пароли', body: 'Пароли\n\nWi-Fi дома: lipa14-home\nПочта: (см. менеджер паролей)\nКод от домофона: 4471#\n\nДемо-заметка: сюда в сюжете лягут подсказки.', t: min(20000), folder: 'passwords', locked: true },
    { id: 'n5', title: 'Тренировки', body: 'Тренировки\n\nПн — ноги\nСр — спина, плечи\nПт — кардио + пресс', t: min(30000), folder: 'personal' },
  ];

  const events = [
    { id: 'e1', title: 'Планёрка в студии', start: day(0, 10, 0), end: day(0, 11, 0), place: 'Студия «Лофт»', color: '#0a84ff' },
    { id: 'e2', title: 'Обед с Анной', start: day(0, 14, 0), end: day(0, 15, 0), place: 'Кафе «Тёплый хлеб»', color: '#ff375f' },
    { id: 'e3', title: 'Тренировка', start: day(0, 19, 0), end: day(0, 20, 0), place: 'Фитнес «Атлант»', color: '#bf5af2' },
    { id: 'e4', title: 'Созвон с Димой', start: day(1, 12, 30), end: day(1, 13, 0), place: '', color: '#30d158' },
    { id: 'e5', title: 'Футбол с Максимом', start: day(3, 16, 0), end: day(3, 18, 0), place: 'Стадион', color: '#ff9f0a' },
    { id: 'e6', title: 'День рождения Киры', start: day(5, 0, 0), end: day(5, 23, 59), place: '', color: '#ff375f', allDay: true },
    { id: 'e7', title: 'Оплата аренды', start: day(-1, 9, 0), end: day(-1, 9, 30), place: '', color: '#ff453a' },
  ];

  const T = (id, ago, title, amount, cat, extra = {}) => ({ id, t: min(ago), title, amount, cat, ...extra });
  const bank = {
    balance: 84250.4,
    card: { holder: 'ALEX VORONOV', number: '4821', exp: '09/28' },
    txs: [
      T('t1', 1900, 'Тёплый хлеб', -389, 'food'),
      T('t2', 2900, 'Музыка+', -599, 'sub', { sub: true }),
      T('t3', 3300, 'Такси', -742, 'transport'),
      T('t4', 4100, 'Перевод от Максима', 3500, 'income', { to: 'maxim' }),
      T('t5', 5600, 'Супермаркет «Дикси»', -2134.8, 'shop'),
      T('t6', 7200, 'Облако 200 ГБ', -149, 'sub', { sub: true }),
      T('t7', 8700, 'Фитнес «Атлант»', -3200, 'sub', { sub: true }),
      T('t8', 11500, 'Аптека', -864, 'shop'),
      T('t9', 14400, 'Перевод Анне', -5000, 'transfer', { to: 'anna' }),
      T('t10', 17000, 'Зарплата', 120000, 'income'),
      T('t11', 20000, 'Кинотеатр', -960, 'fun'),
      T('t12', 23000, 'Видео+ (подписка)', -399, 'sub', { sub: true }),
      T('t13', 26000, 'Кофейня', -295, 'food'),
      T('t14', 30000, 'Аренда', -42000, 'transfer'),
    ],
    subs: [
      { id: 's1', name: 'Музыка+', price: 599, next: day(9, 0), icon: 'Music', color: '#ff375f' },
      { id: 's2', name: 'Видео+', price: 399, next: day(14, 0), icon: 'Film', color: '#5e5ce6' },
      { id: 's3', name: 'Облако 200 ГБ', price: 149, next: day(20, 0), icon: 'Cloud', color: '#0a84ff' },
      { id: 's4', name: 'Фитнес «Атлант»', price: 3200, next: day(27, 0), icon: 'Activity', color: '#bf5af2' },
    ],
  };

  const voice = [
    { id: 'v1', title: 'Напоминание', t: min(1100), voice: 'f', text: 'Так, не забыть: завтра взять макеты, зарядку и ключи от студии. И написать Диме про смету.' },
    { id: 'v2', title: 'Идея для проекта', t: min(6400), voice: 'm', text: 'Идея. Сделать интерфейс, где всё выглядит как настоящий телефон, но каждая деталь что-то рассказывает о владельце.' },
    { id: 'v3', title: 'Новая запись 3', t: min(15000), voice: 'f', text: 'Проверка записи. Раз, два, три. Кажется, микрофон работает нормально.' },
  ];

  const browser = {
    tabs: [
      { id: 'tab1', stack: ['news.example'], idx: 0 },
      { id: 'tab2', stack: ['start'], idx: 0 },
    ],
    active: 'tab2',
    history: [
      { url: 'forum.example', title: 'Форум «Разговоры»', t: min(350) },
      { url: 'news.example', title: 'Новости дня', t: min(900) },
      { url: 'weather.example', title: 'Погода в Москве', t: min(1700) },
      { url: 'wiki.example', title: 'Энциклопедия', t: min(3300) },
    ],
    searches: [
      { q: 'как восстановить удалённые фото', t: min(380) },
      { q: 'погода на выходные', t: min(1710) },
      { q: 'идеи подарка на день рождения', t: min(4200) },
    ],
    bookmarks: ['news.example', 'forum.example'],
  };

  const recents = [
    { id: 'c1', contact: 'anna', dir: 'in', t: min(600), dur: 312 },
    { id: 'c2', contact: 'maxim', dir: 'out', t: min(2100), dur: 95 },
    { id: 'c3', contact: 'dima', dir: 'missed', t: min(3700), dur: 0 },
    { id: 'c4', contact: 'kira', dir: 'in', t: min(5200), dur: 740 },
  ];

  return { chats, notes, events, bank, voice, browser, recents };
}
