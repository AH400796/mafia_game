import { NextResponse } from "next/server";
import { getCurrentUser } from "./session";

// Обгортка для API: перевіряє вхід, перетворює { error, status } на відповідь.
export function authed(fn) {
  return async (request) => {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Потрібен вхід" }, { status: 401 });
    try {
      const result = await fn(user, request);
      if (result?.error) {
        return NextResponse.json({ error: result.error }, { status: result.status || 400 });
      }
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      console.error("api error", e);
      return NextResponse.json({ error: "Помилка сервера. Спробуйте пізніше" }, { status: 500 });
    }
  };
}
