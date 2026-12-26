/** Starts the GitHub Actions job that cuts a reel into an MP4 (.github/workflows/reel-mp4.yml). */

const REPO = process.env.GITHUB_REPO ?? "Watfam/basketball";

export const DISPATCH_NOT_READY =
  "The MP4 maker is not connected yet: add GITHUB_DISPATCH_TOKEN to the Vercel environment variables (see the setup notes), then try again.";

export async function dispatchReelJob(reelId: string): Promise<{ error: string | null }> {
  // GitHub's servers are blocked by YouTube, so reels wait as "queued" for the Mac worker (scripts/reel-mp4/local_run.py) unless this is switched on.
  if (process.env.REEL_WORKER !== "github") return { error: null };
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { error: DISPATCH_NOT_READY };
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/reel-mp4.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { reel_id: reelId } }),
    });
    if (res.status === 204) return { error: null };
    if (res.status === 401 || res.status === 403 || res.status === 404) return { error: "GitHub would not start the MP4 job. The access token may be missing the Actions permission for this repo." };
    return { error: `GitHub answered ${res.status} when starting the MP4 job.` };
  } catch {
    return { error: "Could not reach GitHub to start the MP4 job." };
  }
}
