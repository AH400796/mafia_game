// Повне обнулення історії ігор (акаунти та налаштування лишаються):
//   npm run games:reset            — покаже, що буде видалено, і попросить підтвердження
//   npm run games:reset -- --yes   — без запитання
// Потрібен .env.local з DATABASE_URL. Видаляє ВСІ ігри, їхні події, голоси та нічні дії — незворотно.
const { neon } = require("@neondatabase/serverless");
const readline = require("readline");

try {
  process.loadEnvFile(".env.local");
} catch {}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("Нема DATABASE_URL (.env.local)");
    process.exit(1);
  }
  const sql = neon(process.env.DATABASE_URL);
  const [c] = await sql`SELECT
    (SELECT count(*) FROM games) AS games,
    (SELECT count(*) FROM games WHERE status IN ('lobby','active')) AS running,
    (SELECT count(*) FROM game_players) AS players,
    (SELECT count(*) FROM game_events) AS events`;
  console.log(`Буде видалено: ігор ${c.games} (з них ще не завершених: ${c.running}), записів гравців ${c.players}, подій ${c.events}, плюс усі голоси й нічні дії.`);
  console.log("Акаунти лишаються. Гравці, що зараз у лобі чи грі, теж вийдуть.");

  if (!process.argv.includes("--yes")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = await new Promise((r) => rl.question("Введіть ТАК, щоб підтвердити: ", r));
    rl.close();
    if (ans.trim() !== "ТАК") {
      console.log("Скасовано.");
      return;
    }
  }

  await sql.transaction([
    sql`DELETE FROM vote_log`,
    sql`DELETE FROM votes`,
    sql`DELETE FROM nominations`,
    sql`DELETE FROM night_actions`,
    sql`DELETE FROM game_events`,
    sql`DELETE FROM game_players`,
    sql`DELETE FROM games`,
    sql`UPDATE users SET waiting_since = NULL`,
  ]);
  console.log("Готово: історію ігор обнулено.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
