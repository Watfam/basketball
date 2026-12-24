"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type Phase = "idle" | "run" | "done";

/** Any tap on an in-app link can take a moment the first time (the page is built on the server). This shows a bar across the top and dims the page until the new screen arrives, so the tap never looks dead. */
function Progress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [phase, setPhase] = useState<Phase>("idle");
  const target = useRef<string | null>(null);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const next = url.pathname + url.search;
      if (next === window.location.pathname + window.location.search) return;
      target.current = next;
      clear();
      setPhase("run");
      // If nothing arrives (a slow connection, a link that did something else) stop pretending after a while.
      timers.current.push(window.setTimeout(() => setPhase("idle"), 12000));
    };
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      clear();
    };
  }, []);

  // Coming back to a screen the browser kept frozen (Safari's Back) brings its "loading" state with it, which would leave the page dimmed until the timeout.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      target.current = null;
      clear();
      setPhase("idle");
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // The new screen has arrived.
  useEffect(() => {
    if (target.current === null) return;
    target.current = null;
    clear();
    setPhase("done");
    timers.current.push(window.setTimeout(() => setPhase("idle"), 400));
  }, [pathname, search]);

  useEffect(() => {
    if (phase === "run") document.documentElement.dataset.navigating = "1";
    else delete document.documentElement.dataset.navigating;
  }, [phase]);

  return <div aria-hidden className="nav-progress" data-phase={phase} />;
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Progress />
    </Suspense>
  );
}
