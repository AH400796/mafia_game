"use client";

import Link from "next/link";
import { theme } from "@/lib/theme";
import useSWR from "swr";
import { fetcher } from "@/lib/api";

// Посилання на політику й умови: лише на головній (гість або лобі без гри); у створенні гри та в грі — порожньо.
export default function LegalFooter({ loggedIn }) {
  const { data } = useSWR(loggedIn ? "/api/lobby/state" : null, fetcher);
  if (loggedIn && (!data || data.game)) return null;
  return (
    <footer style={{ textAlign: "center", padding: "16px 12px", fontSize: 13, opacity: 0.7 }}>
      <Link style={{ color: theme.muted, fontSize: 14 }} href="/privacy">Політика конфіденційності</Link> · <Link style={{ color: theme.muted, fontSize: 14 }} href="/terms">Умови користування</Link>
    </footer>
  );
}
