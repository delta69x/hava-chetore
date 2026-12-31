// Standalone data layer for the public (Vercel) build.
//
// Same shapes the Muse Space gets from its server actions, but fetched
// client-side directly from the free Open-Meteo APIs (no key needed).
// Settings, saved cities and the weather cache persist in localStorage;
// the default city is Tehran for every fresh visitor.

// Open-Meteo Persian names carry Arabic diacritics (آذَربایجان غَربی);
// strip them and normalize Arabic ي/ك to Persian ی/ک everywhere.
export function cleanName(s: string): string;
export function cleanName(s: string | null | undefined): string | null;
export function cleanName(s: string | null | undefined): string | null {
  if (s == null) return null;
  return s
    .replace(/[\u0610-\u061A\u061C\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u200E\u200F]/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک");
}
function cleanCity<T extends { name: string; admin1?: string | null; country?: string | null }>(c: T): T {
  return { ...c, name: cleanName(c.name), admin1: cleanName(c.admin1), country: cleanName(c.country) };
}

export type CityInput = {
  name: string;
  admin1?: string | null;
  country?: string | null;
  lat: number;
  lon: number;
  timezone?: string;
};

export type Weather = {
  city: {
    name: string;
    admin1: string | null;
    country: string | null;
    lat: number;
    lon: number;
    timezone: string;
  };
  current: {
    time: string;
    temp: number;
    feels: number;
    isDay: boolean;
    code: number;
    windSpeed: number;
    windDir: number;
    gusts: number;
  };
  hourly: {
    time: string;
    temp: number;
    feels: number | null;
    humidity: number | null;
    precipProb: number | null;
    code: number;
    uv: number | null;
    windSpeed: number | null;
  }[];
  daily: {
    date: string;
    code: number;
    max: number;
    min: number;
    sunrise: string;
    sunset: string;
    uvMax: number | null;
    precipProbMax: number | null;
    precipSum: number | null;
    windMax: number | null;
  }[];
  asOf: string;
  stale: boolean;
};

export type Settings = {
  theme: "light" | "dark" | "auto";
  accent: string;
  unit: "c" | "f";
  effects: boolean;
  city: {
    name: string;
    admin1?: string | null;
    country?: string | null;
    lat: number;
    lon: number;
    timezone?: string;
  } | null;
  cityExplicit?: boolean;
};

export type Favorite = {
  id: number;
  name: string;
  admin1: string | null;
  country: string | null;
  lat: number;
  lon: number;
  timezone: string;
  temp: number | null;
  code: number | null;
  isDay: boolean | null;
};

type StoredFavorite = Omit<Favorite, "temp" | "code" | "isDay">;

const SETTINGS_KEY = "hava-chetore:settings";
const FAVORITES_KEY = "hava-chetore:favorites";
const CACHE_PREFIX = "hava-chetore:weather:";
const CACHE_MS = 30 * 60 * 1000;

const DEFAULT_SETTINGS: Settings = {
  theme: "auto",
  accent: "#0A84FF",
  unit: "c",
  effects: true,
  city: null,
};

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode / quota: the app keeps working without persistence.
  }
}

