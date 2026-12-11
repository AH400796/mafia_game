"use client";

import { createGlobalStyle } from "styled-components";
import { theme } from "./theme";

export default createGlobalStyle`
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-height: 100%; }
  body {
    background: ${theme.bg};
    color: ${theme.text};
    font-family: var(--font-inter), system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  button { font-family: inherit; cursor: pointer; }
`;
