# DIALED: Toronto's specialty coffee, ranked by the people who drink it

**Live:** https://dialed-toronto.vercel.app

DIALED is Beli meets Letterboxd for Toronto specialty coffee. Google Maps rates coffee on vibes and caramel syrup; DIALED ranks cafés on three things that matter, **Cup**, **Vibe** and **Food**, using head-to-head votes and tasting logs from real drinkers.

There is no sign-up. Every visitor gets a silent anonymous Supabase session, so they can vote, log a cup or add a spot in one tap.

Built live at **Supabase Builder Day Toronto** (Dec 10, 2026).

---

## Features

| Feature | What it does |
|---|---|
| **Quick Battle** | Two cafés and one question ("Which pours the better cup?", "Which room would you rather sit in?", "Which has the better food?"). Tap one to vote. Each vote updates Elo ratings through the `record_battle()` RPC. After a vote, a nudge shows where the winner now ranks. |
| **Log a Cup** | A 15-second drawer: pick a café, the drink, Cup/Vibe/Food scores, tasting chips and a one-liner. A database trigger recomputes the café's scores. |
| **The Index** | A ranked grid sortable by Elo, Best Cup, Best Vibe or Best Food, with filters for Pour-Over, Laptop Friendly and Hi-Fi Vinyl. Each card shows the signature order, gear and vibe. |
| **Map + Near Me** | A Leaflet map with keyless Esri tiles. Near Me sorts by distance with the PostGIS `cafes_near()` RPC, and falls back to a client-side haversine sort. |
| **AI search** | Describe your perfect cup (for example, "natural Ethiopian, quiet, good croissant"). `/api/ai-search` asks Claude Haiku to rank cafés. It falls back to a weighted keyword search with a synonyms table if the API key is missing or the call fails. |
| **My Ranked List** | Your personal ranking built from your votes, saved in `localStorage`. |
| **Add a Spot** | Add a missing café. It appears for everyone in real time. |
| **Live everything** | A "just tasted" ticker, live score updates, a "N tasting live" presence count, and battle toasts broadcast to every open screen. |

## Tech stack

- **Next.js 16** (App Router, Turbopack), **React 19**, **TypeScript**
- **Tailwind CSS v4**, using a Riso zine palette of paper white, fluorescent pink (`#FF48B0`), riso blue (`#0078BF`), yellow (`#FFE800`) and heavy black type
- **Supabase** (`@supabase/supabase-js`): Postgres, anonymous auth, RLS, Realtime (Postgres Changes, Presence and Broadcast), PostGIS and RPCs
- **Anthropic SDK** (`claude-haiku-5-5`) for AI search
- `motion`, `sonner`, `canvas-confetti`, `lucide-react`, `leaflet`
- Fonts: Fraunces, Plus Jakarta Sans and JetBrains Mono
- Deployed on **Vercel**

## How Supabase is used

| Piece | Used for |
|---|---|
| `cafes` table | Café profiles (neighbourhood, address, lat/lng, roast profile, brew methods, vibe and food tags, signature order, gear notes) plus aggregate `cup_score`, `vibe_score`, `food_score`, `elo_rating` and `log_count`. `location` is a **generated** PostGIS column built from lat/lng, so never insert it. `address` is NOT NULL. |
| `cup_logs` table | Tasting logs: drink, the three scores, tasting chips, a one-liner and the author handle. |
| `head_to_head` table | Battle history. |
| Trigger on `cup_logs` | Recomputes a café's averages and `log_count` on every insert. |
| `record_battle(p_winner_id, p_loser_id, p_dimension)` | Records a battle and updates Elo. |
| `cafes_near(user_lat, user_lng)` | PostGIS distance ordering for Near Me. |
| Realtime Postgres Changes | Subscribes to `cafes` and `cup_logs` for live scores, the ticker and new spots. |
| Realtime Presence | The `dialed-presence` channel powers the "N tasting live" count. |
| Realtime Broadcast | The `dialed-live` channel sends battle results to every screen. |
| Anonymous auth + RLS | Every visitor gets a session silently on load, with zero sign-up. |

Extra seed data lives in `dialed-more-sample-data.sql`, kept in the project files rather than in this repo.

## Environment variables

Create `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable or anon key>   # or NEXT_PUBLIC_SUPABASE_ANON_KEY
ANTHROPIC_API_KEY=<optional; enables AI search>                  # server-only
```

The Supabase client is guarded, so the app still builds and renders if these are missing. Without `ANTHROPIC_API_KEY`, search uses the keyword fallback. Turn on **Anonymous sign-ins** under Supabase Auth → Providers.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build; must pass before pushing
npm run lint
```

## Deploy

Vercel auto-deploys every push to `main` of this repo. Set the three environment variables above in Vercel Project Settings → Environment Variables.

## Project layout

```
src/app/page.tsx              entry
src/app/api/ai-search/        Claude Haiku ranking with keyword fallback
src/components/Dialed.tsx     main page: hero, Battle, Discover, Index, drawers
src/components/Battle.tsx     Quick Battle
src/components/CafeCard.tsx   ranked card
src/components/CafeMap.tsx    Leaflet map
src/components/LogForm.tsx    Log a Cup
src/components/AddSpot.tsx    Add a Spot
src/components/MyList.tsx     My Ranked List
src/components/fx.tsx         hand-built visual effects (spotlight, aurora, click spark, word loop)
src/lib/supabase.ts           guarded client + ensureAnonSession()
src/lib/search.ts             weighted keyword search + synonyms
```
