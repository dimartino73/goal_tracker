import { useCallback, useEffect, useState } from "react";
import widgetSource from "../../widget/dagraknare-widget.cjs?raw";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "../lib/supabase";
import { sync, useSyncInfo } from "../lib/store";
import { copyText } from "../lib/hooks";
import { celebrate, getPrefs, playSound, setPrefs, SOUNDS, type Prefs, type SoundKind } from "../lib/celebrate";
import { checkForUpdate, forceReload } from "../lib/update";
import { isDesktop } from "../lib/desktop";
import { getTimerPrefs, scheduleCue, setTimerPrefs, SIGNAL_PACKS, type SignalPack, type TimerPrefs, toggleTimerMuted, useTimerMuted } from "../lib/timerSound";
import { unlockAudio } from "../lib/audio";
import { SyncBadge, VersionTag } from "./parts";
import { Screen } from "./Screen";

/** Fyller i de fyra värdena överst i widget-skriptet. */
export function buildWidgetScript(token: string): string {
  return widgetSource
    .replace("__SUPABASE_URL__", SUPABASE_URL ?? "")
    .replace("__SUPABASE_ANON_KEY__", SUPABASE_ANON_KEY ?? "")
    .replace("__WIDGET_TOKEN__", token)
    .replace("__APP_URL__", `${location.origin}/`);
}

