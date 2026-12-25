import { notFound } from "next/navigation";
import { BrandLockup } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";
import { ReelPlayer } from "@/components/film/reel-player";
import { getReel } from "@/lib/film/store";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Highlight reel", robots: { index: false, follow: false } };

export default async function ReelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const reel = await getReel(supabase.schema("hoops"), id);
  if (!reel) notFound();

  return (
    <div className="court-glow flex-1 px-4 py-8">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <BrandLockup size={36} />
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent">Highlight reel</p>
          <h1 className="mt-1 font-display text-4xl uppercase leading-none tracking-wide text-foreground">{reel.title}</h1>
          {reel.subtitle && <p className="mt-2 text-sm text-foreground-dim">{reel.subtitle}</p>}
        </div>
        {reel.mp4.url ? (
          <div className="space-y-3">
            <video src={reel.mp4.url.split("?")[0]} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
            <a href={reel.mp4.url} className={buttonClass({ size: "lg" })}>
              Download the video
            </a>
          </div>
        ) : (
          <>
            {(reel.mp4.status === "queued" || reel.mp4.status === "working") && (
              <p className="rounded-xl border border-line bg-surface p-3 text-xs text-foreground-dim">A downloadable video of this reel is being made. Reload this page in a few minutes to get it. You can watch it here in the meantime.</p>
            )}
            <ReelPlayer videoId={reel.videoId} clips={reel.clips} />
          </>
        )}
      </div>
    </div>
  );
}
