import type { Habit } from "../lib/types";
import {
  describeTimer, elapsedMs, fmtClock, fmtDuration, pauseTimer, positionAt, resumeTimer, startTimer, stopTimer,
  totalSeconds, useTimer, type Phase,
} from "../lib/timer";

const PHASE_LABEL: Record<Phase, string> = { prep: "Gör dig redo", work: "Arbete", rest: "Vila" };

/**
 * Intervalltimern på vanans Idag-sida. Visas bara om vanan har en timer, eller om
 * ett pass för vanan pågår (även om timern har tagits bort under tiden).
 * Registrerar aldrig dagen: när passet är klart bockar användaren av själv.
 */
export function TimerCard({ habit }: { habit: Habit }) {
  const { run, now } = useTimer();
  const mine = run?.habitId === habit.id ? run : null;

  if (!mine) {
    if (!habit.timer) return null;
    const busy = run && !run.finished;
    return (
      <div className="card timer-idle">
        <div className="tickhead"><span>Intervalltimer</span><b>ca {fmtDuration(totalSeconds(habit.timer))}</b></div>
        <p className="sub" style={{ margin: "0 0 10px" }}>{describeTimer(habit.timer)}</p>
        <button type="button" className="btn ghost block" disabled={Boolean(busy)} onClick={() => startTimer(habit.id, habit.timer!)}>
          ▶ Starta passet
        </button>
        {busy && <p className="sub" style={{ margin: "8px 0 0" }}>Ett annat pass pågår. <a href={`#/h/${run!.habitId}`}>Gå till det</a></p>}
      </div>
    );
  }

  const total = totalSeconds(mine.config);
  if (mine.finished) {
    return (
      <div className="card timer-run done" role="status">
        <div className="timer-phase">Klart!</div>
        <div className="timer-clock num" style={{ color: habit.color }}>✓</div>
        <p className="sub" style={{ margin: "0 0 12px", textAlign: "center" }}>
          {mine.config.rounds} varv · {fmtDuration(total)}. Timern har inte registrerat dagen. Bocka av nedan om passet ska räknas.
        </p>
        <button type="button" className="btn ghost block" onClick={stopTimer}>Stäng timern</button>
      </div>
    );
  }

  const elapsed = elapsedMs(mine, now) / 1000;
  const pos = positionAt(mine.segs, elapsed);
  const seg = pos.seg!;
  const paused = mine.pausedAt !== null;
  const pct = Math.min(100, (elapsed / total) * 100);
  const segPct = seg ? Math.min(100, ((elapsed - seg.start) / seg.len) * 100) : 100;

  return (
    <div className={`card timer-run ${seg.phase}`} aria-live="off">
      <div className="timer-phase">{paused ? "Pausad" : PHASE_LABEL[seg.phase]}</div>
      <div className="timer-clock num" role="timer" aria-label={`${PHASE_LABEL[seg.phase]}, ${pos.remaining} sekunder kvar`}>
        {fmtClock(pos.remaining)}
      </div>
      <div className="timer-seg"><span style={{ width: `${segPct}%` }} /></div>
      <div className="tickhead" style={{ marginTop: 10 }}>
        <span>{seg.phase === "prep" ? `Varv 1 av ${mine.config.rounds} börjar snart` : `Varv ${seg.round} av ${mine.config.rounds}`}</span>
        <b>{fmtClock(Math.max(0, total - elapsed))} kvar</b>
      </div>
      <div className="bar"><span style={{ width: `${pct}%`, background: habit.color }} /></div>
      <div className="timer-btns">
        {paused
          ? <button type="button" className="btn" onClick={resumeTimer}>▶ Fortsätt</button>
          : <button type="button" className="btn ghost" onClick={pauseTimer}>❚❚ Paus</button>}
        <button type="button" className="btn danger" onClick={stopTimer}>Avbryt</button>
      </div>
    </div>
  );
}

/** Liten rad på vanans andra flikar när ett pass pågår, så att det inte glöms bort. */
export function TimerPill({ habit }: { habit: Habit }) {
  const { run, now } = useTimer();
  if (!run || run.habitId !== habit.id) return null;
  if (run.finished) return <a className="timer-pill" href={`#/h/${habit.id}`}>✓ Passet är klart</a>;
  const pos = positionAt(run.segs, elapsedMs(run, now) / 1000);
  if (!pos.seg) return null;
  return (
    <a className="timer-pill" href={`#/h/${habit.id}`}>
      ⏱ {run.pausedAt !== null ? "Pausad" : PHASE_LABEL[pos.seg.phase]} {fmtClock(pos.remaining)} · varv {pos.seg.round}/{run.config.rounds}
    </a>
  );
}
