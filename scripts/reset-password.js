// Ручне скидання пароля адміном:
//   node scripts/reset-password.js <логін> <новий_пароль>
// Потрібен .env.local з DATABASE_URL.
const { neon } = require("@neondatabase/serverless");
const bcrypt = require("bcryptjs");

try {
  process.loadEnvFile(".env.local");
} catch {}

async function main() {
  const [login, password] = process.argv.slice(2);
  if (!login || !password) {
    console.error("Використання: node scripts/reset-password.js <логін> <новий_пароль>");
    process.exit(1);
  }
  if (password.length < 6) {
    console.error("Пароль має бути мінімум 6 символів");
    process.exit(1);
  }
  const sql = neon(process.env.DATABASE_URL);
  const hash = await bcrypt.hash(password, 10);
  const rows = await sql`
    UPDATE users SET password_hash = ${hash}, failed_attempts = 0, locked_until = NULL
    WHERE login_lower = ${login.toLowerCase()} RETURNING id, login`;
  if (!rows.length) {
    console.error("Користувача не знайдено");
    process.exit(1);
  }
  console.log(`Пароль для ${rows[0].login} (ID ${rows[0].id}) змінено`);
}

main();
