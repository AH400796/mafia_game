import Header from "@/components/Header";
import Lobby from "@/components/Lobby";
import { getCurrentUser } from "@/lib/session";

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <>
      <Header user={user} />
      <main>
        {user ? (
          <Lobby />
        ) : (
          <p style={{ padding: 32 }}>Увійдіть або зареєструйтесь, щоб грати.</p>
        )}
      </main>
    </>
  );
}
