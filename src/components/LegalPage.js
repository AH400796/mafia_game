"use client";

import Link from "next/link";
import styled from "styled-components";
import { theme } from "@/lib/theme";

const Wrap = styled.main`
  max-width: 760px;
  margin: 0 auto;
  padding: 40px 20px 60px;
  line-height: 1.6;
  h1 {
    font-family: var(--font-playfair), serif;
    color: ${theme.accent};
    margin: 0 0 6px;
  }
  h2 {
    color: ${theme.accent};
    font-size: 18px;
    margin: 28px 0 8px;
  }
  p,
  li {
    color: ${theme.text};
    font-size: 15px;
  }
  .muted {
    color: ${theme.muted};
    font-size: 13px;
  }
  a {
    color: ${theme.accent};
  }
`;

export default function LegalPage({ title, updated, children }) {
  return (
    <Wrap>
      <Link href="/">← На головну</Link>
      <h1>{title}</h1>
      <div className="muted">Оновлено: {updated}</div>
      {children}
    </Wrap>
  );
}
