import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Settings, type Weather } from "./api";

// Search input limits (mirrors the Space's server schema: 1-60 chars).
const FIELDS = { searchCities: { query: { maxLength: 60 } } };
type City = { name: string; admin1?: string | null; country?: string | null; lat: number; lon: number; timezone?: string };
type Tab = "home" | "cities" | "settings";
type SheetKind = "personalize" | "city" | "city-add" | "hour" | "clock" | "about" | null;

// Tehran is the default city for everyone who hasn't explicitly picked
// one (the public version must land here, never on a personal default).
const TEHRAN: City = { name: "تهران", admin1: "استان تهران", country: "ایران", lat: 35.6944, lon: 51.4215, timezone: "Asia/Tehran" };
const POPULAR: City[] = [
  TEHRAN,
  { name: "ارومیه", admin1: "آذربایجان غربی", country: "ایران", lat: 37.5486, lon: 45.0675, timezone: "Asia/Tehran" },
  { name: "تبریز", admin1: "آذربایجان شرقی", country: "ایران", lat: 38.0962, lon: 46.2738, timezone: "Asia/Tehran" },
  { name: "کرمان", admin1: "استان کرمان", country: "ایران", lat: 30.2839, lon: 57.0834, timezone: "Asia/Tehran" },
  { name: "مشهد", admin1: "خراسان رضوی", country: "ایران", lat: 36.2605, lon: 59.6168, timezone: "Asia/Tehran" },
  { name: "اصفهان", admin1: "استان اصفهان", country: "ایران", lat: 32.6539, lon: 51.666, timezone: "Asia/Tehran" },
  { name: "شیراز", admin1: "فارس", country: "ایران", lat: 29.5918, lon: 52.5837, timezone: "Asia/Tehran" },
  { name: "رشت", admin1: "گیلان", country: "ایران", lat: 37.2808, lon: 49.5832, timezone: "Asia/Tehran" },
  { name: "اهواز", admin1: "خوزستان", country: "ایران", lat: 31.3183, lon: 48.6706, timezone: "Asia/Tehran" },
  { name: "بندرعباس", admin1: "هرمزگان", country: "ایران", lat: 27.1832, lon: 56.2666, timezone: "Asia/Tehran" },
];
const ACCENTS = ["#0A84FF", "#30B0C7", "#34C759", "#FF9500", "#FF3B30", "#AF52DE", "#FF2D55", "#5E5CE6"];

const fa = (n: number, digits = 0) =>
  n.toLocaleString("fa-IR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const faDigits = (s: string) => s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);

type CondKind = "sun" | "moon" | "partly" | "partlyNight" | "cloud" | "fog" | "drizzle" | "rain" | "snow" | "thunder";
function condition(code: number, isDay = true): { label: string; kind: CondKind } {
  if (code === 0) return { label: isDay ? "آفتابی" : "صاف", kind: isDay ? "sun" : "moon" };
  if (code === 1) return { label: "عمدتاً صاف", kind: isDay ? "partly" : "partlyNight" };
  if (code === 2) return { label: "کمی ابری", kind: isDay ? "partly" : "partlyNight" };
  if (code === 3) return { label: "ابری", kind: "cloud" };
  if (code === 45 || code === 48) return { label: "مه‌آلود", kind: "fog" };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: "نم‌نم باران", kind: "drizzle" };
  if ([61, 66].includes(code)) return { label: "باران خفیف", kind: "rain" };
  if ([63, 67, 80].includes(code)) return { label: "بارانی", kind: "rain" };
  if ([65, 81, 82].includes(code)) return { label: "باران شدید", kind: "rain" };
  if ([71, 77, 85].includes(code)) return { label: "برف خفیف", kind: "snow" };
  if ([73, 86].includes(code)) return { label: "برفی", kind: "snow" };
  if (code === 75) return { label: "برف شدید", kind: "snow" };
  if ([95, 96, 99].includes(code)) return { label: "رعدوبرق", kind: "thunder" };
  return { label: "نامشخص", kind: "cloud" };
}

function friendlyLine(w: Weather): string {
  const { code } = w.current;
  const feels = w.current.feels;
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "برف میاد! لباس گرم و کفش مناسب یادت نره.";
  if ([61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code)) return "بارونیه؛ چتر رو بردار که خیس نشی.";
  if ([51, 53, 55].includes(code)) return "یه نم‌نم بارونی هست، چتر کوچیک بد نیست.";
  if (feels <= -5) return "حسابی سرده! چند لایه لباس بپوش.";
  if (feels <= 2) return "سرده، کاپشن گرم بپوش.";
  if (feels <= 10) return "هوای خنکیه، یه ژاکت همراهت باشه.";
  if (feels <= 22) return "هوای دلچسبیه، برای پیاده‌روی عالیه.";
  if (feels <= 30) return "گرمه؛ آب زیاد بخور و تو سایه بمون.";
  return "خیلی گرمه! مراقب گرمازدگی باش و آب بخور.";
}

const windDirFa = (deg: number) =>
  ["شمال", "شمال‌شرقی", "شرق", "جنوب‌شرقی", "جنوب", "جنوب‌غربی", "غرب", "شمال‌غربی"][Math.round(deg / 45) % 8] ?? "شمال";
const uvLabel = (uv: number) => (uv < 3 ? "کم" : uv < 6 ? "متوسط" : uv < 8 ? "زیاد" : uv < 11 ? "خیلی زیاد" : "شدید");
const convTemp = (c: number, unit: "c" | "f") => Math.round(unit === "c" ? c : (c * 9) / 5 + 32);
const isDayHour = (iso: string) => iso.slice(11, 13) >= "06" && iso.slice(11, 13) < "19";
const currentHour = (w: Weather) => w.hourly.find((h) => h.time.slice(0, 13) === w.current.time.slice(0, 13));

/* ---------- icons (inline SVG, Lucide-style stroke) ---------- */
function Icon({ d, size = 22, extra }: { d: string | string[]; size?: number; extra?: ReactNode }) {
  const paths = Array.isArray(d) ? d : [d];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((p, i) => (
        <path key={i} d={p} />
      ))}
      {extra}
    </svg>
  );
}
const circle = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} />;

/* The one weather-condition icon set, used everywhere a condition
   shows (today card, hourly rows, 7-day, day tiles, hour sheet, city
   cards): a proper filled cloud (smooth rounded puffs, flat bottom)
   shared by every cloud-based kind; sun/moon keep the stroke style.
   Cloud fill is currentColor — callers wrap in text-[var(--cloud)]
   for the consistent light-blue treatment in both themes. */
const CLOUD_PATH =
  "M19.35 10.04A7.79 7.79 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.99 5.99 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z";
