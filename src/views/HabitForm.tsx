import { useState, type FormEvent } from "react";
import { addHabit, updateHabit, useStore } from "../lib/store";
import { go } from "../lib/hooks";
import { todayFor } from "../lib/dates";
import { HABIT_COLORS, HABIT_ICONS } from "../lib/types";
import type { GoalMode } from "../lib/stats";
import { DEFAULT_TIMER, fmtClock, fmtDuration, TIMER_LIMITS, TIMER_PRESETS, timerError, totalSeconds, type TimerConfig } from "../lib/timer";
import { Icon } from "./parts";

const ROLLOVER = [
  [0, "Midnatt (standard)"], [1, "01:00"], [2, "02:00"], [3, "03:00"], [4, "04:00"], [5, "05:00"], [6, "06:00"],
] as const;

const GOAL_SUGGESTIONS = [[7, "en vecka"], [30, "en månad"], [66, "vanebildning"], [100, "hundra"], [365, "ett år"]] as const;
const DAILY_SUGGESTIONS = [[1, "en gång"], [2, "morgon + kväll"], [3, "måltider"], [8, "glas vatten"]] as const;
const WEEKLY_SUGGESTIONS = [[7, "varje dag"], [5, "vardagar"], [3, "tre pass"], [1, "en gång"]] as const;

