"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { post } from "@/lib/api";
import { theme } from "@/lib/theme";
import { getVolume, setVolume, getMusicVolume, setMusicVolume, getVoiceVolume, setVoiceVolume, isMuted, setMuted, play } from "@/lib/sound";
import { validateName, validatePassword } from "@/lib/validation";
import { Overlay, Dialog, DialogTitle, Row, Button, ErrorText } from "./ui";

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 14px;
  border-bottom: 1px solid #2d3348;
  &:last-of-type {
    border-bottom: 0;
  }
  h3 {
    margin: 0;
    font-size: 15px;
    color: ${theme.accent};
  }
`;

const Input = styled.input`
  background: ${theme.panelDark};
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

const Ok = styled.span`
  color: ${theme.green};
  font-size: 14px;
`;

export default function SettingsModal({ user, onClose, onNameChanged }) {
  const [name, setName] = useState(user.name);
  const [nameMsg, setNameMsg] = useState(null); // { ok, text }
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [passMsg, setPassMsg] = useState(null);
  const [vol, setVol] = useState(35);
  const [mvol, setMvol] = useState(30);
  const [vvol, setVvol] = useState(30);
  const [muted, setMutedState] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setVol(Math.round(getVolume() * 100));
    setMvol(Math.round(getMusicVolume() * 100));
    setVvol(Math.round(getVoiceVolume() * 100));
    setMutedState(isMuted());
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function saveName() {
    const e = validateName(name);
    if (e) return setNameMsg({ ok: false, text: e });
    setBusy(true);
    try {
      await post("/api/account/name", { name });
      setNameMsg({ ok: true, text: "Ім'я збережено" });
      onNameChanged();
    } catch (err) {
      setNameMsg({ ok: false, text: err.message });
    }
    setBusy(false);
  }

  async function savePassword() {
    const e = validatePassword(next);
    if (e) return setPassMsg({ ok: false, text: e });
    if (next !== next2) return setPassMsg({ ok: false, text: "Паролі не збігаються" });
    setBusy(true);
    try {
      await post("/api/account/password", { current: cur, next });
      setPassMsg({ ok: true, text: "Пароль змінено" });
      setCur("");
      setNext("");
      setNext2("");
    } catch (err) {
      setPassMsg({ ok: false, text: err.message });
    }
    setBusy(false);
  }

  return (
    <Overlay onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Dialog $width="480px">
        <DialogTitle>Налаштування</DialogTitle>

        <Section>
          <h3>Ім'я</h3>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
          {nameMsg && (nameMsg.ok ? <Ok>{nameMsg.text}</Ok> : <ErrorText>{nameMsg.text}</ErrorText>)}
          <Button disabled={busy} onClick={saveName} style={{ alignSelf: "flex-start" }}>
            Зберегти ім'я
          </Button>
        </Section>

        <Section>
          <h3>Google</h3>
          {user.googleLinked ? (
            <div style={{ fontSize: 14 }}>
              Привʼязано{user.email ? `: ${user.email}` : ""}. Можна входити через «Увійти через Google».
            </div>
          ) : (
            <>
              <div style={{ fontSize: 14, color: theme.muted }}>
                Привʼяжіть Google-акаунт, щоб входити без пароля. Ігри й історія збережуться.
              </div>
              <Button as="a" href="/api/auth/google/start?mode=link" style={{ alignSelf: "flex-start", textDecoration: "none" }}>
                Привʼязати Google
              </Button>
            </>
          )}
        </Section>

        {user.hasPassword && (
        <Section>
          <h3>Пароль</h3>
          <Input type="password" placeholder="Поточний пароль" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
          <Input type="password" placeholder="Новий пароль" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          <Input type="password" placeholder="Повторіть новий пароль" value={next2} onChange={(e) => setNext2(e.target.value)} autoComplete="new-password" />
          {passMsg && (passMsg.ok ? <Ok>{passMsg.text}</Ok> : <ErrorText>{passMsg.text}</ErrorText>)}
          <Button disabled={busy} onClick={savePassword} style={{ alignSelf: "flex-start" }}>
            Змінити пароль
          </Button>
        </Section>
        )}

        <Section>
          <h3>Звук</h3>
          <div style={{ fontSize: 14, color: theme.muted }}>Гучність фонової музики</div>
          <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input
              type="range"
              min="0"
              max="100"
              value={mvol}
              style={{ flex: 1 }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMvol(v);
                setMusicVolume(v / 100);
              }}
            />
            <span style={{ width: 44, textAlign: "right" }}>{mvol}%</span>
          </label>
          <div style={{ fontSize: 14, color: theme.muted }}>Гучність голосу</div>
          <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input
              type="range"
              min="0"
              max="100"
              value={vvol}
              style={{ flex: 1 }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVvol(v);
                setVoiceVolume(v / 100);
              }}
            />
            <span style={{ width: 44, textAlign: "right" }}>{vvol}%</span>
          </label>
          <div style={{ fontSize: 14, color: theme.muted }}>Гучність ефектів</div>
          <label style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input
              type="range"
              min="0"
              max="100"
              value={vol}
              style={{ flex: 1 }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVol(v);
                setVolume(v / 100);
              }}
              onPointerUp={() => play("select")}
            />
            <span style={{ width: 44, textAlign: "right" }}>{vol}%</span>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={muted}
              onChange={(e) => {
                setMutedState(e.target.checked);
                setMuted(e.target.checked);
              }}
            />
            Вимкнути звук
          </label>
        </Section>

        <Row>
          <Button $primary onClick={onClose}>
            Закрити
          </Button>
        </Row>
      </Dialog>
    </Overlay>
  );
}