function CondIcon({ kind, size = 24 }: { kind: CondKind; size?: number }) {
  if (kind === "sun")
    return (
      <span className="text-[#F59E0B]">
        <Icon size={size} d={["M12 2v2", "M12 20v2", "m4.9 4.9 1.4 1.4", "m17.7 17.7 1.4 1.4", "M2 12h2", "M20 12h2", "m6.3 17.7-1.4 1.4", "m19.1 4.9-1.4 1.4"]} extra={circle(12, 12, 4)} />
      </span>
    );
  if (kind === "moon")
    return (
      <span className="text-[#EAB308]">
        <Icon size={size} d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </span>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {(kind === "partly" || kind === "partlyNight") && (
        <>
          {kind === "partly" ? (
            <g stroke="#F59E0B" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="7.5" cy="7.5" r="2.6" fill="#FBBF24" stroke="none" />
              <path d="M7.5 2v1.6M2 7.5h1.6M3.6 3.6l1.1 1.1M11.4 3.6l-1.1 1.1" fill="none" />
            </g>
          ) : (
            <path d="M15.5 2.5a5.5 5.5 0 1 0 6 7.5 6.5 6.5 0 0 1-6-7.5Z" fill="#EAB308" />
          )}
          <path d={CLOUD_PATH} fill="currentColor" transform="translate(3.5 7) scale(0.82)" />
        </>
      )}
      {kind === "cloud" && <path d={CLOUD_PATH} fill="currentColor" transform="translate(0 1)" />}
      {(kind === "rain" || kind === "drizzle" || kind === "snow" || kind === "thunder" || kind === "fog") && (
        <>
          <path d={CLOUD_PATH} fill="currentColor" transform="translate(0.5 -1.5) scale(0.96)" />
          {kind === "rain" && (
            <g stroke="#38BDF8" strokeWidth="1.9" strokeLinecap="round">
              <path d="m7 19-1 2.6M12 19l-1 2.6M17 19l-1 2.6" fill="none" />
            </g>
          )}
          {kind === "drizzle" && (
            <g fill="#38BDF8"><circle cx="7" cy="20.5" r="1.1" /><circle cx="12" cy="21.5" r="1.1" /><circle cx="17" cy="20.5" r="1.1" /></g>
          )}
          {kind === "snow" && (
            <g fill="#7DD3FC"><circle cx="7" cy="20.5" r="1.2" /><circle cx="12" cy="21.8" r="1.2" /><circle cx="17" cy="20.5" r="1.2" /></g>
          )}
          {kind === "thunder" && <path d="m13 16.5-2.8 4.2h2.3L11 23l4-4.6h-2.3l1.6-1.9Z" fill="#F59E0B" />}
          {kind === "fog" && (
            <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.75">
              <path d="M5 20h14M7.5 22.5h9" fill="none" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

const I = {
  home: (s = 22) => <Icon size={s} d={["m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z", "M9 22v-8h6v8"]} />,
  pin: (s = 22) => <Icon size={s} d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" extra={circle(12, 10, 3)} />,
  gear: (s = 22) => (
    <Icon size={s} d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" extra={<path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09c.24.7.86 1.3 1.55 1 .6.1 1.28-.07 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.7.86 1.3 1.55 1H21a2 2 0 1 1 0 4h-.09c-.7.24-1.3.86-1.51 1Z" />} />
  ),
  palette: (s = 22) => (
    <Icon size={s} d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3-3.5 3H16a2.5 2.5 0 0 0-1.9 4c.4.5.4 1.2-.1 1.7-.5.8-1.2 1.3-2 1.3Z" extra={<><circle cx="7.5" cy="10.5" r="1" fill="currentColor" /><circle cx="12" cy="7.5" r="1" fill="currentColor" /><circle cx="16.5" cy="10.5" r="1" fill="currentColor" /></>} />
  ),
  search: (s = 20) => <Icon size={s} d="m21 21-4.3-4.3" extra={circle(11, 11, 7)} />,
  x: (s = 20) => <Icon size={s} d={["M18 6 6 18", "m6 6 12 12"]} />,
  check: (s = 18) => <Icon size={s} d="M20 6 9 17l-5-5" />,
  chevD: (s = 20) => <Icon size={s} d="m6 9 6 6 6-6" />,
  chevL: (s = 20) => <Icon size={s} d="m15 18-6-6 6-6" />,
  plus: (s = 20) => <Icon size={s} d={["M12 5v14", "M5 12h14"]} />,
  trash: (s = 20) => <Icon size={s} d={["M3 6h18", "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2", "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"]} />,
  refresh: (s = 20) => <Icon size={s} d={["M21 12a9 9 0 1 1-2.6-6.4", "M21 3v6h-6"]} />,
  heart: (s = 20) => <Icon size={s} d="M19.8 5.1a5 5 0 0 0-7.1 0l-.7.7-.7-.7a5 5 0 1 0-7.1 7.1l7.8 7.8 7.8-7.8a5 5 0 0 0 0-7.1Z" />,
  droplet: (s = 20) => <Icon size={s} d="M12 3s6 6.3 6 10a6 6 0 0 1-12 0c0-3.7 6-10 6-10Z" />,
  wind: (s = 20) => <Icon size={s} d={["M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2", "M9.6 4.6A2 2 0 1 1 11 8H2", "M12.6 19.4A2 2 0 1 0 14 16H2"]} />,
  thermo: (s = 20) => <Icon size={s} d="M14 4a2 2 0 1 0-4 0v9.3a4.5 4.5 0 1 0 4 0Z" />,
  sunrise: (s = 22) => <Icon size={s} d={["M12 9V3", "m8 6 4-4 4 4", "M5 15a7 7 0 0 1 14 0", "M2 19h20", "M2 22h20"]} />,
  umbrella: (s = 22) => <Icon size={s} d={["M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9Z", "M12 12v6a3 3 0 0 0 6 0"]} />,
  sun: (s = 22) => <CondIcon kind="sun" size={s} />,
  clock: (s = 20) => <Icon size={s} d="M12 6v6l4 2" extra={circle(12, 12, 9)} />,
  info: (s = 20) => <Icon size={s} d={["M12 16v-4", "M12 8h.01"]} extra={circle(12, 12, 9)} />,
  sparkles: (s = 20) => <Icon size={s} d={["M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z", "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z"]} />,
};

/* ---------- small pieces ---------- */
function RollingDigit({ digit, accent }: { digit: number; accent?: boolean }) {
  return (
    <span className="inline-block overflow-hidden align-baseline" style={{ height: "1em", lineHeight: 1 }} aria-hidden="true">
      <span
        className="flex flex-col"
        style={{ transform: `translateY(${-digit}em)`, transition: "transform 320ms cubic-bezier(0.22,1,0.36,1)", color: accent ? "var(--accent)" : undefined }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} style={{ height: "1em", lineHeight: 1 }}>{faDigits(String(n))}</span>
        ))}
      </span>
    </span>
  );
}

function LiveClock({ timezone, onTap, paused = false }: { timezone: string; onTap: () => void; paused?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  const [started, setStarted] = useState(false);
  useEffect(() => {
    // Paused while a sheet covers the page: no per-second re-render
    // competing with the sheet/keyboard animation.
    if (paused) return;
    setNow(new Date());
    const t = setTimeout(() => setStarted(true), 60);
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => { clearTimeout(t); clearInterval(id); };
  }, [paused]);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const hh = get("hour") === "24" ? "00" : get("hour");
  const groups: { v: string; accent?: boolean }[] = [
    { v: hh }, { v: get("minute") }, { v: get("second"), accent: true },
  ];
  return (
    <button type="button" onClick={onTap} aria-label={`ساعت زنده ${faDigits(`${hh}:${get("minute")}`)}، برای دیدن منطقه زمانی بزن`} className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[15px] font-bold tabular-nums" dir="ltr">
      <span className="text-[var(--dim)]">{I.clock(16)}</span>
      {groups.map((g, gi) => (
        <span key={gi} className="flex items-baseline">
          {gi > 0 && <span className="mx-0.5 text-[var(--dim)]">:</span>}
          {g.v.split("").map((ch, i) => (
            <RollingDigit key={i} digit={started ? Number(ch) : 0} accent={g.accent} />
          ))}
        </span>
      ))}
    </button>
  );
}

function Particles({ kind, paused = false }: { kind: "snow" | "rain" | "stars" | "none"; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Paused while a sheet covers the page: the canvas repaint loop
    // must not steal frames from the sheet/keyboard animation.
    if (kind === "none" || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    let raf = 0;
    let w = 0, h = 0;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = w * 2; canvas.height = h * 2;
      ctx2d.setTransform(2, 0, 0, 2, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const N = kind === "rain" ? 70 : kind === "snow" ? 60 : 50;
    const ps = Array.from({ length: N }, () => ({
      x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * Math.PI * 2,
    }));
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(50, t - last); last = t;
      ctx2d.clearRect(0, 0, w, h);
      for (const p of ps) {
        if (kind === "snow") {
          p.y += (dt / 1000) * 0.045 * p.s;
          p.x += Math.sin(t / 900 + p.p) * 0.0006;
          if (p.y > 1.02) { p.y = -0.02; p.x = Math.random(); }
          ctx2d.beginPath();
          ctx2d.arc(p.x * w, p.y * h, 1.6 * p.s + 0.6, 0, Math.PI * 2);
          ctx2d.fillStyle = "rgba(140,190,240,0.55)";
          ctx2d.fill();
        } else if (kind === "rain") {
          p.y += (dt / 1000) * 0.55 * p.s;
          p.x -= (dt / 1000) * 0.08;
          if (p.y > 1.02) { p.y = -0.05; p.x = Math.random() * 1.1; }
          ctx2d.beginPath();
          ctx2d.moveTo(p.x * w, p.y * h);
          ctx2d.lineTo(p.x * w - 3, p.y * h + 12 * p.s);
          ctx2d.strokeStyle = "rgba(80,150,230,0.4)";
          ctx2d.lineWidth = 1.2;
          ctx2d.stroke();
        } else {
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t / 1100 + p.p));
          ctx2d.beginPath();
          ctx2d.arc(p.x * w, p.y * h * 0.85, 1.3 * p.s, 0, Math.PI * 2);
          ctx2d.fillStyle = `rgba(250,204,21,${0.55 * tw})`;
          ctx2d.fill();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [kind, paused]);
  if (kind === "none") return null;
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
}

function Sheet({
  title,
  onClose,
  children,
  topSearch,
  closing,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /* City search (mobile): its own floating card sliding down from the
     top, input near the top and already visible, so opening the
     keyboard moves nothing. Desktop keeps the centered modal. */
  topSearch?: boolean;
  /* Mobile search exit: slide back up before unmounting. */
  closing?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  /* Mobile search slides down from above the screen: first paint sits
     at translateY(-100%), then `entered` flips it to 0 and the CSS
     transition carries it. Closing reverses the same transition from
     wherever the sheet currently is, so rapid open/close never jumps. */
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!topSearch) return;
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [topSearch]);
  const slideClasses = topSearch ? `${entered ? "sheet-entered" : ""} ${closing ? "sheet-closing" : ""}` : "";
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="بستن" onClick={onClose} className={`sheet-backdrop ${topSearch ? "sheet-backdrop-top" : ""} ${slideClasses} absolute inset-0 h-full w-full bg-black/40`} />
      <div
        className={`sheet-panel ${slideClasses} absolute inset-x-0 mx-auto w-full max-w-[520px] bg-[var(--surface)] px-5 shadow-2xl ${
          topSearch
            ? "sheet-panel-top flex max-h-[72dvh] flex-col overflow-hidden rounded-[var(--radius)] pb-[18px] pt-[18px] lg:block lg:max-h-[88dvh] lg:overflow-y-auto lg:pt-5"
            : "bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-[var(--radius)] pb-safe-offset-6 pt-3"
        }`}
      >
        <div className={topSearch ? "flex min-h-0 flex-1 flex-col lg:block lg:flex-none" : undefined}>
          {!topSearch && <div className="sheet-handle mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-[var(--border)]" aria-hidden="true" />}
          <div className="mb-3 flex shrink-0 items-center justify-between lg:mb-4">
            <h2 className="text-lg font-extrabold">{title}</h2>
            {/* Mobile search carries its own «انصراف» beside the input. */}
            <button type="button" onClick={onClose} aria-label="بستن" className={`${topSearch ? "hidden lg:flex" : "flex"} h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--dim)]`}>{I.x(18)}</button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function Segmented<T extends string>({ options, value, onChange, label }: { options: { v: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const idx = Math.max(0, options.findIndex((o) => o.v === value));
  return (
    <div role="radiogroup" aria-label={label} className="relative flex rounded-full bg-[var(--surface-2)] p-1">
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 rounded-full bg-[var(--surface)] shadow"
        style={{ width: `calc(${100 / options.length}% - 4px)`, right: 4, transform: `translateX(calc(${idx} * -100%))`, transition: "transform 220ms cubic-bezier(0.32,0.72,0.24,1)" }}
      />
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`relative z-10 flex-1 rounded-full px-3 py-1.5 text-sm font-bold ${value === o.v ? "text-[var(--text)]" : "text-[var(--dim)]"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="relative h-8 w-[52px] shrink-0 rounded-full" style={{ background: on ? "var(--green)" : "var(--border)", transition: "background-color 200ms" }}>
      <span className="absolute top-0.5 h-7 w-7 rounded-full bg-white shadow" style={{ insetInlineStart: on ? 22 : 2, transition: "inset-inline-start 220ms cubic-bezier(0.32,0.72,0.24,1)" }} />
    </button>
  );
}

function CountTemp({ value, unit }: { value: number; unit: "c" | "f" }) {
  const target = unit === "c" ? value : (value * 9) / 5 + 32;
  const [shown, setShown] = useState(target);
  const prev = useRef(target);
  useEffect(() => {
    const from = prev.current;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 650);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(from + (target - from) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
      else prev.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return <>{fa(Math.round(shown))}<span className="align-top" style={{ fontSize: "0.42em", lineHeight: 1.6 }}>°</span></>;
}

/* ---------- home sections ---------- */
const hourLabel = (iso: string) => faDigits(iso.slice(11, 16));
const dayName = (dateIso: string, i: number) => {
  if (i === 0) return "امروز";
  if (i === 1) return "فردا";
  return new Intl.DateTimeFormat("fa-IR", { weekday: "long" }).format(new Date(`${dateIso}T12:00:00`));
};
const jalaliDay = (dateIso: string) =>
  new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "long" }).format(new Date(`${dateIso}T12:00:00`));

function Carousel({ w, className = "", paused: externalPaused = false }: { w: Weather; className?: string; paused?: boolean }) {
  const today = w.daily[0];
  const curHour = currentHour(w);
  const slides = [
    {
      key: "sun", icon: I.sunrise(30), tile: "#FFF3E0", fg: "#E65100",
      title: "طلوع و غروب خورشید",
      big: today ? `${hourLabel(today.sunrise)} تا ${hourLabel(today.sunset)}` : "—",
      text: "خورشید امروز این ساعت‌ها مهمون آسمونه؛ برای پیاده‌روی دم غروب عالیه.",
    },
    {
      key: "wind", icon: I.wind(30), tile: "#E3F2FD", fg: "#1565C0",
      title: "باد و تندباد",
      big: `${fa(Math.round(w.current.windSpeed))} کیلومتر بر ساعت`,
      text: `باد از سمت ${windDirFa(w.current.windDir)} می‌وزه و تندبادهاش تا ${fa(Math.round(w.current.gusts))} کیلومتر بر ساعت می‌رسن.`,
    },
    {
      key: "uv", icon: I.sun(30), tile: "#FFF8E1", fg: "#F9A825",
      title: "اشعه فرابنفش (UV)",
      big: curHour?.uv != null ? `${fa(Math.round(curHour.uv))} · ${uvLabel(curHour.uv)}` : today?.uvMax != null ? `${fa(Math.round(today.uvMax))} · ${uvLabel(today.uvMax)}` : "—",
      text: (curHour?.uv ?? today?.uvMax ?? 0) >= 6 ? "آفتاب تنده؛ ضدآفتاب و عینک یادت نره." : "امروز آفتاب خیلی تند نیست، خیالت راحت.",
    },
    {
      key: "rain", icon: I.umbrella(30), tile: "#E8EAF6", fg: "#3949AB",
      title: "بارش امروز",
      big: today?.precipProbMax != null ? `${fa(Math.round(today.precipProbMax))}٪ احتمال بارش` : "—",
      text: today?.precipSum != null && today.precipSum > 0
        ? `حدود ${fa(today.precipSum, 1)} میلی‌متر بارش پیش‌بینی شده.`
        : "امروز بارشی در کار نیست، آسمون خشکه.",
    },
  ];
  // Track position; pos === slides.length is a clone of the first slide
  // and pos === -1 a clone of the last, so moving past either end wraps
  // around sliding the same way, then snaps back to the real slide.
  // Pills render RTL (index 0 rightmost), so a higher index is the pill
  // on the LEFT of the active one. The track is laid out in reverse
  // (higher indexes sit to the left) and translateX grows with pos, so
  // moving to a higher index slides the current card out to the RIGHT
  // with the incoming card entering from the LEFT, and a lower index
  // slides it out to the LEFT with the incoming card from the RIGHT —
  // i.e. away from the side the tapped pill is on. Dragging follows the
  // finger the same way: drag right reveals the higher index waiting on
  // the left, drag left reveals the lower index on the right.
  const n = slides.length;
  const [pos, setPos] = useState(0);
  const [noTrans, setNoTrans] = useState(false);
  const [paused, setPaused] = useState(false);
  const [holding, setHolding] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  // Live drag offset in px (null unless a horizontal drag has engaged).
  const [drag, setDrag] = useState<{ x: number; width: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    width: number;
    basePos: number;
    engaged: boolean;
    aborted: boolean;
    samples: { x: number; t: number }[];
  } | null>(null);
  const suppressClickUntil = useRef(0);
  const idx = ((pos % n) + n) % n;
  // Pill follows the drag once it passes halfway to the neighbour.
  const displayIdx =
    drag && Math.abs(drag.x) > drag.width / 2
      ? (((pos + (drag.x > 0 ? 1 : -1)) % n) + n) % n
      : idx;
  useEffect(() => {
    // externalPaused: a sheet covers the page — no auto-advance (and no
    // slide transition) competing with the sheet/keyboard animation.
    if (paused || holding || externalPaused) return;
    const id = setInterval(() => setPos((p) => p + 1), 7000);
    return () => clearInterval(id);
  }, [paused, holding, resetKey, externalPaused]);
  useEffect(() => {
    if (pos !== n && pos !== -1) return;
    const t = setTimeout(() => {
      setNoTrans(true);
      setPos(pos === n ? 0 : n - 1);
    }, 450);
    return () => clearTimeout(t);
  }, [pos, n]);
  useEffect(() => {
    if (!noTrans) return;
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setNoTrans(false)),
    );
    return () => cancelAnimationFrame(raf);
  }, [noTrans, pos]);
  const goTo = (i: number) => {
    setResetKey((k) => k + 1);
    if (pos === n || pos === -1) {
      // Sitting on a clone: snap to the real slide first (same picture),
      // then slide from there so direction stays true to the tapped
      // pill's side.
      const real = pos === n ? 0 : n - 1;
      setNoTrans(true);
      setPos(real);
      if (i !== real) {
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => setPos(i)),
          ),
        );
      }
      return;
    }
    setPos(i);
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Pills keep their own tap behaviour; a drag never starts on them.
    if ((e.target as HTMLElement).closest("button")) return;
    const width = e.currentTarget.clientWidth;
    // Grabbing mid-wrap: normalize the clone to its real slide (same
    // picture) so the drag starts from a real position.
    let basePos = pos;
    if (pos === n || pos === -1) {
      basePos = pos === n ? 0 : n - 1;
      setNoTrans(true);
      setPos(basePos);
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      width,
      basePos,
      engaged: false,
      aborted: false,
      samples: [{ x: e.clientX, t: e.timeStamp }],
    };
    setHolding(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety for mouse drags leaving the card.
    }
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || d.aborted) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.engaged) {
      // Engage only once the movement is clearly horizontal; a vertical
      // start belongs to page scroll (touch-action: pan-y hands it to
      // the browser, which then cancels the pointer).
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        d.aborted = true;
        return;
      }
      if (Math.abs(dx) <= 8 || Math.abs(dx) < Math.abs(dy)) return;
      d.engaged = true;
    }
    e.preventDefault();
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    d.samples = d.samples.filter((s) => e.timeStamp - s.t <= 120);
    // Follow the finger 1:1 past the engage threshold, at most one
    // slide in either direction (the clones cover the wrap).
    const x = Math.max(-d.width, Math.min(d.width, dx - Math.sign(dx) * 8));
    setDrag({ x, width: d.width });
  };
  const endDrag = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setHolding(false);
    if (!d.engaged) return;
    suppressClickUntil.current = Date.now() + 400;
    setResetKey((k) => k + 1);
    const dx = e.clientX - d.startX;
    const x = Math.max(-d.width, Math.min(d.width, dx - Math.sign(dx) * 8));
    // Flick velocity from the last ~100ms of movement.
    const first = d.samples.find((s) => e.timeStamp - s.t <= 100) ?? d.samples[0];
    const dt = first ? e.timeStamp - first.t : 0;
    const vx = first && dt > 0 ? (e.clientX - first.x) / dt : 0;
    const pastThreshold = Math.abs(x) > d.width * 0.18;
    const flick = Math.abs(vx) > 0.45 && Math.abs(x) > 20 && Math.sign(vx) === Math.sign(x);
    const strongReverse = Math.abs(vx) > 0.45 && Math.sign(vx) !== Math.sign(x);
    setDrag(null);
    setNoTrans(false);
    if (!cancelled && (flick || (pastThreshold && !strongReverse))) {
      setPos(d.basePos + (x > 0 ? 1 : -1));
    } else {
      // Spring back to the current slide.
      setPos(d.basePos);
    }
  };
  return (
    <section
      className={`card select-none overflow-hidden px-5 pt-5 pb-1.5 ${drag ? "cursor-grabbing" : "cursor-grab"} ${className}`}
      style={{ touchAction: "pan-y" }}
      aria-label="نکته‌های امروز"
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (Date.now() < suppressClickUntil.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="-mx-5 overflow-hidden" dir="ltr">
        <div
          className="carousel-track flex flex-row-reverse"
          style={{
            // +100% base: the last-slide clone sits right of slide 0.
            transform: `translateX(calc(${(pos + 1) * 100}% + ${drag?.x ?? 0}px))`,
            transition: noTrans || drag ? "none" : undefined,
          }}
        >
          {[slides[n - 1]!, ...slides, slides[0]!].map((s, i) => (
            <div
              key={`${s.key}-${i}`}
              dir="rtl"
              aria-hidden={i !== pos + 1}
              className="flex w-full shrink-0 items-center gap-4 px-5"
            >
              <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-[22px]" style={{ background: s.tile, color: s.fg }}>{s.icon}</div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--dim)]">{s.title}</p>
                <p className="mt-0.5 text-xl font-black">{s.big}</p>
                <p className="mt-1 text-sm leading-6 text-[var(--dim)]">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-center">
        {slides.map((sl, i) => (
          <button
            key={sl.key}
            type="button"
            aria-label={`اسلاید ${sl.title}`}
            aria-current={i === displayIdx}
            onPointerDown={(e) => {
              e.preventDefault();
              goTo(i);
            }}
            onClick={(e) => {
              goTo(i);
              e.currentTarget.blur();
            }}
            className="pill-btn carousel-pill flex items-center justify-center rounded-full px-[6px]"
            style={{ minHeight: 28 }}
          >
            <span
              aria-hidden="true"
              className="block h-[6px] rounded-full"
              style={{
                width: i === displayIdx ? 28 : 14,
                background: i === displayIdx ? "var(--accent)" : "color-mix(in srgb, var(--dim) 45%, transparent)",
                transition: "width 430ms cubic-bezier(0.22, 1, 0.36, 1), background-color 430ms ease-out",
              }}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

function HourlyTimeline({ w, unit, onHour, className = "" }: { w: Weather; unit: "c" | "f"; onHour: (h: Weather["hourly"][number]) => void; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const startIdx = Math.max(0, w.hourly.findIndex((h) => h.time.slice(0, 13) === w.current.time.slice(0, 13)));
  const next24 = w.hourly.slice(startIdx, startIdx + 24);
  const first = next24.slice(0, 6);
  const rest = next24.slice(6);
  const conv = (c: number) => convTemp(c, unit);
  const renderRow = (h: Weather["hourly"][number], i: number, focusable = true) => {
    const cond = condition(h.code, isDayHour(h.time));
    const isNow = i === 0;
    return (
      <li key={h.time} className="relative">
        <button type="button" tabIndex={focusable ? 0 : -1} onClick={(e) => { onHour(h); e.currentTarget.blur(); }} aria-label={`ساعت ${hourLabel(h.time)}، ${cond.label}، ${fa(conv(h.temp))} درجه`} className="relative flex h-16 w-full items-center gap-3 rounded-2xl px-1 text-start [@media(hover:hover)]:hover:bg-[var(--surface-2)]">
          <span className={`w-12 shrink-0 text-sm font-bold tabular-nums ${isNow ? "text-[var(--accent)]" : "text-[var(--dim)]"}`}>{isNow ? "الان" : hourLabel(h.time)}</span>
          <span aria-hidden="true" className="relative z-10 h-2.5 w-2.5 shrink-0 rounded-full border-2" style={{ background: isNow ? "var(--accent)" : "var(--surface)", borderColor: isNow ? "var(--accent)" : "var(--border)" }} />
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--cloud)]"><CondIcon kind={cond.kind} size={22} /></span>
          <span className="flex h-[46px] min-w-0 flex-1 items-center gap-2">
            <span className="block max-w-full truncate text-[15px] font-bold leading-6">{cond.label}</span>
            {h.precipProb != null && h.precipProb > 0 && (
              <span className="inline-flex h-[15px] shrink-0 items-center justify-center gap-[1px] rounded-full bg-[#E3F2FD] ps-[6px] pe-[7px] text-[9.5px] font-bold leading-none text-[#1565C0]"><span className="translate-y-[0.5px]">{I.droplet(9)}</span><span className="translate-y-[1px]">{fa(Math.round(h.precipProb))}٪</span></span>
            )}
          </span>
          <span className="text-lg font-black tabular-nums">{fa(conv(h.temp))}°</span>
        </button>
      </li>
    );
  };
  return (
    <section className={`card p-5 ${className}`} aria-label="پیش‌بینی ساعتی">
      <h2 className="mb-2 text-[15px] font-extrabold">ساعت‌های پیش رو</h2>
      {/* One continuous rail through every dot: rows are a uniform 64px, so
          the first dot's center is 32px from the top and the last visible
          dot's center 32px from the bottom — collapsed or expanded, the
          line stretches with the wrapper and never breaks. Dot center sits
          69px from the inline start (4px padding + 48px label + 12px gap +
          half the 10px dot), so the 2px line starts at 68px. */}
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-8 top-8 z-[5] w-0.5 bg-[var(--border)]"
          style={{ insetInlineStart: 68 }}
        />
        <ol className="relative">{first.map((h, i) => renderRow(h, i))}</ol>
        {rest.length > 0 && (
          <div
            id="hourly-rest"
            aria-hidden={!expanded}
            style={{
              display: "grid",
              gridTemplateRows: expanded ? "1fr" : "0fr",
              transition: "grid-template-rows 430ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <div className="overflow-hidden">
              <ol className="relative">
                {rest.map((h, i) => renderRow(h, i + first.length, expanded))}
              </ol>
            </div>
          </div>
        )}
      </div>
      {rest.length > 0 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="hourly-rest"
            onClick={(e) => { setExpanded((v) => !v); e.currentTarget.blur(); }}
            className="mt-2 flex w-full items-center justify-center gap-1 rounded-full bg-[var(--surface-2)] py-2.5 text-sm font-bold text-[var(--accent)]"
          >
            {expanded ? "نمایش کمتر" : `نمایش همهٔ ${fa(next24.length)} ساعت`}
            <span style={{ display: "inline-flex", transform: expanded ? "rotate(180deg)" : undefined, transition: "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)" }}>{I.chevD(16)}</span>
          </button>
      )}
    </section>
  );
}

/* One horizontal strip of the day's 12 two-hour tiles: the first six fill
   the visible width, the rest wait off-screen on the continuing (left, in
   RTL) side. It is a plain native scroller — free drag with momentum, no
   snap, no threshold, no spring-back; it stops wherever the drag ends.
   Touch uses the browser's own scrolling (vertical page scroll starting
   on the strip still works); mouse gets drag-to-scroll. */
function DayHoursStrip({ hours, conv }: { hours: Weather["hourly"]; conv: (c: number) => number }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startScroll: number; moved: boolean } | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const suppressClickUntil = useRef(0);
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="region"
      aria-label="ساعت‌های روز، برای دیدن ساعت‌های بعدی بکش"
      className={`day-hours-strip no-scrollbar flex gap-2 overflow-x-auto select-none ${grabbing ? "cursor-grabbing" : "cursor-grab"}`}
      onPointerDown={(e) => {
        // Touch/pen scroll natively; only the mouse needs drag emulation.
        if (e.pointerType !== "mouse" || e.button !== 0 || !ref.current) return;
        dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startScroll: ref.current.scrollLeft, moved: false };
        setGrabbing(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture only keeps the drag alive outside the strip.
        }
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d || d.pointerId !== e.pointerId || !ref.current) return;
        const dx = e.clientX - d.startX;
        if (Math.abs(dx) > 4) d.moved = true;
        // Content follows the pointer 1:1. In RTL scrollLeft goes
        // negative toward the later hours, so subtracting dx is right
        // in both directions.
        ref.current.scrollLeft = d.startScroll - dx;
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        if (!d || d.pointerId !== e.pointerId) return;
        dragRef.current = null;
        setGrabbing(false);
        if (d.moved) suppressClickUntil.current = Date.now() + 400;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setGrabbing(false);
      }}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (Date.now() < suppressClickUntil.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {hours.map((h) => (
        <div key={h.time} className="day-hour-tile flex flex-col items-center gap-1 rounded-2xl bg-[var(--surface-2)] px-1 py-2.5">
          <span className="text-[11px] font-bold leading-4 text-[var(--dim)] tabular-nums">{hourLabel(h.time)}</span>
          <span className="text-[var(--cloud)]"><CondIcon kind={condition(h.code, isDayHour(h.time)).kind} size={20} /></span>
          <span className="text-sm font-black tabular-nums">{fa(conv(h.temp))}°</span>
        </div>
      ))}
    </div>
  );
}

function DailyForecast({ w, unit, className = "" }: { w: Weather; unit: "c" | "f"; className?: string }) {
  const [open, setOpen] = useState(0);
  const conv = (c: number) => convTemp(c, unit);
  const weekMin = Math.min(...w.daily.map((d) => d.min));
  const weekMax = Math.max(...w.daily.map((d) => d.max));
  const span = Math.max(1, weekMax - weekMin);
  return (
    <section className={`card p-5 ${className}`} aria-label="پیش‌بینی هفت روز آینده">
      <h2 className="mb-1.5 text-[15px] font-extrabold">هفت روز آینده</h2>
      <div>
        {w.daily.map((d, i) => {
          const cond = condition(d.code, true);
          const isOpen = open === i;
          const dayHours = w.hourly.filter((h) => h.time.startsWith(d.date));
          return (
            <div key={d.date} className={i > 0 ? "border-t border-[var(--border)]" : ""}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`${dayName(d.date, i)} ${jalaliDay(d.date)}، ${cond.label}، از ${fa(conv(d.min))} تا ${fa(conv(d.max))} درجه`}
                onClick={(e) => { setOpen(isOpen ? -1 : i); e.currentTarget.blur(); }}
                className="flex w-full items-center gap-2 rounded-2xl bg-transparent py-3 text-start"
              >
                <span className="w-[74px] shrink-0">
                  <span className="block text-[15px] font-extrabold">{dayName(d.date, i)}</span>
                  <span className="block text-[11px] leading-4 text-[var(--dim)]">{jalaliDay(d.date)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="text-[var(--cloud)]"><CondIcon kind={cond.kind} size={24} /></span>
                  {/* Percentage sits tight beside the cloud, no droplet.
                      Fixed-width slot so every row's temps and bar line
                      up, precip % or not. */}
                  <span className="inline-flex w-[38px] items-center text-xs font-bold tabular-nums text-[var(--cloud)]">
                    {d.precipProbMax != null && d.precipProbMax > 0 && <>{fa(Math.round(d.precipProbMax))}٪</>}
                  </span>
                </span>
                <span className="flex flex-1 items-center gap-2" dir="ltr">
                  <span className="w-8 text-end text-sm font-bold text-[var(--dim)] tabular-nums">{fa(conv(d.min))}°</span>
                  <span className="relative h-1.5 flex-1 rounded-full bg-[var(--surface-2)]">
                    <span
                      className="absolute top-0 h-full rounded-full"
                      style={{
                        left: `${((d.min - weekMin) / span) * 100}%`,
                        width: `${Math.max(6, ((d.max - d.min) / span) * 100)}%`,
                        background: "linear-gradient(90deg,#38BDF8,#FBBF24,#F97316)",
                      }}
                    />
                  </span>
                  <span className="w-8 text-sm font-black tabular-nums">{fa(conv(d.max))}°</span>
                </span>
                <span className="text-[var(--dim)]" style={{ transform: isOpen ? "rotate(180deg)" : undefined, transition: "transform 320ms" }}>{I.chevD(18)}</span>
              </button>
              <div style={{ display: "grid", gridTemplateRows: isOpen ? "1fr" : "0fr", transition: "grid-template-rows 340ms cubic-bezier(0.32,0.72,0.24,1)" }}>
                <div className="overflow-hidden">
                  <div className="pb-4">
                    <p className="mb-3 text-[13px] leading-6 text-[var(--dim)]">{cond.label} · طلوع {hourLabel(d.sunrise)} · غروب {hourLabel(d.sunset)}{d.uvMax != null ? ` · UV تا ${fa(Math.round(d.uvMax))} (${uvLabel(d.uvMax)})` : ""}{d.windMax != null ? ` · باد تا ${fa(Math.round(d.windMax))} کیلومتر بر ساعت` : ""}</p>
                    <DayHoursStrip hours={dayHours.filter((_, hi) => hi % 2 === 0)} conv={conv} />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- sheets ---------- */
function PersonalizeSheet({ settings, update, onClose }: { settings: Settings; update: (p: Partial<Settings>) => void; onClose: () => void }) {
  const themes: { v: Settings["theme"]; label: string; bg: string; fg: string }[] = [
    { v: "light", label: "روشن", bg: "#FAFAFA", fg: "#111113" },
    { v: "dark", label: "تیره", bg: "#0B0B0D", fg: "#F5F5F7" },
    { v: "auto", label: "خودکار", bg: "linear-gradient(90deg,#FAFAFA 50%,#0B0B0D 50%)", fg: "#0A84FF" },
  ];
  return (
    <Sheet title="شخصی‌سازی" onClose={onClose}>
      <p className="mb-2 text-sm font-extrabold">ظاهر</p>
      <div className="mb-5 grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="ظاهر">
        {themes.map((t) => (
          <button key={t.v} type="button" role="radio" aria-checked={settings.theme === t.v} onClick={() => update({ theme: t.v })} className="overflow-hidden rounded-[18px] border-2 text-start" style={{ borderColor: settings.theme === t.v ? "var(--accent)" : "var(--border)" }}>
            <span className="flex h-16 items-end p-2 text-lg font-black" style={{ background: t.bg, color: t.fg }}>هوا؟</span>
            <span className="flex items-center justify-between bg-[var(--surface)] px-2.5 py-2 text-sm font-bold">{t.label}{settings.theme === t.v && <span className="text-[var(--accent)]">{I.check(16)}</span>}</span>
          </button>
        ))}
      </div>
      <p className="mb-1.5 text-sm font-extrabold">رنگ اصلی</p>
      <div className="mb-4 grid grid-cols-8" role="radiogroup" aria-label="رنگ اصلی">
        {ACCENTS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={settings.accent === c} aria-label={`رنگ ${c}`} onClick={(e) => { update({ accent: c }); e.currentTarget.blur(); }} className="pill-btn flex h-10 w-full min-w-0 items-center justify-center text-white">
            <span aria-hidden="true" className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full" style={{ background: c, boxShadow: settings.accent === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : undefined }}>
              {settings.accent === c && I.check(14)}
            </span>
          </button>
        ))}
      </div>
      <p className="mb-2 text-sm font-extrabold">واحد دما</p>
      <div className="mb-5">
        <Segmented label="واحد دما" value={settings.unit} onChange={(v) => update({ unit: v })} options={[{ v: "c", label: "سانتی‌گراد °C" }, { v: "f", label: "فارنهایت °F" }]} />
      </div>
      <div className="flex items-center justify-between rounded-[18px] bg-[var(--surface-2)] px-4 py-3">
        <span>
          <span className="block text-[15px] font-extrabold">جلوه‌های ذره‌ای</span>
          <span className="block text-xs text-[var(--dim)]">برف، بارون یا ستاره روی کارت امروز</span>
        </span>
        <Toggle on={settings.effects} onChange={(v) => update({ effects: v })} label="جلوه‌های ذره‌ای" />
      </div>
    </Sheet>
  );
}

function CitySheet({ mode, onPick, onClose }: { mode: "select" | "add"; onPick: (c: City) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 400);
    return () => clearTimeout(id);
  }, [q]);
  const search = useQuery({
    queryKey: ["city-search", debounced],
    queryFn: () => api.searchCities({ query: debounced }),
    enabled: debounced.length >= 2,
  });

  const inputRef = useRef<HTMLInputElement>(null);

  /* Mobile exit slides back up the way it came in: blur first so the
     keyboard dismisses alongside, keep the sheet mounted (and the page
     scroll-locked) until the slide finishes, then really close/pick.
     Desktop's centered modal keeps its immediate close. */
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const exitTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(exitTimer.current), []);
  const slideOutThen = (done: () => void) => {
    if (closingRef.current) return;
    const mobile = window.matchMedia("(max-width: 1023px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!mobile || reduced) { done(); return; }
    closingRef.current = true;
    inputRef.current?.blur();
    setClosing(true);
    exitTimer.current = window.setTimeout(done, 340);
  };
  const close = () => slideOutThen(onClose);
  const pick = (c: City) => slideOutThen(() => onPick(c));

  /* Floating search card (mobile; desktop keeps the centered modal):
     nothing rides the keyboard — the card sits at the top with the
     input focused with preventScroll, and the keyboard simply
     overlays the card's lower part, so there is no jump or hitch.
     The page behind is scroll-locked with its position saved and
     restored exactly on close. */
  useLayoutEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");

    let savedY = 0;
    let prevStyles: { html: string; body: string; overscroll: string } | null = null;
    if (mq.matches) {
      savedY = window.scrollY;
      prevStyles = {
        html: document.documentElement.style.overflow,
        body: document.body.style.overflow,
        overscroll: document.body.style.overscrollBehavior,
      };
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
      document.body.style.overscrollBehavior = "none";
    }

    inputRef.current?.focus({ preventScroll: true });

    return () => {
      if (prevStyles) {
        document.documentElement.style.overflow = prevStyles.html;
        document.body.style.overflow = prevStyles.body;
        document.body.style.overscrollBehavior = prevStyles.overscroll;
        if (Math.abs(window.scrollY - savedY) > 1) window.scrollTo(0, savedY);
      }
    };
  }, []);

  return (
    <Sheet title={mode === "add" ? "افزودن شهر" : "انتخاب شهر"} onClose={close} topSearch closing={closing}>
      <div className="mb-4 flex shrink-0 items-center gap-2">
      <label
        className="search-field flex min-w-0 flex-1 items-center gap-2 rounded-full bg-[var(--surface-2)] px-4 py-1"
        onPointerDown={(e) => {
          // Focus in the same gesture, without the browser scrolling the
          // page to reveal the input (that scroll is the classic jump).
          const input = inputRef.current;
          if (!input || document.activeElement === input) return;
          if ((e.target as HTMLElement).closest("button")) return;
          e.preventDefault();
          input.focus({ preventScroll: true });
        }}
      >
        <span className="text-[var(--dim)]">{I.search(18)}</span>
        <input
          {...FIELDS.searchCities.query}
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="اسم شهر رو بنویس…"
          aria-label="جستجوی شهر"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          className="w-full bg-transparent py-2 text-[16px] font-medium outline-none placeholder:text-[var(--dim)]"
        />
        {q && (
          <button
            type="button"
            aria-label="پاک کردن جستجو"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => { setQ(""); inputRef.current?.focus({ preventScroll: true }); }}
            className="rounded-full bg-transparent text-[var(--dim)]"
          >
            {I.x(16)}
          </button>
        )}
      </label>
      <button
        type="button"
        onClick={close}
        className="shrink-0 rounded-full px-2 py-2 text-[15px] font-extrabold text-[var(--accent)] lg:hidden"
      >
        انصراف
      </button>
      </div>
      {/* Results scroll inside the card once it hits its height cap. */}
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain lg:flex-none lg:overflow-visible">
      <div>
      {debounced.length < 2 ? (
        <>
          <p className="mb-2 text-[13px] font-extrabold text-[var(--dim)]">شهرهای پرطرفدار</p>
          <div className="flex flex-wrap gap-1.5">
            {POPULAR.map((c) => (
              <button key={c.name} type="button" onClick={(e) => { pick(c); e.currentTarget.blur(); }} className="chip-hit rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-bold leading-5 [@media(hover:hover)]:hover:bg-[var(--surface-2)]">
                {c.name}
              </button>
            ))}
          </div>
        </>
      ) : search.isPending ? (
        <p className="py-6 text-center text-sm text-[var(--dim)]">دارم می‌گردم…</p>
      ) : search.isError ? (
        <p className="py-6 text-center text-sm font-bold text-[var(--red)]">جستجو نشد؛ اینترنت رو چک کن و دوباره امتحان کن.</p>
      ) : (search.data?.results.length ?? 0) === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--dim)]">شهری با این اسم پیدا نشد.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {(search.data?.results ?? []).map((r, i) => (
            <li key={`${r.lat},${r.lon},${i}`}>
              <button type="button" onClick={(e) => { pick(r); e.currentTarget.blur(); }} className="flex w-full items-center gap-3 rounded-2xl bg-transparent py-3 text-start">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--accent)]">{I.pin(20)}</span>
                <span>
                  <span className="block text-[15px] font-extrabold">{r.name}</span>
                  <span className="block text-xs text-[var(--dim)]">{[r.admin1, r.country].filter(Boolean).join("، ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>
      </div>
    </Sheet>
  );
}

function HourSheet({ hour, cityName, unit, onClose }: { hour: Weather["hourly"][number]; cityName: string; unit: "c" | "f"; onClose: () => void }) {
  const cond = condition(hour.code, isDayHour(hour.time));
  const conv = (c: number) => convTemp(c, unit);
  const rows: [string, string][] = [
    ["دما", `${fa(conv(hour.temp))} درجه`],
    ...(hour.feels != null ? [["حس واقعی", `${fa(conv(hour.feels))} درجه`] as [string, string]] : []),
    ...(hour.precipProb != null ? [["احتمال بارش", `${fa(Math.round(hour.precipProb))}٪`] as [string, string]] : []),
    ...(hour.humidity != null ? [["رطوبت", `${fa(Math.round(hour.humidity))}٪`] as [string, string]] : []),
    ...(hour.windSpeed != null ? [["سرعت باد", `${fa(Math.round(hour.windSpeed))} کیلومتر بر ساعت`] as [string, string]] : []),
    ...(hour.uv != null ? [["اشعه فرابنفش", `${fa(Math.round(hour.uv))} (${uvLabel(hour.uv)})`] as [string, string]] : []),
  ];
  return (
    <Sheet title={`${cityName} · ساعت ${hourLabel(hour.time)}`} onClose={onClose}>
      <div className="mb-4 flex items-center gap-4">
        <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-[var(--surface-2)] text-[var(--cloud)]"><CondIcon kind={cond.kind} size={38} /></span>
        <div>
          <p className="text-4xl font-black tabular-nums">{fa(conv(hour.temp))}°</p>
          <p className="text-[15px] font-bold text-[var(--dim)]">{cond.label} · {jalaliDay(hour.time.slice(0, 10))}</p>
        </div>
      </div>
      <dl className="divide-y divide-[var(--border)] rounded-[18px] bg-[var(--surface-2)] px-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-3">
            <dt className="text-sm font-bold text-[var(--dim)]">{k}</dt>
            <dd className="text-[15px] font-extrabold">{v}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

/* ---------- app ---------- */
export function App() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: () => api.getSettings({}) });
  const [localSettings, setLocalSettings] = useState<Settings | null>(null);
  const settings: Settings = localSettings ?? settingsQuery.data ?? { theme: "auto", accent: "#0A84FF", unit: "c", effects: true, city: null };
  const city: City = (settings.city as City | null) ?? TEHRAN;

  const [tab, setTab] = useState<Tab>("home");
  const [sheet, setSheet] = useState<SheetKind>(null);
  const navRef = useRef<HTMLElement>(null);
  // Keep the bottom tab bar in place when the keyboard opens for search:
  // compensate the visual-viewport shrink directly on the nav element so
  // the keyboard overlays it instead of pushing it up.
  useEffect(() => {
    const nav = navRef.current;
    const vv = window.visualViewport;
    if (!nav || !vv) return;
    if (sheet !== "city" && sheet !== "city-add") { nav.style.transform = ""; return; }
    const apply = () => {
      const shrink = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      nav.style.transform = shrink > 0 ? `translateY(${shrink}px)` : "";
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => { vv.removeEventListener("resize", apply); vv.removeEventListener("scroll", apply); nav.style.transform = ""; };
  }, [sheet]);
  const [hourSel, setHourSel] = useState<Weather["hourly"][number] | null>(null);
  const [notice, setNotice] = useState("");
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  const dark = settings.theme === "dark" || (settings.theme === "auto" && systemDark);

  // After any pointer tap/click, drop focus from the button so no browser
  // focus highlight (grey rectangle / ring) can linger on it. Keyboard
  // focus (Tab + Enter) fires no pointerup, so its ring still works.
  useEffect(() => {
    const onPointerUp = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.("button, [role='button']");
      if (el instanceof HTMLElement) requestAnimationFrame(() => el.blur());
    };
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // keyboard-activated click: keep focus
      const el = (e.target as HTMLElement | null)?.closest?.("button, [role='button']");
      if (el instanceof HTMLElement) el.blur();
    };
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.style.setProperty("--accent", settings.accent);
  }, [dark, settings.accent]);

  const saveSettings = useMutation({ mutationFn: (s: Settings) => api.saveSettings(s), onError: () => {} });
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setLocalSettings(next);
    saveSettings.mutate(next);
  };

  const weather = useQuery({
    queryKey: ["weather", city.lat, city.lon],
    queryFn: () => api.getWeather({ city }),
    staleTime: 10 * 60 * 1000,
  });
  const w = weather.data ?? null;
  const refresh = useMutation({
    mutationFn: async () => { const [data] = await Promise.all([api.getWeather({ city, force: true }), new Promise((r) => setTimeout(r, 800))]); return data; },
    onSuccess: (data) => queryClient.setQueryData(["weather", city.lat, city.lon], data),
    onError: () => setNotice("به‌روزرسانی نشد؛ اینترنت رو چک کن."),
  });

  const favorites = useQuery({ queryKey: ["favorites"], queryFn: () => api.listFavorites({}), enabled: tab === "cities" || tab === "home" });
  const addFav = useMutation({
    mutationFn: (c: City) => api.addFavorite({ city: c }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["favorites"] }); setNotice("به شهرهای من اضافه شد."); },
    onError: () => setNotice("اضافه نشد؛ دوباره امتحان کن."),
  });
  const removeFav = useMutation({
    mutationFn: (id: number) => api.removeFavorite({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["favorites"] }),
    onError: () => setNotice("حذف نشد؛ دوباره امتحان کن."),
  });

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(id);
  }, [notice]);

  const pickCity = (c: City) => {
    // cityExplicit marks a deliberate pick, so it sticks (and is told apart
    // from the old seeded default, which the server migrates to Tehran).
    update({ city: { name: c.name, admin1: c.admin1 ?? null, country: c.country ?? null, lat: c.lat, lon: c.lon, timezone: c.timezone ?? "Asia/Tehran" }, cityExplicit: true });
    setSheet(null);
    setTab("home");
  };

  const cond = w ? condition(w.current.code, w.current.isDay) : null;
  // Main-card precipitation probability: the current hour's value,
  // falling back to today's maximum when the hour has none.
  const precipProb = w
    ? (currentHour(w)?.precipProb ??
      w.daily[0]?.precipProbMax ??
      null)
    : null;
  const particleKind: "snow" | "rain" | "stars" | "none" = !w || !settings.effects
    ? "none"
    : [71, 73, 75, 77, 85, 86].includes(w.current.code)
      ? "snow"
      : [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(w.current.code)
        ? "rain"
        : !w.current.isDay && [0, 1, 2].includes(w.current.code)
          ? "stars"
          : "none";
  const conv = (c: number) => convTemp(c, settings.unit);
  const jalaliToday = new Intl.DateTimeFormat("fa-IR", { weekday: "long", day: "numeric", month: "long", timeZone: w?.city.timezone ?? city.timezone ?? "Asia/Tehran" }).format(new Date());
  const isFav = (favorites.data?.favorites ?? []).some((f) => Math.abs(f.lat - city.lat) < 0.01 && Math.abs(f.lon - city.lon) < 0.01);

  const tabs: { v: Tab; label: string; icon: (s?: number) => ReactNode }[] = [
    { v: "home", label: "خانه", icon: I.home },
    { v: "cities", label: "شهرهای من", icon: I.pin },
    { v: "settings", label: "تنظیمات", icon: I.gear },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]" dir="rtl" lang="fa">
      <main className="mx-auto w-full max-w-[520px] px-4 pb-[120px] pt-[max(1rem,env(safe-area-inset-top))] md:max-w-[560px] lg:max-w-[1280px] lg:pb-16 lg:pt-[92px]">
        {tab === "home" && (
          <div className="home-layout flex flex-col gap-4">
            <header className="app-header order-1 flex items-center justify-between px-1 pt-1">
              <h1 className="text-[30px] font-black leading-tight">هوا چِطوره<span className="text-[var(--accent)]">؟</span></h1>
              <button type="button" aria-label="شخصی‌سازی" onClick={() => setSheet("personalize")} className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)] shadow-sm">{I.palette(22)}</button>
            </header>

            {weather.isPending ? (
              <>
                <div className="card order-2 p-5" aria-busy="true"><div className="skeleton h-6 w-32 rounded-full" /><div className="skeleton mt-4 h-20 w-40 rounded-3xl" /><div className="skeleton mt-4 h-4 w-56 rounded-full" /><div className="skeleton mt-6 h-24 w-full rounded-3xl" /></div>
                <div className="card order-3 p-5" aria-busy="true"><div className="skeleton h-5 w-36 rounded-full" /><div className="skeleton mt-4 h-40 w-full rounded-3xl" /></div>
                <div className="card order-4 p-5" aria-busy="true"><div className="skeleton h-5 w-28 rounded-full" /><div className="skeleton mt-4 h-24 w-full rounded-3xl" /></div>
                <div className="card order-5 p-5" aria-busy="true"><div className="skeleton h-5 w-32 rounded-full" /><div className="skeleton mt-4 h-56 w-full rounded-3xl" /></div>
              </>
            ) : weather.isError || !w || !cond ? (
              <section className="card order-2 p-6 text-center lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-[640px]" aria-label="خطا">
                <p className="text-4xl" aria-hidden="true">🌧️</p>
                <h2 className="mt-3 text-[15px] font-extrabold">هوا رو نتونستم بیارم</h2>
                <p className="mt-1 text-sm leading-6 text-[var(--dim)]">یه مشکلی تو رسیدن به داده‌های آب‌وهوا پیش اومد. اینترنت رو چک کن و دوباره بزن.</p>
                <button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending} className="mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 font-extrabold text-white disabled:opacity-60">
                  {I.refresh(18)} {refresh.isPending ? "دارم میارم…" : "دوباره امتحان کن"}
                </button>
              </section>
            ) : (
              <>
                <div className="home-side">
                <section className="card relative order-2 overflow-hidden p-5 lg:order-none" aria-label={`هوای امروز ${w.city.name}`}>
                  <Particles kind={particleKind} paused={sheet !== null && sheet !== "city" && sheet !== "city-add"} />
                  <div className="relative">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={(e) => { setSheet("city"); e.currentTarget.blur(); }} aria-label={`شهر ${w.city.name}، برای عوض کردن شهر بزن`} className="rounded-2xl bg-transparent text-start">
                        <span className="flex items-center gap-1.5 text-xl font-black">{w.city.name} <span className="text-[var(--dim)]">{I.chevD(16)}</span></span>
                        <span className="mt-0.5 block text-[13px] font-medium text-[var(--dim)]">{jalaliToday}{w.city.admin1 ? ` · ${w.city.admin1}` : ""}</span>
                      </button>
                      <div className="flex flex-col items-end gap-1">
                        <LiveClock timezone={w.city.timezone} onTap={() => setSheet("clock")} paused={sheet !== null} />
                        <button type="button" aria-label={isFav ? "در شهرهای من هست" : "افزودن به شهرهای من"} onClick={() => { if (!isFav) addFav.mutate(city); else setNotice("این شهر توی شهرهای من هست."); }} className={`flex h-9 w-9 items-center justify-center rounded-full ${isFav ? "bg-[#FF2D55] text-white" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}>{I.heart(18)}</button>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-4">
                      <p className="text-[72px] font-black leading-none tabular-nums"><CountTemp value={w.current.temp} unit={settings.unit} /></p>
                      <div>
                        <span className="text-[var(--cloud)]"><CondIcon kind={cond.kind} size={44} /></span>
                        <p className="mt-1 text-lg font-extrabold">{cond.label}</p>
                        <p className="text-sm text-[var(--dim)]">حس واقعی {fa(conv(w.current.feels))}°</p>
                      </div>
                    </div>
                    <p className="mt-2 text-[15px] font-medium leading-7">{friendlyLine(w)}</p>
                    {w.daily[0] && (
                      <p className="mt-1 text-sm font-bold text-[var(--dim)]">امروز از {fa(conv(w.daily[0].min))}° تا {fa(conv(w.daily[0].max))}°</p>
                    )}

                    <div className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                      {[
                        { icon: I.droplet(18), label: "احتمال بارش", value: precipProb != null ? `${fa(Math.round(precipProb))}٪` : "—" },
                        { icon: I.wind(18), label: `باد از ${windDirFa(w.current.windDir)}`, value: `${fa(Math.round(w.current.windSpeed))} کیلومتر بر ساعت` },
                      ].map((r) => (
                        <div key={r.label} className="flex items-center gap-2.5 py-2.5">
                          <span className="text-[var(--accent)]">{r.icon}</span>
                          <span className="flex-1 text-sm font-bold text-[var(--dim)]">{r.label}</span>
                          <span className="text-[15px] font-extrabold tabular-nums">{r.value}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs text-[var(--dim)]">
                        {w.stale ? "دادهٔ قبلی رو نشون می‌دم · " : ""}آخرین به‌روزرسانی {new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: w.city.timezone }).format(new Date(w.asOf))}
                      </p>
                      <button type="button" onClick={() => refresh.mutate()} disabled={refresh.isPending} aria-label="به‌روزرسانی هوا" style={{ width: refresh.isPending ? 32 : 96, transition: "width 350ms cubic-bezier(0.34,1.3,0.64,1)" }} className="flex h-8 shrink-0 items-center justify-center overflow-hidden whitespace-nowrap rounded-full bg-[var(--surface-2)] text-xs font-extrabold text-[var(--accent)]">
                        <span style={{ display: "inline-flex", animation: refresh.isPending ? "spin 0.9s linear infinite" : undefined }}>{I.refresh(14)}</span>
                        <span style={{ maxWidth: refresh.isPending ? 0 : 64, marginInlineStart: refresh.isPending ? 0 : 6, opacity: refresh.isPending ? 0 : 1, overflow: "hidden", transition: "max-width 350ms cubic-bezier(0.34,1.3,0.64,1), margin 350ms cubic-bezier(0.34,1.3,0.64,1), opacity 200ms ease" }}>به‌روزرسانی</span>
                      </button>
                    </div>
                  </div>
                </section>
                <Carousel w={w} className="order-4 lg:order-none" paused={sheet !== null} />
                </div>
                <div className="home-main">
                <HourlyTimeline w={w} unit={settings.unit} onHour={(h) => { setHourSel(h); setSheet("hour"); }} className="order-3 lg:order-none" />
                <DailyForecast w={w} unit={settings.unit} className="order-5 lg:order-none" />
                </div>
              </>
            )}
          </div>
        )}

        {tab === "cities" && (
          <div className="flex flex-col gap-4">
            <header className="app-header flex items-center justify-between px-1 pt-1">
              <h1 className="text-[22px] font-black">شهرهای من</h1>
              <button type="button" aria-label="افزودن شهر" onClick={() => setSheet("city-add")} className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow">{I.plus(22)}</button>
            </header>
            {favorites.isPending ? (
              <div className="card p-5 lg:mx-auto lg:w-full lg:max-w-[640px]"><div className="skeleton h-16 w-full rounded-3xl" /></div>
            ) : (favorites.data?.favorites.length ?? 0) === 0 ? (
              <section className="card p-8 text-center lg:mx-auto lg:w-full lg:max-w-[640px]" aria-label="شهرهای من خالی است">
                <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-[#E3F2FD] text-[#1565C0]">{I.pin(38)}</div>
                <h2 className="mt-4 text-[15px] font-extrabold">هنوز شهری ذخیره نکردی</h2>
                <p className="mt-1 text-sm leading-6 text-[var(--dim)]">شهرهایی که هواشون برات مهمه رو اینجا نگه دار تا با یه نگاه ببینیشون.</p>
                <button type="button" onClick={() => setSheet("city-add")} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2.5 font-extrabold text-white">یه شهر اضافه کن</button>
              </section>
            ) : (
              <ul className="cities-grid flex flex-col gap-3">
                {favorites.data!.favorites.map((f) => {
                  const fc = f.code != null ? condition(f.code, f.isDay ?? true) : null;
                  return (
                    <li key={f.id} className="card flex items-center gap-3 p-4">
                      <button type="button" onClick={(e) => { pickCity(f); e.currentTarget.blur(); }} aria-label={`دیدن هوای ${f.name}`} className="flex flex-1 items-center gap-3 rounded-2xl bg-transparent text-start">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-2)] text-[var(--cloud)]">{fc ? <CondIcon kind={fc.kind} size={26} /> : <span className="text-[var(--accent)]">{I.pin(24)}</span>}</span>
                        <span className="flex-1">
                          <span className="block text-[17px] font-extrabold">{f.name}</span>
                          <span className="block text-xs text-[var(--dim)]">{[f.admin1, fc?.label].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="text-[26px] font-black tabular-nums">{f.temp != null ? `${fa(conv(f.temp))}°` : "—"}</span>
                      </button>
                      <button type="button" aria-label={`حذف ${f.name} از شهرهای من`} onClick={() => removeFav.mutate(f.id)} className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--red)]">{I.trash(18)}</button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {tab === "settings" && (
          <div className="flex flex-col gap-4">
            <header className="app-header flex items-center justify-between px-1 pt-1"><h1 className="text-[22px] font-black">تنظیمات</h1></header>
            <section className="card p-2" aria-label="تنظیمات برنامه">
              <ul className="settings-list divide-y divide-[var(--border)]">
                <li>
                  <button type="button" onClick={(e) => { setSheet("personalize"); e.currentTarget.blur(); }} className="flex w-full items-center gap-3 rounded-2xl bg-transparent px-3 py-3.5 text-start">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#AF52DE] text-white">{I.palette(20)}</span>
                    <span className="flex-1"><span className="block text-[15px] font-extrabold">ظاهر و شخصی‌سازی</span><span className="block text-xs text-[var(--dim)]">تم و رنگ اصلی</span></span>
                    <span className="text-[var(--dim)]">{I.chevL(18)}</span>
                  </button>
                </li>
                <li className="flex items-center gap-3 px-3 py-3.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF3B30] text-white">{I.thermo(20)}</span>
                  <span className="flex-1 text-[15px] font-extrabold">واحد دما</span>
                  <span className="w-40"><Segmented label="واحد دما" value={settings.unit} onChange={(v) => update({ unit: v })} options={[{ v: "c", label: "°C" }, { v: "f", label: "°F" }]} /></span>
                </li>
                <li>
                  <button type="button" onClick={(e) => { setSheet("city"); e.currentTarget.blur(); }} className="flex w-full items-center gap-3 rounded-2xl bg-transparent px-3 py-3.5 text-start">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A84FF] text-white">{I.pin(20)}</span>
                    <span className="flex-1"><span className="block text-[15px] font-extrabold">شهر پیش‌فرض</span><span className="block text-xs text-[var(--dim)]">{city.name}</span></span>
                    <span className="text-[var(--dim)]">{I.chevL(18)}</span>
                  </button>
                </li>
                <li className="flex items-center gap-3 px-3 py-3.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#30B0C7] text-white">{I.sparkles(20)}</span>
                  <span className="flex-1"><span className="block text-[15px] font-extrabold">جلوه‌های ذره‌ای</span><span className="block text-xs text-[var(--dim)]">برف، بارون یا ستاره روی کارت امروز</span></span>
                  <Toggle on={settings.effects} onChange={(v) => update({ effects: v })} label="جلوه‌های ذره‌ای" />
                </li>
                <li>
                  <button type="button" onClick={(e) => { setSheet("about"); e.currentTarget.blur(); }} className="flex w-full items-center gap-3 rounded-2xl bg-transparent px-3 py-3.5 text-start">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8E8E93] text-white">{I.info(20)}</span>
                    <span className="flex-1"><span className="block text-[15px] font-extrabold">درباره و منبع داده</span><span className="block text-xs text-[var(--dim)]">داده‌ها از Open-Meteo میان</span></span>
                    <span className="text-[var(--dim)]">{I.chevL(18)}</span>
                  </button>
                </li>
              </ul>
            </section>
          </div>
        )}
      </main>

      {notice && (
        <div role="status" className="sheet-backdrop fixed inset-x-0 bottom-[104px] z-40 lg:bottom-8 mx-auto w-fit max-w-[90vw] rounded-full bg-black/85 px-4 py-2 text-sm font-bold text-white shadow-lg">{notice}</div>
      )}

      <nav ref={navRef} aria-label="ناوبری اصلی" className="app-nav fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-safe-offset-4">
        <div className="flex items-center gap-1 rounded-full bg-[#09090B] p-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.35)]">
          {tabs.map((t) => {
            const active = tab === t.v;
            return (
              <button
                key={t.v}
                type="button"
                aria-label={t.label}
                aria-current={active ? "page" : undefined}
                onClick={() => setTab(t.v)}
                className="flex items-center rounded-full font-extrabold"
                style={{
                  background: active ? "#38BDF8" : "transparent",
                  color: active ? "#082F49" : "#FFFFFF",
                  padding: active ? "10px 16px" : "10px 12px",
                  transition: "background-color 300ms ease, padding 300ms cubic-bezier(0.32,0.72,0.24,1), color 300ms ease",
                }}
              >
                {t.icon(22)}
                <span className="overflow-hidden whitespace-nowrap text-sm" style={{ maxWidth: active ? 110 : 0, opacity: active ? 1 : 0, marginInlineStart: active ? 7 : 0, transition: "max-width 300ms cubic-bezier(0.32,0.72,0.24,1), opacity 240ms ease, margin 300ms ease" }}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {sheet === "personalize" && <PersonalizeSheet settings={settings} update={update} onClose={() => setSheet(null)} />}
      {sheet === "city" && <CitySheet mode="select" onPick={pickCity} onClose={() => setSheet(null)} />}
      {sheet === "city-add" && (
        <CitySheet
          mode="add"
          onPick={(c) => { addFav.mutate(c); setSheet(null); }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "hour" && hourSel && <HourSheet hour={hourSel} cityName={city.name} unit={settings.unit} onClose={() => setSheet(null)} />}
      {sheet === "clock" && (
        <Sheet title="ساعت و منطقه زمانی" onClose={() => setSheet(null)}>
          <div className="flex justify-center py-2 text-3xl"><LiveClock timezone={w?.city.timezone ?? city.timezone ?? "Asia/Tehran"} onTap={() => {}} /></div>
          <p className="text-center text-[15px] leading-7 text-[var(--dim)]">
            ساعت {city.name} رو نشون می‌دم؛ منطقه زمانی‌اش <span dir="ltr" className="font-bold text-[var(--text)]">{w?.city.timezone ?? city.timezone ?? "Asia/Tehran"}</span> هست.
          </p>
          <button type="button" onClick={() => setSheet("city")} className="mt-4 w-full rounded-full bg-[var(--accent)] py-3 font-extrabold text-white">عوض کردن شهر</button>
        </Sheet>
      )}
      {sheet === "about" && (
        <Sheet title="درباره و منبع داده" onClose={() => setSheet(null)}>
          <p className="text-[15px] leading-8">
            «هوا چِطوره؟» هوای زندهٔ شهرت رو نشون می‌ده. داده‌های آب‌وهوا و جستجوی شهر از سرویس رایگان <span dir="ltr" className="font-bold">Open-Meteo</span> میان و هر نیم ساعت تازه می‌شن.
          </p>
          <p className="mt-3 text-sm leading-7 text-[var(--dim)]">پیش‌بینی‌ها تقریبی‌ان و ممکنه با هوای واقعی یه کم فرق داشته باشن؛ برای کارهای حساس به هواشناسی رسمی هم سر بزن.</p>
        </Sheet>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
