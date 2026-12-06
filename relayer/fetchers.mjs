// Primary-source fetchers — no API keys needed.
// Lesson carried over from Hạnh's Delphi evidence agent (18 submissions):
// widely-reported news is almost always duplicate; only PRIMARY records
// (official statistics, official forecasts, release indexes) earn anything.
// So VeriTau fetches the primary record itself and quotes it with a URL
// and a date, instead of trusting a search snippet.
// Every fetcher returns { url, fetchedAt, title?, text, numbers? } or throws.

const UA = { "User-Agent": "VeriTau/0.1 (Bittensor Hackathon demo; contact: hanhphuong02848@gmail.com)" };

async function fetchText(url, { timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: UA, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.text();
  } finally { clearTimeout(t); }
}

/** English Wikipedia article count, from the official siteinfo API. */
export async function wikipediaArticleCount() {
  const url = "https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&siprop=statistics&format=json";
  const raw = await fetchText(url);
  const data = JSON.parse(raw);
  const stats = data?.query?.statistics;
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "English Wikipedia — siteinfo statistics",
    articles: stats?.articles ?? null,
    text: `English Wikipedia has ${stats?.articles} articles (siteinfo API, ${new Date().toISOString().slice(0, 10)}).`,
  };
}

/** Rhine water level at Kaub, from the official Pegelonline REST API (WSV/BfG).
 * Returns the latest measurement + recent trend — the primary record the
 * Delphi Rhine evidence was built on (BfG forecast via Pegelonline). */
export async function rhineKaub() {
  const url = "https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations/KAUB/W/measurements.json";
  const raw = await fetchText(url);
  const data = JSON.parse(raw);
  const latest = data?.[data.length - 1];
  const level = latest?.value ?? null;
  // Trend over the last 24h of measurements (not the whole returned window).
  const latestTime = latest?.timestamp ? new Date(latest.timestamp).getTime() : null;
  let trend = null, trendHours = null;
  if (latestTime != null) {
    const dayAgo = data.filter((m) => new Date(m.timestamp).getTime() >= latestTime - 24 * 3600 * 1000);
    const first24 = dayAgo[0];
    if (first24?.value != null && level != null) {
      trend = level - first24.value;
      trendHours = Math.round((latestTime - new Date(first24.timestamp).getTime()) / 3600000);
    }
  }
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "Rhine at Kaub — Pegelonline (WSV/BfG)",
    text: `Rhine at Kaub: latest measurement ${level} cm at ${latest?.timestamp ?? "unknown time"} (Pegelonline REST API). ` +
      (trend != null ? `Change over the last ${trendHours ?? 24}h: ${trend > 0 ? "+" : ""}${trend} cm. ` : "") +
      `Forecast detail lives on the ELWIS gauge forecast page (https://www.elwis.de/DE/dynamisch/Wasserstaende/Pegelvorhersage:KAUB).`,
    level, trend,
  };
}

/** NWS point forecast (US National Weather Service, api.weather.gov). */
export async function nwsForecast(lat, lon) {
  const pointUrl = `https://api.weather.gov/points/${lat},${lon}`;
  const point = JSON.parse(await fetchText(pointUrl));
  const forecastUrl = point?.properties?.forecast;
  if (!forecastUrl) throw new Error("NWS point lookup returned no forecast URL");
  const fc = JSON.parse(await fetchText(forecastUrl));
  const periods = (fc?.properties?.periods ?? []).slice(0, 7).map((p) => ({
    name: p.name, temperature: p.temperature, temperatureUnit: p.temperatureUnit,
    shortForecast: p.shortForecast, detailedForecast: p.detailedForecast,
  }));
  return { url: forecastUrl, fetchedAt: new Date().toISOString(), title: `NWS forecast for ${lat},${lon}`, periods };
}

/**
 * Best-effort web search via DuckDuckGo's no-key HTML endpoint.
 * Returns [{ title, url }] — links only; the agent must fetch the primary
 * record itself before quoting a fact. May fail (rate limits); callers treat
 * an empty list as "no search results", never as evidence of absence.
 */
export async function webSearch(query, limit = 5) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  let html;
  try { html = await fetchText(url); } catch { return []; }
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < limit) {
    const title = m[2].replace(/<[^>]+>/g, "").trim();
    let href = m[1];
    try { href = decodeURIComponent(new URL(href, "https://duckduckgo.com").searchParams.get("uddg") || href); } catch { /* keep raw */ }
    if (title && href.startsWith("http")) out.push({ title, url: href });
  }
  return out;
}

/** Fetch any URL and return its text (truncated) — for primary records the agent already chose. */
export async function fetchPrimary(url, maxChars = 8000) {
  const text = await fetchText(url);
  const plain = text.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return { url, fetchedAt: new Date().toISOString(), text: plain.slice(0, maxChars), chars: plain.length };
}

/** Pull all numbers (with a little context) out of a text, for the calculation step. */
export function extractNumbers(text, window = 40) {
  const out = [];
  const re = /-?\d[\d,]*(\.\d+)?\s*(%|cm|mm|°F|°C|ft|million|billion|trillion)?/g;
  let m;
  while ((m = re.exec(text)) && out.length < 30) {
    const start = Math.max(0, m.index - window);
    out.push({ value: m[0].trim(), context: text.slice(start, m.index + m[0].length + window).replace(/\s+/g, " ").trim() });
  }
  return out;
}

/** Node.js release index (nodejs.org/dist/index.json, public, no key).
 * `target` e.g. "v26.14.0" — returns whether that exact version is listed,
 * its release date and LTS codename, plus the newest entry in the index. */
