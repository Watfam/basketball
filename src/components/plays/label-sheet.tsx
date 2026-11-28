"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Sheet, useSheetClose } from "@/components/ui/sheet";
import { haptic } from "@/lib/haptics";
import { SUB_FOR_CHOICES } from "@/lib/plays/marks";
import type { FrameLabel, OffenseId } from "@/lib/plays/types";

const TEXT_PRESETS = ["Screen", "Weak side", "Skip pass", "Seal", "Pop", "Fill"];

export type LabelDraft = { kind: FrameLabel["kind"]; text: string; forId?: OffenseId };

function LabelForm({ kind, initial, onSave, onDelete }: { kind: FrameLabel["kind"]; initial?: FrameLabel; onSave: (d: LabelDraft) => void; onDelete?: () => void }) {
  const close = useSheetClose();
  const [text, setText] = useState(initial?.text ?? "");
  const [forId, setForId] = useState<OffenseId | undefined>(initial?.forId);
  const ready = kind === "sub" ? text.trim().length > 0 && !!forId : text.trim().length > 0;

  function save() {
    if (!ready) return;
    haptic("tap");
    onSave({ kind, text: text.trim(), forId: kind === "sub" ? forId : undefined });
    close();
  }

  return (
    <div className="space-y-3">
      {kind === "text" ? (
        <>
          <div className="space-y-1">
            <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Words on the court</label>
            <Input autoFocus value={text} maxLength={28} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="Screen here, Weak side, Skip pass…" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEXT_PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setText(p)} className="rounded-full border border-line-strong px-3 py-1.5 text-xs font-bold text-foreground-dim hover:text-foreground">
                {p}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <label className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Jersey number coming in</label>
            <Input autoFocus value={text} inputMode="numeric" maxLength={3} onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, ""))} onKeyDown={(e) => e.key === "Enter" && save()} placeholder="12" />
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-foreground-mute">Takes the spot of</p>
            <div className="flex gap-1.5">
              {SUB_FOR_CHOICES.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={forId === id}
                  onClick={() => setForId(id)}
                  className={`flex h-10 flex-1 items-center justify-center rounded-full border text-sm font-extrabold ${forId === id ? "border-accent bg-accent/10 text-accent" : "border-line-strong text-foreground-dim"}`}
                >
                  {id.slice(1)}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-foreground-mute">The number is the player on your roster; the spot is the 1–5 position he replaces in this play.</p>
          </div>
        </>
      )}
      <div className="flex gap-2 pt-1">
        {onDelete && (
          <Button
            variant="secondary"
            onClick={() => {
              haptic("tap");
              onDelete();
              close();
            }}
          >
            Delete
          </Button>
        )}
        <Button size="lg" block onClick={save} disabled={!ready}>
          {initial ? "Save" : "Add to court"}
        </Button>
      </div>
    </div>
  );
}

export function LabelSheet({ kind, initial, onSave, onDelete, onClose }: { kind: FrameLabel["kind"]; initial?: FrameLabel; onSave: (d: LabelDraft) => void; onDelete?: () => void; onClose: () => void }) {
  return (
    <Sheet title={kind === "sub" ? "Sub in" : "Label"} onClose={onClose} opener={null} done={false}>
      <LabelForm kind={kind} initial={initial} onSave={onSave} onDelete={onDelete} />
    </Sheet>
  );
}
