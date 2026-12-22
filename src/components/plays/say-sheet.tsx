"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, useSheetClose } from "@/components/ui/sheet";
import { haptic } from "@/lib/haptics";
import { sayItToDraw, type SayResult } from "@/lib/plays/say";
import type { Frame } from "@/lib/plays/types";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionCtor = new () => Recognition;

const EXAMPLE = "5 out. 1 passes to 2, 3 cuts to the basket. 5 screens for 4, 4 pops to the right wing. 2 passes to 4, 4 shoots.";

function Body({ base, later, onApply }: { base: Frame; later: number; onApply: (r: SayResult) => void }) {
  const close = useSheetClose();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const [canListen] = useState(() => {
    if (typeof window === "undefined") return false;
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
  });

  useEffect(() => () => rec.current?.stop(), []);

  const result = useMemo(() => (text.trim() ? sayItToDraw(text, base) : null), [text, base]);
  const steps = result ? result.frames.length : 0;

  function listen() {
    haptic("tap");
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      const said = Array.from(e.results as ArrayLike<ArrayLike<{ transcript: string }>>)
        .map((x) => x[0].transcript.trim())
        .join(". ");
      setText((t) => (t.trim() ? `${t.trim().replace(/[.]*$/, ".")} ${said}` : said));
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-foreground-dim">
        Say the play the way you would call it. One sentence is one step; things joined by &ldquo;and&rdquo; happen together. Name a set first if you like: 5 out, 4 out 1 in, horns, box.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder={EXAMPLE}
        className="w-full resize-none rounded-xl border border-line-strong bg-raised px-3 py-2 text-sm text-foreground placeholder:text-foreground-mute focus:border-accent focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        {canListen && (
          <button
            type="button"
            onClick={listen}
            aria-pressed={listening}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide ${listening ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim hover:border-accent hover:text-accent"}`}
          >
            {listening ? "Listening. Tap to stop" : "Speak it"}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setText(EXAMPLE);
          }}
          className="rounded-full border border-line-strong px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute hover:text-foreground-dim"
        >
          Try an example
        </button>
      </div>
      {result && (
        <div className="rounded-xl border border-line bg-raised px-3 py-2 text-sm">
          <p className="font-bold text-foreground">
            {steps} {steps === 1 ? "step" : "steps"} ready
          </p>
          {result.missed.length > 0 && (
            <>
              <p className="mt-1 text-xs font-bold uppercase tracking-wide text-foreground-mute">Could not read</p>
              <ul className="mt-0.5 space-y-0.5 text-foreground-dim">
                {result.missed.map((m, i) => (
                  <li key={i}>&ldquo;{m}&rdquo;</li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-foreground-mute">Try &ldquo;3 cuts to the left wing&rdquo; or &ldquo;1 passes to 2&rdquo;. Those parts will be left off.</p>
            </>
          )}
        </div>
      )}
      <Button
        block
        size="lg"
        disabled={!result || steps === 0 || (steps === 1 && result.frames[0].lines.length === 0 && result.missed.length > 0)}
        onClick={() => {
          if (!result) return;
          haptic("tap");
          onApply(result);
          close();
        }}
      >
        Draw it
      </Button>
      {later > 0 && <p className="text-center text-xs text-foreground-mute">This replaces this step and the {later === 1 ? "step" : `${later} steps`} after it. Undo brings them back.</p>}
    </div>
  );
}

export function SaySheet({ base, later, onApply, onClose, opener }: { base: Frame; later: number; onApply: (r: SayResult) => void; onClose: () => void; opener: HTMLElement | null }) {
  return (
    <Sheet title="Say it to draw" onClose={onClose} opener={opener}>
      <Body base={base} later={later} onApply={onApply} />
    </Sheet>
  );
}
