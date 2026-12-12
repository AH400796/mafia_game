"use client";

import { useState } from "react";
import styled from "styled-components";
import { post } from "@/lib/api";
import { theme } from "@/lib/theme";
import { Button, ErrorText } from "./ui";

const Wrap = styled.div`
  max-width: 560px;
  margin: 40px auto;
  background: ${theme.panel};
  border: 1px solid #2c3248;
  border-radius: 12px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const Title = styled.h2`
  margin: 0;
  font-family: var(--font-playfair), serif;
  color: ${theme.accent};
`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Item = styled.li`
  color: ${theme.green};
  background: ${theme.panelDark};
  border-radius: 8px;
  padding: 10px 14px;
  &::before {
    content: "✓ ";
  }
  span {
    color: ${theme.muted};
  }
`;

// Кімната очікування. Для створювача тут пізніше буде вікно створення гри.
export default function WaitingRoom({ game, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function leave() {
    setBusy(true);
    setError("");
    try {
      await post("/api/games/leave");
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    onChanged();
  }

  return (
    <Wrap>
      <Title>{game.isCreator ? "Ваша гра" : "Очікуємо початку гри"}</Title>
      <div style={{ color: theme.muted }}>
        Створив гру: {game.creator.login} ({game.creator.name})
      </div>
      <div>Учасники ({game.participants.length}):</div>
      <List>
        {game.participants.map((p) => (
          <Item key={p.id}>
            {p.login} <span>· {p.name}</span>
          </Item>
        ))}
      </List>
      {game.isCreator ? (
        <div style={{ color: theme.muted }}>
          Налаштування гри та запрошення гравців з'являться на наступному кроці.
        </div>
      ) : (
        <div style={{ color: theme.muted }}>Гру розпочне її творець.</div>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      <Button disabled={busy} onClick={leave} style={{ alignSelf: "flex-start" }}>
        {game.isCreator ? "Скасувати гру" : "Покинути гру"}
      </Button>
    </Wrap>
  );
}
