"use client";
import { useRef } from "react";

/** Mouse-follow spotlight card (React Bits SpotlightCard-style). */
export function Spotlight({
  children,
  className = "",
  color = "rgba(255, 72, 176, 0.12)",
}: {
  children: React.ReactNode;
  className?: string;
  color?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <div ref={ref} onMouseMove={onMove} className={`spotlight relative ${className}`} style={{ ["--spot" as string]: color }}>
      {children}
    </div>
  );
}

/** Slow drifting warm aurora blobs — pure CSS, cheap on mobile. */
export function WarmAurora() {
  return (
    <div aria-hidden className="aurora pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden">
      <div className="blob blob-a" />
      <div className="blob blob-b" />
      <div className="blob blob-c" />
    </div>
  );
}

/** Shimmering text sweep (React Bits ShinyText-style). */
export function Shiny({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`shiny ${className}`}>{children}</span>;
}

/** Magnetic pull toward the cursor (React Bits Magnet-style). */
export function Magnet({ children, strength = 4 }: { children: React.ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span
      ref={ref}
      className="magnet inline-flex"
      onMouseMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - (r.left + r.width / 2)) / strength;
        const y = (e.clientY - (r.top + r.height / 2)) / strength;
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }}
      onMouseLeave={() => {
        if (ref.current) ref.current.style.transform = "translate3d(0,0,0)";
      }}
    >
      {children}
    </span>
  );
}

/** Spark burst at the click point (React Bits ClickSpark-style). */
export function ClickSpark({ children, color = "#FF48B0", className = "" }: { children: React.ReactNode; color?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onClick = (e: React.MouseEvent) => {
    const host = ref.current;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const n = 8;
    for (let i = 0; i < n; i++) {
      const s = document.createElement("span");
      s.className = "spark";
      s.style.left = `${x}px`;
      s.style.top = `${y}px`;
      s.style.background = color;
      s.style.setProperty("--a", `${(360 / n) * i}deg`);
      host.appendChild(s);
      setTimeout(() => s.remove(), 550);
    }
  };
  return (
    <div ref={ref} onClickCapture={onClick} className={`relative ${className}`}>
      {children}
    </div>
  );
}

const LOOP_WORDS = ["POUR-OVER", "CORTADO", "CROISSANT", "FLAT WHITE", "CARDAMOM BUN", "V60", "MATCHA", "MORNING BUN", "ESPRESSO", "SOURDOUGH", "GESHA", "CANELÉ"];

/** Looping rows of oversized outlined words + bakery icons behind the hero (React Bits TextLoop-style). */
export function WordLoop({ icons }: { icons: React.ReactNode[] }) {
  const rows = [0, 1, 2, 3];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden">
      <div className="flex h-full flex-col justify-around py-4">
        {rows.map((r) => {
          const words = LOOP_WORDS.slice(r * 3).concat(LOOP_WORDS.slice(0, r * 3));
          const items = words.map((w, i) => (
            <span key={w + i} className="flex items-center gap-6 pr-6">
              <span className="loop-word">{w}</span>
              <span className={r % 2 ? "text-matcha" : "text-terra"}>{icons[(i + r) % icons.length]}</span>
            </span>
          ));
          return (
            <div key={r} className={`loop-row flex w-max ${r % 2 ? "loop-rev" : ""}`} style={{ animationDuration: `${80 + r * 15}s` }}>
              {items}
              {items}
            </div>
          );
        })}
      </div>
    </div>
  );
}
