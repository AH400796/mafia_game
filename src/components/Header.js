"use client";

import styled from "styled-components";
import { theme } from "@/lib/theme";

// compact=true — вузька шапка в грі (~100 px), інакше ~190 px.
const Bar = styled.header`
  display: flex;
  align-items: flex-end; /* малюнок "стоїть" на нижньому краї шапки */
  justify-content: space-between;
  height: ${(p) => (p.$compact ? "100px" : "190px")};
  padding: 0 32px;
  background: linear-gradient(180deg, #1a1d29 0%, #12141c 100%);
  border-bottom: 2px solid ${theme.accent};
  overflow: hidden;
`;

const Art = styled.img`
  display: block;
  height: ${(p) => (p.$compact ? "90px" : "180px")};
  width: auto;
`;

const User = styled.div`
  align-self: center;
  text-align: right;
  line-height: 1.5;
  color: ${theme.text};
`;

const Logout = styled.button`
  margin-left: 12px;
  background: transparent;
  color: ${theme.accent};
  border: 1px solid ${theme.accent};
  border-radius: 6px;
  padding: 4px 12px;
`;

// user: { login, id, name } або null для гостя.
export default function Header({ user = null, compact = false, onLogout }) {
  const art = compact ? "/header/header-art-small" : "/header/header-art";
  return (
    <Bar $compact={compact}>
      <Art
        $compact={compact}
        src={`${art}.png`}
        srcSet={`${art}.png 1x, ${art}@2x.png 2x`}
        alt="Мафія"
      />
      {user && (
        <User>
          <strong>{user.login}</strong> · ID {String(user.id).padStart(6, "0")} · {user.name}
          <Logout onClick={onLogout}>Вихід</Logout>
        </User>
      )}
    </Bar>
  );
}