async function fetchWeather(city: CityInput): Promise<Weather> {
  const params = new URLSearchParams({
    latitude: String(city.lat),
    longitude: String(city.lon),
    current:
      "temperature_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
    hourly:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code,uv_index,wind_speed_10m",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
    timezone: "auto",
    forecast_days: "7",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const j = (await res.json()) as Record<string, any>;
  const c = j.current ?? {};
  const h = j.hourly ?? {};
  const d = j.daily ?? {};
  const num = (v: unknown, fallback: number | null = null): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  const hourly = (h.time ?? []).map((time: string, i: number) => ({
    time,
    temp: num(h.temperature_2m?.[i], 0) ?? 0,
    feels: num(h.apparent_temperature?.[i]),
    humidity: num(h.relative_humidity_2m?.[i]),
    precipProb: num(h.precipitation_probability?.[i]),
    code: num(h.weather_code?.[i], 0) ?? 0,
    uv: num(h.uv_index?.[i]),
    windSpeed: num(h.wind_speed_10m?.[i]),
  }));
  const daily = (d.time ?? []).map((date: string, i: number) => ({
    date,
    code: num(d.weather_code?.[i], 0) ?? 0,
    max: num(d.temperature_2m_max?.[i], 0) ?? 0,
    min: num(d.temperature_2m_min?.[i], 0) ?? 0,
    sunrise: String(d.sunrise?.[i] ?? ""),
    sunset: String(d.sunset?.[i] ?? ""),
    uvMax: num(d.uv_index_max?.[i]),
    precipProbMax: num(d.precipitation_probability_max?.[i]),
    precipSum: num(d.precipitation_sum?.[i]),
    windMax: num(d.wind_speed_10m_max?.[i]),
  }));
  return {
    city: {
      name: cleanName(city.name),
      admin1: cleanName(city.admin1),
      country: cleanName(city.country),
      lat: city.lat,
      lon: city.lon,
      timezone: String(j.timezone ?? city.timezone ?? "Asia/Tehran"),
    },
    current: {
      time: String(c.time ?? ""),
      temp: num(c.temperature_2m, 0) ?? 0,
      feels: num(c.apparent_temperature, 0) ?? 0,
      isDay: c.is_day === 1,
      code: num(c.weather_code, 0) ?? 0,
      windSpeed: num(c.wind_speed_10m, 0) ?? 0,
      windDir: num(c.wind_direction_10m, 0) ?? 0,
      gusts: num(c.wind_gusts_10m, 0) ?? 0,
    },
    hourly,
    daily,
    asOf: new Date().toISOString(),
    stale: false,
  };
}

async function getWeatherCached(city: CityInput, force: boolean): Promise<Weather> {
  const key = `${CACHE_PREFIX}${city.lat.toFixed(3)},${city.lon.toFixed(3)}`;
  const cached = readJson<{ fetchedAt: number; weather: Weather }>(key);
  const fresh = cached && Date.now() - cached.fetchedAt < CACHE_MS;
  if (cached && fresh && !force) {
    return {
      ...cached.weather,
      city: {
        ...cached.weather.city,
        name: cleanName(city.name),
        admin1: cleanName(city.admin1 ?? cached.weather.city.admin1),
        country: cleanName(city.country ?? cached.weather.city.country),
      },
    };
  }
  try {
    const weather = await fetchWeather(city);
    writeJson(key, { fetchedAt: Date.now(), weather });
    return weather;
  } catch (err) {
    if (cached) return { ...cached.weather, city: cleanCity(cached.weather.city), stale: true };
    throw err;
  }
}

function readFavorites(): StoredFavorite[] {
  const rows = readJson<StoredFavorite[]>(FAVORITES_KEY);
  return Array.isArray(rows) ? rows : [];
}

export const api = {
  async getWeather(args: { city: CityInput; force?: boolean }): Promise<Weather> {
    return getWeatherCached(args.city, args.force ?? false);
  },

  async searchCities(args: { query: string }): Promise<{
    results: {
      name: string;
      admin1: string | null;
      country: string | null;
      lat: number;
      lon: number;
      timezone: string;
    }[];
  }> {
    const params = new URLSearchParams({
      name: args.query,
      count: "8",
      language: "fa",
      format: "json",
    });
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Geocoding ${res.status}`);
    const j = (await res.json()) as Record<string, any>;
    const results = (j.results ?? []).map((r: Record<string, any>) => ({
      name: cleanName(String(r.name ?? "")),
      admin1: r.admin1 ? cleanName(String(r.admin1)) : null,
      country: r.country ? cleanName(String(r.country)) : null,
      lat: Number(r.latitude),
      lon: Number(r.longitude),
      timezone: String(r.timezone ?? "Asia/Tehran"),
    }));
    return { results };
  },

  async listFavorites(_args: Record<string, never>): Promise<{ favorites: Favorite[] }> {
    const rows = readFavorites();
    const favorites = await Promise.all(
      rows.map(async (row) => {
        let temp: number | null = null;
        let code: number | null = null;
        let isDay: boolean | null = null;
        try {
          const w = await getWeatherCached(
            { name: row.name, admin1: row.admin1, country: row.country, lat: row.lat, lon: row.lon, timezone: row.timezone },
            false,
          );
          temp = w.current.temp;
          code = w.current.code;
          isDay = w.current.isDay;
        } catch {
          // Keep the row; the UI shows it without a temperature.
        }
        return { ...cleanCity(row), temp, code, isDay };
      }),
    );
    return { favorites };
  },

  async addFavorite(args: { city: CityInput }): Promise<{ ok: boolean }> {
    const rows = readFavorites();
    const exists = rows.some(
      (r) => Math.abs(r.lat - args.city.lat) < 0.01 && Math.abs(r.lon - args.city.lon) < 0.01,
    );
    if (!exists) {
      rows.push({
        id: rows.reduce((m, r) => Math.max(m, r.id), 0) + 1,
        name: cleanName(args.city.name),
        admin1: cleanName(args.city.admin1),
        country: cleanName(args.city.country),
        lat: args.city.lat,
        lon: args.city.lon,
        timezone: args.city.timezone ?? "Asia/Tehran",
      });
      writeJson(FAVORITES_KEY, rows);
    }
    return { ok: true };
  },

  async removeFavorite(args: { id: number }): Promise<{ ok: boolean }> {
    writeJson(FAVORITES_KEY, readFavorites().filter((r) => r.id !== args.id));
    return { ok: true };
  },

  async getSettings(_args: Record<string, never>): Promise<Settings> {
    const saved = readJson<Partial<Settings>>(SETTINGS_KEY);
    if (!saved || typeof saved !== "object") return DEFAULT_SETTINGS;
    return {
      theme: saved.theme === "light" || saved.theme === "dark" ? saved.theme : "auto",
      accent: typeof saved.accent === "string" ? saved.accent : DEFAULT_SETTINGS.accent,
      unit: saved.unit === "f" ? "f" : "c",
      effects: saved.effects !== false,
      city:
        saved.city && typeof saved.city.lat === "number" && typeof saved.city.lon === "number"
          ? cleanCity(saved.city)
          : null,
      cityExplicit: saved.cityExplicit === true,
    };
  },

  async saveSettings(args: Settings): Promise<{ ok: boolean }> {
    writeJson(SETTINGS_KEY, args.city ? { ...args, city: cleanCity(args.city) } : args);
    return { ok: true };
  },
};
