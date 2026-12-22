import type { Habit } from "../lib/types";
import { describePlan, fmtClock, PHASE_LABEL, totalLine, totalSeconds } from "../lib/timer";
import { elapsedSec, endRun, pauseRun, resumeRun, runInfo, startRun, useTimerRun } from "../lib/timerRun";
import { haptic } from "../lib/haptic";
import { toggleTimerMuted, useTimerMuted } from "../lib/timerSound";
import type { ReactNode } from "react";

// Timern är helt skild från dagens status: inget här importerar eller anropar setDay/setCount.

const clockTime = (ms: number) => new Date(ms).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });

/** Ring som i iOS-klockans timer: tömmer sig medan fasen pågår. `left` är 0–1. */
function Ring({ left, children }: { left: number; children: ReactNode }) {
  const pct = Math.max(0, Math.min(1, left)) * 100;
  return (
    <div className="ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ring-track" cx="50" cy="50" r="47" pathLength={100} />
        <circle className="ring-fill" cx="50" cy="50" r="47" pathLength={100} strokeDasharray={`${pct} 100`} />
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}

const Bell = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 00-6 6v4l-2 3h16l-2-3V9a6 6 0 00-6-6zM10 19a2 2 0 004 0" /></svg>
);

const Speaker = ({ muted }: { muted: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9h4l5-4v14l-5-4H4z" />
    {muted ? <path d="M16 9l5 6M21 9l-5 6" /> : <path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11" />}
  </svg>
);

/** Ljud av/på för timern. Gäller den här enheten och sparas till nästa pass. */
function MuteButton({ round }: { round?: boolean }) {
  const muted = useTimerMuted();
  const label = muted ? "Ljud av" : "Ljud på";
  return (
    <button type="button" className={round ? `round mute${muted ? " on" : ""}` : `mute-chip${muted ? " on" : ""}`}
      aria-pressed={muted} aria-label={muted ? "Slå på timerns ljud" : "Stäng av timerns ljud"} title={label}
      onClick={() => { haptic(); toggleTimerMuted(); }}>
      <Speaker muted={muted} />{!round && <span>{label}</span>}
    </button>
  );
}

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
        <div className="timer-idle-mute"><MuteButton /></div>
        <p className="sub" style={{ margin: "0 0 10px" }}>{describePlan(habit.timerPlan)}<br />{totalLine(habit.timerPlan)}</p>
        <button type="button" className="btn block" disabled={Boolean(busy)} onClick={() => { haptic(); startRun(habit.id, habit.timerPlan!); }}>
          Starta passet
        </button>
        {busy && <p className="sub" style={{ margin: "8px 0 0" }}>Ett annat pass pågår. <a href={`#/h/${run!.habitId}`}>Gå till det</a></p>}
      </div>
    );
  }

  const total = totalSeconds(mine.plan);
  if (mine.finishedAt !== null) {
    return (
      <div className="card timer-run done" role="status">
        <Ring left={1}>
          <div className="timer-phase">Pass klart</div>
          <div className="timer-clock">{fmtClock(total)}</div>
          <div className="timer-end">total tid</div>
        </Ring>
        <button type="button" className="btn ghost block" onClick={() => { haptic(); endRun(); }}>Stäng</button>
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
    haptic();
    if (elapsed < 10 || window.confirm("Avsluta passet? Ingenting sparas.")) endRun();
  }

  return (
    <div className={`card timer-run ${seg.phase}${paused ? " paused" : ""}`}>
      <Ring left={1 - segPct / 100}>
        <div className="timer-phase">
          {paused ? "Pausad" : PHASE_LABEL[seg.phase]}
        </div>
        <div className="timer-clock" role="timer" aria-label={`${PHASE_LABEL[seg.phase]}, ${Math.ceil(info.remaining)} sekunder kvar`}>
          {fmtClock(info.remaining, true)}
        </div>
        <div className="timer-end" title={paused ? "sluttid om du fortsätter nu" : "beräknad sluttid"}>
          <Bell />{clockTime(endAt)}
        </div>
        {seg.last && !paused && <span className="timer-last">Sista ronden</span>}
      </Ring>
      <div className="timer-btns">
        <button type="button" className="round cancel" onClick={end}>Avsluta</button>
        <MuteButton round />
        {paused
          ? <button type="button" className="round go" onClick={() => { haptic(); resumeRun(); }}>Fortsätt</button>
          : <button type="button" className="round pause" onClick={() => { haptic(); pauseRun(); }}>Paus</button>}
      </div>
      <div className="list timer-stats">
        <div className="row"><span>Var</span><b>{where}</b></div>
        <div className="row"><span>Förfluten</span><b className="num">{fmtClock(elapsed)}</b></div>
        <div className="row"><span>Kvar totalt</span><b className="num">{fmtClock(info.totalLeft, true)}</b></div>
        <div className="row"><span>{paused ? "Sluttid om du fortsätter nu" : "Beräknad sluttid"}</span><b className="num">{clockTime(endAt)}</b></div>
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
      <span className="dot" />{run.pausedAt !== null ? "Pausad" : PHASE_LABEL[info.seg.phase]} {fmtClock(info.remaining, true)} · {fmtClock(info.totalLeft, true)} kvar
    </a>
  );
}
