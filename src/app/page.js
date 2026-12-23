import styled from "styled-components";
import Header from "@/components/Header";
import Lobby from "@/components/Lobby";
import { theme } from "@/lib/theme";
import LegalFooter from "@/components/LegalFooter";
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
      <LegalFooter loggedIn={!!user} />
    </div>
  );
}
