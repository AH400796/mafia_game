"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styled from "styled-components";
import { theme } from "@/lib/theme";
import useSWR from "swr";
import { fetcher } from "@/lib/api";
import AuthModal from "./AuthModal";
import SettingsModal from "./SettingsModal";
import { Overlay, Dialog, DialogTitle, Row, Button, ErrorText } from "./ui";
import { post } from "@/lib/api";

const INK = "#12141c"; // темний колір на жовтій шапці

const Bar = styled.header`
  display: flex;
  align-items: flex-end; /* малюнок "стоїть" на нижньому краї шапки */
  justify-content: space-between;
  height: 125px;
  padding: 0 32px;
  background: ${theme.accent};
  border-bottom: 2px solid ${INK};
  overflow: hidden;
`;

const Brand = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 74px;
  height: 100%;
`;

const Art = styled.img`
  display: block;
  height: 117px;
  width: auto;
`;

const Title = styled.img`
  align-self: center;
  display: block;
  height: 140px;
  width: auto;
`;

const Right = styled.div`
  align-self: center;
  display: flex;
  align-items: center;
  gap: 12px;
  color: ${INK};
`;

const UserInfo = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.35;
  font-size: 16px;
`;

const IdInfo = styled.span`
  display: flex;
  /* flex-direction: column; */
  align-items: flex-end;
  line-height: 1.35;
  font-size: 14px;
  gap: 8px;
`;

const BtnColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

// Чорне на жовтому; при наведенні кольори міняються місцями.
const Btn = styled.button`
  background: ${(p) => (p.$primary ? INK : "transparent")};
  color: ${(p) => (p.$primary ? theme.accent : INK)};
  border: 1px solid ${INK};
  border-radius: 6px;
  padding: 6px 16px;
  font-weight: ${(p) => (p.$primary ? 600 : 400)};
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  &:hover {
    background: ${(p) => (p.$primary ? theme.accent : INK)};
    color: ${(p) => (p.$primary ? INK : theme.accent)};
  }
`;

const AUTH_MSG = {
  failed: "Не вдалося увійти через Google. Спробуйте ще раз.",
  state: "Сесія входу застаріла. Спробуйте ще раз.",
  denied: "Вхід через Google скасовано.",
  not_configured: "Вхід через Google на цьому сайті ще не налаштований.",
  no_account: "Акаунт із цим Google не знайдено. Натисніть «Реєстрація» → «Зареєструватися через Google».",
  taken: "Цей Google-акаунт уже привʼязаний до іншого акаунта.",
  linked: "Google привʼязано. Тепер можна входити й через нього.",
  merged: "Акаунти обʼєднано. Тепер вхід через Google веде в цей акаунт.",
};

// user: { id, login, name } або null для гостя.
export default function Header({ user = null }) {
  const router = useRouter();
  const [modal, setModal] = useState(null); // null | "login" | "register"
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { data } = useSWR(user ? "/api/lobby/state" : null, fetcher);
  const inGame = data?.game?.status === "active";
  const art = "/header/header-art";
  const [authMsg, setAuthMsg] = useState(null);
  const [mergeErr, setMergeErr] = useState("");
  const [mergeBusy, setMergeBusy] = useState(false);

  async function doMerge() {
    setMergeBusy(true);
    setMergeErr("");
    try {
      await post("/api/auth/google/merge", {});
      setAuthMsg("merged");
      router.refresh();
    } catch (e) {
      setMergeErr(e.message);
    }
    setMergeBusy(false);
  }

  // повідомлення після повернення з Google (?authMsg=код)
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("authMsg");
    if (!code) return;
    setAuthMsg(code);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function logout() {
    setConfirmLogout(false);
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <>
      <Bar>
        <Brand>
          <Art src={`${art}.png`} srcSet={`${art}.png 1x, ${art}@2x.png 2x`} alt="Мафія" />
          <Title
            src="/header/mafia-title.png"
            srcSet="/header/mafia-title.png 1x, /header/mafia-title@2x.png 2x"
            alt=""
          />
        </Brand>
        <Right>
          {user ? (
            <>
              <UserInfo>
                <span>{user.name}</span>
                <strong>{user.login}</strong>
                <IdInfo>ID: <strong>{String(user.id).padStart(6, "0")}</strong></IdInfo>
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
      {authMsg === "merge" && (
        <Overlay>
          <Dialog>
            <DialogTitle>Обʼєднати акаунти?</DialogTitle>
            <div>
              Цей Google уже є окремим акаунтом на сайті. Можна обʼєднати його з поточним: історія ігор перейде сюди, той акаунт
              буде видалено, а вхід через Google вестиме в цей акаунт. Скасувати це не вдасться.
            </div>
            {mergeErr && <ErrorText>{mergeErr}</ErrorText>}
            <Row>
              <Button onClick={() => setAuthMsg(null)} disabled={mergeBusy}>
                Не обʼєднувати
              </Button>
              <Button $primary onClick={doMerge} disabled={mergeBusy}>
                Обʼєднати
              </Button>
            </Row>
          </Dialog>
        </Overlay>
      )}
      {authMsg && authMsg !== "merge" && (
        <Overlay onMouseDown={(e) => e.target === e.currentTarget && setAuthMsg(null)}>
          <Dialog>
            <DialogTitle>Google</DialogTitle>
            <div>{AUTH_MSG[authMsg] || AUTH_MSG.failed}</div>
            <Row>
              <Button $primary onClick={() => setAuthMsg(null)}>
                Добре
              </Button>
            </Row>
          </Dialog>
        </Overlay>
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