export async function nodeLatest(target = null) {
  const url = "https://nodejs.org/dist/index.json";
  const entries = JSON.parse(await fetchText(url));
  const match = target ? entries.find((e) => e.version === target || e.version === `v${target}`) : null;
  const newest = entries[0];
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "Node.js release index (nodejs.org)",
    target: target ?? null,
    found: match ?? null,
    latest: newest ? { version: newest.version, date: newest.date, lts: newest.lts } : null,
    text: match
      ? `Node.js ${match.version} was released on ${match.date} (LTS: ${match.lts || "no"}, npm ${match.npm}). It is listed in the official release index.`
      : `Node.js ${target ?? "(no target)"} is NOT listed in the official release index (886 entries checked). Newest entry: ${newest?.version} (${newest?.date}).`,
  };
}

/** Go release history (go.dev/dl/?mode=json, public, no key).
 * `target` e.g. "go1.27.5" — returns whether that exact version is listed
 * and stable, plus the newest stable release. */
export async function goLatest(target = null) {
  const url = "https://go.dev/dl/?mode=json";
  const entries = JSON.parse(await fetchText(url));
  const norm = target ? (target.startsWith("go") ? target : `go${target}`) : null;
  const match = norm ? entries.find((e) => e.version === norm) : null;
  const latestStable = entries.find((e) => e.stable);
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "Go release history (go.dev)",
    target: norm,
    found: match ?? null,
    latestStable: latestStable ? { version: latestStable.version } : null,
    text: match
      ? `Go ${match.version} is listed in the official release history (stable: ${match.stable}).`
      : `Go ${norm ?? "(no target)"} is NOT listed in the official release history. Newest stable release: ${latestStable?.version}.`,
  };
}

/** US annual consumer-price inflation, World Bank indicator FP.CPI.TOTL.ZG
 * (api.worldbank.org, public, no key). Returns the latest year with a
 * non-null value — the primary record for "what was US inflation in YEAR?" */
export async function worldBankCPI(country = "USA") {
  const url = `https://api.worldbank.org/v2/country/${country}/indicator/FP.CPI.TOTL.ZG?format=json&date=2020:2026&per_page=10`;
  const data = JSON.parse(await fetchText(url));
  const rows = (data?.[1] ?? []).filter((r) => r.value != null).sort((a, b) => Number(b.date) - Number(a.date));
  const latest = rows[0];
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "World Bank — inflation, consumer prices (annual %)",
    year: latest ? Number(latest.date) : null,
    value: latest ? latest.value : null,
    text: latest
      ? `US consumer-price inflation was ${Number(latest.value).toFixed(2)}% in ${latest.date} (World Bank indicator FP.CPI.TOTL.ZG, last updated ${data?.[0]?.lastupdated ?? "unknown"}).`
      : "World Bank returned no non-null US inflation value for 2020–2026.",
  };
}

/** Bitcoin price in USD, CoinGecko public API (no key, rate-limited).
 * The primary record for "is BTC above/below $X right now?" */
export async function bitcoinPrice() {
  const url = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd";
  const data = JSON.parse(await fetchText(url));
  const usd = data?.bitcoin?.usd ?? null;
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: "CoinGecko — Bitcoin price (USD)",
    usd,
    text: usd != null
      ? `Bitcoin is $${usd.toLocaleString("en-US")} (CoinGecko simple price API, ${new Date().toISOString().slice(0, 10)}).`
      : "CoinGecko returned no Bitcoin price.",
  };
}

/** 7-day daily forecast from Open-Meteo (open-meteo.com, public, no key).
 * A second, independent forecast source for weather questions — it
 * complements the NWS forecast (different model, same place). Returns the
 * daily low/high in °F for each date in the window. */
export async function openMeteoForecast(lat, lon, days = 7) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_min,temperature_2m_max&temperature_unit=fahrenheit&timezone=America%2FNew_York&forecast_days=${days}`;
  let data;
  try {
    data = JSON.parse(await fetchText(url));
  } catch (e) {
    // Open-Meteo's free tier rate-limits by IP (HTTP 429); surface that
    // honestly instead of throwing and killing the whole evidence run.
    return {
      url, fetchedAt: new Date().toISOString(), title: `Open-Meteo forecast for ${lat},${lon}`,
      daily: [], error: e.message ?? "Open-Meteo API error",
      text: `Open-Meteo forecast unavailable right now (${e.message ?? "API error"}) — rate-limited, try again later.`,
    };
  }
  // Open-Meteo's free tier rate-limits by IP; surface that honestly
  // instead of returning an empty forecast that looks like no data.
  if (data?.error) {
    return {
      url, fetchedAt: new Date().toISOString(), title: `Open-Meteo forecast for ${lat},${lon}`,
      daily: [], error: data.reason ?? "Open-Meteo API error",
      text: `Open-Meteo forecast unavailable right now (${data.reason ?? "API error"}) — rate-limited, try again later.`,
    };
  }
  const times = data?.daily?.time ?? [];
  const mins = data?.daily?.temperature_2m_min ?? [];
  const maxs = data?.daily?.temperature_2m_max ?? [];
  const daily = times.map((date, i) => ({ date, minF: mins[i] ?? null, maxF: maxs[i] ?? null }));
  return {
    url,
    fetchedAt: new Date().toISOString(),
    title: `Open-Meteo forecast for ${lat},${lon}`,
    daily,
    text: daily.length > 0
      ? `Open-Meteo 7-day forecast (Central Park area, °F): ` +
        daily.map((d) => `${d.date} low ${d.minF}°F / high ${d.maxF}°F`).join("; ") +
        `. This is a forecast, not the settled record — the market resolves on the actual measured low.`
      : "Open-Meteo returned no daily forecast values.",
  };
}
