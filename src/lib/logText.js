// Текст журналу гри для копіювання: від початку до кінця, із заголовками «— ДЕНЬ 1 —».
// Приватні записи позначаються «[приватне повідомлення]».
export function logToText(events) {
  const lines = [];
  let last = "";
  for (const e of events || []) {
    const key = `${e.period}-${e.day}`;
    if (key !== last) {
      if (lines.length) lines.push("");
      lines.push(`— ${e.period === "night" ? "НІЧ" : "ДЕНЬ"} ${e.day} —`);
      last = key;
    }
    if (/^— .+ —$/.test(e.text)) {
      lines.push("", e.text);
      continue;
    }
    lines.push(`${e.private ? "[приватне повідомлення] " : ""}${e.text}`);
  }
  return lines.join("\n");
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
