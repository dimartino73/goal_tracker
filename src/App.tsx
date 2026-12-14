import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { configured, supabase } from "./lib/supabase";
import { initStore, resetStore, scheduleSync, sync } from "./lib/store";
import { useRoute } from "./lib/hooks";
import { authLink } from "./lib/authLink";
import NewPassword from "./views/NewPassword";
import Login from "./views/Login";
import HabitList from "./views/HabitList";
import HabitView from "./views/HabitView";
import HabitForm from "./views/HabitForm";
import Settings from "./views/Settings";

export default function App() {
  const route = useRoute();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  const [recovery, setRecovery] = useState(authLink.type === "recovery");

  useEffect(() => {
    if (!supabase) return;
    // Inloggning via länk i mejl (nytt lösenord eller magic link).
    if (authLink.accessToken && authLink.refreshToken) {
      void supabase.auth.setSession({ access_token: authLink.accessToken, refresh_token: authLink.refreshToken })
        .then(({ data }) => setSession(data.session));
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id;
  useEffect(() => {
    if (uid) initStore(uid);
    else resetStore();
  }, [uid]);

  // Synka när appen kommer i förgrunden eller nätet kommer tillbaka.
  useEffect(() => {
    if (!uid) return;
    const visible = () => { if (document.visibilityState === "visible") void sync(); };
    const online = () => scheduleSync(200);
    // Fönster som ligger öppet bakom andra (Mac-appen) får ingen visibilitychange: synka även vid fokus och varje minut.
    const focus = () => void sync();
    const every = setInterval(() => { if (navigator.onLine) void sync(); }, 60_000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    window.addEventListener("focus", focus);
    return () => { clearInterval(every); document.removeEventListener("visibilitychange", visible); window.removeEventListener("online", online); window.removeEventListener("focus", focus); };
  }, [uid]);

  if (!configured) {
    return (
      <main className="shell">
        <div className="card stack">
          <h1 className="num">Saknar Supabase-uppgifter</h1>
          <p>Appen byggdes utan <code>VITE_SUPABASE_URL</code> och <code>VITE_SUPABASE_ANON_KEY</code>. Lägg in dem som miljövariabler (se README) och bygg om.</p>
        </div>
      </main>
    );
  }
  if (session === undefined) return <main className="shell"><p className="sub">Laddar …</p></main>;
  if (!session) return <Login linkError={authLink.error} />;
  if (recovery) return <NewPassword onDone={() => setRecovery(false)} />;

  const [a, b, c] = route;
  if (a === "ny") return <HabitForm />;
  if (a === "installningar") return <Settings email={session.user.email ?? ""} />;
  if (a === "h" && b && c === "redigera") return <HabitForm id={b} />;
  if (a === "h" && b) return <HabitView id={b} tab={c === "kalender" || c === "statistik" ? c : "idag"} />;
  return <HabitList />;
}
