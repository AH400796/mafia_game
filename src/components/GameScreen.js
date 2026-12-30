"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styled, { keyframes } from "styled-components";
import { post } from "@/lib/api";
import { play as playSound, stop as stopSound, setMusicOn } from "@/lib/sound";
import { theme } from "@/lib/theme";
import { ROLE_NAMES, PHASE_INFO, ACTION_KINDS, WINNER_TEXT, fmtSeat, isMafiaRole } from "@/lib/gameConfig";
import CopyLogButton from "./CopyLogButton";
import RulesModal from "./RulesModal";
import { playVoice, stopVoice, preloadVoice } from "@/lib/voice";
import { phaseClips, winClips, ALL_CLIPS } from "@/lib/voicePlan";
import { toneColor } from "@/lib/logTone";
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

// Згасання (вибув / недоступна ціль / не в мережі) — лише для обличчя, ніка й номера; статуси лишаються яскравими
const fade = (p) => (p.$fade ? `opacity: ${p.$fade}; filter: ${p.$gray ? "grayscale(1)" : "none"};` : "");
const Nick = styled.div`
  max-width: 100%;
  font-size: 13px;
  color: ${theme.muted};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  ${fade}
`;

const Icon = styled.div`
  position: relative;
  width: ${(p) => (p.$compact ? "116px" : "144px")};
  height: ${(p) => (p.$compact ? "134px" : "166px")};
  border-radius: 12px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: ${(p) => (p.$blood ? "radial-gradient(circle at 50% 60%, #9c1218 0%, #4d070b 100%)" : p.$me ? "#241d0e" : "transparent")};
  border: 2px solid ${(p) => (p.$blood ? "#d12a31" : p.$me ? theme.accent : p.$mate ? "#c0544f" : "transparent")};
  box-shadow: ${(p) => (p.$blood ? "0 0 18px 2px rgba(190, 20, 28, 0.75)" : "none")};
  transition: transform 0.12s ease-out, background 0.25s, box-shadow 0.25s, border-color 0.25s;
  [data-portrait] {
    transition: background 0.25s;
    ${(p) => (p.$blood ? "background: #a3161d !important;" : "")}
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
  svg {
    height: ${(p) => (p.$compact ? "120px" : "150px")}; /* висота силуету */
    width: auto;
    margin-bottom: 6px;
  }
`;

const Cell = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  position: relative;
  padding-bottom: 24px; /* місце під статус-кружки внизу іконки */
  &:hover {
    z-index: 5;
  }
  ${(p) => (p.$pick ? `&:hover ${Icon} { transform: scale(1.08); }` : "")}
`;

const FaceWrap = styled.div`
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  ${fade}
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
  img {
    width: 60%;
    height: 60%;
    object-fit: contain;
  }
`;

const Num = styled.div`
font-family: var(--font-playfair), serif;
  font-size: ${(p) => (p.$compact ? "18px" : "22px")};
  font-weight: 700;
  color: ${(p) => (p.$me ? theme.accent : theme.text)};
  ${fade}
`;

/* ---------- статуси на іконках гравців ---------- */
const C_YELLOW = theme.accent;
const C_DARK = "#12141c";
const C_RED = "#c0392b";
const FINALE_MIN_MS = 5000;
const C_GREEN = "#3fa34d";
const C_PINK = "#ff4545"; // світло-червоний: не взяв слово
const C_VOTES = "#8b1a1a"; // темно-червона рамка кружка з кількістю голосів

const KIND_ICON = {
  mark: "/status/aim.png",
  shot: "/actions/shot.png",
  knife: "/actions/knife.png",
  heal: "/actions/heal.png",
  check: "/actions/check.png",
  boss_check: "/actions/boss_check.png",
  protect: "/actions/protect.png",
};
const KIND_BORDER = { shot: C_RED, knife: C_RED, heal: "#2e9e5b", check: "#4a7bd6", boss_check: "#4a7bd6", protect: "#2e9e5b" };
const DEATH_ICON = { mafia: "/actions/shot.png", maniac: "/actions/knife.png", vote: "/status/noose.png" };
const DEATH_TITLE = { mafia: "Убитий мафією", maniac: "Зарізаний маніяком", vote: "Повішений за вироком міста" };
const MARK_DONE = { heal: "Лікування", check: "Перевірка", boss_check: "Перевірка Боса", protect: "Захист", shot: "Постріл", knife: "Удар" };

const StatusRow = styled.div`
  position: absolute;
  left: 4px;
  right: 4px;
  display: flex;
  z-index: 3;
  pointer-events: none;
  ${(p) => (p.$top ? "top: 6px; left: 6px; right: 6px; justify-content: flex-start;" : "bottom: -24px; justify-content: center;")}
`;

const Circle = styled.span`
  box-sizing: border-box;
  width: ${(p) => (p.$compact ? 40 : 48)}px;
  height: ${(p) => (p.$compact ? 40 : 48)}px;
  flex-shrink: 0;
  & + & {
    margin-left: ${(p) => (p.$compact ? -12 : -15)}px; /* здвоєні статуси трохи накладаються */
  }
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${(p) => p.$bg};
  border: 3px solid ${(p) => p.$border};
  font-family: var(--font-playfair), serif;
  font-weight: 800;
  font-size: ${(p) => (p.$compact ? 18 : 24)}px;
  color: #231f20;
  ${(p) => (p.$hover ? "pointer-events: auto; cursor: help;" : "")}
  img {
    width: 62%;
    height: 62%;
    object-fit: contain;
    opacity: ${(p) => (p.$gray ? 0.55 : 1)};
  }
