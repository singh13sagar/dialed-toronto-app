"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Swords, Shuffle } from "lucide-react";
import type { Cafe, Dimension } from "@/lib/types";
import { fmt, scoreColor } from "./ui";
import { Spotlight, ClickSpark } from "./fx";

const DIMS: { key: Dimension; q: string; tag: string }[] = [
  { key: "cup", q: "Which pours the better cup?", tag: "Cup" },
  { key: "vibe", q: "Which room would you rather sit in?", tag: "Vibe" },
  { key: "food", q: "Which has the better food?", tag: "Food" },
];

export function Battle({
  pair,
  onVote,
  onShuffle,
}: {
  pair: [Cafe, Cafe] | null;
  onVote: (winner: Cafe, loser: Cafe, dim: Dimension) => void;
  onShuffle: () => void;
}) {
  const [round, setRound] = useState(0);
  const D = DIMS[round % DIMS.length];
  const dim = D.key;
  const [picked, setPicked] = useState<string | null>(null);

  const vote = (w: Cafe, l: Cafe) => {
    if (picked) return;
    setPicked(w.id);
    onVote(w, l, dim);
    setTimeout(() => {
      setPicked(null);
      setRound((r) => r + 1);
    }, 650);
  };

  return (
    <Spotlight color="rgba(0, 120, 191, 0.10)" className="overflow-hidden rounded-[28px] border border-hair/80 bg-paper/85 p-4 riso-shadow backdrop-blur-xl sm:p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Swords size={16} className="text-terra" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-ink">Quick Battle</span>
          <span className="font-mono text-[11px] uppercase tracking-widest text-muted">· Beli Mode</span>
        </div>
        <button onClick={onShuffle} aria-label="New pair" className="rounded-full p-1.5 text-muted transition hover:bg-cream hover:text-ink">
          <Shuffle size={15} />
        </button>
      </div>
      <AnimatePresence mode="wait">
        <motion.p
          key={dim}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.3 }}
          className="mt-1.5 font-display text-xl leading-snug text-ink sm:text-2xl"
        >
          {D.q}
        </motion.p>
      </AnimatePresence>

      <div className="mt-2 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
        <span className="h-px flex-1 bg-hair" /> Tap one to vote <span className="h-px flex-1 bg-hair" />
      </div>
      <ClickSpark className="mt-2.5">
      <div className="relative grid grid-cols-2 gap-3">
        {pair ? (
          <AnimatePresence mode="popLayout" initial={false}>
            {pair.map((c, i) => {
              const other = pair[1 - i];
              const won = picked === c.id;
              const lost = picked && picked !== c.id;
              const score = dim === "cup" ? c.cup_score : dim === "vibe" ? c.vibe_score : c.food_score;
              return (
                <motion.button
                  key={c.id + i}
                  layout
                  initial={{ opacity: 0, y: 14, rotate: i ? 1.5 : -1.5 }}
                  animate={{
                    opacity: lost ? 0.4 : 1,
                    y: 0,
                    rotate: 0,
                    scale: won ? 1.04 : lost ? 0.96 : 1,
                  }}
                  exit={{ opacity: 0, y: -14 }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 380, damping: 26 }}
                  onClick={() => vote(c, other)}
                  className={`group relative flex min-h-[112px] flex-col justify-between rounded-2xl border p-3 sm:min-h-[128px] sm:p-4 text-left transition-colors ${
                    won ? "border-matcha bg-matcha/5" : "border-hair bg-cream hover:border-terra/60 hover:bg-paper"
                  }`}
                >
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted">{c.neighborhood}</div>
                    <div className="mt-1 font-display text-lg font-semibold leading-tight text-ink sm:text-xl">{c.name}</div>
                  </div>
                  <div className="mt-3 flex items-end justify-between">
                    <div>
                      <div className="font-mono text-[10px] uppercase text-muted">{dim}</div>
                      <div className={`font-mono text-xl font-semibold ${scoreColor(score)}`}>{fmt(score)}</div>
                    </div>
                    <span className="rounded-full bg-terra px-2.5 py-1 text-[11px] font-semibold text-ink opacity-0 transition group-hover:opacity-100">
                      Pick
                    </span>
                  </div>
                  {won && (
                    <motion.span
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: -6 }}
                      className="absolute right-3 top-3 font-mono text-xs font-bold text-matcha"
                    >
                      +16 ELO
                    </motion.span>
                  )}
                </motion.button>
              );
            })}
          </AnimatePresence>
        ) : (
          <>
            <div className="h-[112px] animate-pulse rounded-2xl bg-cream" />
            <div className="h-[112px] animate-pulse rounded-2xl bg-cream" />
          </>
        )}
        <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-hair bg-paper font-display text-sm italic text-terra shadow">
          vs
        </div>
      </div>
      </ClickSpark>
          </Spotlight>
  );
}

