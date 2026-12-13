// iOS-skal för varje skärm: navigeringsrad överst (genomskinlig tills innehållet
// scrollar under den), valfri stor rubrik, och flikrad i botten.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSwipeBack } from "../lib/swipeBack";
import { haptic } from "../lib/haptic";

export type MainTab = "vanor" | "installningar";

export function Screen({ title, large, back, left, right, tab, children }: {
  title: ReactNode;
  /** Stor rubrik i innehållet som krymper in i raden när man scrollar. */
  large?: boolean;
  back?: { href: string; label: string };
  /** Egen vänsterknapp i stället för bakåtpilen, t.ex. "Avbryt" i formuläret. */
  left?: ReactNode;
  right?: ReactNode;
  /** Visa flikraden med den här fliken vald. Utelämnas för modala skärmar (formuläret). */
  tab?: MainTab;
  children: ReactNode;
}) {
  const nav = useRef<HTMLElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useSwipeBack(screen, back?.href);

  useEffect(() => {
    const check = () => {
      if (!nav.current || !mark.current) return;
      setScrolled(mark.current.getBoundingClientRect().top < nav.current.getBoundingClientRect().bottom - 1);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => { window.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, []);

  return (
    <>
      <div className="screen" ref={screen}>
        <header ref={nav} className={`navbar${scrolled ? " scrolled" : ""}${large ? " large" : ""}`}>
          <div className="nav-side">
            {back && (
              <a className="nav-back" href={back.href}>
                <svg viewBox="0 0 12 21" aria-hidden="true"><path d="M10.5 1.5 1.5 10.5l9 9" /></svg>
                <span>{back.label}</span>
              </a>
            )}
            {left}
          </div>
          {large ? <div className="nav-title" aria-hidden="true">{title}</div> : <h1 className="nav-title">{title}</h1>}
          <div className="nav-side right">{right}</div>
        </header>
        <main className={`shell${tab ? " with-tabs" : ""}`}>
          {large && <h1 className="large-title">{title}</h1>}
          <div ref={mark} aria-hidden="true" />
          {children}
        </main>
      </div>
      {tab && <TabBar active={tab} />}
    </>
  );
}

const TAB_ICONS = {
  vanor: <><circle cx="12" cy="12" r="9" /><path d="M8 12.3l2.7 2.7L16 9.5" /></>,
  installningar: <path d="M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.9 7.9 0 000-2l2-1.5-2-3.4-2.3 1a7.7 7.7 0 00-1.7-1L15 3.5h-4L10.6 6a7.7 7.7 0 00-1.7 1l-2.3-1-2 3.4 2 1.5a7.9 7.9 0 000 2l-2 1.5 2 3.4 2.3-1a7.7 7.7 0 001.7 1L11 20.5h4l.4-2.5a7.7 7.7 0 001.7-1l2.3 1 2-3.4z" />,
};

export function TabBar({ active }: { active: MainTab }) {
  const tabs: [MainTab, string, string][] = [["vanor", "Vanor", "#/"], ["installningar", "Inställningar", "#/installningar"]];
  return (
    <nav className="tabbar" aria-label="Huvudmeny">
      {tabs.map(([t, label, href]) => (
        <a key={t} href={href} aria-current={active === t ? "page" : undefined} onClick={() => haptic()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{TAB_ICONS[t]}</svg>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

/** Textknapp i navigeringsraden ("Redigera", "Spara"). */
export function NavLink({ href, children, strong }: { href: string; children: ReactNode; strong?: boolean }) {
  return <a className={`nav-btn${strong ? " strong" : ""}`} href={href}>{children}</a>;
}
