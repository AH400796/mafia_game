"use client";

import { useState } from "react";
import styled from "styled-components";
import { post } from "@/lib/api";
import { theme } from "@/lib/theme";
import { ROLE_NAMES } from "@/lib/gameConfig";
import { Button, Overlay, Dialog, DialogTitle, Row, ErrorText } from "./ui";

const Wrap = styled.div`
  max-width: 560px;
  margin: 40px auto;
  background: ${theme.panel};
  border: 1px solid #2c3248;
  border-radius: 12px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

// Тимчасова заглушка: гра розпочалась, ролі та номери роздані. Екран гри буде наступним кроком.
export default function GameStub({ game, onChanged }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");

  async function leave() {
    try {
      await post("/api/games/leave");
    } catch (e) {
      setError(e.message);
    }
    setConfirm(false);
    onChanged();
  }

  return (
    <Wrap>
      <h2 style={{ margin: 0, color: theme.accent, fontFamily: "var(--font-playfair), serif" }}>
        Гра розпочалась
      </h2>
      <div>
        Ваш номер: <strong>{game.me?.seat}</strong>
      </div>
      <div>
        Ваша роль: <strong>{ROLE_NAMES[game.me?.role] || "—"}</strong>
      </div>
      <div style={{ color: theme.muted }}>Екран гри ще в розробці.</div>
      {error && <ErrorText>{error}</ErrorText>}
      <Button onClick={() => setConfirm(true)} style={{ alignSelf: "flex-start" }}>
        Покинути гру
      </Button>
      {confirm && (
        <Overlay>
          <Dialog>
            <DialogTitle>Покинути гру?</DialogTitle>
            <div>Ваш персонаж вибуде з гри, повернутися не вийде.</div>
            <Row>
              <Button onClick={() => setConfirm(false)}>Залишитись</Button>
              <Button $primary onClick={leave}>
                Покинути
              </Button>
            </Row>
          </Dialog>
        </Overlay>
      )}
    </Wrap>
  );
}
