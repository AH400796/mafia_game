"use client";

import { useState } from "react";
import styled from "styled-components";
import { post } from "@/lib/api";
import { primeMusic } from "@/lib/sound";
import { theme } from "@/lib/theme";
import {
  OPTIONAL_ROLES,
  MIN_PLAYERS,
  MAX_PLAYERS,
  emptyRoles,
  rolesTotal,
  balancedRoles,
} from "@/lib/gameConfig";
import { Button, ErrorText } from "./ui";
import TimersModal from "./TimersModal";

const YELLOW = "#f2c94c";

const Tip = styled.span`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-left: 8px;
  border: 1px solid ${theme.muted};
  border-radius: 50%;
  color: ${theme.muted};
  font: italic 400 12px Georgia, serif;
  cursor: help;
  vertical-align: middle;
  .pop {
    display: none;
    position: absolute;
    right: -4px;
    bottom: 24px;
    width: 250px;
    padding: 10px 12px;
    border: 1px solid ${theme.border || "#3a3f55"};
    border-radius: 8px;
    background: #1b1e2c;
    color: ${theme.muted};
    font: 400 12.5px/1.4 var(--font-inter);
    font-style: normal;
    text-align: left;
    white-space: pre-line;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    z-index: 20;
  }
  &:hover .pop,
  &:focus .pop {
    display: block;
  }
`;

function Option({ checked, onChange, label, tip }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        <Tip tabIndex={0} aria-label={tip} onClick={(e) => e.preventDefault()}>
          i<span className="pop">{tip}</span>
        </Tip>
      </span>
    </label>
  );
}

const Page = styled.div`
  max-width: 1232px;
  margin: 0 auto;
  padding: 24px 16px 40px;
  display: flex;
  flex-direction: column;
  gap: 20px;
`;

const Columns = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: stretch;
`;

const Col = styled.section`
  flex: 1 1 320px;
  min-width: 0;
  background: ${theme.panelDark};
  border: 1px solid #2d3348;
  border-radius: 14px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const ColTitle = styled.h2`
  margin: 0;
  font-family: var(--font-playfair), serif;
  font-size: 22px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  small {
    font-family: inherit;
    font-size: 13px;
    color: ${theme.muted};
    font-weight: 400;
  }
`;

const Search = styled.input`
  background: ${theme.panel};
  border: 1px solid #2c3248;
  border-radius: 8px;
  padding: 9px 12px;
  color: ${theme.text};
  font-size: 15px;
  &:focus {
    outline: none;
    border-color: ${theme.accent};
  }
`;

const Scroll = styled.div`
  flex: 1;
  min-height: 260px;
  max-height: 420px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const colors = {
  free: theme.text,
  accepted: theme.green,
  invited: YELLOW,
  declined: theme.red,
  busy: "#2b96c0",
  offline: theme.muted,
};

const PlayerRow = styled.label`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 8px;
  background: ${theme.panel};
  color: ${(p) => colors[p.$status]};
  cursor: ${(p) => (p.$pickable ? "pointer" : "default")};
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
    font-weight: 700;
    flex: none;
    display: inline-flex;
    justify-content: center;
  }
`;

const Legend = styled.div`
  font-size: 12px;
  color: ${theme.muted};
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
`;

const Participants = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  max-height: 420px;
  overflow-y: auto;
  li {
    display: flex;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 8px;
    background: ${theme.panel};
    color: ${theme.green};
  }
  li span.n {
    width: 22px;
    color: ${theme.muted};
  }
  li small {
    margin-left: auto;
    color: ${theme.muted};
  }
`;

const RoleLine = styled.label`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 8px;
  background: ${theme.panel};
  input {
    width: 70px;
    height: 32px;
    text-align: center;
    background: ${theme.bg};
    border: 1px solid #3a4260;
    border-radius: 8px;
    color: ${theme.text};
    font-size: 15px;
  }
`;