`;

function StatusCircle({ s, compact, onHover }) {
  return (
    <Circle
      $bg={s.bg}
      $border={s.border}
      $gray={s.gray}
      $compact={compact}
      title={s.title}
      $hover={!!s.voters}
      onMouseEnter={s.voters ? () => onHover(s.voters) : undefined}
      onMouseLeave={s.voters ? () => onHover(null) : undefined}
    >
      <img src={s.src} alt="" />
    </Circle>
  );
}

// Силует гравця (SVG користувача); колір і контур задає статус
const SIL_PATH =
  "M 131.00,14.00 C 125.40,16.45 105.20,27.97 101.00,31.00 C 96.80,34.03 96.17,37.32 95.00,40.00 C 93.83,42.68 91.35,48.63 91.00,54.00 C 90.65,59.37 92.35,81.68 92.00,86.00 C 91.65,90.32 88.47,88.78 88.00,91.00 C 87.53,93.22 87.53,102.20 88.00,105.00 C 88.47,107.80 90.95,113.25 92.00,115.00 C 93.05,116.75 95.72,119.18 97.00,120.00 C 98.28,120.82 101.72,119.78 103.00,122.00 C 104.28,124.22 106.83,136.08 108.00,139.00 C 109.17,141.92 112.42,144.32 113.00,147.00 C 113.58,149.68 113.35,159.67 113.00,162.00 C 112.65,164.33 111.63,165.37 110.00,167.00 C 108.37,168.63 105.42,172.97 99.00,176.00 C 92.58,179.03 61.30,190.32 55.00,193.00 C 48.70,195.68 47.45,196.90 45.00,199.00 C 42.55,201.10 36.22,207.62 34.00,211.00 C 31.78,214.38 27.63,223.33 26.00,228.00 C 24.37,232.67 21.17,244.82 20.00,251.00 C 18.83,257.18 16.58,273.53 16.00,281.00 C 15.42,288.47 13.83,310.10 15.00,315.00 C 16.17,319.90 21.45,320.67 26.00,323.00 C 30.55,325.33 47.35,332.78 54.00,335.00 C 60.65,337.22 74.83,340.60 83.00,342.00 C 91.17,343.40 114.32,346.30 124.00,347.00 C 133.68,347.70 157.02,348.23 166.00,348.00 C 174.98,347.77 192.95,346.05 201.00,345.00 C 209.05,343.95 227.42,340.87 235.00,339.00 C 242.58,337.13 259.70,331.80 266.00,329.00 C 272.30,326.20 286.55,321.77 289.00,315.00 C 291.45,308.23 287.82,279.52 287.00,271.00 C 286.18,262.48 283.28,247.60 282.00,242.00 C 280.72,236.40 277.63,226.97 276.00,223.00 C 274.37,219.03 270.33,211.03 268.00,208.00 C 265.67,204.97 263.35,200.73 256.00,197.00 C 248.65,193.27 211.77,179.03 205.00,176.00 C 198.23,172.97 199.63,172.63 198.00,171.00 C 196.37,169.37 191.82,164.80 191.00,162.00 C 190.18,159.20 190.42,149.68 191.00,147.00 C 191.58,144.32 194.83,141.92 196.00,139.00 C 197.17,136.08 199.48,124.57 201.00,122.00 C 202.52,119.43 207.37,119.33 209.00,117.00 C 210.63,114.67 214.30,105.03 215.00,102.00 C 215.70,98.97 215.35,92.75 215.00,91.00 C 214.65,89.25 212.23,90.50 212.00,87.00 C 211.77,83.50 213.58,66.48 213.00,61.00 C 212.42,55.52 209.57,44.67 207.00,40.00 C 204.43,35.33 194.38,24.03 191.00,21.00 C 187.62,17.97 181.50,15.28 178.00,14.00 C 174.50,12.72 164.38,10.47 161.00,10.00 C 157.62,9.53 152.50,9.53 149.00,10.00 C 145.50,10.47 136.60,11.55 131.00,14.00 Z";

function Silhouette({ fill, stroke }) {
  return (
    <svg viewBox="3 0 299 351" aria-hidden="true">
      <path d={SIL_PATH} fill={fill} stroke={stroke} strokeWidth="5" strokeLinejoin="round" />
    </svg>
  );
}

// Вміст іконки гравця: силует / портрет ролі (свій і товаришів по мафії) / перевертання після гри
function PlayerFace({ p, known, finished, revealed, flipIndex, fill, stroke }) {
  const has = useHasPortrait(p.role);
  const hasSeen = useHasPortrait(p.seenRole);
  const sil = <Silhouette fill={fill} stroke={stroke} />;
  // карта відкрита після моєї успішної перевірки: лишається відкритою до кінця гри;
  // наприкінці перевертається лише якщо справжня роль інша (Бос, якого шериф бачив як мафію)
  if (!known && p.seenRole) {
    const seenFace = hasSeen ? (
      <RolePortrait role={p.seenRole} dead={!p.alive} />
    ) : (
      <>
        {sil}
        <RoleTag>{ROLE_NAMES[p.seenRole]}</RoleTag>
      </>
    );
    if (finished && p.role && p.role !== p.seenRole) {
      return (
        <FlipCard $flipped={revealed} $delay={flipIndex * 0.8}>
          <div className="face front">{seenFace}</div>
          <div className="face back">
            <RolePortrait role={p.role} dead={!p.alive} />
          </div>
        </FlipCard>
      );
    }
    return seenFace;
  }
  if (known && p.role) {
    if (has) return <RolePortrait role={p.role} dead={!p.alive} />;
    return (
      <>
        {sil}
        <RoleTag>{ROLE_NAMES[p.role]}</RoleTag>
      </>
    );
  }
  if (finished && p.role) {
    return (
      <FlipCard $flipped={revealed} $delay={flipIndex * 0.8}>
        <div className="face front">{sil}</div>
        <div className="face back">
          <RolePortrait role={p.role} dead={!p.alive} />
        </div>
      </FlipCard>
    );
  }
  return sil;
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

// Чи є файл портрета ролі: /public/roles/<роль>.png (кеш, щоб не питати багато разів)
const portraitCache = new Map();
function useHasPortrait(role) {
  const [has, setHas] = useState(role ? portraitCache.get(role) : undefined);
  useEffect(() => {
    if (!role) return;
    if (portraitCache.has(role)) {
      setHas(portraitCache.get(role));
      return;
    }
    let alive = true;
    const img = new Image();
    img.onload = () => {
      portraitCache.set(role, true);
      alive && setHas(true);
    };
    img.onerror = () => {
      portraitCache.set(role, false);
      alive && setHas(false);
    };
    img.src = `/roles/${role}.png`;
    return () => {
      alive = false;
    };
  }, [role]);
  return !!has;
}

// Жовта картка з портретом ролі (або з назвою ролі, якщо портрет ще не намальований)
const PortraitCard = styled.div`
  width: 100%;
  height: 100%;
  border-radius: 10px;
  background: ${(p) => (p.$dead ? "#7d7d7d" : theme.accent)};
  display: flex;
  align-items: flex-end;
  justify-content: center;
  overflow: hidden;
  color: #17130a;
  font-family: var(--font-playfair), serif;
  text-align: center;
  img {
    ${(p) => (p.$dead ? "filter: grayscale(1) brightness(0.8);" : "")}
    width: 92%;
    height: 94%;
    object-fit: contain;
    object-position: center bottom;
  }
  span {
    align-self: center;
    padding: 6px;
    font-size: 20px;
  }
`;

function RolePortrait({ role, dead }) {
  const has = useHasPortrait(role);
  return (
    <PortraitCard $dead={dead} data-portrait>
      {has ? <img src={`/roles/${role}.png`} alt={ROLE_NAMES[role]} /> : <span>{ROLE_NAMES[role]}</span>}
    </PortraitCard>
  );
}

// Картка, що перевертається (як карта) на 180° і відкриває роль наприкінці гри
const FlipCard = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.7s ease-in-out ${(p) => p.$delay}s;
  transform: rotateY(${(p) => (p.$flipped ? 180 : 0)}deg);
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
  .face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .back {
    transform: rotateY(180deg);
  }
`;

const Portrait = styled.div`
  position: relative;
  width: 130px;
  height: 150px;
  border: none;
  border-radius: 10px;
  background: ${theme.panelDark};
  color: ${theme.muted};
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
`;

