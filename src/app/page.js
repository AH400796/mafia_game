import Header from "@/components/Header";
import { getCurrentUser } from "@/lib/session";

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <>
      <Header user={user} />
      <main style={{ padding: 32 }}>
        {user ? (
          <p>Вітаю, {user.name}! Лобі буде наступним кроком.</p>
        ) : (
          <p>Увійдіть або зареєструйтесь, щоб грати.</p>
        )}
      </main>
    </>
  );
}
