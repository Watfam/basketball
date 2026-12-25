# Highlight reel MP4 maker

Tap **Make MP4** on a player's reel (game film > Highlights) and the app saves the reel, then starts the
GitHub Actions job `.github/workflows/reel-mp4.yml`. The job runs `make_reel.py`, which downloads only the
clip stretches from YouTube, cuts and captions them with ffmpeg, uploads the MP4 to the Supabase `reels`
bucket and records the result on the `hoops.film_reels` row. The reel page then plays the MP4 and offers a download.

One-time setup:

1. Run migrations 0044 and 0045 in the Supabase SQL editor.
2. GitHub repo > Settings > Secrets and variables > Actions: add `SUPABASE_URL` (the project URL) and
   `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Project Settings > API Keys > Secret keys > default, the `sb_secret_...` value; or the legacy service_role key). Optional: `YT_COOKIES`,
   the text of a cookies.txt export, if YouTube blocks the server downloads.
3. GitHub > Settings > Developer settings > Fine-grained tokens: a token for this repo with
   **Actions: Read and write**. Put it in Vercel (Project > Settings > Environment Variables) as
   `GITHUB_DISPATCH_TOKEN`, then redeploy. `GITHUB_REPO` (default `Watfam/basketball`) only needs setting if the repo moves.

Limits: the storage bucket takes files up to 50 MB (the job lowers the bitrate to fit about 45 MB, so very long reels get softer picture).
