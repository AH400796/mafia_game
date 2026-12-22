"use client";

import { useEffect, useState } from "react";
import styled from "styled-components";
import { theme } from "@/lib/theme";
import { validateLogin, validatePassword, validateName } from "@/lib/validation";

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 9, 14, 0.75);
  padding: 16px;
`;

const Box = styled.form`
  width: 100%;
  max-width: 420px;
  background: ${theme.panel};
  border: 1px solid ${theme.accent};
  border-radius: 12px;
  padding: 28px 28px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const Title = styled.h2`
  margin: 0 0 4px;
  font-family: var(--font-playfair), serif;
  color: ${theme.accent};
  font-size: 28px;
`;

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 14px;
  color: ${theme.muted};
`;

const Input = styled.input`
  background: ${theme.panelDark};
  border: 1px solid ${(p) => (p.$error ? theme.red : "#2c3248")};
  border-radius: 8px;
  padding: 10px 12px;
  color: ${theme.text};
  font-size: 16px;
  &:focus {
    outline: none;
    border-color: ${theme.accent};
  }
`;

const Err = styled.span`
  color: ${theme.red};
  font-size: 13px;
`;

const Submit = styled.button`
  margin-top: 6px;
  background: ${theme.accent};
  color: #12141c;
  border: 0;
  border-radius: 8px;
  padding: 12px;
  font-size: 16px;
  font-weight: 600;
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const Or = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  color: ${theme.muted};
  font-size: 13px;
  &::before,
  &::after {
    content: "";
    flex: 1;
    height: 1px;
    background: #2c3248;
  }
`;

const GoogleBtn = styled.a`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: #fff;
  color: #1f1f1f;
  border-radius: 8px;
  padding: 11px;
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  &:hover {
    background: #f1f1f1;
  }
`;

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.5l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

const Switch = styled.button`
  background: none;
  border: 0;
  color: ${theme.accent};
  font-size: 14px;
  text-decoration: underline;
  align-self: center;
`;

// mode: "login" | "register"
export default function AuthModal({ initialMode, onClose, onSuccess }) {
  const [mode, setMode] = useState(initialMode);
  const [f, setF] = useState({ login: "", name: "", password: "", password2: "" });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const isReg = mode === "register";

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  function switchMode() {
    setMode(isReg ? "login" : "register");
    setErrors({});
  }

  async function submit(e) {
    e.preventDefault();
    if (loading) return;

    if (isReg) {
      const local = {};
      const eL = validateLogin(f.login.trim());
      const eN = validateName(f.name);
      const eP = validatePassword(f.password);
      if (eL) local.login = eL;
      if (eN) local.name = eN;
      if (eP) local.password = eP;
      else if (f.password !== f.password2) local.password2 = "Паролі не збігаються";
      if (Object.keys(local).length) return setErrors(local);
    }

    setLoading(true);
    setErrors({});
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: f.login, name: f.name, password: f.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return onSuccess();
      setErrors(data.errors || { form: "Помилка. Спробуйте ще раз" });
    } catch {
      setErrors({ form: "Немає зв'язку з сервером" });
    }
    setLoading(false);
  }

  return (
    <Overlay onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Box onSubmit={submit} noValidate>
        <Title>{isReg ? "Реєстрація" : "Вхід"}</Title>

        <Field>
          Логін
          <Input value={f.login} onChange={set("login")} $error={errors.login} autoFocus autoComplete="username" />
          {errors.login && <Err>{errors.login}</Err>}
        </Field>

        {isReg && (
          <Field>
            Ім'я
            <Input value={f.name} onChange={set("name")} $error={errors.name} autoComplete="name" />
            {errors.name && <Err>{errors.name}</Err>}
          </Field>
        )}

        <Field>
          Пароль
          <Input
            type="password"
            value={f.password}
            onChange={set("password")}
            $error={errors.password}
            autoComplete={isReg ? "new-password" : "current-password"}
          />
          {errors.password && <Err>{errors.password}</Err>}
        </Field>

        {isReg && (
          <Field>
            Повторіть пароль
            <Input
              type="password"
              value={f.password2}
              onChange={set("password2")}
              $error={errors.password2}
              autoComplete="new-password"
            />
            {errors.password2 && <Err>{errors.password2}</Err>}
          </Field>
        )}

        {errors.form && <Err>{errors.form}</Err>}

        <Submit type="submit" disabled={loading}>
          {loading ? "Зачекайте…" : isReg ? "Зареєструватися" : "Увійти"}
        </Submit>
        <Or>або</Or>
        <GoogleBtn href={`/api/auth/google/start?mode=${mode}`}>
          <GoogleLogo />
          {isReg ? "Зареєструватися через Google" : "Увійти через Google"}
        </GoogleBtn>
        <Switch type="button" onClick={switchMode}>
          {isReg ? "Уже є акаунт? Увійти" : "Немає акаунта? Зареєструватися"}
        </Switch>
      </Box>
    </Overlay>
  );
}
