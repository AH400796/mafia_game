"use client";

import styled from "styled-components";
import { theme } from "@/lib/theme";

export const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 9, 14, 0.75);
  padding: 16px;
`;

export const Dialog = styled.div`
  width: 100%;
  max-width: ${(p) => p.$width || "440px"};
  background: ${theme.panel};
  border: 1px solid ${theme.accent};
  border-radius: 12px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

export const DialogTitle = styled.h2`
  margin: 0;
  font-family: var(--font-playfair), serif;
  color: ${theme.accent};
  font-size: 26px;
`;

export const Row = styled.div`
  display: flex;
  gap: 12px;
  justify-content: flex-end;
`;

export const Button = styled.button`
  background: ${(p) => (p.$primary ? theme.accent : "transparent")};
  color: ${(p) => (p.$primary ? "#12141c" : theme.accent)};
  border: 1px solid ${theme.accent};
  border-radius: 8px;
  padding: 10px 22px;
  font-size: 16px;
  font-weight: ${(p) => (p.$primary ? 600 : 400)};
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
   &:hover {
    background: ${theme.accent};
    color: #12141c;
  }

`;

export const ErrorText = styled.p`
  margin: 0;
  color: ${theme.red};
  font-size: 14px;
`;
