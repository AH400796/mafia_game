"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import styled from "styled-components";
import { fetcher, post } from "@/lib/api";
import { theme } from "@/lib/theme";
import { ErrorText } from "./ui";
import { play as playSound, primeMusic } from "@/lib/sound";
import InvitePopup from "./InvitePopup";
import WaitingRoom from "./WaitingRoom";
import CreateGame from "./CreateGame";
import GameScreen from "./GameScreen";
import HistoryModal from "./HistoryModal";
import RulesModal from "./RulesModal";

const Layout = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 24px;
  padding: 40px 16px;
`;

const Buttons = styled.div`
  flex: 0 1 420px;
  width: min(420px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
`;

const OnlineCol = styled.section`
  flex: 0 1 380px;
  width: min(380px, 100%);
  background: ${theme.panelDark};
  border: 1px solid #2d3348;
  border-radius: 14px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  h2 {
    margin: 0;
    font-family: var(--font-playfair), serif;
    font-size: 22px;
  }
`;

const OnlineList = styled.div`
  min-height: 260px;
  max-height: 520px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const OnlineRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: ${theme.panel};
  color: ${(p) => (p.$status === "offline" ? theme.muted : p.$status === "waiting" ? "#e0b84a" : theme.text)};
  opacity: ${(p) => (p.$status === "offline" ? 0.6 : 1)};
  .name {
    color: ${theme.muted};
    font-size: 13px;
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mark {
    width: 18px;
    text-align: center;
    flex: none;
    display: inline-flex;
    justify-content: center;
  }
`;

const ONLINE_LABEL = { free: "вільний", waiting: "очікує запрошення", busy: "у грі", offline: "не в мережі" };

function Crosshair() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v6M12 16v6M2 12h6M16 12h6" />
    </svg>
  );
}

const BigButton = styled.button`
  width: min(420px, 100%);
  height: 88px;
  font-size: 22px;
  font-family: var(--font-playfair), serif;
  color: ${(p) => (p.$primary ? theme.accent : theme.accent)};
  background: ${(p) => (p.$primary ? theme.panel : theme.panel)};
  border: 1px solid ${theme.accent};
  border-radius: 12px;
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
  &:hover {
    color: ${(p) => (p.$primary ? theme.panel : theme.panel)};
    background-color: ${(p) => (p.$primary ? theme.accent : theme.accent)};    
  }
`;

const Waiting = styled.div`
  width: min(420px, 100%);
  background: ${theme.panel};
  border: 1px solid ${theme.orange};
  border-radius: 12px;
  padding: 18px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  color: ${theme.orange};
  font-size: 20px;
`;

const Cancel = styled.button`
  background: none;
  border: 0;
  color: ${theme.accent};
  text-decoration: underline;
  font-size: 15px;
`;

export default function Lobby() {
  const { data, mutate } = useSWR("/api/lobby/state", fetcher, { refreshInterval: 2500, refreshWhenHidden: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  async function act(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    mutate();
  }

  const invId = data?.invitation?.gameId ?? null;
  const prevInv = useRef(null);
  useEffect(() => {
    if (invId && invId !== prevInv.current) playSound("invite");
    prevInv.current = invId;
  }, [invId]);

  if (!data) return null;

  if (data.game) {
    const g = data.game;
    if (g.status === "active" || g.status === "finished") return <GameScreen game={g} onChanged={mutate} />;
    if (g.isCreator) return <CreateGame game={g} onChanged={mutate} />;
    return <WaitingRoom game={g} onChanged={mutate} />;
  }

  return (
    <Layout>
      <OnlineCol>
        <h2>Гравці у мережі</h2>
        <OnlineList>
          {(data.online || []).length === 0 && <div style={{ color: theme.muted }}>Немає інших гравців в мережі</div>}
          {(data.online || []).map((u) => (
            <OnlineRow key={u.id} $status={u.status}>
              <span className="mark">
                {u.status === "busy" ? <Crosshair /> : u.status === "offline" ? "○" : u.status === "waiting" ? "?" : "●"}
              </span>
              <span>{u.login}</span>
              <span className="name">{u.status === "free" ? u.name : ONLINE_LABEL[u.status]}</span>
            </OnlineRow>
          ))}
        </OnlineList>
      </OnlineCol>
      <Buttons>
      <BigButton $primary disabled={busy} onClick={() => {
          primeMusic();
          act(() => post("/api/games"));
        }}>
        Створити нову гру
      </BigButton>

      {data.waiting ? (
        <Waiting>
          Очікуємо запрошення…
          <Cancel disabled={busy} onClick={() => act(() => post("/api/lobby/wait", { on: false }))}>
            Скасувати очікування
          </Cancel>
        </Waiting>
      ) : (
        <BigButton disabled={busy} onClick={() => act(() => post("/api/lobby/wait", { on: true }))}>
          Прийняти запрошення
        </BigButton>
      )}

      <BigButton onClick={() => setHistoryOpen(true)}>Історія ігор</BigButton>
      <BigButton onClick={() => setRulesOpen(true)} style={{ height: 72, fontSize: 18 }}>
        Правила, ролі, статуси
      </BigButton>

      {error && <ErrorText>{error}</ErrorText>}

      {data.invitation && <InvitePopup invitation={data.invitation} onDone={mutate} />}
      {historyOpen && <HistoryModal onClose={() => setHistoryOpen(false)} />}
      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
      </Buttons>
    </Layout>
  );
}
