"use client";

import styled from "styled-components";
import { theme } from "@/lib/theme";

const Bar = styled.header`
  display: flex;
  align-items: flex-end; /* малюнок "стоїть" на нижньому краї шапки */
  justify-content: space-between;
  height: 125px;
  padding: 0 32px;
  background: linear-gradient(180deg, #1a1d29 0%, #12141c 100%);
  border-bottom: 2px solid ${theme.accent};
  overflow: hidden;
`;

const Art = styled.img`
  display: block;
  height: 117px;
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
export default function Header({ user = null, onLogout }) {
  const art = "/header/header-art";
  return (
    <Bar>
      <Art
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
