"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { fetcher, post } from "@/lib/api";
import { theme } from "@/lib/theme";
import { TIMER_DEFS, DEFAULT_TIMERS, validateTimers } from "@/lib/gameConfig";
import { Overlay, Dialog, DialogTitle, Row, Button, ErrorText } from "./ui";

const Table = styled.div`
  border: 1px solid #2d3348;
  border-radius: 12px;
  overflow: hidden;
`;

const Line = styled.label`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  min-height: 46px;
  padding: 0 14px;
  border-bottom: 1px solid #2d3348;
  font-size: 14px;
  &:last-child {
    border-bottom: 0;
  }
  small {
    color: ${theme.muted};
    margin-left: 6px;
  }
`;

const Num = styled.input`
  width: 84px;
  height: 34px;
  border: 1px solid #3a4260;
  border-radius: 8px;
  background: ${theme.bg};
  color: ${theme.text};
  text-align: center;
  font-size: 14px;
`;

const Link = styled.button`
  background: none;
  border: 0;
  color: ${theme.accent};
  text-decoration: underline;
  font-size: 14px;
  align-self: flex-start;
`;

export default function TimersModal({ onClose }) {
  const [vals, setVals] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetcher("/api/settings/timers")
      .then((d) => setVals(d.timers))
      .catch(() => setError("Не вдалося завантажити налаштування"));
  }, []);

  async function save() {
    const v = validateTimers(vals);
    if (v.error) return setError(v.error);
    setBusy(true);
    setError("");
    try {
      await post("/api/settings/timers", { timers: v.timers });
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Overlay>
      <Dialog $width="560px">
        <DialogTitle>Налаштування тривалості фаз</DialogTitle>
        <div style={{ color: theme.muted, fontSize: 13 }}>
          Значення спільні для всього сайту й зберігаються до наступної зміни. Усі часи в секундах.
        </div>
        {vals && (
          <Table>
            {TIMER_DEFS.map((d) => (
              <Line key={d.key}>
                <span>
                  {d.label}
                  <small>
                    {d.min}–{d.max}
                  </small>
                </span>
                <Num
                  type="number"
                  value={vals[d.key]}
                  onChange={(e) => setVals({ ...vals, [d.key]: e.target.value })}
                />
              </Line>
            ))}
          </Table>
        )}
        <Link type="button" onClick={() => setVals({ ...DEFAULT_TIMERS })}>
          Скинути до стандартних
        </Link>
        {error && <ErrorText>{error}</ErrorText>}
        <Row>
          <Button onClick={onClose}>Скасувати</Button>
          <Button $primary disabled={busy || !vals} onClick={save}>
            Змінити
          </Button>
        </Row>
      </Dialog>
    </Overlay>
  );
}
