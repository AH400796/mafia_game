"use client";

import { useEffect } from "react";
import useSWR from "swr";
import styled from "styled-components";
import { fetcher } from "@/lib/api";
import { theme } from "@/lib/theme";
import { Overlay, Dialog, DialogTitle, Row, Button } from "./ui";

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 50vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Item = styled.li`
  background: ${theme.panelDark};
  border-radius: 8px;
  padding: 10px 14px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
`;

function fmt(d) {
  return new Date(d).toLocaleString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function HistoryModal({ onClose }) {
  const { data, error } = useSWR("/api/history", fetcher);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Overlay onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Dialog $width="560px">
        <DialogTitle>Історія ігор</DialogTitle>
        {error && <div>Не вдалося завантажити історію</div>}
        {data && data.games.length === 0 && (
          <div style={{ color: theme.muted }}>Ви ще не зіграли жодної гри.</div>
        )}
        {data && data.games.length > 0 && (
          <List>
            {data.games.map((g) => (
              <Item key={g.id}>
                <span>{fmt(g.startedAt || g.createdAt)}</span>
                <span>Гравців: {g.players}</span>
                <span style={{ color: theme.muted }}>Створив: {g.creatorLogin}</span>
              </Item>
            ))}
          </List>
        )}
        <Row>
          <Button onClick={onClose}>Закрити</Button>
        </Row>
      </Dialog>
    </Overlay>
  );
}
