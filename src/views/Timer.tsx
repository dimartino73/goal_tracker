import type { Habit } from "../lib/types";
import { describePlan, fmtClock, PHASE_LABEL, totalLine, totalSeconds } from "../lib/timer";
import { elapsedSec, endRun, pauseRun, resumeRun, runInfo, startRun, useTimerRun } from "../lib/timerRun";

// Timern är helt skild från dagens status: inget här importerar eller anropar setDay/setCount.

const clockTime = (ms: number) => new Date(ms).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });

/** Timern på vanans Idag-sida: startkort, pågående pass eller "Pass klart". */
export function TimerCard({ habit }: { habit: Habit }) {
  const { run, now } = useTimerRun();
  const mine = run?.habitId === habit.id ? run : null;

  if (!mine) {
    if (!habit.timerPlan) return null;
    const busy = run && run.finishedAt === null;
    return (
      <div className="card">
        <div className="tickhead"><span>Timer</span><b>{fmtClock(totalSeconds(habit.timerPlan))}</b></div>
        <p className="sub" style={{ margin: "0 0 10px" }}>{describePlan(habit.timerPlan)}<br />{totalLine(habit.timerPlan)}</p>
        <button type="button" className="btn ghost block" disabled={Boolean(busy)} onClick={() => startRun(habit.id, habit.timerPlan!)}>
          ▶ Starta passet
        </button>
        {busy && <p className="sub" style={{ margin: "8px 0 0" }}>Ett annat pass pågår. <a href={`#/h/${run!.habitId}`}>Gå till det</a></p>}
      </div>
    );
  }

  const total = totalSeconds(mine.plan);
  if (mine.finishedAt !== null) {
    return (
      <div className="card timer-run done" role="status">
        <div className="timer-phase">Pass klart</div>
        <div className="timer-clock num">{fmtClock(total)}</div>
        <p className="sub" style={{ margin: "0 0 12px" }}>total tid</p>
        <button type="button" className="btn ghost block" onClick={endRun}>Stäng</button>
      </div>
    );
  }

  const elapsed = elapsedSec(mine, now);
  const info = runInfo(mine, now);
  const seg = info.seg!;
  const paused = mine.pausedAt !== null;
  const segPct = Math.min(100, ((elapsed - seg.start) / seg.len) * 100);
  const endAt = now + info.totalLeft * 1000;
  const p = mine.plan;
  const where = seg.round === 0
    ? `${p.sets > 1 ? `${p.sets} set × ` : ""}${p.rounds} ronder`
    : `${p.sets > 1 ? `Set ${seg.set} av ${p.sets} · ` : ""}Rond ${seg.round} av ${p.rounds}`;

  function end() {
    if (elapsed < 10 || window.confirm("Avsluta passet? Ingenting sparas.")) endRun();
  }

  return (
    <div className={`card timer-run ${seg.phase}`}>
      <div className="timer-phase">
        {paused ? "Pausad" : PHASE_LABEL[seg.phase]}
        {seg.last && !paused && <span className="timer-last">Sista ronden</span>}
      </div>
      <div className="timer-clock num" role="timer" aria-label={`${PHASE_LABEL[seg.phase]}, ${Math.ceil(info.remaining)} sekunder kvar`}>
        {fmtClock(info.remaining, true)}
      </div>
      <div className="timer-seg"><span style={{ width: `${segPct}%` }} /></div>
      <div className="timer-where">{where}</div>
      <div className="timer-stats">
        <div><b className="num">{fmtClock(elapsed)}</b><span>förfluten</span></div>
        <div><b className="num">{fmtClock(info.totalLeft, true)}</b><span>kvar totalt</span></div>
        <div><b className="num">{clockTime(endAt)}</b><span>{paused ? "sluttid om du fortsätter nu" : "beräknad sluttid"}</span></div>
      </div>
      <div className="timer-btns">
        {paused
          ? <button type="button" className="btn" onClick={resumeRun}>▶ Fortsätt</button>
          : <button type="button" className="btn ghost" onClick={pauseRun}>❚❚ Paus</button>}
        <button type="button" className="btn danger" onClick={end}>Avsluta</button>
      </div>
    </div>
  );
}

/** Liten rad på vanans andra flikar när ett pass pågår, så att det inte glöms bort. */
export function TimerPill({ habit }: { habit: Habit }) {
  const { run, now } = useTimerRun();
  if (!run || run.habitId !== habit.id) return null;
  if (run.finishedAt !== null) return <a className="timer-pill" href={`#/h/${habit.id}`}>Pass klart · {fmtClock(totalSeconds(run.plan))}</a>;
  const info = runInfo(run, now);
  if (!info.seg) return null;
  return (
    <a className="timer-pill" href={`#/h/${habit.id}`}>
      ⏱ {run.pausedAt !== null ? "Pausad" : PHASE_LABEL[info.seg.phase]} {fmtClock(info.remaining, true)} · {fmtClock(info.totalLeft, true)} kvar
    </a>
  );
}