export default function Settings({ email }: { email: string }) {
  const info = useSyncInfo();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [prefs, setPrefsState] = useState<Prefs>(getPrefs);
  const updatePrefs = (p: Partial<Prefs>) => { setPrefs(p); setPrefsState(getPrefs()); };
  const [upd, setUpd] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmRotate, setConfirmRotate] = useState(false);

  const loadToken = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("habit_widget_tokens").select("token").maybeSingle();
    if (error) { setErr(error.message); setToken(null); return; }
    setToken(data?.token ?? null);
  }, []);
  useEffect(() => { void loadToken(); }, [loadToken]);

  async function createToken() {
    if (!supabase) return;
    setErr("");
    const { data, error } = await supabase.from("habit_widget_tokens").insert({}).select("token").single();
    if (error) return setErr(error.message);
    setToken(data.token);
  }

  async function rotateToken() {
    if (!supabase) return;
    setErr(""); setConfirmRotate(false);
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("habit_widget_tokens").update({ token: crypto.randomUUID() }).eq("user_id", u.user?.id ?? "").select("token").single();
    if (error) return setErr(error.message);
    setToken(data.token);
    setMsg("Ny nyckel skapad. Kopiera skriptet igen och ersätt det i Scriptable. Det gamla slutar fungera.");
  }

  async function copyScript() {
    if (!token) return;
    const ok = await copyText(buildWidgetScript(token));
    setMsg(ok ? "Skriptet är kopierat. Klistra in det i ett nytt skript i Scriptable." : "Kunde inte kopiera. Tillåt urklipp för sidan och försök igen.");
  }

  return (
    <Screen title="Inställningar" large tab="installningar">

      <section className="group">
        <h2 className="group-h">Konto och synk</h2>
        <div className="card stack">
        <div className="sub">Inloggad som {email}</div>
        <div><SyncBadge /></div>
        {info.status === "error" && info.message && <div className="error">{info.message}</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn ghost" onClick={() => void sync()}>Synka nu</button>
          <button className="btn ghost danger-text" onClick={() => void supabase?.auth.signOut()}>Logga ut</button>
        </div>
      </div></section>

      <section className="group">
        <h2 className="group-h">Version och uppdatering</h2>
        <div className="card stack">
        <VersionTag />
        {isDesktop() ? <p className="sub" style={{ margin: 0 }}>Mac-appen uppdateras genom att bygga om den.</p> : (<>
        <button className="btn" onClick={async () => {
          setUpd("Söker …");
          const r = await checkForUpdate();
          setUpd(r === "updating" ? "Ny version hittad, laddar om …" : r === "current" ? "Du har redan den senaste versionen." : r === "offline" ? "Du är offline." : "Kunde inte söka just nu. Försök igen.");
        }}>Sök efter uppdatering</button>
        {upd && <div className="notice" role="status">{upd}</div>}
        <button className="link" style={{ alignSelf: "flex-start" }} onClick={() => { if (window.confirm("Rensa appens cache och ladda om? Dina vanor ligger kvar.")) void forceReload(); }}>Hänger appen på en gammal version? Rensa cache och ladda om</button>
        </>)}
      </div></section>

      <section className="group">
        <h2 className="group-h">Firande</h2>
        <div className="card stack">
        <label className="switch-row">
          <span>Konfetti när en dag blir klarad</span>
          <input type="checkbox" className="switch" checked={prefs.confetti} onChange={(e) => updatePrefs({ confetti: e.target.checked })} />
        </label>
        <div className="field">
          <label htmlFor="snd">Ljud</label>
          <select id="snd" value={prefs.sound} onChange={(e) => { const sound = e.target.value as SoundKind; updatePrefs({ sound }); playSound(sound); }}>
            {SOUNDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <span className="hint">Gäller bara den här enheten. Ljudfilerna är fria (CC0).</span>
        </div>
        <button type="button" className="btn ghost" onClick={() => celebrate("#1c7c5d")}>Prova firandet</button>
      </div></section>

      <TimerSettings />

      <section className="group">
        <h2 className="group-h">Widget för hemskärmen</h2>
        <div className="card stack">
        <p style={{ margin: 0 }}>Widgeten körs av appen Scriptable (gratis i App Store). Den visar dina vanor men kan inte bocka av en dag. Det gör du här i appen.</p>
        {token === undefined && <p className="sub">Hämtar …</p>}
        {token === null && (
          <>
            <p className="sub" style={{ margin: 0 }}>Widgeten loggar inte in. Den läser med en egen nyckel som bara kan läsa dina vanor. Skapa nyckeln för att komma igång.</p>
            <button className="btn" onClick={() => void createToken()}>Skapa widget-nyckel</button>
          </>
        )}
        {token && (
          <>
            <ol className="steps">
              <li>Installera <b>Scriptable</b> från App Store.</li>
              <li>Tryck på <b>Kopiera widget-skript</b> nedan.</li>
              <li>I Scriptable: tryck <b>+</b>, klistra in och döp skriptet till "Dagräknare".</li>
              <li>Håll in hemskärmen, välj <b>+</b> → Scriptable, och välj skriptet.</li>
              <li>Vill du visa en särskild vana: skriv dess namn i widgetens <b>Parameter</b>. Tom parameter visar första vanan (stor widget visar flera).</li>
            </ol>
            <button className="btn block" onClick={() => void copyScript()}>Kopiera widget-skript</button>
            <p className="sub" style={{ margin: 0 }}>Skriptet innehåller din nyckel. Dela det inte. Vem som helst med nyckeln kan se dina vanor.</p>
            {confirmRotate ? (
              <div className="notice stack" role="alertdialog">
                <span>Byt nyckel? Den gamla widgeten slutar fungera tills du klistrat in det nya skriptet.</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn danger" onClick={() => void rotateToken()}>Byt nyckel</button>
                  <button className="btn ghost" onClick={() => setConfirmRotate(false)}>Avbryt</button>
                </div>
              </div>
            ) : (
              <button className="link" style={{ alignSelf: "flex-start" }} onClick={() => setConfirmRotate(true)}>Byt nyckel (om skriptet har kommit på avvägar)</button>
            )}
          </>
        )}
        {msg && <div className="notice" role="status">{msg}</div>}
        {err && <div className="error" role="alert">{err}</div>}
      </div></section>

      <section className="group">
        <h2 className="group-h">Lägg appen på hemskärmen</h2>
        <div className="card stack">
        <p style={{ margin: 0 }}>Öppna sidan i Safari, tryck på Dela och välj <b>Lägg till på hemskärmen</b>. Då startar den som en egen app och fungerar utan nät.</p>
      </div></section>
    </Screen>
  );
}

/** Timerns signaler. Per enhet, som firandet: en Mac och en telefon kan ha olika volym. */
function TimerSettings() {
  const [tp, setTp] = useState<TimerPrefs>(getTimerPrefs);
  const update = (p: Partial<TimerPrefs>) => { setTimerPrefs(p); setTp(getTimerPrefs()); };
  const muted = useTimerMuted();
  function preview() {
    unlockAudio();
    scheduleCue("work", 0); scheduleCue("pip", 1.2); scheduleCue("pip", 1.7); scheduleCue("rest", 2.4); scheduleCue("workLast", 3.6);
  }
  return (
    <section className="group">
        <h2 className="group-h">Intervalltimer</h2>
        <div className="card stack">
      <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={muted} onChange={() => toggleTimerMuted()} /> Stäng av timerns ljud (Mute)
      </label>
      <div className="field">
        <label htmlFor="tvol">Volym för signaler: {tp.volume} %</label>
        <input id="tvol" type="range" min={0} max={100} step={5} value={tp.volume} onChange={(e) => update({ volume: Number(e.target.value) })} />
      </div>
      <div className="field">
        <label htmlFor="tpack">Signalpaket</label>
        <select id="tpack" value={tp.pack} onChange={(e) => update({ pack: e.target.value as SignalPack })}>
          {SIGNAL_PACKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <span className="hint">Gäller bara den här enheten. Arbete = stigande tvåton (sista ronden tre toner), vila = fallande ton, pip de sista 3 sekunderna. Klart = firandeljudet ovan.</span>
      </div>
      <button type="button" className="btn ghost" onClick={preview} disabled={muted}>{muted ? "Provlyssna (ljudet är av)" : "Provlyssna"}</button>
    </div></section>
  );
}