// Позначка вибулого: червоний хрест поверх голови, напівпрозорий
const DeadMark = styled.img`
  position: absolute;
  z-index: 2;
  top: 26%;
  left: 50%;
  width: 80%;
  height: auto;
  transform: translateX(-50%);
  opacity: 0.72;
  pointer-events: none;
`;

const CardRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
`;

const Card = styled.button`
  flex: 0 1 ${(p) => (p.$compact ? 300 : 420)}px;
  min-height: ${(p) => (p.$compact ? 84 : 120)}px;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 20px;
  background: ${theme.accent};
  color: #17130a;
  border: 0;
  border-radius: 12px;
  font-family: inherit;
  cursor: pointer;
  filter: ${(p) => (p.$armed ? "brightness(1.18)" : "none")};
  box-shadow: ${(p) => (p.$armed ? "0 0 16px 2px rgba(224, 160, 48, 0.55)" : "none")};
  .ico {
    flex: 0 0 ${(p) => (p.$compact ? 48 : 72)}px;
    display: flex;
    justify-content: center;
    font-size: ${(p) => (p.$compact ? 34 : 52)}px;
  }
  .ico img {
    max-width: ${(p) => (p.$compact ? 48 : 72)}px;
    max-height: ${(p) => (p.$compact ? 48 : 72)}px;
  }
  .txt {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    text-align: center;
  }
  .title {
    font-size: ${(p) => (p.$compact ? 18 : 24)}px;
    line-height: 1.1;
  }
  .val {
    font-family: var(--font-playfair), serif;
    font-size: ${(p) => (p.$compact ? 16 : 28)}px;
    font-weight: 800;
    color: #231f20;
  }
  .val.none {
    font-size: ${(p) => (p.$compact ? 14 : 18)}px;
    font-weight: 400;
    color: #6b5320;
  }
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

// Іконка дії: /public/actions/<name>.png, якщо файлу немає — емодзі.
function ActionIcon({ name, fallback }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!name) return;
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setOk(true);
    img.onerror = () => alive && setOk(false);
    img.src = `/actions/${name}.png`;
    return () => {
      alive = false;
    };
  }, [name]);
  return (
    <span className="ico">{ok ? <img src={`/actions/${name}.png`} alt="" /> : fallback}</span>
  );
}

function ActionCard({ name, icon, title, value, armed, disabled, onClick, compact }) {
  return (
    <Card type="button" $armed={armed} $compact={compact} disabled={disabled} onClick={onClick}>
      <ActionIcon name={name} fallback={icon} />
      <span className="txt">
        <span className="title">{title}</span>
        {value === undefined ? null : value === null ? (
          <span className="val none">не обрано</span>
        ) : (
          <span className="val">{value}</span>
        )}
      </span>
    </Card>
  );
}

// Нічне місто (SVG користувача): показуємо правий край з місяцем і котом
const NightScene = styled.div`
  position: relative;
  flex: 1;
  min-height: 150px;
  border-radius: 12px;
  overflow: hidden;
  background: #090c1a;
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: right center;
  }
  .caption {
    position: relative;
    z-index: 1;
    padding: 12px 16px;
    color: #cfd6ee;
    font-size: 15px;
    text-shadow: 0 1px 6px #090c1a, 0 0 14px #090c1a;
  }
  .caption b {
    display: block;
    font-family: var(--font-playfair), serif;
    font-size: 24px;
    font-weight: 400;
    color: ${theme.accent};
  }
`;

// Групи ролей для підсумку гри
const ROLE_GROUPS = [
  { label: "Мафія", keys: ["boss", "mafia"] },
  { label: "Маніяк", keys: ["maniac"] },
  { label: "Шериф", keys: ["sheriff"] },
  { label: "Лікар", keys: ["doctor"] },
  { label: "Адвокат", keys: ["lawyer"] },
  { label: "Мер", keys: ["mayor"] },
  { label: "Мирні", keys: ["civilian"] },
];

const RolesList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 18px;
  .dead {
    color: ${theme.muted};
  }
`;

const NewsHead = styled.div`
  font-family: var(--font-playfair), serif;
  font-size: 26px;
  color: ${theme.accent};
`;


const infoIn = keyframes`
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
`;
// Екран подій: жовта «табло»-картка (не кнопка: без ховеру й курсору-руки)
const InfoCard = styled.div`
  flex: 1;
  min-height: 270px;
  background: ${theme.accent};
  color: #1b1b1b;
  border-radius: 16px;
  padding: 16px 28px 22px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  cursor: default;
  .head {
    width: 100%;
    padding-bottom: 12px;
    border-bottom: 2px dashed rgba(27, 27, 27, 0.45);
    font-weight: 600;
    font-size: 18px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.85;
  }
  .body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    padding-top: 8px;
  }
  .main {
    font-family: var(--font-playfair), serif;
    font-weight: 700;
    font-size: 30px;
    line-height: 1.2;
    animation: ${infoIn} 0.35s ease-out;
  }
  .sub {
    font-weight: 600;
    font-size: 20px;
    min-height: 32px;
  }
`;

// Текст, що «дописується» по літері
function Typewriter({ text }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!text) return setN(0);
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return setN(text.length);
    }
    setN(0);
    const t = setInterval(() => {
      setN((v) => {
        if (v >= text.length) {
          clearInterval(t);
          return v;
        }
        return v + 1;
      });
    }, 28);
    return () => clearInterval(t);
  }, [text]);
  return <>{text.slice(0, n)}</>;
}

const Actions = styled(Panel)`
  flex: 1 1 360px;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

/* ---------- низ: журнал + фаза ---------- */
const Bottom = styled.section`
  display: flex;
  gap: 16px;
`;

const LogBox = styled(Panel)`
  flex: 1 1 100%;
  height: 190px;
  padding: 10px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const LogScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 15px;
`;

const SECTION_RE = /^— .+ —$/;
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

const FinaleWrap = styled.div`
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
`;
const FinaleBox = styled.div`
  background: ${theme.accent};
  color: #1b1b1b;
  border-radius: 20px;
  padding: 28px 56px 36px;
  text-align: center;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
  opacity: ${(p) => (p.$on ? 1 : 0)};
  transform: scale(${(p) => (p.$on ? 1 : 0.92)});
  transition: opacity 0.5s ease-in-out, transform 0.5s ease-in-out;
  .top {
    font-weight: 600;
    font-size: 20px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.8;
  }
  .main {
    margin-top: 10px;
    font-family: var(--font-playfair), serif;
    font-weight: 800;
    font-size: 44px;
    line-height: 1.15;
  }
`;

