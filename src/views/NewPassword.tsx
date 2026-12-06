import { useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

export default function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true); setError("");
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setError(error.message);
    else onDone();
  }

  return (
    <main className="shell" style={{ justifyContent: "center" }}>
      <form className="card stack" onSubmit={submit}>
        <h1 className="num" style={{ fontSize: 30 }}>Nytt lösenord</h1>
        <div className="field">
          <label htmlFor="npw">Välj nytt lösenord</label>
          <input id="npw" type="password" autoComplete="new-password" minLength={8} required autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
          <span className="hint">Minst 8 tecken.</span>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? "Vänta …" : "Spara lösenord"}</button>
      </form>
    </main>
  );
}
