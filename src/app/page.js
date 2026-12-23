import styled from "styled-components";
import Header from "@/components/Header";
import Lobby from "@/components/Lobby";
import { theme } from "@/lib/theme";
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
      <footer style={{ textAlign: "center", padding: "12px 12px", fontSize: 13, opacity: 0.7 }}>
        <Link style={{ color: theme.muted, fontSize: 14 }} href="/privacy">Політика конфіденційності</Link> · <Link style={{ color: theme.muted, fontSize: 14 }} href="/terms">Умови користування</Link>
      </footer>
    </div>
  );
}
