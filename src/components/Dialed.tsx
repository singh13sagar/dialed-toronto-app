"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Coffee, Croissant, CakeSlice, Cookie, Donut, Sparkles, X, ArrowDownWideNarrow, Swords, PenLine, Compass, ArrowDown, List, Map as MapIcon, LocateFixed } from "lucide-react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import confetti from "canvas-confetti";
import { supabase, ensureAnonSession } from "@/lib/supabase";
import { searchCafes } from "@/lib/search";
import type { Cafe, CupLog, Dimension, SortKey } from "@/lib/types";
import { TopBar, Ticker } from "./TopBar";
import { Battle } from "./Battle";
import { CafeCard } from "./CafeCard";
import { Drawer } from "./Drawer";
import { LogForm, randomHandle, type LogPayload } from "./LogForm";
import { Notes } from "./Notes";
import { WarmAurora, Shiny, WordLoop } from "./fx";
import { AddSpot, HOODS, type NewSpot } from "./AddSpot";
import { MyList, loadMine, saveMine, rankMine, EMPTY_MINE, type Mine } from "./MyList";

const CafeMap = dynamic(() => import("./CafeMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-cream" />,
});

const DOWNTOWN: [number, number] = [43.6532, -79.3832];
function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b[0] - a[0]), dLng = toR(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const PRESETS = ["Bright washed pour-over", "Quiet + outlets + scratch bakery", "Hi-fi vinyl date spot", "Vegetarian savory food"];

const has = (arr: string[] | null | undefined, re: RegExp) => (arr ?? []).some((x) => re.test(x));
const FILTERS: { label: string; test: (c: Cafe) => boolean }[] = [
  { label: "All", test: () => true },
  { label: "Pour-Over", test: (c) => has(c.brew_methods, /pour|v60|filter|chemex|kalita|origami/i) },
  { label: "Laptop Friendly", test: (c) => has(c.vibe_tags, /laptop|work|outlet|study/i) },
  { label: "Hi-Fi Vinyl", test: (c) => has(c.vibe_tags, /hi-?fi|vinyl|record|listening/i) },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: "elo", label: "Elo Rank" },
  { key: "cup", label: "Best Cup" },
  { key: "vibe", label: "Best Vibe" },
  { key: "food", label: "Best Food" },
];

const sortVal = (c: Cafe, k: SortKey) =>
  k === "near" ? 0 : k === "elo" ? c.elo_rating ?? 0 : Number((k === "cup" ? c.cup_score : k === "vibe" ? c.vibe_score : c.food_score) ?? 0);

function pickPair(cafes: Cafe[], prev?: [Cafe, Cafe] | null): [Cafe, Cafe] | null {
  if (cafes.length < 2) return null;
  for (let tries = 0; tries < 8; tries++) {
    const a = Math.floor(Math.random() * cafes.length);
    let b = Math.floor(Math.random() * (cafes.length - 1));
    if (b >= a) b++;
    const p: [Cafe, Cafe] = [cafes[a], cafes[b]];
    if (!prev || (p[0].id !== prev[0].id && p[0].id !== prev[1].id) || tries === 7) return p;
  }
  return [cafes[0], cafes[1]];
}

const HEADLINE = "Google Maps rates coffee on vibes and caramel syrup.".split(" ");

