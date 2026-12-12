"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
import { post } from "@/lib/api";
import { play as playSound, stop as stopSound } from "@/lib/sound";
import { theme } from "@/lib/theme";
import { ROLE_NAMES, PHASE_INFO, fmtSeat } from "@/lib/gameConfig";
import { Button, Overlay, Dialog, DialogTitle, Row, ErrorText } from "./ui";

const Screen = styled.main`
  min-height: calc(100vh - 125px);
  padding: 12px 32px 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

/* ---------- ряд гравців ---------- */
const Strip = styled.div`
  display: grid;
  grid-template-columns: repeat(${(p) => p.$perRow}, minmax(0, 150px));
  justify-content: center;
  gap: 10px 12px;
`;

const Cell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  opacity: ${(p) => (p.$out ? 0.5 : 1)};
  filter: ${(p) => (p.$out ? "grayscale(1)" : "none")};
`;

const Nick = styled.div`
  max-width: 100%;
  font-size: 13px;
  color: ${theme.muted};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Icon = styled.div`
  position: relative;
  width: ${(p) => (p.$compact ? "88px" : "110px")};
  height: ${(p) => (p.$compact ? "108px" : "134px")};
  border-radius: 12px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: ${(p) => (p.$me ? "#241d0e" : "transparent")};
  border: 2px solid ${(p) => (p.$me ? theme.accent : p.$mate ? "#c0544f" : "transparent")};
  svg {
    width: 100%;
    height: 100%;
  }
`;

const RoleTag = styled.span`
  position: absolute;
  bottom: 4px;
  left: 4px;
  right: 4px;
  font-size: 11px;
  text-align: center;
  color: ${theme.text};
  background: rgba(0, 0, 0, 0.6);
  border-radius: 6px;
  padding: 1px 4px;
`;

const Badge = styled.span`
  position: absolute;
  top: -6px;
  right: -6px;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  background: ${(p) => p.$bg};
  border: 2px solid ${theme.bg};
`;

const Num = styled.div`
  font-size: ${(p) => (p.$compact ? "18px" : "22px")};
  font-weight: 700;
  color: ${(p) => (p.$me ? theme.accent : theme.text)};
`;

function Silhouette({ fill, stroke }) {
  return (
    <svg viewBox="0 0 110 134" aria-hidden="true">
      <circle cx="55" cy="44" r="22" fill={fill} stroke={stroke} strokeWidth="2" />
      <path d="M12 134c0-34 18-52 43-52s43 18 43 52z" fill={fill} stroke={stroke} strokeWidth="2" />
    </svg>
  );
}

/* ---------- середина ---------- */
const Middle = styled.section`
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: stretch;
`;

const Panel = styled.div`
  background: ${theme.panel};
  border: 1px solid #2d3348;
  border-radius: 14px;
  padding: 16px;
`;

const RoleBox = styled(Panel)`
  width: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
`;

const Portrait = styled.div`
  width: 130px;
  height: 150px;
  border: 1px dashed #3a4260;
  border-radius: 10px;
  background: ${theme.panelDark};
  color: ${theme.muted};
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const Actions = styled(Panel)`
  flex: 1 1 360px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

/* ---------- низ: журнал + фаза ---------- */
const Bottom = styled.section`
  flex: 1;
  min-height: 240px;
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
`;

const LogBox = styled(Panel)`
  flex: 1 1 480px;
  min-height: 260px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const LogScroll = styled.div`
  flex: 1;
  min-height: 0;
  max-height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 15px;
`;

const LogHead = styled.div`
  margin-top: 6px;
  color: ${theme.accent};
  font-size: 13px;
  letter-spacing: 0.08em;
`;

const Private = styled.span`
  font-size: 11px;
  color: ${theme.orange};
  border: 1px solid ${theme.orange};
  border-radius: 6px;
  padding: 0 5px;
  margin-right: 8px;
`;

const PhaseBox = styled(Panel)`
  width: 290px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
`;

const blink = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.2; }
`;

const Timer = styled.div`
  font-size: 44px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: ${(p) => (p.$low ? theme.red : theme.text)};
  animation: ${(p) => (p.$low ? blink : "none")} 1s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const PhaseHead = styled.div`
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  text-align: left;
`;

const Bar = styled.div`
  width: 100%;
  height: 8px;
  border-radius: 4px;
  background: ${theme.panelDark};
  overflow: hidden;
  div {
    height: 100%;
    background: ${theme.accent};
  }
`;

