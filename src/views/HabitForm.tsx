import { useState, type FormEvent } from "react";
import { addHabit, updateHabit, useStore } from "../lib/store";
import { go } from "../lib/hooks";
import { todayFor } from "../lib/dates";
import { HABIT_COLORS, HABIT_ICONS } from "../lib/types";
import type { GoalMode } from "../lib/stats";
import { DEFAULT_PLAN, fitRounds, fmtClock, PLAN_LIMITS, planError, presetOf, PRESETS, totalLine, type TimerPlan } from "../lib/timer";
import { NavLink, Screen } from "./Screen";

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
  const [timerOn, setTimerOn] = useState(Boolean(existing?.timerPlan));
  const [pf, setPf] = useState<Record<keyof TimerPlan, string>>(() => {
    const p = existing?.timerPlan ?? DEFAULT_PLAN;
    return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) as Record<keyof TimerPlan, string>;
  });
  const [fitMin, setFitMin] = useState("");
  const [fitNote, setFitNote] = useState("");
  const [error, setError] = useState("");
  // Spara-knappen sitter i navigeringsraden och felet visas överst, så scrolla dit.
  const fail = (m: string) => { setError(m); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const plan = Object.fromEntries(Object.entries(pf).map(([k, v]) => [k, Number(v)])) as unknown as TimerPlan;
  const planErr = timerOn ? planError(plan) : "";
  const setField = (k: keyof TimerPlan, v: string) => { setPf((cur) => ({ ...cur, [k]: v })); setFitNote(""); };
  function applyPreset(v: Pick<TimerPlan, "work" | "rest" | "rounds">) {
    setPf((cur) => ({ ...cur, work: String(v.work), rest: String(v.rest), rounds: String(v.rounds) })); setFitNote("");
  }
  function fit() {
    const min = Number(fitMin.replace(",", "."));
    if (!(min > 0) || planError({ ...plan, rounds: 1 })) { setFitNote("Ange minuter och giltiga värden för övriga fält först."); return; }
    const f = fitRounds(plan, min * 60);
    setPf((cur) => ({ ...cur, rounds: String(f.rounds) }));
    setFitNote(`${f.rounds} ronder${plan.sets > 1 ? " per set" : ""}. Faktisk tid ${fmtClock(f.total)} (mål ${fmtClock(min * 60)}).`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const g = Number(goal);
    if (!name.trim()) return fail("Ge vanan ett namn.");
    if (!Number.isInteger(g) || g < 1 || g > 10000) return fail("Målet ska vara ett heltal mellan 1 och 10 000 dagar.");
    const dt = Number(dailyTarget);
    if (!Number.isInteger(dt) || dt < 1 || dt > 100) return fail("Antal gånger per dag ska vara ett heltal mellan 1 och 100.");
    const wt = Number(weeklyTarget);
    if (!Number.isInteger(wt) || wt < 1 || wt > 7) return fail("Antal dagar per vecka ska vara ett heltal mellan 1 och 7.");
    if (!startDate) return fail("Välj ett startdatum.");
    if (startDate > todayFor(rolloverHour)) return fail("Startdatumet kan inte ligga i framtiden.");
    if (planErr) return fail(`Timer: ${planErr}`);
    const timerPlan = timerOn ? plan : null;
    const input = { name: name.trim().slice(0, 60), startDate, goal: g, goalMode, color, rolloverHour, dailyTarget: dt, weeklyTarget: wt, icon, description: description.trim().slice(0, 200), timerPlan };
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
    <Screen title={editing ? "Redigera vana" : "Ny vana"}
      left={<NavLink href={back}>Avbryt</NavLink>}
      right={<button type="submit" form="habit-form" className="nav-btn strong">{editing ? "Spara" : "Lägg till"}</button>}>
      {error && <div className="error" role="alert">{error}</div>}
      <form id="habit-form" className="form-ios" onSubmit={submit}>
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
        <details className="fold" open={Boolean(existing?.timerPlan)}>
          <summary>Timer <small>{timerOn ? "på" : "av"}</small></summary>
          <div className="stack" style={{ marginTop: 12 }}>
            <label className="switch-row">
              <span>Intervalltimer</span>
              <input type="checkbox" className="switch" checked={timerOn} onChange={(e) => setTimerOn(e.target.checked)} />
            </label>
            <span className="hint">
              Intervalltimer för träning i pass, startas från Idag-sidan. Timern är helt skild från dagens status: ett färdigt pass registrerar inte vanan. Det gör du själv med den vanliga knappen. Bara planen sparas och synkas.
            </span>
            {timerOn && (
              <>
                <div className="chips" role="group" aria-label="Förval">
                  {PRESETS.map(([id, label, v]) => (
                    <button key={id} type="button" aria-pressed={presetOf(plan) === id} onClick={() => applyPreset(v)}>{label}</button>
                  ))}
                  <button type="button" aria-pressed={presetOf(plan) === "custom"} onClick={() => document.getElementById("t-work")?.focus()}>Egen</button>
                </div>
                <div className="timer-grid">
                  <PlanField k="warmup" label="Uppvärmning (sek)" value={pf.warmup} onChange={setField} />
                  <PlanField k="work" label="Arbete (sek)" value={pf.work} onChange={setField} />
                  <PlanField k="rest" label="Vila (sek)" value={pf.rest} onChange={setField} />
                  <PlanField k="rounds" label="Ronder" value={pf.rounds} onChange={setField} />
                  <PlanField k="cooldown" label="Nedvarvning (sek)" value={pf.cooldown} onChange={setField} />
                </div>
                <details className="fold sub-fold">
                  <summary>Avancerat: set och setvila</summary>
                  <div className="timer-grid" style={{ marginTop: 10 }}>
                    <PlanField k="sets" label="Set" value={pf.sets} onChange={setField} />
                    <PlanField k="setRest" label="Setvila (sek)" value={pf.setRest} onChange={setField} />
                  </div>
                  <span className="hint">Ronderna upprepas i varje set. Setvilan ersätter rondvilan mellan två set.</span>
                </details>
                <div className="fit">
                  <label htmlFor="fit">Passa till totaltid</label>
                  <div className="fit-row">
                    <input id="fit" type="number" inputMode="decimal" min={1} placeholder="t.ex. 20" value={fitMin} onChange={(e) => setFitMin(e.target.value)} />
                    <span>min</span>
                    <button type="button" className="btn ghost" onClick={fit}>Passa</button>
                  </div>
                  <span className="hint">{fitNote || "Väljer det antal ronder som ger tid närmast målet. Övriga värden ändras inte."}</span>
                </div>
                <div className="summary" aria-live="polite">{planErr || totalLine(plan)}</div>
              </>
            )}
          </div>
        </details>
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
      </form>
      {editing && <div className="card list"><button type="button" className="row-btn danger" onClick={archive}>Arkivera vanan</button></div>}
    </Screen>
  );
}

function PlanField({ k, label, value, onChange }: { k: keyof TimerPlan; label: string; value: string; onChange: (k: keyof TimerPlan, v: string) => void }) {
  const n = Number(value);
  const secs = k !== "rounds" && k !== "sets";
  return (
    <div className="field">
      <label htmlFor={`t-${k}`}>{label}</label>
      <input id={`t-${k}`} type="number" inputMode="numeric" min={PLAN_LIMITS[k][0]} max={PLAN_LIMITS[k][1]} value={value} onChange={(e) => onChange(k, e.target.value)} />
      {secs && Number.isInteger(n) && n >= 60 && <span className="hint">= {fmtClock(n)}</span>}
    </div>
  );
}
