"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import styled from "styled-components";
import { fetcher } from "@/lib/api";
import { theme } from "@/lib/theme";
import { Overlay, Dialog, DialogTitle, Row, Button } from "./ui";
import CopyLogButton from "./CopyLogButton";
import { toneColor } from "@/lib/logTone";
import { ROLE_NAMES, WINNER_TEXT, fmtSeat } from "@/lib/gameConfig";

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
  cursor: pointer;
  &:hover {
    outline: 1px solid ${theme.accent};
  }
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

const LogList = styled.div`
  max-height: 38vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 15px;
  .head {
    margin-top: 6px;
    color: ${theme.accent};
    font-size: 13px;
  }
  .priv {
    color: ${theme.muted};
  }
`;

const Roles = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 2px 16px;
  font-size: 14px;
  .dead {
    color: ${theme.muted};
  }
`;

function Detail({ id, onBack, onClose }) {
  const { data, error } = useSWR(`/api/history/game?id=${id}`, fetcher);
  const items = [];
  let last = "";
  for (const e of data?.events || []) {
    const key = `${e.period}-${e.day}`;
    if (key !== last) {
      items.push(
        <div className="head" key={`h${key}`}>
          — {e.period === "night" ? "НІЧ" : "ДЕНЬ"} {e.day} —
        </div>
      );
      last = key;
    }
    if (/^— .+ —$/.test(e.text)) {
      items.push(
        <div className="head" key={e.id}>
          {e.text}
        </div>
      );
      continue;
    }
    items.push(
      <div key={e.id} className={e.private ? "priv" : ""} style={{ color: toneColor(e.text) }}>
        {e.private && <i>[приватне повідомлення] </i>}
        {e.text}
      </div>
    );
  }
  return (
    <>
      <DialogTitle>Гра №{id}</DialogTitle>
      {error && <div>Не вдалося завантажити гру</div>}
      {data && (
        <>
          <div style={{ color: theme.accent, fontSize: 18 }}>{WINNER_TEXT[data.winner] || "Гру завершено."}</div>
          <Roles>
            {data.players.map((p) => (
              <div key={p.seat} className={p.alive ? "" : "dead"}>
                №{fmtSeat(p.seat)} · {p.login} — <b>{ROLE_NAMES[p.role]}</b>{p.promotedBoss ? " (згодом Бос)" : ""}
                {p.left ? " (вийшов)" : ""}
              </div>
            ))}
          </Roles>
          <LogList>{items}</LogList>
        </>
      )}
      <Row>
        <Button onClick={onBack}>До списку ігор</Button>
        {data && <CopyLogButton events={data.events} />}
        <Button onClick={onClose}>Закрити</Button>
      </Row>
    </>
  );
}

export default function HistoryModal({ onClose }) {
  const { data, error } = useSWR("/api/history", fetcher);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <Overlay onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Dialog $width={openId ? "820px" : "560px"}>
       {openId ? (
        <Detail id={openId} onBack={() => setOpenId(null)} onClose={onClose} />
       ) : (<>
        <DialogTitle>Історія ігор</DialogTitle>
        {error && <div>Не вдалося завантажити історію</div>}
        {data && data.games.length === 0 && (
          <div style={{ color: theme.muted }}>Ви ще не зіграли жодної гри.</div>
        )}
        {data && data.games.length > 0 && (
          <List>
            {data.games.map((g) => (
              <Item key={g.id} onClick={() => setOpenId(g.id)}>
                <span>#{g.id} · {fmt(g.startedAt || g.createdAt)}</span>
                <span>Гравців: {g.players}</span>
                <span style={{ color: theme.muted }}>Створив: {g.creatorLogin}</span>
              </Item>
            ))}
          </List>
        )}
        <Row>
          <Button onClick={onClose}>Закрити</Button>
        </Row>
       </>)}
      </Dialog>
    </Overlay>
  );
}