function MoonSun({ period }) {
  return period === "night" ? (
    <svg width="44" height="44" viewBox="0 0 24 24" fill={theme.accent} aria-label="Ніч">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  ) : (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke={theme.accent} strokeWidth="2" strokeLinecap="round" aria-label="День">
      <circle cx="12" cy="12" r="4.5" fill={theme.accent} />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </svg>
  );
}

function fmtTime(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function useCountdown(play, onDue) {
  const [, tick] = useState(0);
  // різниця годинників клієнта й сервера, фіксується в момент отримання даних
  const offset = useMemo(() => Date.parse(play.serverNow) - Date.now(), [play.serverNow]);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(id);
  }, []);

  const left = play.paused
    ? play.remainingMs
    : Math.max(0, Date.parse(play.phaseEndsAt) - (Date.now() + offset));

  // коли час вийшов — просимо сервер перевірити фазу (і повторюємо, якщо відповідь запізнилась)
  useEffect(() => {
    if (play.paused) return;
    const wait = Math.max(0, Date.parse(play.phaseEndsAt) - (Date.now() + offset)) + 300;
    const t1 = setTimeout(onDue, wait);
    const t2 = setTimeout(onDue, wait + 1500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [play.phaseEndsAt, play.paused, onDue]);
  return left;
}

function hint(play, me) {
  if (!me?.alive) return "Ви вибули з гри. Ви спостерігаєте за грою зі свого місця.";
  switch (play.phase) {
    case "night":
      return me.role === "civilian" || me.role === "mayor"
        ? "Місто спить. Ви спите разом із містом."
        : "Нічні дії ролей з'являться на наступному кроці.";
    case "speech":
      return "Йдуть промови. Кнопка «взяти слово» та висування з'являться на наступному кроці.";
    case "voting":
      return "Голосування з'явиться на наступному кроці.";
    default:
      return "Очікуйте наступної фази.";
  }
}

export default function GameScreen({ game, onChanged }) {
  const play = game.play;
  const me = play.me;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const logRef = useRef(null);
  const stick = useRef(true);

  const left = useCountdown(play, onChanged);
  const info = PHASE_INFO[play.phase] || { title: "", period: "day" };
  const total = (play.phaseSeconds || 0) * 1000;
  const pct = total ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;

  const speaker =
    play.phase === "speech" && play.phaseData ? play.phaseData.order[play.phaseData.idx] : null;

  const n = play.players.length;
  const perRow = n <= 10 ? n : Math.ceil(n / 2);

  // ---- звуки ----
  const prevPhase = useRef(null);
  const tickPlaying = useRef(false);
  useEffect(() => {
    const key = `${play.phase}:${play.day}:${play.phaseData ? play.phaseData.idx : ""}`;
    if (prevPhase.current === null) {
      if (play.phase === "prep_night" && play.day === 1) playSound("start");
    } else if (prevPhase.current !== key) {
      if (play.phase === "prep_night") playSound("owl");
      else if (play.phase === "prep_morning") playSound("rooster");
      else if (play.phase === "news") playSound("news");
      else if (play.phase === "voting") playSound("vote");
      else if (play.phase === "speech" && speaker === me?.seat) playSound("floor");
    }
    prevPhase.current = key;
    stopSound("tick");
    tickPlaying.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play.phase, play.day, play.phaseData?.idx]);

  // tick.mp3 — готовий 5-секундний уривок: запускаємо один раз, коли лишилось 5 с
  // (на паузі зупиняємо, після паузи продовжуємо з потрібного місця)
  const secLeft = Math.ceil(left / 1000);
  useEffect(() => {
    if ((play.phaseSeconds || 0) <= 10) return;
    if (play.paused) {
      stopSound("tick");
      tickPlaying.current = false;
      return;
    }
    if (secLeft >= 1 && secLeft <= 5 && !tickPlaying.current) {
      tickPlaying.current = true;
      playSound("tick", { offset: Math.max(0, 5 - left / 1000) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secLeft, play.paused, play.phaseSeconds]);
  useEffect(() => () => stopSound("tick"), []);

  const iAmPaused = play.players.find((p) => p.isMe)?.paused;
  const pausedList = play.players.filter((p) => p.paused).map((p) => `№${fmtSeat(p.seat)}`);

  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [play.events.length]);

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

  // журнал із заголовками "— НІЧ 1 —"
  const logItems = [];
  let last = "";
  for (const e of play.events) {
    const key = `${e.period}-${e.day}`;
    if (key !== last) {
      logItems.push(
        <LogHead key={`h${key}`}>
          — {e.period === "night" ? "НІЧ" : "ДЕНЬ"} {e.day} —
        </LogHead>
      );
      last = key;
    }
    logItems.push(
      <div key={e.id}>
        {e.private && <Private>лише для вас</Private>}
        {e.text}
      </div>
    );
  }

  const teammates = play.players.filter((p) => !p.isMe && p.role && (p.role === "boss" || p.role === "mafia"));

  return (
    <Screen>
      <Strip $perRow={perRow}>
        {play.players.map((p) => {
          const mate = !p.isMe && p.role && (p.role === "boss" || p.role === "mafia");
          const out = !p.alive;
          const fill = p.isMe ? "#3a3220" : mate ? "#3a2326" : "#2b3148";
          const stroke = p.isMe ? theme.accent : mate ? "#c0544f" : "#3a4260";
          return (
            <Cell key={p.seat} $out={out}>
              <Nick title={p.login}>{p.login}</Nick>
              <Num $me={p.isMe} $compact={n > 10}>{fmtSeat(p.seat)}</Num>
              <Icon $me={p.isMe} $mate={mate} $compact={n > 10}>
                <Silhouette fill={fill} stroke={stroke} />
                {(p.isMe || mate) && p.role && <RoleTag>{ROLE_NAMES[p.role]}</RoleTag>}
                {out && <Badge $bg="#5a2a2a">✕</Badge>}
                {!out && speaker === p.seat && <Badge $bg="#2a4a3a">🎤</Badge>}
                {!out && p.paused && <Badge $bg="#3a3a5a">⏸</Badge>}
              </Icon>
            </Cell>
          );
        })}
      </Strip>

      <Middle>
        <RoleBox>
          <div style={{ color: theme.muted, fontSize: 13 }}>Ваша роль</div>
          <div style={{ fontFamily: "var(--font-playfair), serif", fontSize: 24, color: theme.accent }}>
            {ROLE_NAMES[me?.role] || "—"}
          </div>
          <Portrait>портрет ролі</Portrait>
        </RoleBox>
        <Actions>
          <div style={{ color: theme.muted, fontSize: 13 }}>Ваші доступні дії</div>
          <div>{hint(play, me)}</div>
          {teammates.length > 0 && (
            <div style={{ color: theme.muted, fontSize: 14 }}>
              Команда мафії:{" "}
              {teammates
                .map((t) => `№${fmtSeat(t.seat)}${t.role === "boss" ? " (Бос)" : ""}`)
                .join(", ")}
            </div>
          )}
        </Actions>
      </Middle>

      <Bottom>
        <LogBox>
          <div style={{ fontFamily: "var(--font-playfair), serif", fontSize: 20 }}>Лог гри</div>
          <LogScroll
            ref={logRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {logItems}
          </LogScroll>
        </LogBox>

        <PhaseBox>
          <PhaseHead>
            <div>
              <div style={{ color: theme.muted, fontSize: 13 }}>Фаза доби</div>
              <div style={{ fontFamily: "var(--font-playfair), serif", fontSize: 28 }}>
                {info.period === "night" ? "Ніч" : "День"} {play.day}
              </div>
            </div>
            <MoonSun period={info.period} />
          </PhaseHead>
          <div style={{ fontSize: 15 }}>{info.title}</div>
          <div style={{ color: theme.muted, fontSize: 13 }}>
            {speaker ? `${info.sub} №${fmtSeat(speaker)}` : info.sub}
          </div>
          <Timer $low={!play.paused && left <= 5000}>{fmtTime(left)}</Timer>
          <Bar>
            <div style={{ width: `${pct}%` }} />
          </Bar>
          {play.paused && (
            <div style={{ color: theme.orange, fontSize: 13 }}>
              На паузі{pausedList.length ? `: ${pausedList.join(", ")}` : ""}
            </div>
          )}
          {me?.alive && (
            <Button
              disabled={busy}
              onClick={() => act(() => post("/api/game/pause", { on: !iAmPaused }))}
              style={{ width: "100%" }}
            >
              {iAmPaused ? "Зняти паузу" : "Пауза"}
            </Button>
          )}
          <Button onClick={() => setConfirm(true)} style={{ width: "100%" }}>
            Покинути гру
          </Button>
          {error && <ErrorText>{error}</ErrorText>}
        </PhaseBox>
      </Bottom>

      {confirm && (
        <Overlay>
          <Dialog>
            <DialogTitle>Покинути гру?</DialogTitle>
            <div>Ваш персонаж вибуде з гри, повернутися не вийде.</div>
            <Row>
              <Button onClick={() => setConfirm(false)}>Залишитись</Button>
              <Button
                $primary
                onClick={() => {
                  setConfirm(false);
                  act(() => post("/api/games/leave"));
                }}
              >
                Покинути
              </Button>
            </Row>
          </Dialog>
        </Overlay>
      )}
    </Screen>
  );
}
