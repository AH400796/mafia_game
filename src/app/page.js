import styled from "styled-components";
import Header from "@/components/Header";
import Lobby from "@/components/Lobby";
import { getCurrentUser } from "@/lib/session";

const Wrap = styled.p`
  display: flex;
  /* flex-direction: column; */
  justify-content: center;
  align-items: center;
  align-content: center;
  gap: 20px;
  padding: 62px;
`;

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <>
      <Header user={user} />
      <main>
        {user ? (
          <Lobby />
        ) : (
          <Wrap>Увійдіть або зареєструйтесь, щоб грати.</Wrap>
        )}
      </main>
    </>
  );
}
