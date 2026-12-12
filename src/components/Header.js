"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styled from "styled-components";
import { theme } from "@/lib/theme";
import useSWR from "swr";
import { fetcher } from "@/lib/api";
import AuthModal from "./AuthModal";
import SettingsModal from "./SettingsModal";
import { Overlay, Dialog, DialogTitle, Row, Button } from "./ui";

const Bar = styled.header`
  display: flex;
  align-items: flex-end; /* малюнок "стоїть" на нижньому краї шапки */
  justify-content: space-between;
  height: 125px;
  padding: 0 32px;
  background: linear-gradient(180deg, #1a1d29 0%, #12141c 100%);
  border-bottom: 2px solid ${theme.accent};
  overflow: hidden;
`;

const Art = styled.img`
  display: block;
  height: 117px;
  width: auto;
`;

const Right = styled.div`
  align-self: center;
  display: flex;
  align-items: center;
  gap: 12px;
  color: ${theme.text};
`;

const UserInfo = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.35;
  font-size: 15px;
`;

const BtnColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Btn = styled.button`
  background: ${(p) => (p.$primary ? theme.accent : "transparent")};
  color: ${(p) => (p.$primary ? "#12141c" : theme.accent)};
  border: 1px solid ${theme.accent};
  border-radius: 6px;
  padding: 6px 16px;
  font-weight: ${(p) => (p.$primary ? 600 : 400)};
`;

// user: { id, login, name } або null для гостя.
export default function Header({ user = null }) {
  const router = useRouter();
  const [modal, setModal] = useState(null); // null | "login" | "register"
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { data } = useSWR(user ? "/api/lobby/state" : null, fetcher);
  const inGame = data?.game?.status === "active";
  const art = "/header/header-art";

  async function logout() {
    setConfirmLogout(false);
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <>
      <Bar>
        <Art src={`${art}.png`} srcSet={`${art}.png 1x, ${art}@2x.png 2x`} alt="Мафія" />
        <Right>
          {user ? (
            <>
              <UserInfo>
                <span>{user.name}</span>
                <strong>{user.login}</strong>
                <span>ID {String(user.id).padStart(6, "0")}</span>
              </UserInfo>
              <BtnColumn>
                <Btn onClick={() => setSettingsOpen(true)}>Налаштування</Btn>
                <Btn onClick={() => (inGame ? setConfirmLogout(true) : logout())}>Вихід</Btn>
              </BtnColumn>
            </>
          ) : (
            <>
              <Btn onClick={() => setModal("login")}>Вхід</Btn>
              <Btn $primary onClick={() => setModal("register")}>
                Реєстрація
              </Btn>
            </>
          )}
        </Right>
      </Bar>
      {settingsOpen && user && (
        <SettingsModal
          user={user}
          onClose={() => setSettingsOpen(false)}
          onNameChanged={() => router.refresh()}
        />
      )}
      {confirmLogout && (
        <Overlay>
          <Dialog>
            <DialogTitle>Вийти з сайту?</DialogTitle>
            <div>Вихід із сайту автоматично покине гру, і повернутися не вийде. Продовжити?</div>
            <Row>
              <Button onClick={() => setConfirmLogout(false)}>Залишитись</Button>
              <Button $primary onClick={logout}>
                Вийти
              </Button>
            </Row>
          </Dialog>
        </Overlay>
      )}
      {modal && (
        <AuthModal
          key={modal}
          initialMode={modal}
          onClose={() => setModal(null)}
          onSuccess={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
