import styled from "styled-components";
import Header from "@/components/Header";
import Lobby from "@/components/Lobby";
import Link from "next/link";
import { getCurrentUser } from "@/lib/session";

const Wrap = styled.p`
  display: flex;  
  justify-content: center;
  align-items: center;
  align-content: center;
  gap: 20px;
  padding: 62px;
`;

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Header user={user} />
      <main style={{ flex: 1 }}>
        {user ? (
          <Lobby />
        ) : (
          <Wrap>Увійдіть або зареєструйтесь, щоб грати.</Wrap>
        )}
      </main>
      <footer style={{ textAlign: "center", padding: "16px 12px", fontSize: 13, opacity: 0.7 }}>
        <Link href="/privacy">Політика конфіденційності</Link> · <Link href="/terms">Умови користування</Link>
      </footer>
    </div>
  );
}