const FixedValue = styled.span`
  width: 70px;
  text-align: center;
  padding-right: 15px;
  color: ${theme.muted};
`;

const Bottom = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
`;

function Crosshair() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v6M12 16v6M2 12h6M16 12h6" />
    </svg>
  );
}

const MARKS = {
  accepted: "✓",
  invited: "?",
  declined: "✕",
};

export default function CreateGame({ game, onChanged }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(new Set());
  const [roles, setRoles] = useState(emptyRoles());
  const [timersOpen, setTimersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [botCount, setBotCount] = useState(4);
  const [openVoting, setOpenVoting] = useState(false);
  const [announceHeal, setAnnounceHeal] = useState(false);

  const candidates = game.candidates || [];
  const n = game.participants.length;
  const total = rolesTotal(roles);
  const civilians = n - total;
  const rolesOk = civilians >= 0;
  const canStart = n >= MIN_PLAYERS && n <= MAX_PLAYERS && rolesOk;

  const q = query.trim().toLowerCase();
  const visible = candidates.filter(
    (c) =>
      !q ||
      c.login.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      String(c.id).padStart(6, "0").includes(q)
  );
  const pickedIds = [...picked].filter((id) =>
    candidates.some((c) => c.id === id && (c.status === "free" || c.status === "declined"))
  );

  function toggle(id) {
    const next = new Set(picked);
    next.has(id) ? next.delete(id) : next.add(id);
    setPicked(next);
  }

  async function act(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    onChanged();
  }

  const invite = () =>
    act(async () => {
      await post("/api/games/invite", { userIds: pickedIds });
      setPicked(new Set());
    });

  const setRole = (key, max) => (e) => {
    const v = Math.max(0, Math.min(max, Math.floor(Number(e.target.value) || 0)));
    setRoles({ ...roles, [key]: v });
  };

  return (
    <Page>
      <Columns>
        <Col>
          <ColTitle>Гравці у мережі</ColTitle>
          <Search
            placeholder="Пошук за ніком, ім'ям або ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Scroll>
            {visible.length === 0 && <div style={{ color: theme.muted }}>Немає доступних в мережі</div>}
            {visible.map((c) => {
              const pickable = c.status === "free" || c.status === "declined";
              return (
                <PlayerRow key={c.id} $status={c.status} $pickable={pickable}>
                  <span className="mark">
                    {pickable ? (
                      <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                    ) : c.status === "busy" ? (
                      <Crosshair />
                    ) : c.status === "offline" ? (
                      "○"
                    ) : (
                      MARKS[c.status]
                    )}
                  </span>
                  <span>{c.login}</span>
                  <span className="name">{c.status === "busy" ? "у грі" : c.status === "offline" ? "не в мережі" : c.name}</span>
                </PlayerRow>
              );
            })}
          </Scroll>
          <Legend>
            <span style={{ color: theme.green }}>✓ погодився</span>
            <span style={{ color: YELLOW }}>? чекаємо відповіді</span>
            <span style={{ color:"#2b96c0" }}>+ у грі</span>     
            <span style={{ color: theme.red }}>✕ відмовився (можливе повторне запрошення)</span>                       
          </Legend>
          <Button $primary disabled={busy || pickedIds.length === 0} onClick={invite}>
            Запросити гравців ({pickedIds.length})
          </Button>
        </Col>

        <Col>
          <ColTitle>
            Гравці готові до гри
          </ColTitle>
          <Participants>
            {game.participants.map((p, i) => (
              <li key={p.id}>
                <span className="n">{i + 1}</span>
                {p.login}
                <small>{p.id === game.creator.id ? "Хост " : p.name}</small>
              </li>
            ))}
          </Participants>
          <span style={{ color: theme.muted, fontSize: 14 }}>
          Учасників гри: <span style={{ color: "#4cc37e", fontSize: 16, fontWeight: 500 }}>{n}
        </span> (мінімум - {MIN_PLAYERS}, максимум - {MAX_PLAYERS})
        </span>
          {game.botsEnabled && (
            <div style={{ display: "flex", flexDirection:"column", gap: 8, alignItems: "start"}}>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center", width: "100%" }}>
                <span style={{ color: theme.muted, fontSize: 13 }}>Тестові боти:</span>
              <input
                type="number"
                min="1"
                max="14"
                value={botCount}
                onChange={(e) => setBotCount(e.target.value)}
                style={{ width: 60, height: 32, textAlign: "center", background: theme.bg, color: theme.text, border: "1px solid #3a4260", borderRadius: 8 }}
              />
              </div>
              
              <div style={{ display: "flex", gap: 8, justifyContent: "space-between", width: "100%" }}>
              <Button disabled={busy} onClick={() => act(() => post("/api/games/bots", { count: botCount }))}>
                Додати ботів
              </Button>
              <Button disabled={busy} onClick={() => act(() => post("/api/games/bots", { remove: true }))}>
                Прибрати ботів
              </Button>
              </div>
              
            </div>
          )}
          <Button onClick={() => setTimersOpen(true)}>Налаштування тривалості фаз</Button>
        </Col>

        <Col>
          <ColTitle>Оберіть ігрові ролі</ColTitle>
          <RoleLine as="div">
            <span>Бос мафії</span>
            <FixedValue>1</FixedValue>
          </RoleLine>
          <RoleLine as="div">
            <span>Шериф</span>
            <FixedValue>1</FixedValue>
          </RoleLine>
          {OPTIONAL_ROLES.map((r) => (
            <RoleLine key={r.key}>
              {r.label}
              <input
                type="number"
                min="0"
                max={r.max}
                value={roles[r.key]}
                onChange={setRole(r.key, r.max)}
              />
            </RoleLine>
          ))}
          <RoleLine as="div">
            <span>
              Мирні <small style={{ color: theme.muted }}></small>
            </span>
            <FixedValue style={{ color: rolesOk ? theme.text : theme.red }}>
              {Math.max(0, civilians)}
            </FixedValue>
          </RoleLine>
          <div style={{ color: rolesOk ? theme.muted : theme.red, fontSize: 14 }}>
            Рольових: {total} з {n} гравців
          </div>
          <Option
            checked={openVoting}
            onChange={setOpenVoting}
            label="Відкрите голосування"
            tip={"Вимкнено: до закінчення голосування лише мафія бачить голоси своїх спільників (в межах свого клану), решта дізнаються підсумки лише після вироку.\n\nУвімкнено: лічильники голосів на іконках бачать усі."}
          />
          <Option
            checked={announceHeal}
            onChange={setAnnounceHeal}
            label="Рятунок лікаря"
            tip={"Вимкнено: про порятунок нічної жертви лікарем не розголошується (знають лише лікар та нападник - мафія/маніяк).\n\nУвімкнено: у ранкових новинах оголошується, що лікар урятував певного гравця від мафії/маніяка)."}
          />
          <Button
            disabled={n < MIN_PLAYERS}
            onClick={() => setRoles({ ...emptyRoles(), ...balancedRoles(n) })}
          >
            Збалансований розподіл
          </Button>
          <div style={{ color: theme.muted, fontSize: 14 }}>
            Автоматичний підбір ролей за кількістю учасників
          </div>
        </Col>
      </Columns>

      {error && <ErrorText>{error}</ErrorText>}

      <Bottom>
        <Button disabled={busy} onClick={() => act(() => post("/api/games/leave"))}>
          Скасувати гру
        </Button>
                <Button
          $primary
          disabled={busy || !canStart}
          onClick={() => {
            primeMusic();
            act(() => post("/api/games/start", { roles, openVoting, announceHeal }));
          }}
        >
          Створити гру
        </Button>
      </Bottom>

      {timersOpen && <TimersModal onClose={() => setTimersOpen(false)} />}
    </Page>
  );
}
