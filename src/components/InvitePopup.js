"use client";

import { useState } from "react";
import { post } from "@/lib/api";
import { primeMusic } from "@/lib/sound";
import { Overlay, Dialog, DialogTitle, Row, Button, ErrorText } from "./ui";

export default function InvitePopup({ invitation, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function answer(accept) {
    setBusy(true);
    setError("");
    try {
      if (accept) primeMusic();
      await post("/api/invitations/respond", { gameId: invitation.gameId, accept });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    onDone();
  }

  return (
    <Overlay>
      <Dialog>
        <DialogTitle>Вас запрошено у гру</DialogTitle>
        <p style={{ margin: 0 }}>
          Гравець <strong>{invitation.fromLogin}</strong> ({invitation.fromName}) запрошує вас до гри.
          Приєднатися?
        </p>
        {error && <ErrorText>{error}</ErrorText>}
        <Row>
          <Button disabled={busy} onClick={() => answer(false)}>
            Ні
          </Button>
          <Button $primary disabled={busy} onClick={() => answer(true)}>
            Так
          </Button>
        </Row>
      </Dialog>
    </Overlay>
  );
}
