// Спільні налаштування гри (використовуються і сервером, і клієнтом).

export const TIMER_DEFS = [
  { key: "warning", label: "Попередження перед фазою", def: 5, min: 3, max: 15 },
  { key: "firstNight", label: "Перша ніч (ознайомча)", def: 30, min: 15, max: 120 },
  { key: "night", label: "Ніч (рольові дії)", def: 60, min: 30, max: 120 },
  { key: "news", label: "Вікно новин", def: 10, min: 5, max: 30 },
  { key: "lastWord", label: "Прощальне слово", def: 30, min: 10, max: 120 },
  { key: "takeFloor", label: "Час на кнопку «взяти слово»", def: 10, min: 5, max: 30 },
  { key: "speech", label: "Промова", def: 60, min: 15, max: 180 },
  { key: "discussion", label: "Загальне обговорення", def: 180, min: 30, max: 600 },
  { key: "firstDayDiscussion", label: "Обговорення першого дня", def: 108, min: 20, max: 360 },
  { key: "voting", label: "Голосування", def: 30, min: 15, max: 120 },
];

export const DEFAULT_TIMERS = Object.fromEntries(TIMER_DEFS.map((d) => [d.key, d.def]));

// Повертає { timers } або { error }.
export function validateTimers(input) {
  const timers = {};
  for (const d of TIMER_DEFS) {
    const n = Number(input?.[d.key]);
    if (!Number.isInteger(n) || n < d.min || n > d.max) {
      return { error: `«${d.label}»: ціле число від ${d.min} до ${d.max} с` };
    }
    timers[d.key] = n;
  }
  return { timers };
}

// Ролі, які налаштовує творець (Бос і Шериф завжди по одному, Мирні — решта).
export const OPTIONAL_ROLES = [
  { key: "mafia", label: "Мафіозі", max: 15 },
  { key: "doctor", label: "Лікар", max: 1 },
  { key: "maniac", label: "Маніяк", max: 1 },
  { key: "lawyer", label: "Адвокат", max: 1 },
  { key: "mayor", label: "Мер", max: 1 },
];

export const ROLE_NAMES = {
  boss: "Бос мафії",
  mafia: "Мафіозі",
  sheriff: "Шериф",
  doctor: "Лікар",
  maniac: "Маніяк",
  lawyer: "Адвокат",
  mayor: "Мер",
  civilian: "Мирний",
};

// Присутність: скільки без сигналу вважаємо "не в мережі" і коли автоматично "виходимо"
export const FINISH_EXIT_MS = 60 * 1000; // автовихід з екрана результатів у лобі
export const OFFLINE_AFTER_MS = 2 * 60 * 1000; // сірий статус, не можна запросити
export const AUTO_LOGOUT_MS = 10 * 60 * 1000; // прибираємо з очікування / лобі / запрошень

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;

export function emptyRoles() {
  return Object.fromEntries(OPTIONAL_ROLES.map((r) => [r.key, 0]));
}

// Скільки ролей зайнято (Бос + Шериф + налаштовані).
export function rolesTotal(roles) {
  return 2 + OPTIONAL_ROLES.reduce((s, r) => s + (Number(roles?.[r.key]) || 0), 0);
}

// "Збалансований розподіл" для n гравців (див. правила, п. 3).
export function balancedRoles(n) {
  const mafiaTotal = Math.floor((n - 1) / 3); // Бос + мафіозі
  return {
    mafia: Math.max(0, mafiaTotal - 1),
    doctor: n >= 6 ? 1 : 0,
    mayor: n >= 7 ? 1 : 0,
    maniac: n >= 8 ? 1 : 0,
    lawyer: n >= 9 ? 1 : 0,
  };
}