function launchConfetti(ms) {
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {};
  let stopped = false;
  let timer;
  import("canvas-confetti").then(({ default: confetti }) => {
    if (stopped) return;
    const colors = ["#e0a030", "#e04a4a", "#3fa34d", "#4a8fe0", "#c25be0", "#ffffff"];
    // вибух із центру
    confetti({ particleCount: 140, spread: 360, startVelocity: 45, origin: { x: 0.5, y: 0.5 }, colors, zIndex: 70 });
    confetti({ particleCount: 80, spread: 100, startVelocity: 55, origin: { x: 0.5, y: 0.55 }, colors, zIndex: 70 });
    // далі — падіння зверху
    const end = Date.now() + ms - 800;
    (function rain() {
      if (stopped || Date.now() > end) return;
      confetti({ particleCount: 5, angle: 90, spread: 140, startVelocity: 20, gravity: 0.9, ticks: 260, origin: { x: Math.random(), y: -0.05 }, colors, zIndex: 70 });
      timer = setTimeout(rain, 100);
    })();
  });
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

function Finale({ winner, ms }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setOn(true), 30);
    const b = setTimeout(() => setOn(false), ms - 500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [ms]);
  useEffect(() => launchConfetti(ms), [ms]);
  const text = { mafia: "Мафія перемогла", civilians: "Мирні перемогли", maniac: "Маніяк переміг", draw: "Нічия" }[winner] || "Гру завершено";
  return (
    <FinaleWrap>
      <FinaleBox $on={on}>
        <div className="top">Гра завершена</div>
        <div className="main">{text}</div>
      </FinaleBox>
    </FinaleWrap>
  );
}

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
    <img src="/phase/moon.png" width="44" height="44" alt="Ніч" style={{ objectFit: "contain" }} />
  ) : (
    <img src="/phase/sun.png" width="44" height="44" alt="День" style={{ objectFit: "contain" }} />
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

  const left = play.finished
    ? 0
    : play.paused
      ? play.remainingMs
      : Math.max(0, Date.parse(play.phaseEndsAt) - (Date.now() + offset));

  // коли час вийшов — просимо сервер перевірити фазу (і повторюємо, якщо відповідь запізнилась)
  useEffect(() => {
    if (play.paused || play.finished) return;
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

const SOUND_FOR_KIND = {
  shot: "shot",
  knife: "knife",
  check: "check",
  boss_check: "check",
  heal: "heal",
  protect: "advocate", // кнопка Адвоката (protect.mp3 лишається для вироку)
  mark: "select",
};

export default function GameScreen({ game, onChanged }) {
  const play = game.play;
  const me = play.me;
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  // «Час вийшов» — гонка з таймером: фаза вже змінилась, тож помилку не показуємо (лише оновлюємо стан).
  // Решту помилок прибираємо при зміні фази.
  function reportError(e) {
    if (e?.message === "Час вийшов") return;
    setError(e?.message || "Помилка");
  }
  useEffect(() => {
    setError("");
  }, [play.phase, play.day, play.phaseEndsAt]);
  // повідомлення про помилку зникає саме за кілька секунд
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(""), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const left = useCountdown(play, onChanged);
  const info0 = PHASE_INFO[play.phase] || { title: "", period: "day" };
  // у першу ніч рольових дій немає
  const info = play.phase === "night" && play.day === 1 ? { ...info0, sub: "Місто спить." } : info0;
  const total = (play.phaseSeconds || 0) * 1000;
  const pct = total ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;

  const speaker =
    ["takefloor", "speech", "lastword_pick", "lastword"].includes(play.phase) &&
    play.phaseData?.order
      ? play.phaseData.order[play.phaseData.idx]
      : null;
  const dayInfo = play.dayInfo;
  const nominees = dayInfo?.nominees || [];
  const spokeSet = new Set(dayInfo?.spoke || []);
  const skippedSet = new Set(dayInfo?.skipped || []);
  // бюлетень на висунутих: від висування до кінця голосування
  const ballotSet = new Set(
    ["takefloor", "speech", "discussion", "prep_vote", "voting", "verdict"].includes(play.phase)
      ? play.voting?.nominees || nominees
      : []
  );

  // ---- нічні дії ----
  const night = play.night;
  const [armed, setArmed] = useState(null); // який вид дії зараз "тримаємо" для вибору цілі
  useEffect(() => {
    if (!armed) return;
    const keep =
      armed === "nominate"
        ? !!play.dayInfo?.canNominate
        : armed === "vote"
          ? !!play.voting?.open
          : !!play.night?.open;
    if (!keep) setArmed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [night?.open, play.phase, play.dayInfo?.canNominate, play.voting?.open]);

  const pending = {}; // номер -> [kind] — поточні (тимчасові) вибори цієї ночі: приціл мафії, мій вибір
  const addMark = (seat, kind) => {
    if (seat == null) return;
    const arr = (pending[seat] = pending[seat] || []);
    if (!arr.includes(kind)) arr.push(kind);
  };
  if (night) {
    // лікування/захист показуються постійним зеленим статусом (marks), тож тут їх не дублюємо
    for (const [kind, seat] of Object.entries(night.mine || {})) if (kind !== "heal" && kind !== "protect") addMark(seat, kind);
    for (const t of night.team || []) addMark(t.targetSeat, t.kind);
  }

  const voting = play.voting;
  // Голос: клік на іншого кандидата переносить голос; клік на того самого нічого не змінює
  // (щоб випадковий даблклік не знімав голос).
  async function finishNow(winner) {
    setFinishOpen(false);
    await act(() => post("/api/game/finish", { winner }));
  }

  async function abstain() {
    if (voting.myAbstain) return;
    setBusy(true);
    setError("");
    try {
      await post("/api/game/vote", { abstain: true });
      setArmed(null);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  async function vote(p) {
    if (voting.myVote === p.seat) {
      setArmed(null);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await post("/api/game/vote", { targetSeat: p.seat });
      playSound("voting");
      setArmed(null);
    } catch (e) {
      reportError(e);
    }
    setBusy(false);
    onChanged();
  }

  function canPick(p) {
    if (armed === "vote") return !!voting?.open && p.alive && voting.nominees.includes(p.seat);
    if (armed === "nominate") return !!dayInfo?.canNominate && p.alive;
    if (!armed || !night?.open || !p.alive) return false;
    const meta = ACTION_KINDS[armed];
    if (!meta.self && p.isMe) return false;
    if (meta.noRepeat && night.blocked?.[armed] === p.seat) return false;
    // шериф і бос не перевіряють уже перевірених (історія перевірок — у marks)
    if ((armed === "check" || armed === "boss_check") && (play.marks || []).some((m) => m.seat === p.seat && m.kind === armed)) return false;
    return true;
  }

  async function dayAction(kind, targetSeat) {
    setBusy(true);
    setError("");
    try {
      await post("/api/game/day", { kind, targetSeat });
      if (kind === "take_floor" || kind === "take_last") playSound("floor");
      if (kind === "nominate" && targetSeat != null) playSound("nominate"); // скасування — тиша
    } catch (e) {
      reportError(e);
    }
    setBusy(false);
    onChanged();
  }

  async function pick(p) {
    if (!canPick(p)) return;
    if (armed === "vote") return vote(p);
    if (armed === "nominate") {
      await dayAction("nominate", dayInfo.myNomination === p.seat ? null : p.seat);
      setArmed(null);
      return;
    }
    const same = night.mine?.[armed] === p.seat;
    const kind = armed;
    setBusy(true);
    setError("");
    try {
      await post("/api/game/action", { kind, targetSeat: same ? null : p.seat });
      if (!same) playSound(SOUND_FOR_KIND[kind] || "select"); // скасування вибору — тиша
      setArmed(null);
    } catch (e) {
      reportError(e);
    }
    setBusy(false);
    onChanged();
  }

  const n = play.players.length;
  const perRow = n <= 10 ? n : Math.ceil(n / 2);

  // ---- звуки ----
  useEffect(() => {
    preloadVoice(ALL_CLIPS);
    return () => stopVoice();
  }, []);
  const prevPhase = useRef(null);
  const tickPlaying = useRef(false);
  useEffect(() => {
    const key = `${play.phase}:${play.day}:${play.phaseData ? play.phaseData.idx : ""}`;
    // озвучка публічних подій (однакова для всіх); при оновленні сторінки посеред фази не повторюється
    if (prevPhase.current === null ? play.phase === "prep_night" && play.day === 1 : prevPhase.current !== key) {
      const clips = phaseClips({ phase: play.phase, day: play.day, data: play.phaseData, speaker });
      if (clips) playVoice(clips);
    }
    if (prevPhase.current === null) {
      if (play.phase === "prep_night" && play.day === 1) playSound("start");
    } else if (prevPhase.current !== key) {
      if (play.phase === "news") playSound("news");
      else if (play.phase === "speech" && speaker === 7) playSound("james_bond"); // відсилка: промова гравця 007
      else if (play.phase === "voting") playSound("vote");
      else if (play.phase === "verdict_result") {
        const k = play.phaseData?.result?.kind;
        if (k === "exec") playSound("gallows");
        else if (k && k !== "no_nominees") playSound("protect");
      }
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

  // Фонова музика: грає лише під час ночі
  const musicOn = !play.finished && !play.paused && play.phase === "night";
  useEffect(() => {
    setMusicOn(musicOn);
  }, [musicOn]);
  useEffect(() => () => setMusicOn(false), []);

  // Автовихід у лобі після кінця гри (особиста пауза зупиняє відлік)
  const exitOffset = Date.parse(play.serverNow) - Date.now();
  const exitLeft = play.exit
    ? play.exit.paused
      ? play.exit.remainingMs ?? 0
      : Math.max(0, Date.parse(play.exit.endsAt) - (Date.now() + exitOffset))
    : 0;
  const iAmPaused = play.finished ? !!play.exit?.paused : play.players.find((p) => p.isMe)?.paused;
  const pausedList = play.players.filter((p) => p.paused).map((p) => `№${fmtSeat(p.seat)}`);

  async function act(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      reportError(e);
    }
    setBusy(false);
    onChanged();
  }

  // журнал: нові події зверху, старіші нижче; заголовок "— НІЧ 1 —" стоїть під подіями своєї доби
  const logItems = [];
  let cur = null;
  const pushHead = (c) =>
    logItems.push(
      <LogHead key={`h${c.period}-${c.day}`}>
        — {c.period === "night" ? "НІЧ" : "ДЕНЬ"} {c.day} —
      </LogHead>
    );
  for (const e of [...play.events].reverse()) {
    if (SECTION_RE.test(e.text)) {
      logItems.push(<LogHead key={e.id}>{e.text}</LogHead>);
      continue;
    }
    if (cur && (cur.period !== e.period || cur.day !== e.day)) pushHead(cur);
    cur = { period: e.period, day: e.day };
    logItems.push(
      <div key={e.id} style={{ color: toneColor(e.text) }}>
        {e.private && <Private>лише для вас</Private>}
        {e.text}
      </div>
    );
  }
  if (cur) pushHead(cur);

  // ---------- Екран подій ----------
  const tag = (x) => `№${fmtSeat(x)}`;
  const nomList = (arr) => (arr.length === 1 ? tag(arr[0]) : `${arr.slice(0, -1).map(tag).join(", ")} та ${tag(arr[arr.length - 1])}`);
  function newsText() {
    const causes = play.phaseData?.causes || [];
    const deaths = play.phaseData?.deaths || [];
    const saves = play.phaseData?.saves || [];
    const savedSeats = [...new Set(saves.map((s) => s.seat))];
    const saveText = saves.map((s) => `лікар врятував від ${s.by === "mafia" ? "мафії" : "маніяка"} гравця ${tag(s.seat)}`);
    if (!deaths.length) {
      if (savedSeats.length) return `Цієї ночі нічого не трапилось завдяки лікарю, який врятував гравця ${savedSeats.map(tag).join(", ")}`;
      return "Цієї ночі ніхто не загинув";
    }
    if (!causes.length) return [`Цієї ночі загинув гравець ${deaths.map(tag).join(", ")}`, ...saveText].join(", а ");
    const parts = causes.map((c) => {
      const by = c.by || [];
      if (by.includes("mafia") && by.includes("maniac")) return `мафія і маніяк вбили гравця ${tag(c.seat)}`;
      if (by.includes("maniac")) return `маніяк зарізав гравця ${tag(c.seat)}`;
      return `мафія застрелила гравця ${tag(c.seat)}`;
    });
    return `Цієї ночі ${[...parts, ...saveText].join(", а ")}`;
  }
  function tallyLines() {
    return (play.phaseData?.tally || []).map(
      (t) => `За страту ${tag(t.seat)} — ${t.voters.length > 1 ? "голоси віддали" : "голос віддав"} ${t.voters.map(tag).join(", ")}`
    );
  }
  function eventScreen() {
    const who = speaker != null ? tag(speaker) : "";
    switch (play.phase) {
      case "prep_night":
        return { head: "Приготуйтесь до ночі", main: "Місто засинає" };
      case "prep_morning":
        return { head: "Приготуйтесь до ранку", main: "Місто прокидається" };
      case "news":
        return { head: "Час новин", main: newsText() };
      case "lastword_pick":
        return {
          head: play.phaseData?.after === "vote" ? "Останнє слово страченого" : "Останнє слово загиблих",
          main: `Останнє слово надається гравцю ${who}`,
        };
      case "lastword":
        return {
          head: play.phaseData?.after === "vote" ? "Останнє слово страченого" : "Останнє слово загиблих",
          main: `Говорить гравець ${who}`,
        };
      case "verdict":
        return { head: "Вирок", main: "Голосування закінчено. Підрахунок голосів", lines: tallyLines() };
      case "verdict_result": {
        const r = play.phaseData?.result || {};
        let main = "";
        if (r.kind === "no_nominees") return { head: "Голосування", main: "Нікого не висунуто. Голосування не відбулось" };
        if (r.kind === "exec")
          main = r.viaMayor
            ? `Рівність голосів. Але згідно голосу мера гравця ${tag(r.seat)} засуджено до шибениці`
            : `Гравця ${tag(r.seat)} засуджено до шибениці`;
        else if (r.kind === "saved") main = `Гравця ${tag(r.seat)} врятовано адвокатом`;
        else if (r.kind === "tie") main = "Рівність голосів. Нікого не засуджено";
        else main = "Ніхто не проголосував. Нікого не засуджено";
        return { head: "Вирок", main, lines: tallyLines() };
      }
      case "prep_talk":
        return { head: "Промови та обговорення", main: "Починаються промови" };
      case "takefloor":
        return { head: "Промови та обговорення", main: `Слово надається гравцю ${who}` };
      case "speech": {
        const nm = dayInfo?.speakerNomination;
        return {
          head: "Промови та обговорення",
          main: `Говорить гравець ${who}`,
          sub: nm == null ? "" : nm === speaker ? `Гравець ${who} висунув себе` : `Гравець ${who} висунув гравця ${tag(nm)}`,
        };
      }
      case "discussion":
        return { head: play.day === 1 ? "Ознайомчий день" : "Промови та обговорення", main: "Загальне обговорення" };
      case "prep_vote": {
        const nn = play.phaseData?.nominees || [];
        return {
          head: "Голосування",
          main: nn.length ? `На голосування висунуто ${nn.length > 1 ? "гравців" : "гравця"} ${nomList(nn)}` : "Нікого не висунуто. Голосування не відбулось",
          sub: nn.length ? "Зробіть вірний вибір" : undefined,
        };
      }
      case "voting":
        return { head: "Голосування", main: me?.alive ? "Зробіть вірний вибір" : "Триває голосування" };
      default:
        return { head: info.title, main: info.sub };
    }
  }
  const actionMode =
    !play.finished && (!!voting?.open || !!dayInfo?.canTake || !!dayInfo?.canEnd || !!dayInfo?.canTakeLast || !!dayInfo?.canEndLast || (night?.kinds?.length > 0 && !!night?.open));
  const screen = eventScreen();

  // результат для мене: мафія / маніяк / мирні
  const myTeam = me ? (isMafiaRole(me.role) ? "mafia" : me.role === "maniac" ? "maniac" : "civilians") : null;
  const iWon =
    play.finished &&
    (play.winner === myTeam || (play.winner === "civilians" && myTeam === "maniac"));
  const myResult = !play.finished
    ? ""
    : play.winner === "draw"
      ? "Нічия."
      : iWon
        ? "Ви перемогли!"
        : "Ви програли.";
  // розкриття карт: після кінця гри іконки по черзі перевертаються з №1 до останнього
  // після останньої промови (чи відмови останнього) мікрофони ще ~1,5 с лишаються на місці — видно, що вирішив останній
  const [micGrace, setMicGrace] = useState(false);
  const prevPhaseRef = useRef(play.phase);
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = play.phase;
    if (play.phase === "discussion" && (prev === "takefloor" || prev === "speech")) {
      setMicGrace(true);
      const t = setTimeout(() => setMicGrace(false), 1500);
      return () => clearTimeout(t);
    }
    setMicGrace(false);
  }, [play.phase]);
  const [finishOpen, setFinishOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [bloodSeats, setBloodSeats] = useState(null); // ховер на петлі: хто голосував проти повішеного
  const [revealed, setRevealed] = useState(!!play.finished);
  useEffect(() => {
    if (!play.finished || revealed) return;
    const t = setTimeout(() => setRevealed(true), 1500);
    return () => clearTimeout(t);
  }, [play.finished, revealed]);
  const flipOrder = new Map(
    [...play.players]
      .filter((x) => !(x.isMe || (isMafiaRole(me?.role) && isMafiaRole(x.role)) || (x.seenRole && x.seenRole === x.role)))
      .sort((a, b) => a.seat - b.seat)
      .map((x, i) => [x.seat, i])
  );
  const [showFinale, setShowFinale] = useState(0);
  const wasFinished = useRef(play.finished);
  useEffect(() => {
    if (play.finished && !wasFinished.current) {
      playSound("victory");
      const wc = winClips(play.winner);
      if (wc) setTimeout(() => playVoice(wc), 1200);
      // тримаємо вікно, поки не перевернуться всі картки з ролями (старт 1,5 с + 0,8 с на картку + 0,7 с оберт) + 5 с після відкриття всіх ролей
      const ms = Math.max(FINALE_MIN_MS, 1500 + Math.max(0, flipOrder.size - 1) * 800 + 700 + 5000);
      setShowFinale(ms);
      setTimeout(() => setShowFinale(0), ms + 100);
    }
    wasFinished.current = play.finished;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play.finished]);

  const allies = play.players.filter((p) => !p.isMe && p.role && isMafiaRole(p.role));

  return (
    <Screen>
      {showFinale > 0 && <Finale winner={play.winner} ms={showFinale} />}
      <Strip $perRow={perRow}>
        {play.players.map((p) => {
          const mate = !p.isMe && !!p.role && isMafiaRole(me?.role) && isMafiaRole(p.role);
          const out = !p.alive;
          const fill = p.isMe ? "#3a3220" : mate ? "#3a2326" : "#2b2e33";
          const stroke = p.isMe ? theme.accent : mate ? "#c0544f" : "#454a52";
          const pick_ = canPick(p);
          const dim = !!armed && !pick_ && p.alive;
          const compact = n > 10;
          const grayV = out || dim;
          const fadeV = out ? 0.5 : dim ? 0.4 : p.offline ? 0.55 : 0;

          // тимчасові статуси (угорі): приціл/мій вибір ночі, бюлетень, мікрофон
          const top = [];
          for (const kind of pending[p.seat] || []) {
            top.push({ src: KIND_ICON[kind], bg: C_YELLOW, border: C_DARK, title: ACTION_KINDS[kind].label });
          }
          if (!out && ballotSet.has(p.seat)) {
            top.push({ src: "/status/ballot.png", bg: C_YELLOW, border: C_DARK, title: "Висунутий на голосування" });
          }
          const lastQ = play.phase === "lastword_pick" || play.phase === "lastword";
          if (lastQ) {
            if (speaker === p.seat && play.phase === "lastword")
              top.push({ src: "/status/mic.png", bg: C_YELLOW, border: C_DARK, title: "Говорить" });
            else if (spokeSet.has(p.seat))
              top.push({ src: "/status/mic.png", bg: C_GREEN, border: C_DARK, title: "Уже виступив(ла)" });
            else if (skippedSet.has(p.seat))
              top.push({ src: "/status/mic.png", bg: C_PINK, border: C_DARK, title: "Відмовився(лась) від слова" });
          } else if (speaker === p.seat && play.phase === "speech") {
            top.push({ src: "/status/mic.png", bg: C_YELLOW, border: C_DARK, title: "Говорить" });
          } else if (!out && spokeSet.has(p.seat) && (play.phase === "takefloor" || play.phase === "speech" || micGrace)) {
            top.push({ src: "/status/mic.png", bg: C_GREEN, border: C_DARK, title: "Уже виступив(ла)" });
          } else if (!out && skippedSet.has(p.seat) && (play.phase === "takefloor" || play.phase === "speech" || micGrace)) {
            top.push({ src: "/status/mic.png", bg: C_PINK, border: C_DARK, title: "Не взяв(ла) слово" });
          }
          // постійні статуси (унизу): як загинув (бачать усі) + мої дії над цим гравцем
          const bottom = (p.deathCause || []).map((c) => ({
            src: DEATH_ICON[c],
            bg: C_YELLOW,
            border: C_RED,
            title: c === "vote" && p.votedBy?.length ? `${DEATH_TITLE[c]} (наведіть, щоб побачити, хто голосував)` : DEATH_TITLE[c],
            voters: c === "vote" && p.votedBy?.length ? p.votedBy : null,
          }));
          for (const m of (play.marks || []).filter((x) => x.seat === p.seat)) {
            bottom.push(
              m.ok
                ? {
                    src: KIND_ICON[m.kind],
                    bg: C_YELLOW,
                    border: m.hit ? "#2e9e5b" : KIND_BORDER[m.kind], // перевірка знайшла ціль — зелений, не знайшла — синій
                    title: m.hit ? `${MARK_DONE[m.kind]}: знайдено` : `${MARK_DONE[m.kind]}: не підтвердилось`,
                  }
                : { src: KIND_ICON[m.kind], bg: "#6b7078", border: "#8d939c", gray: true, title: `${MARK_DONE[m.kind]}: безуспішно` }
            );
          }
          return (
            <Cell
              key={p.seat}
              $pick={pick_}
              onClick={() => pick(p)}
              style={pick_ ? { cursor: "pointer", outline: `2px dashed ${theme.accent}`, outlineOffset: 4, borderRadius: 14 } : undefined}
            >
              <Nick title={p.name} $fade={fadeV} $gray={grayV}>{p.name}</Nick>
              <Num $me={p.isMe} $compact={compact} $fade={fadeV} $gray={grayV}>№ {fmtSeat(p.seat)}</Num>
              <Icon $me={p.isMe} $mate={mate} $compact={compact} $blood={!!bloodSeats && bloodSeats.includes(p.seat)}>
                <FaceWrap $fade={fadeV} $gray={grayV}>
                  <PlayerFace
                    p={p}
                    known={p.isMe || mate}
                    finished={play.finished}
                    revealed={revealed}
                    flipIndex={flipOrder.get(p.seat) ?? 0}
                    fill={fill}
                    stroke={stroke}
                  />
                </FaceWrap>
                {top.length > 0 && (
                  <StatusRow $top>
                    {top.map((t, i) => (
                      <StatusCircle key={i} s={t} compact={compact} />
                    ))}
                  </StatusRow>
                )}
                {bottom.length > 0 && (
                  <StatusRow>
                    {bottom.map((t, i) => (
                      <StatusCircle key={i} s={t} compact={compact} onHover={setBloodSeats} />
                    ))}
                  </StatusRow>
                )}
                {out && <DeadMark src="/status/out.png" alt="" />}
                {!out && voting && voting.votersVisible && voting.nominees.includes(p.seat) && (
                  <Circle
                    $bg={C_YELLOW}
                    $border={C_VOTES}
                    $compact={compact}
                    title="Голосів"
                    style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 4, pointerEvents: "none" }}
                  >
                    {voting.voters[p.seat]?.length ?? 0}
                  </Circle>
                )}
                {!out && p.paused && <Badge $bg={C_YELLOW} title="Пауза"><img src="/status/pause.png" alt="" /></Badge>}
                {!out && p.offline && !p.paused && speaker !== p.seat && (
                  <Badge $bg="#9a9a9a" title="Не в мережі"><img src="/status/offline.png" alt="" /></Badge>
                )}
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
          {me?.isMayor && me.role !== "mayor" && (
            <div style={{ color: theme.accent, fontSize: 14, marginTop: -4 }}>і Мер міста</div>
          )}
          <Portrait>
            {me?.role ? <RolePortrait role={me.role} dead={!me.alive} /> : "портрет ролі"}
            {me?.role && !me.alive && <DeadMark src="/status/out.png" alt="" />}
          </Portrait>
          {me?.seat != null && (
            <div style={{ fontFamily: "var(--font-playfair), serif", fontSize: 22, color: theme.text }}>
              № {fmtSeat(me.seat)}
            </div>
          )}
          {!play.finished && isMafiaRole(me?.role) && allies.length > 0 && (
            <div style={{ fontSize: 14, color: theme.muted }}>
              Ваші спільники:
              <div style={{ color: theme.text, marginTop: 2 }}>
                {allies.map((t, i) => (
                  <span key={t.seat} style={{
                      opacity: t.alive ? 1 : 0.6,
                      textDecoration: t.alive ? "none" : "line-through",
                      textDecorationColor: C_RED,
                      textDecorationThickness: "1px",
                    }}>
                    {i ? ", " : ""}№{fmtSeat(t.seat)}
                    {t.role === "boss" ? " (Бос)" : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
        </RoleBox>
        <Actions>
          <div style={{ color: theme.muted, fontSize: 13 }}>{play.finished ? "Результат гри" : actionMode ? "Ваші доступні дії" : "Екран подій"}</div>
          {play.finished ? (
            <>
              <NewsHead>{WINNER_TEXT[play.winner] || "Гру завершено."}</NewsHead>
              <div style={{ fontSize: 18 }}>{myResult}</div>
              <RolesList>
                <div style={{ color: theme.muted }}>Ролі:</div>
                {ROLE_GROUPS.map((g) => {
                  const list = play.players
                    .filter((p) => g.keys.includes(p.role))
                    .sort((x, y) => x.seat - y.seat);
                  if (!list.length) return null;
                  return (
                    <div key={g.label}>
                      <b>{g.label}</b> — {list.length > 1 ? "номери" : "номер"}{" "}
                      {list.map((p, i) => (
                        <span key={p.seat}>
                          {i ? ", " : ""}№{fmtSeat(p.seat)}
                          {p.role === "boss" ? " (Бос)" : ""}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </RolesList>
            </>
          ) : voting?.open ? (
            <>
              <CardRow>
                <ActionCard
                  name="vote"
                  icon="🗳"
                  title="Голосувати"
                  value={voting.myVote != null ? `№ ${fmtSeat(voting.myVote)}` : null}
                  armed={armed === "vote"}
                  disabled={busy}
                  onClick={() => setArmed(armed === "vote" ? null : "vote")}
                />
                <ActionCard
                  name="abstain"
                  icon="✋"
                  title="Утриматись"
                  value={voting.myAbstain ? "утримався" : null}
                  disabled={busy}
                  onClick={abstain}
                />
              </CardRow>
              <div style={{ color: theme.muted, fontSize: 13 }}>
                {armed === "vote"
                  ? "Натисніть на кандидата зверху. Обрати іншого — голос переміститься."
                  : voting.myAbstain
                    ? "Ви утрималися. Можна передумати й проголосувати до кінця голосування."
                    : voting.myVote != null
                    ? "Ваш голос враховано. Щоб змінити, натисніть кнопку голосувань й оберіть іншого кандидата."
                    : "Натисніть кнопку голосувань, потім оберіть кандидата. Не проголосували — голос пропущено."}
              </div>
              <div style={{ color: theme.muted, fontSize: 13 }}>Висунуто: {voting.nominees.map(tag).join(", ")}</div>
            </>
          ) : dayInfo?.canTake ? (
            <>
              <CardRow>
                <ActionCard name="take_floor" icon="🎤" title="Взяти слово" armed disabled={busy} onClick={() => dayAction("take_floor")} />
                <ActionCard name="refuse" icon="🚫" title="Відмовитись" disabled={busy} onClick={() => dayAction("refuse_floor")} />
              </CardRow>
              <div style={{ color: theme.muted, fontSize: 13 }}>
                Ваша черга. Натисніть, поки йде таймер, — інакше промову буде пропущено.
              </div>
            </>
          ) : dayInfo?.canTakeLast ? (
            <>
              <CardRow>
                <ActionCard name="take_floor" icon="🎤" title="Взяти останнє слово" armed disabled={busy} onClick={() => dayAction("take_last")} />
                <ActionCard name="refuse" icon="🚫" title="Відмовитись від останнього слова" disabled={busy} onClick={() => dayAction("refuse_last")} />
              </CardRow>
              <div style={{ color: theme.muted, fontSize: 13 }}>
                Це ваше останнє слово. Не встигнете обрати — буде відмова.
              </div>
            </>
          ) : dayInfo?.canEndLast ? (
            <>
              <CardRow>
                <ActionCard name="end_speech" icon="⏹" title="Закінчити слово" disabled={busy} onClick={() => dayAction("end_speech")} />
              </CardRow>
            </>
          ) : dayInfo?.canEnd ? (
            <>
              <CardRow>
                <ActionCard
                  name="nominate"
                  icon="🚩"
                  title="Висунути кандидатуру"
                  value={dayInfo.myNomination != null ? `№ ${fmtSeat(dayInfo.myNomination)}` : null}
                  armed={armed === "nominate"}
                  disabled={busy}
                  onClick={() => setArmed(armed === "nominate" ? null : "nominate")}
                />
                <ActionCard name="end_speech" icon="⏹" title="Закінчити промову" disabled={busy} onClick={() => dayAction("end_speech")} />
              </CardRow>
              <div style={{ color: theme.muted, fontSize: 13 }}>
                {armed === "nominate"
                  ? "Натисніть на гравця зверху (можна й на себе). Натиснути на обраного ще раз — зняти висування."
                  : "Висувати можна під час своєї промови; вибір можна змінити до її кінця."}
              </div>
            </>
          ) : night?.kinds?.length > 0 && night.open ? (
            <>
              <CardRow>
                {night.kinds.map((kind) => {
                  const chosen = night.mine?.[kind];
                  return (
                    <ActionCard
                      key={kind}
                      name={kind}
                      icon={ACTION_KINDS[kind].mark}
                      title={ACTION_KINDS[kind].label}
                      value={chosen != null ? `№ ${fmtSeat(chosen)}` : null}
                      armed={armed === kind}
                      disabled={busy}
                      onClick={() => setArmed(armed === kind ? null : kind)}
                    />
                  );
                })}
              </CardRow>
              <div style={{ color: theme.muted, fontSize: 13 }}>
                {armed
                  ? "Натисніть на гравця зверху. Натиснути на обраного ще раз — скасувати вибір."
                  : "Оберіть дію, потім гравця. Вибір можна змінити до кінця ночі; не обрали — дію пропущено."}
              </div>
            </>
          ) : play.phase === "night" ? (
            <NightScene>
              <img src="/scenes/night_city.svg" alt="" />
              <div className="caption">
                <b>Місто спить…</b>
                {play.day === 1 ? (isMafiaRole(me?.role) ? "Ознайомча ніч. Мафія знайомиться" : "Ознайомча ніч") : ""}
              </div>
            </NightScene>
          ) : (
            <InfoCard>
              <div className="head">{screen.head}</div>
              <div className="body">
                <div className="main" key={screen.main}>
                  {screen.main}
                </div>
                {screen.lines?.length > 0 && (
                  <div className="sub">
                    {screen.lines.map((l) => (
                      <div key={l}>{l}</div>
                    ))}
                  </div>
                )}
                {screen.sub !== undefined && (
                  <div className="sub">
                    <Typewriter text={screen.sub} />
                  </div>
                )}
              </div>
            </InfoCard>
          )}
          {error && <ErrorText>{error}</ErrorText>}
        </Actions>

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
          {play.finished ? (
            <>
              {play.exit && (
                <div style={{ color: theme.muted, fontSize: 13 }}>
                  {play.exit.paused ? "Автовихід на паузі" : `Автовихід у лобі через ${fmtTime(exitLeft)}`}
                </div>
              )}
              <Button $primary onClick={() => act(() => post("/api/games/leave"))} style={{ width: "100%" }}>
                До лобі
              </Button>
              <CopyLogButton events={play.events} style={{ width: "100%" }} />
              <Button
                disabled={busy}
                onClick={() => act(() => post("/api/game/pause", { on: !iAmPaused }))}
                style={{ width: "100%" }}
              >
                {iAmPaused ? "Зняти паузу" : "Пауза"}
              </Button>
            </>
          ) : (
            <>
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
              {play.host && (
                <Button onClick={() => setFinishOpen(true)} style={{ width: "100%" }}>
                  Завершити гру
                </Button>
              )}
              <Button onClick={() => setRulesOpen(true)} style={{ width: "100%" }}>
                Правила
              </Button>
            </>
          )}
          {error && <ErrorText>{error}</ErrorText>}
        </PhaseBox>
      </Middle>

      <Bottom>
        <LogBox>
          <div style={{ fontFamily: "var(--font-playfair), serif", fontSize: 17, textAlign: "center" }}>Лог гри</div>
          <LogScroll>
            {logItems}
          </LogScroll>
        </LogBox>
      </Bottom>

      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
      {finishOpen && (
        <Overlay>
          <Dialog>
            <DialogTitle>Завершити гру достроково?</DialogTitle>
            <div>Оберіть переможця: гра одразу перейде до відкриття ролей і привітання.</div>
            <Button disabled={busy} onClick={() => finishNow("mafia")}>
              Перемогла мафія
            </Button>
            <Button disabled={busy} onClick={() => finishNow("civilians")}>
              Перемогли мирні жителі
            </Button>
            {play.host?.maniac && (
              <Button disabled={busy} onClick={() => finishNow("maniac")}>
                Суперперемога маніяка
              </Button>
            )}
            <Row>
              <Button onClick={() => setFinishOpen(false)}>Скасувати</Button>
            </Row>
          </Dialog>
        </Overlay>
      )}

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