export default function HabitForm({ id }: { id?: string }) {
  const existing = useStore().habits[id ?? ""];
  const editing = Boolean(id && existing);

  const [name, setName] = useState(existing?.name ?? "");
  const [startDate, setStartDate] = useState(existing?.startDate ?? todayFor(0));
  const [goal, setGoal] = useState(String(existing?.goal ?? 100));
  const [goalMode, setGoalMode] = useState<GoalMode>(existing?.goalMode ?? "streak");
  const [color, setColor] = useState(existing?.color ?? HABIT_COLORS[0]);
  const [dailyTarget, setDailyTarget] = useState(String(existing?.dailyTarget ?? 1));
  const [weeklyTarget, setWeeklyTarget] = useState(String(existing?.weeklyTarget ?? 7));
  const [icon, setIcon] = useState(existing?.icon ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [rolloverHour, setRolloverHour] = useState(existing?.rolloverHour ?? 0);
  const [timerOn, setTimerOn] = useState(Boolean(existing?.timer));
  const initT = existing?.timer ?? DEFAULT_TIMER;
  const [tWork, setTWork] = useState(String(initT.work));
  const [tRest, setTRest] = useState(String(initT.rest));
  const [tRounds, setTRounds] = useState(String(initT.rounds));
  const [tPrep, setTPrep] = useState(String(initT.prep));
  const [error, setError] = useState("");

  const timerDraft: TimerConfig = { work: Number(tWork), rest: Number(tRest), rounds: Number(tRounds), prep: Number(tPrep) };
  const timerErr = timerOn ? timerError(timerDraft) : "";
  function applyPreset(c: TimerConfig) { setTWork(String(c.work)); setTRest(String(c.rest)); setTRounds(String(c.rounds)); setTPrep(String(c.prep)); }

  function submit(e: FormEvent) {
    e.preventDefault();
    const g = Number(goal);
    if (!name.trim()) return setError("Ge vanan ett namn.");
    if (!Number.isInteger(g) || g < 1 || g > 10000) return setError("Målet ska vara ett heltal mellan 1 och 10 000 dagar.");
    const dt = Number(dailyTarget);
    if (!Number.isInteger(dt) || dt < 1 || dt > 100) return setError("Antal gånger per dag ska vara ett heltal mellan 1 och 100.");
    const wt = Number(weeklyTarget);
    if (!Number.isInteger(wt) || wt < 1 || wt > 7) return setError("Antal dagar per vecka ska vara ett heltal mellan 1 och 7.");
    if (!startDate) return setError("Välj ett startdatum.");
    if (startDate > todayFor(rolloverHour)) return setError("Startdatumet kan inte ligga i framtiden.");
    if (timerErr) return setError(`Intervalltimer: ${timerErr}`);
    const timer = timerOn ? timerDraft : null;
    const input = { name: name.trim().slice(0, 60), startDate, goal: g, goalMode, color, rolloverHour, dailyTarget: dt, weeklyTarget: wt, icon, description: description.trim().slice(0, 200), timer };
    if (editing && id) { updateHabit(id, input); go(`/h/${id}`); }
    else go(`/h/${addHabit(input)}`);
  }

  const gN = Number(goal), dN = Number(dailyTarget), wN = Number(weeklyTarget);
  const summary = Number.isInteger(gN) && gN > 0 && Number.isInteger(dN) && dN > 0 && Number.isInteger(wN) && wN >= 1 && wN <= 7
    ? `Sammanfattning: ${dN === 1 ? "klara dagen" : `${dN} gånger per dag för att klara dagen`}, ${wN === 7 ? "varje dag" : `${wN} ${wN === 1 ? "dag" : "dagar"} per vecka`}, ${goalMode === "streak" ? `${gN} dagar i rad` : `${gN} klarade dagar totalt`}.`
    : "";

  function archive() {
    if (!id || !existing) return;
    if (window.confirm(`Arkivera "${existing.name}"? Den försvinner från listan och widgeten, men historiken sparas och du kan återställa den.`)) {
      updateHabit(id, { archived: true });
      go("/");
    }
  }

  const back = editing && id ? `#/h/${id}` : "#/";

  return (
    <main className="shell">
      <div className="topbar">
        <a className="iconbtn" href={back} aria-label="Tillbaka"><Icon name="back" /></a>
        <h1>{editing ? "Redigera vana" : "Ny vana"}</h1>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">Namn</label>
          <input id="name" type="text" maxLength={60} placeholder="t.ex. Alkoholfri" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!editing} />
        </div>
        <div className="field">
          <label htmlFor="desc">Beskrivning (valfri)</label>
          <textarea id="desc" rows={2} maxLength={200} placeholder="t.ex. Inga drinkar, inte ens på fest" value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="hint">{description.length}/200 · Visas under namnet. Bra för att minnas vad som räknas som klarat.</span>
        </div>
        <div className="field">
          <label htmlFor="start">Startdatum</label>
          <input id="start" type="date" max={todayFor(rolloverHour)} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <span className="hint">Dagar före startdatumet räknas inte. Du kan börja i förrgår och fylla i bakåt.</span>
        </div>
        <div className="field">
          <span className="lbl" id="mode-lbl">1. Vad ska räknas?</span>
          <div className="seg" role="group" aria-labelledby="mode-lbl">
            <button type="button" aria-pressed={goalMode === "streak"} onClick={() => setGoalMode("streak")}>Dagar i rad</button>
            <button type="button" aria-pressed={goalMode === "total"} onClick={() => setGoalMode("total")}>Totalt antal</button>
          </div>
          <span className="hint">
            {goalMode === "streak"
              ? "Passar vanor du vill bryta eller bygga utan uppehåll (alkoholfri, rökfri). Ett avbrott nollar räknaren; längsta streak och totalt antal sparas ändå."
              : "Passar vanor som får ha luckor (träning, läsning). Räknaren tål avbrott och visar hur många dagar du klarat sammanlagt."}
          </span>
        </div>
        <div className="field">
          <label htmlFor="goal">2. Mål: hur många dagar?</label>
          <input id="goal" type="number" inputMode="numeric" min={1} max={10000} value={goal} onChange={(e) => setGoal(e.target.value)} />
          <div className="chips" role="group" aria-label="Förslag på mål">
            {GOAL_SUGGESTIONS.map(([n, label]) => (
              <button key={n} type="button" aria-pressed={goal === String(n)} onClick={() => setGoal(String(n))}>{n} <small>{label}</small></button>
            ))}
          </div>
          <span className="hint">Tips: välj ett första mål du tror du klarar, och höj det när du nått det.</span>
        </div>
        <div className="field">
          <label htmlFor="daily">3. Hur många gånger per dag?</label>
          <input id="daily" type="number" inputMode="numeric" min={1} max={100} value={dailyTarget} onChange={(e) => setDailyTarget(e.target.value)} />
          <div className="chips" role="group" aria-label="Förslag på antal per dag">
            {DAILY_SUGGESTIONS.map(([n, label]) => (
              <button key={n} type="button" aria-pressed={dailyTarget === String(n)} onClick={() => setDailyTarget(String(n))}>{n} <small>{label}</small></button>
            ))}
          </div>
          <span className="hint">
            1 = en knapp per dag. Över 1 får du en räknare, och dagen räknas som klarad först när du nått antalet. Ändringen gäller nya registreringar; redan klarade dagar förblir klarade.
          </span>
        </div>
        <div className="field">
          <label htmlFor="weekly">4. Hur många dagar per vecka?</label>
          <input id="weekly" type="number" inputMode="numeric" min={1} max={7} value={weeklyTarget} onChange={(e) => setWeeklyTarget(e.target.value)} />
          <div className="chips" role="group" aria-label="Förslag på dagar per vecka">
            {WEEKLY_SUGGESTIONS.map(([n, label]) => (
              <button key={n} type="button" aria-pressed={weeklyTarget === String(n)} onClick={() => setWeeklyTarget(String(n))}>{n} <small>{label}</small></button>
            ))}
          </div>
          <span className="hint">
            7 = varje dag (som förut). Under 7 får du vilodagar: en dag utan bock bryter inte streaken så länge veckans mål (måndag–söndag) går att nå. Missar du så många dagar att det inte längre går bryts den, och resten av veckan räknas bara i totalen. Ändringen räknas om över hela historiken.
          </span>
        </div>
        <div className="summary" aria-live="polite">{summary}</div>
        <div className="field">
          <span className="lbl" id="timer-lbl">5. Intervalltimer (valfri)</span>
          <div className="seg" role="group" aria-labelledby="timer-lbl">
            <button type="button" aria-pressed={!timerOn} onClick={() => setTimerOn(false)}>Av</button>
            <button type="button" aria-pressed={timerOn} onClick={() => setTimerOn(true)}>På</button>
          </div>
          <span className="hint">
            För träning i pass: arbete och vila i ett antal varv, med ljud vid varje byte. Timern startas från vanans Idag-sida och registrerar inte dagen; det gör du själv när passet räknas.
          </span>
        </div>
        {timerOn && (
          <div className="timer-form">
            <div className="chips" role="group" aria-label="Förslag på intervaller">
              {TIMER_PRESETS.map(([label, c]) => (
                <button key={label} type="button" aria-pressed={Number(tWork) === c.work && Number(tRest) === c.rest && Number(tRounds) === c.rounds} onClick={() => applyPreset(c)}>{label}</button>
              ))}
            </div>
            <div className="timer-grid">
              {([
                ["t-work", "Arbete (sek)", tWork, setTWork, TIMER_LIMITS.work],
                ["t-rest", "Vila (sek)", tRest, setTRest, TIMER_LIMITS.rest],
                ["t-rounds", "Varv", tRounds, setTRounds, TIMER_LIMITS.rounds],
                ["t-prep", "Nedräkning (sek)", tPrep, setTPrep, TIMER_LIMITS.prep],
              ] as const).map(([fid, label, val, set, [lo, hi]]) => (
                <div className="field" key={fid}>
                  <label htmlFor={fid}>{label}</label>
                  <input id={fid} type="number" inputMode="numeric" min={lo} max={hi} value={val} onChange={(e) => set(e.target.value)} />
                  {fid !== "t-rounds" && Number(val) >= 60 && Number.isInteger(Number(val)) && <span className="hint">= {fmtClock(Number(val))}</span>}
                </div>
              ))}
            </div>
            <div className="summary" aria-live="polite">
              {timerErr || `Ungefärlig totaltid: ${fmtDuration(totalSeconds(timerDraft))}${timerDraft.prep ? ` (varav ${timerDraft.prep} s nedräkning)` : ""}. Ingen vila efter sista varvet.`}
            </div>
          </div>
        )}
        <div className="field">
          <span className="lbl" id="icon-lbl">Ikon</span>
          <div className="icons" role="group" aria-labelledby="icon-lbl">
            <button type="button" aria-pressed={icon === ""} onClick={() => setIcon("")}>Ingen</button>
            {HABIT_ICONS.map((i) => (
              <button key={i} type="button" aria-label={`Ikon ${i}`} aria-pressed={icon === i} onClick={() => setIcon(i)}>{i}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="lbl" id="color-lbl">Färg</span>
          <div className="swatches" role="group" aria-labelledby="color-lbl">
            {HABIT_COLORS.map((c) => (
              <button key={c} type="button" style={{ background: c }} aria-label={`Färg ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="rollover">Dygnet byter klockan</label>
          <select id="rollover" value={rolloverHour} onChange={(e) => setRolloverHour(Number(e.target.value))}>
            {ROLLOVER.map(([h, label]) => <option key={h} value={h}>{label}</option>)}
          </select>
          <span className="hint">Loggar du ofta efter midnatt? Välj 03:00 så räknas tiden fram till dess som gårdagen. Widgeten följer samma inställning.</span>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn block">{editing ? "Spara" : "Skapa vana"}</button>
      </form>
      {editing && <button className="btn danger block" onClick={archive}>Arkivera vanan</button>}
    </main>
  );
}