// Повертає { roles, civilians } або { error }.
export function validateRoles(input, n) {
  if (n < MIN_PLAYERS) return { error: `Потрібно щонайменше ${MIN_PLAYERS} учасників` };
  if (n > MAX_PLAYERS) return { error: `Не більше ${MAX_PLAYERS} учасників` };
  const roles = {};
  for (const r of OPTIONAL_ROLES) {
    const v = Number(input?.[r.key] ?? 0);
    if (!Number.isInteger(v) || v < 0 || v > r.max) {
      return { error: `«${r.label}»: від 0 до ${r.max}` };
    }
    roles[r.key] = v;
  }
  const civilians = n - rolesTotal(roles);
  if (civilians < 0) return { error: "Ролей більше, ніж учасників" };
  return { roles, civilians };
}

// Номер гравця для показу: 01, 02, ... 10 (а сьомий — 007, на честь Бонда).
export function fmtSeat(n) {
  return n === 7 ? "007" : String(n).padStart(2, "0");
}

// Фази гри: назва, до якої частини доби належить (місяць чи сонце), підпис.
export const PHASE_INFO = {
  prep_night: { title: "Приготуйтесь до ночі", period: "night", sub: "Місто засинає" },
  night: { title: "Ніч", period: "night", sub: "Місто спить. Рольові дії.", until: "До ранку" },
  prep_morning: { title: "Приготуйтесь до ранку", period: "night", sub: "Місто прокидається" },
  news: { title: "Ранкові новини", period: "day", sub: "Що сталося вночі", until: "До обговорень" },
  finished: { title: "Гру завершено", period: "day", sub: "" },
  prep_talk: { title: "Приготуйтесь до обговорень", period: "day", sub: "Скоро почнуться промови" },
  takefloor: { title: "Промови", period: "day", sub: "Слово пропонується гравцю", until: "Час узяти слово" },
  speech: { title: "Промови", period: "day", sub: "Говорить гравець", until: "Кінець промови" },
  lastword_pick: { title: "Останнє слово", period: "day", sub: "Слово надається гравцю", until: "Час вирішити" },
  verdict: { title: "Вирок", period: "day", sub: "Підрахунок голосів" },
  verdict_result: { title: "Вирок", period: "day", sub: "Вирок оголошено" },
  lastword: { title: "Прощальне слово", period: "day", sub: "Говорить гравець", until: "Кінець слова" },
  discussion: { title: "Загальне обговорення", period: "day", sub: "Версії, питання, дискусія", until: "До голосування" },
  prep_vote: { title: "Приготуйтесь до голосування", period: "day", sub: "Скоро голосування" },
  voting: { title: "Голосування", period: "day", sub: "Відкрите голосування", until: "До кінця голосування" },
};

// Нічні дії: назва кнопки, чи можна обрати себе, чи не можна обирати того ж двічі поспіль, позначка на іконці.
export const ACTION_KINDS = {
  mark: { label: "Потенційна жертва", self: false, noRepeat: false, mark: "⌖", color: "#c0544f" },
  shot: { label: "Обрати жертву", self: false, noRepeat: false, mark: "🎯", color: "#8a3030" },
  boss_check: { label: "Перевірка на шерифа", self: false, noRepeat: false, mark: "🔍", color: "#3a4a7a" },
  knife: { label: "Нічна жертва", self: true, noRepeat: false, mark: "🔪", color: "#6a3a5a" },
  heal: { label: "Пацієнт", self: true, noRepeat: true, mark: "✚", color: "#2a6a4a" },
  check: { label: "Перевірка", self: false, noRepeat: false, mark: "🔍", color: "#3a4a7a" },
  protect: { label: "Підзахисний", self: true, noRepeat: true, mark: "🛡", color: "#4a5a2a" },
};

export const ROLE_ACTIONS = {
  boss: ["shot", "boss_check"],
  mafia: ["mark"],
  maniac: ["knife"],
  doctor: ["heal"],
  sheriff: ["check"],
  lawyer: ["protect"],
};

export const isMafiaRole = (r) => r === "boss" || r === "mafia";

export const WINNER_TEXT = {
  mafia: "Перемогла мафія.",
  civilians: "Перемогли мирні жителі.",
  maniac: "Суперперемога маніяка!",
  draw: "Нічия: нікого не лишилося.",
};
