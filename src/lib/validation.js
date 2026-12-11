// Правила полів (спільні для сервера й клієнта).
export const LOGIN_RE = /^[A-Za-z0-9_-]{3,20}$/;

export function validateLogin(login) {
  if (!LOGIN_RE.test(login || "")) {
    return "Логін: 3–20 символів, латиниця, цифри, _ та -";
  }
  return null;
}

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 6) return "Пароль: мінімум 6 символів";
  if (new TextEncoder().encode(password).length > 72) return "Пароль задовгий";
  return null;
}

export function validateName(name) {
  const n = (name || "").trim();
  if (n.length < 1) return "Вкажіть ім'я";
  if (n.length > 32) return "Ім'я: максимум 32 символи";
  return null;
}
