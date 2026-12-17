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

const Wrap = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 56px 16px;
`;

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
    <Wrap>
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
          Прийняти наступне запрошення
        </BigButton>
      )}

      <BigButton onClick={() => setHistoryOpen(true)}>Історія ігор</BigButton>

      {error && <ErrorText>{error}</ErrorText>}

      {data.invitation && <InvitePopup invitation={data.invitation} onDone={mutate} />}
      {historyOpen && <HistoryModal onClose={() => setHistoryOpen(false)} />}
    </Wrap>
  );
}