export default function Dialed() {
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [logs, setLogs] = useState<CupLog[]>([]);
  const [totalCups, setTotalCups] = useState(0);
  const [online, setOnline] = useState(1);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [sort, setSort] = useState<SortKey>("elo");
  const [pairIds, setPairIds] = useState<[string, string] | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [logCafe, setLogCafe] = useState<string | null>(null);
  const [logKey, setLogKey] = useState(0);
  const [logHandle, setLogHandle] = useState("");
  const [notesCafe, setNotesCafe] = useState<Cafe | null>(null);
  const [notes, setNotes] = useState<CupLog[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [mine, setMine] = useState<Mine>(EMPTY_MINE);
  const [mineOpen, setMineOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const [mapSel, setMapSel] = useState<string | null>(null);
  const [userLoc, setUserLoc] = useState<[number, number] | null>(null);
  const [dist, setDist] = useState<Map<string, number> | null>(null);
  const [locating, setLocating] = useState(false);
  const userId = useRef<string | null>(null);
  const handle = useRef<string>("");
  const gridRef = useRef<HTMLDivElement>(null);
  const [lastWin, setLastWin] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const liveRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);

  // boot: anon auth + data + realtime
  useEffect(() => {
    handle.current = (typeof window !== "undefined" && localStorage.getItem("dialed_handle")) || randomHandle();
    try {
      localStorage.setItem("dialed_handle", handle.current);
    } catch {}
    setTimeout(() => setMine(loadMine()), 0);
    const sb = supabase;
    if (!sb) {
      setTimeout(() => setLoading(false), 0);
      return;
    }
    ensureAnonSession().then((id) => (userId.current = id));

    (async () => {
      const [c, l, count] = await Promise.all([
        sb.from("cafes").select("*").order("elo_rating", { ascending: false }),
        sb.from("cup_logs").select("*").order("created_at", { ascending: false }).limit(30),
        sb.from("cup_logs").select("id", { count: "exact", head: true }),
      ]);
      if (c.data) {
        setCafes(c.data as Cafe[]);
        const p = pickPair(c.data as Cafe[]);
        if (p) setPairIds([p[0].id, p[1].id]);
      }
      if (l.data) setLogs(l.data as CupLog[]);
      setTotalCups(count.count ?? (l.data?.length ?? 0));
      setLoading(false);
    })();

    const ch = sb
      .channel("dialed-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "cafes" }, (payload) => {
        const row = payload.new as Cafe;
        if (!row?.id) return;
        setCafes((prev) => (prev.some((x) => x.id === row.id) ? prev.map((x) => (x.id === row.id ? { ...x, ...row } : x)) : [...prev, row]));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cup_logs" }, (payload) => {
        const row = payload.new as CupLog;
        setLogs((prev) => (prev.some((x) => x.id === row.id) ? prev : [row, ...prev].slice(0, 40)));
        setTotalCups((n) => n + 1);
        setNotes((prev) => (prev.length && prev[0]?.cafe_id === row.cafe_id && !prev.some((x) => x.id === row.id) ? [row, ...prev] : prev));
      })
      // Realtime Broadcast: every other open screen sees battles as they happen
      .on("broadcast", { event: "battle" }, ({ payload }) => {
        const p = payload as { w?: string; l?: string; dim?: string };
        if (!p?.w || !p?.l) return;
        toast(`⚡ Someone just picked ${p.w}`, { description: `over ${p.l} on ${p.dim ?? "cup"} · live`, duration: 2600 });
      })
      .subscribe();
    liveRef.current = ch;
    const key = Math.random().toString(36).slice(2);
    const presence = sb.channel("dialed-presence", { config: { presence: { key } } });
    presence
      .on("presence", { event: "sync" }, () => setOnline(Math.max(1, Object.keys(presence.presenceState()).length)))
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await presence.track({ at: Date.now() });
      });
    return () => {
      liveRef.current = null;
      sb.removeChannel(ch);
      sb.removeChannel(presence);
    };
  }, []);

  const cafeMap = useMemo(() => new Map(cafes.map((c) => [c.id, c])), [cafes]);
  const pair = useMemo<[Cafe, Cafe] | null>(() => {
    if (!pairIds) return null;
    const a = cafeMap.get(pairIds[0]);
    const b = cafeMap.get(pairIds[1]);
    return a && b ? [a, b] : null;
  }, [pairIds, cafeMap]);

  // Real AI search (Claude Haiku via /api/ai-search). Keyword search shows instantly; AI ranking replaces it when it lands.
  const [ai, setAi] = useState<{ q: string; results: { id: string; why: string }[] } | null>(null);
  const aiCache = useRef(new Map<string, { id: string; why: string }[]>());
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || !cafes.length) return;
    const key = q.toLowerCase();
    const cached = aiCache.current.get(key);
    if (cached) {
      setAi({ q, results: cached });
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/ai-search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: q, cafes }),
          signal: AbortSignal.any ? AbortSignal.any([ctrl.signal, AbortSignal.timeout(7000)]) : ctrl.signal,
        });
        if (!r.ok) return;
        const j = (await r.json()) as { results?: { id: string; why: string }[] };
        if (j.results?.length) {
          aiCache.current.set(key, j.results);
          setAi({ q, results: j.results });
        }
      } catch {
        /* silent fallback to keyword search */
      }
    }, 650);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // cafes intentionally omitted: realtime score updates shouldn't re-trigger AI calls
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, cafes.length]);
  const hits = useMemo(() => {
    const kw = searchCafes(cafes, query);
    if (!kw || !ai || ai.q !== query.trim()) return kw;
    const byId = new Map(cafes.map((c) => [c.id, c]));
    const aiHits = ai.results.flatMap((r, i) => {
      const cafe = byId.get(r.id);
      return cafe ? [{ cafe, score: 100 - i, reasons: [`✦ AI · ${r.why}`] }] : [];
    });
    return aiHits.length ? aiHits : kw;
  }, [cafes, query, ai]);
  const reasonMap = useMemo(() => new Map((hits ?? []).map((h) => [h.cafe.id, h.reasons])), [hits]);

  const eloRank = useMemo(() => {
    const m = new Map<string, number>();
    [...cafes].sort((a, b) => (b.elo_rating ?? 0) - (a.elo_rating ?? 0)).forEach((c, i) => m.set(c.id, i + 1));
    return m;
  }, [cafes]);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.label === filter) ?? FILTERS[0];
    const base = hits ? hits.map((h) => h.cafe) : cafes;
    const filtered = base.filter(f.test);
    if (hits) return filtered; // relevance order while searching
    if (sort === "near" && dist) return [...filtered].sort((a, b) => (dist.get(a.id) ?? 1e9) - (dist.get(b.id) ?? 1e9));
    return [...filtered].sort((a, b) => sortVal(b, sort) - sortVal(a, sort));
  }, [cafes, hits, filter, sort, dist]);

  const nearMe = async () => {
    setLocating(true);
    setQuery("");
    const loc = await new Promise<[number, number]>((resolve) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(DOWNTOWN);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve([p.coords.latitude, p.coords.longitude]),
        () => resolve(DOWNTOWN),
        { timeout: 6000, maximumAge: 300000 },
      );
    });
    const usingFallback = loc === DOWNTOWN;
    // if far from Toronto (e.g. a remote judge), anchor at downtown so distances stay meaningful
    const anchor: [number, number] = haversineKm(loc, DOWNTOWN) > 60 ? DOWNTOWN : loc;
    setUserLoc(anchor);
    const m = new Map<string, number>();
    let viaPostgis = false;
    if (supabase) {
      const { data, error } = await supabase.rpc("cafes_near", { user_lat: anchor[0], user_lng: anchor[1] });
      if (!error && Array.isArray(data)) {
        for (const r of data as Record<string, unknown>[]) {
          const id = r.id as string;
          const k = Object.keys(r).find((x) => /dist/i.test(x));
          if (!id || !k || r[k] == null) continue;
          const v = Number(r[k]);
          m.set(id, /km/i.test(k) ? v : v / 1000);
        }
        viaPostgis = m.size > 0;
      }
    }
    if (!viaPostgis) for (const c of cafes) if (c.lat != null && c.lng != null) m.set(c.id, haversineKm(anchor, [c.lat, c.lng]));
    setDist(m);
    setSort("near");
    setLocating(false);
    toast(anchor === DOWNTOWN && !usingFallback ? "Showing distances from Downtown Toronto" : usingFallback ? "Location off — measuring from Downtown Toronto" : "Sorted by distance from you", {
      description: viaPostgis ? "PostGIS · cafes_near()" : undefined,
    });
  };

  const nextPair = useCallback(() => {
    const p = pickPair(cafes, pair);
    if (p) setPairIds([p[0].id, p[1].id]);
  }, [cafes, pair]);

  const updateMine = (fn: (m: Mine) => Mine) =>
    setMine((m) => {
      const next = fn(m);
      saveMine(next);
      return next;
    });
  const myRows = useMemo(() => rankMine(mine, cafeMap), [mine, cafeMap]);

  const vote = async (w: Cafe, l: Cafe, dim: Dimension) => {
    updateMine((m) => ({ ...m, w: { ...m.w, [w.id]: (m.w[w.id] ?? 0) + 1 }, l: { ...m.l, [l.id]: (m.l[l.id] ?? 0) + 1 } }));
    // optimistic Elo bump
    setCafes((prev) =>
      prev.map((c) =>
        c.id === w.id ? { ...c, elo_rating: (c.elo_rating ?? 1500) + 16 } : c.id === l.id ? { ...c, elo_rating: (c.elo_rating ?? 1500) - 12 } : c,
      ),
    );
    toast(`+16 Elo · ${w.name}`, { description: `beat ${l.name} on ${dim}`, duration: 1800 });
    confetti({ particleCount: 40, spread: 55, startVelocity: 28, origin: { y: 0.45, x: 0.75 }, colors: ["#FF48B0", "#0078BF", "#FFE800", "#111111"], scalar: 0.8 });
    setTimeout(nextPair, 600);
    setLastWin(w.id);
    liveRef.current?.send({ type: "broadcast", event: "battle", payload: { w: w.name, l: l.name, dim } });
    if (!supabase) return;
    const { error } = await supabase.rpc("record_battle", { p_winner_id: w.id, p_loser_id: l.id, p_dimension: dim });
    if (error) toast.error("Vote didn't land — try again");
  };

  const seeRank = () => {
    if (!lastWin) return;
    setQuery("");
    setFilter("All");
    setSort("elo");
    setView("list");
    setHighlight(lastWin);
    setTimeout(() => document.getElementById(`cafe-${lastWin}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    setTimeout(() => setHighlight(null), 5000);
  };

  const openLog = (cafeId?: string) => {
    setLogCafe(cafeId ?? null);
    setLogHandle(handle.current);
    setLogKey((k) => k + 1);
    setLogOpen(true);
  };

  const submitLog = async (p: LogPayload) => {
    if (!supabase) {
      toast.error("Database not connected");
      return false;
    }
    const row: Record<string, unknown> = { ...p };
    if (userId.current) row.user_id = userId.current;
    let { error } = await supabase.from("cup_logs").insert(row);
    if (error && row.user_id) {
      delete row.user_id;
      ({ error } = await supabase.from("cup_logs").insert(row));
    }
    if (error) {
      toast.error("Couldn't post that cup", { description: error.message });
      return false;
    }
    updateMine((m) => {
      const prev = m.logs[p.cafe_id] ?? { cup: 0, n: 0 };
      return { ...m, logs: { ...m.logs, [p.cafe_id]: { cup: prev.cup + p.cup_score, n: prev.n + 1 } } };
    });
    handle.current = p.author_handle;
    try {
      localStorage.setItem("dialed_handle", p.author_handle);
    } catch {}
    setLogOpen(false);
    const name = cafeMap.get(p.cafe_id)?.name ?? "the index";
    toast.success(`Logged at ${name}`, { description: `${p.cup_score.toFixed(1)} cup · scores updating live` });
    confetti({ particleCount: 90, spread: 80, origin: { y: 0.7 }, colors: ["#FF48B0", "#0078BF", "#FFE800", "#111111"] });
    return true;
  };

  const insertCafe = async (n: NewSpot): Promise<Cafe | null> => {
    if (!supabase) {
      toast.error("Database not connected");
      return null;
    }
    const [la, ln] = HOODS[n.neighborhood] ?? DOWNTOWN;
    const lat = la + (Math.random() - 0.5) * 0.006;
    const lng = ln + (Math.random() - 0.5) * 0.008;
    const row: Record<string, unknown> = {
      ...n,
      address: n.address?.trim() || `${n.neighborhood}, Toronto`,
      signature_order: n.signature_order || "",
      gear_notes: "",
      lat,
      lng,
      vibe_tags: n.vibe_tags ?? [],
      brew_methods: n.brew_methods ?? [],
      food_tags: [],
      blurb: "Freshly added by the community — log the first cup.",
      elo_rating: 1500,
      log_count: 0,
    };
    // location is a generated column (from lat/lng), so never send it.
    // fallbacks for any NOT NULL column the live schema enforces that we didn't send
    const FALLBACK: Record<string, unknown> = {
      address: `${n.neighborhood}, Toronto`,
      neighborhood: n.neighborhood,
      roast_profile: "Medium / Balanced",
      food_tier: "Coffee First",
      gear_notes: "",
      signature_order: "",
      blurb: "",
      vibe_tags: [],
      brew_methods: [],
      food_tags: [],
      cup_score: 0,
      vibe_score: 0,
      food_score: 0,
      elo_rating: 1500,
      log_count: 0,
    };
    let res = await supabase.from("cafes").insert(row).select().single();
    for (let i = 0; res.error && i < 6; i++) {
      const msg = res.error.message;
      const notNull = msg.match(/null value in column "([^"]+)"/);
      if (notNull) {
        const col = notNull[1];
        if (row[col] != null && row[col] !== "") break;
        row[col] = col in FALLBACK ? FALLBACK[col] : "";
      } else break;
      res = await supabase.from("cafes").insert(row).select().single();
    }
    if (res.error) {
      toast.error("Couldn't add that spot", { description: res.error.message });
      return null;
    }
    const created = res.data as Cafe;
    setCafes((prev) => (prev.some((x) => x.id === created.id) ? prev : [...prev, created]));
    return created;
  };

  // quick-add from the Log a Cup picker: returns the new café id so the form can select it
  const quickAddCafe = async (name: string, neighborhood: string) => {
    const created = await insertCafe({ name, neighborhood, roast_profile: "Medium / Balanced", food_tier: "Coffee First", vibe_tags: [], brew_methods: ["Espresso"], signature_order: "" });
    if (created) toast.success(`${created.name} added`, { description: "Now log the first cup" });
    return created?.id ?? null;
  };

  const addSpot = async (n: NewSpot) => {
    const created = await insertCafe(n);
    if (!created) return false;
    setAddOpen(false);
    toast.success(`${created.name} is on the map`, { description: "Live for everyone now" });
    confetti({ particleCount: 70, spread: 70, origin: { y: 0.7 }, colors: ["#FF48B0", "#0078BF", "#FFE800"] });
    return true;
  };

  const openNotes = async (c: Cafe) => {
    setNotesCafe(c);
    setNotes([]);
    if (!supabase) return;
    setNotesLoading(true);
    const { data } = await supabase.from("cup_logs").select("*").eq("cafe_id", c.id).order("created_at", { ascending: false });
    setNotes((data as CupLog[]) ?? []);
    setNotesLoading(false);
  };

  const runPreset = (p: string) => {
    setQuery(p);
    setFilter("All");
    setTimeout(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <div>
      <TopBar totalCups={totalCups} online={online} myCount={myRows.length} onMine={() => setMineOpen(true)} onLog={() => openLog()} />
      <Ticker logs={logs} cafes={cafeMap} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* HERO */}
        <section className="relative isolate flex flex-col items-center pb-6 pt-5 text-center sm:pt-7">
          <WarmAurora />
          <WordLoop icons={[<Coffee key="a" size={56} />, <Croissant key="b" size={56} />, <CakeSlice key="c" size={56} />, <Cookie key="d" size={56} />, <Donut key="e" size={56} />]} />
          <div className="flex flex-col items-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-matcha/25 bg-paper/70 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-matcha backdrop-blur">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-matcha" />
              {online} tasting live · {totalCups} cups logged
            </div>
            <h1 className="mt-3 max-w-4xl riso-text font-display text-[clamp(28px,7.6vw,56px)] font-bold leading-[1.02] tracking-tight text-ink">
              {HEADLINE.map((w, i) => (
                <motion.span
                  key={i}
                  className="mr-[0.22em] inline-block"
                  initial={{ opacity: 0, filter: "blur(10px)", y: 12 }}
                  animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
                  transition={{ delay: 0.05 * i, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                >
                  {w}
                </motion.span>
              ))}
              <motion.span
                className="inline-block italic"
                initial={{ opacity: 0, filter: "blur(10px)", y: 12 }}
                animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
                transition={{ delay: 0.05 * HEADLINE.length + 0.15, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              >
                <Shiny>We don&apos;t.</Shiny>
              </motion.span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-snug text-muted sm:text-base">
              Toronto&apos;s best specialty coffee, ranked by the people who drink it, on Cup, Vibe and Food.
            </p>
            <ol className="mt-3.5 flex w-full max-w-xl items-stretch justify-center gap-2">
              {[
                { n: "01", icon: <Swords size={16} />, t: "Battle", d: "pick one" },
                { n: "02", icon: <PenLine size={16} />, t: "Log", d: "15 sec" },
                { n: "03", icon: <Compass size={16} />, t: "Discover", d: "your next spot" },
              ].map((st) => (
                <li key={st.n} className="flex flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-ink bg-paper px-2 py-1.5">
                  <span className="text-terra">{st.icon}</span>
                  <span className="font-display text-sm font-bold text-ink sm:text-base">{st.t}</span>
                  <span className="hidden whitespace-nowrap text-xs text-muted lg:inline">{st.d}</span>
                </li>
              ))}
            </ol>

          </div>

          <div className="mt-4 w-full max-w-xl text-left sm:mt-5">
            <Battle pair={pair} onVote={vote} onShuffle={nextPair} />
            <AnimatePresence>
              {lastWin && cafeMap.get(lastWin) && (
                <motion.button
                  key="nudge"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  onClick={seeRank}
                  className="mx-auto mt-5 flex items-center gap-2 rounded-full border-2 border-ink bg-[var(--c-yellow)] px-4 py-2 text-sm font-bold text-ink"
                >
                  See where {cafeMap.get(lastWin)?.name} ranks
                  <span className="font-mono">#{eloRank.get(lastWin)}</span>
                  <ArrowDown size={15} className="animate-bounce" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </section>
        <section className="mx-auto max-w-3xl pb-8 pt-6">
          <div className="mb-4 text-center">
            <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-terra">03 · Discover</div>
            <h2 className="mt-1 riso-text font-display text-3xl font-bold text-ink sm:text-4xl">Find your cup</h2>
            <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-ink bg-terra px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink sm:hidden">
              <Sparkles size={10} aria-hidden /> <Shiny>AI-powered</Shiny>
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-hair bg-paper/80 px-5 py-3.5 backdrop-blur riso-shadow focus-within:border-terra">
            <Sparkles size={18} className="shrink-0 text-terra" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Describe your perfect cup… “natural Ethiopian, quiet, good croissant”"
              aria-label="AI-powered café search"
              className="w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted/70"
            />
            <span className="hidden shrink-0 items-center gap-1 rounded-full border border-ink bg-terra px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink sm:inline-flex">
              <Sparkles size={10} aria-hidden /> <Shiny>AI-powered</Shiny>
            </span>
            {query && (
              <button onClick={() => setQuery("")} aria-label="Clear" className="rounded-full p-1 text-muted hover:bg-cream hover:text-ink">
                <X size={16} />
              </button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => runPreset(p)}
                className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition hover:-translate-y-0.5 ${
                  query === p ? "border-ink bg-terra text-ink" : "border-hair bg-paper text-ink hover:border-terra/60"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </section>

        {/* FILTER + SORT */}
        <div ref={gridRef} className="sticky top-[61px] z-20 -mx-4 scroll-mt-16 border-y border-hair bg-cream/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
              {FILTERS.map((f) => (
                <button
                  key={f.label}
                  onClick={() => setFilter(f.label)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${
                    filter === f.label ? "border-ink bg-ink text-cream" : "border-hair bg-paper text-ink hover:border-ink/40"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
              <div className="flex shrink-0 rounded-full border border-hair bg-paper p-0.5">
                {(["list", "map"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold capitalize transition ${view === v ? "bg-ink text-cream" : "text-muted hover:text-ink"}`}
                  >
                    {v === "list" ? <List size={13} /> : <MapIcon size={13} />} {v}
                  </button>
                ))}
              </div>
              <button
                onClick={nearMe}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition ${sort === "near" && !query ? "border-matcha bg-matcha text-paper" : "border-hair bg-paper text-ink hover:border-matcha/60"}`}
              >
                <LocateFixed size={13} className={locating ? "animate-spin" : ""} /> Near Me
              </button>
              <ArrowDownWideNarrow size={15} className="shrink-0 text-muted" />
              <div className="flex shrink-0 rounded-full border border-hair bg-paper p-0.5">
                {SORTS.map((s) => (
                  <button
                    key={s.key}
                    onClick={() => {
                      setSort(s.key);
                      setQuery("");
                    }}
                    className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${
                      sort === s.key && !query ? "bg-ink text-cream" : "text-muted hover:text-ink"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-baseline justify-between pb-2 pt-6">
          <h2 className="font-display text-2xl font-semibold text-ink">
            {query ? <>Matches for <span className="italic text-terra">“{query}”</span></> : "The Index"}
          </h2>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-muted">{visible.length} cafés</span>
            <button onClick={() => setAddOpen(true)} className="riso-btn rounded-full bg-[var(--c-yellow)] px-3 py-1 text-xs font-bold text-ink">
              + Add a missing spot
            </button>
          </div>
        </div>

        {view === "map" && (
          <section className="grid gap-5 pb-8 lg:grid-cols-[1.4fr_1fr]">
            <div className="relative h-[58vh] min-h-[380px] overflow-hidden rounded-[28px] border border-hair riso-shadow lg:h-[640px]">
              <CafeMap cafes={visible} selectedId={mapSel} userLoc={userLoc} onSelect={setMapSel} />
            </div>
            <div>
              {(() => {
                const c = (mapSel && cafeMap.get(mapSel)) || visible[0];
                if (!c) return null;
                return (
                  <CafeCard
                    cafe={c}
                    rank={eloRank.get(c.id) ?? 0}
                    reasons={reasonMap.get(c.id)}
                    distanceKm={dist?.get(c.id)}
                    onLog={() => openLog(c.id)}
                    onNotes={() => openNotes(c)}
                  />
                );
              })()}
              <p className="mt-3 text-center text-xs text-muted">Tap a pin to preview · blue pins are 9.0+ cups</p>
            </div>
          </section>
        )}
        <section className={`grid gap-5 pb-24 md:grid-cols-2 ${view === "map" ? "hidden" : ""}`}>
          {loading &&
            Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-[420px] animate-pulse rounded-3xl border border-hair bg-paper" />)}
          {!loading && !supabase && (
            <p className="col-span-full rounded-3xl border border-dashed border-hair p-10 text-center text-muted">
              Database not connected. Set NEXT_PUBLIC_SUPABASE_URL and a publishable key.
            </p>
          )}
          {!loading && supabase && visible.length === 0 && (
            <p className="col-span-full py-16 text-center font-display text-xl italic text-muted">
              Nothing matched that pour. Try a preset above.
            </p>
          )}
          <AnimatePresence mode="popLayout">
            {visible.map((c) => (
              <CafeCard
                key={c.id}
                cafe={c}
                rank={eloRank.get(c.id) ?? 0}
                reasons={reasonMap.get(c.id)}
                distanceKm={sort === "near" ? dist?.get(c.id) : undefined}
                onLog={() => openLog(c.id)}
                onNotes={() => openNotes(c)}
                highlight={highlight === c.id}
              />
            ))}
          </AnimatePresence>
        </section>
      </main>

      <footer className="border-t border-hair py-8 text-center text-xs text-muted">
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-ink">Powered by Supabase</p>
        <ul className="mx-auto mb-4 flex max-w-3xl flex-wrap justify-center gap-1.5 px-4">
          {[
            ["Realtime", "live scores + ticker"],
            ["Broadcast", "battles on every screen"],
            ["Presence", "who's here now"],
            ["PostGIS", "cafes_near()"],
            ["Postgres RPC", "Elo record_battle()"],
            ["Triggers", "score recompute"],
            ["RLS + Anon Auth", "zero sign-up"],
          ].map(([k, v]) => (
            <li key={k} className="rounded-full border border-ink bg-paper px-2.5 py-1 text-ink">
              <span className="font-semibold">{k}</span> <span className="text-muted">· {v}</span>
            </li>
          ))}
        </ul>
        <span className="font-display italic">DIALED</span> · built live at Supabase Builder Day Toronto
      </footer>

      <Drawer open={logOpen} onClose={() => setLogOpen(false)} title="Log a Cup" kicker="15-second tasting note">
        <LogForm key={logKey} cafes={cafes} initialCafeId={logCafe} initialHandle={logHandle} onSubmit={submitLog} onAddCafe={quickAddCafe} />
      </Drawer>
      <Drawer open={addOpen} onClose={() => setAddOpen(false)} title="Add a Missing Spot" kicker="Know a place we don't?">
        <AddSpot onSubmit={addSpot} />
      </Drawer>
      <Drawer open={mineOpen} onClose={() => setMineOpen(false)} title="My Ranked List" kicker="Your Toronto, Beli-style">
        <MyList rows={myRows} />
      </Drawer>
      <Drawer open={!!notesCafe} onClose={() => setNotesCafe(null)} title={notesCafe?.name ?? ""} kicker={`Tasting notes · ${notesCafe?.neighborhood ?? ""}`}>
        <Notes logs={notes} loading={notesLoading} />
      </Drawer>
    </div>
  );
}
