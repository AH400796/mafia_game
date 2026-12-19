"use client";

import { useState } from "react";
import { Button } from "./ui";
import { logToText, copyText } from "@/lib/logText";

export default function CopyLogButton({ events, style }) {
  const [state, setState] = useState("");
  async function click() {
    const ok = await copyText(logToText(events));
    setState(ok ? "Скопійовано!" : "Не вдалося скопіювати");
    setTimeout(() => setState(""), 2500);
  }
  return (
    <Button onClick={click} style={style}>
      {state || "Копіювати лог"}
    </Button>
  );
}
