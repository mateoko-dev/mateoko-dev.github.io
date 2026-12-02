# Portfolio site — Matvii Korovin

One static page, no build step. Design: Korovin Japandi (palette, glass surfaces, NAMU 1910 headings).

## Before deploying

1. Open `index.html`, find `CONFIG` at the bottom and fill in:
   - `supabaseUrl`, `supabaseKey` — project URL and anon key (after step 2)
   - `links` — Upwork, Fiverr, GitHub profile, `mailto:` address
   - `case1`, `case2`, `case3` — repo, demo, video, store and site URLs
   Any empty link is hidden automatically.
2. Supabase → SQL editor → run `supabase/leads.sql`. New requests appear in the `leads` table.
3. Replace the three "Illustration" blocks with real screenshots when they exist (`<img src="img/case1.png" alt="...">` inside `.case-visual`).

## Deploy (GitHub Pages)

```bash
git init && git add . && git commit -m "Portfolio site"
git branch -M main
git remote add origin git@github.com:<you>/<you>.github.io.git
git push -u origin main
```
Settings → Pages → Deploy from branch `main` / root. For a custom domain add a `CNAME` file with the domain and set the DNS records GitHub shows.

## Notes

- Fonts NAMU 1910 / NAMU 1400 (rastvor.com.ua) are served from `fonts/`. Check the font license allows web embedding on a commercial site before going live.
- Long English text uses the system sans instead of NAMU 1400: NAMU draws `f` close to `p`, which hurts readability in English.
