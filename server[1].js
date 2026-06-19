require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const POLYGON_API_KEY = process.env.POLYGON_API_KEY || "";

const WATCHLIST = ["AAOI", "CELH", "LITE", "DIOD", "GNRC", "VSH", "POWI", "GEVG", "FRMI", "AXTI"];

const THEME_MAP = {
  AAOI: { theme: "AI / Optical Infrastructure", benchmark: "SMH" },
  CELH: { theme: "Consumer Growth / Beverages", benchmark: "XLP" },
  LITE: { theme: "Optical / Data Center Infrastructure", benchmark: "SMH" },
  DIOD: { theme: "Semiconductors", benchmark: "SMH" },
  GNRC: { theme: "Power / Grid Infrastructure", benchmark: "XLI" },
  VSH:  { theme: "Electronic Components", benchmark: "SMH" },
  POWI: { theme: "Power Semiconductors", benchmark: "SMH" },
  GEVG: { theme: "User Watchlist Theme", benchmark: "SPY" },
  FRMI: { theme: "User Watchlist Theme", benchmark: "SPY" },
  AXTI: { theme: "Semiconductor Materials", benchmark: "SMH" }
};

let cache = { time: 0, data: null };
const CACHE_MS = 60 * 1000;

function ymd(date) {
  return date.toISOString().slice(0,10);
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
}

async function polygon(path) {
  if (!POLYGON_API_KEY) throw new Error("Missing POLYGON_API_KEY");
  const url = `https://api.polygon.io${path}${path.includes("?") ? "&" : "?"}apiKey=${POLYGON_API_KEY}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || json.status === "ERROR") {
    throw new Error(json.error || json.message || `Polygon error for ${path}`);
  }
  return json;
}

async function aggregates(ticker, multiplier, timespan, from, to) {
  const path = `/v2/aggs/ticker/${ticker}/range/${multiplier}/${timespan}/${from}/${to}?adjusted=true&sort=asc&limit=50000`;
  const json = await polygon(path);
  return (json.results || []).map(c => ({
    t: c.t,
    date: new Date(c.t).toISOString(),
    open: c.o,
    high: c.h,
    low: c.l,
    close: c.c,
    volume: c.v
  }));
}

async function snapshot(ticker) {
  try {
    const json = await polygon(`/v2/snapshot/locale/us/markets/stocks/tickers/${ticker}`);
    const t = json.ticker || {};
    return {
      price: t.lastTrade?.p || t.day?.c || t.prevDay?.c,
      changePercent: t.todaysChangePerc,
      volume: t.day?.v
    };
  } catch {
    return null;
  }
}

function ema(values, period) {
  if (!values || values.length < period) return null;
  const k = 2 / (period + 1);
  let current = values.slice(0, period).reduce((a,b)=>a+b,0) / period;
  for (let i=period; i<values.length; i++) current = values[i] * k + current * (1-k);
  return current;
}

function sma(values, period) {
  if (!values || values.length < period) return null;
  return values.slice(-period).reduce((a,b)=>a+b,0) / period;
}

function bullishTrend(daily) {
  if (!daily || daily.length < 80) return false;
  const closes = daily.map(c => c.close);
  const last = closes.at(-1);
  const sma20 = sma(closes,20);
  const sma50 = sma(closes,50);
  const sma200 = daily.length >= 200 ? sma(closes,200) : null;
  const recent = daily.slice(-30);
  const firstHalf = recent.slice(0,15);
  const secondHalf = recent.slice(15);
  const higherHigh = Math.max(...secondHalf.map(c=>c.high)) >= Math.max(...firstHalf.map(c=>c.high));
  const higherLow = Math.min(...secondHalf.map(c=>c.low)) >= Math.min(...firstHalf.map(c=>c.low));
  const aboveLong = sma200 ? last > sma200 : true;
  return last > sma20 && sma20 > sma50 && aboveLong && higherHigh && higherLow;
}

function calculateVolumeProfilePOC(intraday, bins=48) {
  const candles = intraday.filter(c => c.high && c.low && c.close && c.volume);
  if (candles.length < 50) return null;
  const min = Math.min(...candles.map(c=>c.low));
  const max = Math.max(...candles.map(c=>c.high));
  if (max <= min) return null;
  const step = (max - min) / bins;
  const volumeBins = new Array(bins).fill(0);

  for (const c of candles) {
    const typical = (c.high + c.low + c.close) / 3;
    let idx = Math.floor((typical - min) / step);
    idx = Math.max(0, Math.min(bins - 1, idx));
    volumeBins[idx] += c.volume || 0;
  }

  const maxVol = Math.max(...volumeBins);
  const idx = volumeBins.indexOf(maxVol);
  return min + step * (idx + 0.5);
}

function percentReturn(candles, barsBack) {
  if (!candles || candles.length <= barsBack) return null;
  const latest = candles.at(-1).close;
  const old = candles.at(-1-barsBack).close;
  return ((latest - old) / old) * 100;
}

function score({ trend, above9, above21, pocAbove, themeBullish }) {
  let points = 0;
  if (trend) points += 25;
  if (above9) points += 20;
  if (above21) points += 20;
  if (pocAbove) points += 20;
  if (themeBullish) points += 15;
  const grade = points >= 90 ? "A+" : points >= 80 ? "A" : points >= 70 ? "B" : "Pass";
  return { score: points, grade };
}

async function analyzeTicker(ticker) {
  const to = ymd(new Date());
  const dailyFrom = daysAgo(320);
  const intraFrom = daysAgo(30);

  const [daily, intraday, snap] = await Promise.all([
    aggregates(ticker, 1, "day", dailyFrom, to),
    aggregates(ticker, 15, "minute", intraFrom, to),
    snapshot(ticker)
  ]);

  if (!daily.length) throw new Error("No daily data returned. Check ticker symbol.");

  const closes = daily.map(c => c.close);
  const currentPrice = snap?.price || closes.at(-1);
  const ema9 = ema(closes, 9);
  const ema21 = ema(closes, 21);
  const poc = calculateVolumeProfilePOC(intraday);
  const trend = bullishTrend(daily);
  const above9 = currentPrice > ema9;
  const above21 = currentPrice > ema21;
  const pocAbove = poc ? poc > currentPrice : false;

  const theme = THEME_MAP[ticker] || { theme: "General Market", benchmark: "SPY" };
  let themeReturn = null, themeBullish = false;
  try {
    const benchmarkDaily = await aggregates(theme.benchmark, 1, "day", daysAgo(90), to);
    themeReturn = percentReturn(benchmarkDaily, 21);
    themeBullish = themeReturn != null && themeReturn > 0;
  } catch {}

  const resultScore = score({ trend, above9, above21, pocAbove, themeBullish });

  return {
    ticker,
    price: currentPrice,
    changePercent: snap?.changePercent ?? percentReturn(daily, 1),
    volume: snap?.volume || daily.at(-1).volume,
    ema9,
    ema21,
    poc,
    theme: theme.theme,
    benchmark: theme.benchmark,
    themeReturn1m: themeReturn,
    checks: { trend, above9, above21, pocAbove, themeBullish },
    ...resultScore,
    candles: daily.slice(-90).map(c => ({ date: c.date.slice(0,10), close: c.close, volume: c.volume })),
    updatedAt: new Date().toISOString()
  };
}

app.get("/api/health", (req,res) => {
  res.json({ ok: true, hasPolygonKey: Boolean(POLYGON_API_KEY), watchlist: WATCHLIST });
});

app.get("/api/analyze", async (req,res) => {
  const requested = req.query.tickers
    ? req.query.tickers.split(",").map(t=>t.trim().toUpperCase()).filter(Boolean).slice(0,25)
    : WATCHLIST;

  if (!POLYGON_API_KEY) {
    return res.status(400).json({
      error: "Missing POLYGON_API_KEY. Add it in Railway Variables to use real market data.",
      watchlist: requested
    });
  }

  const cacheKey = requested.join(",");
  if (cache.data && cache.key === cacheKey && Date.now() - cache.time < CACHE_MS) {
    return res.json({ data: cache.data, cached: true, updatedAt: new Date(cache.time).toISOString() });
  }

  const settled = await Promise.allSettled(requested.map(analyzeTicker));
  const data = settled.map((r,i) => r.status === "fulfilled" ? r.value : {
    ticker: requested[i],
    error: r.reason?.message || "Could not analyze ticker"
  });

  cache = { key: cacheKey, time: Date.now(), data };
  res.json({ data, cached: false, updatedAt: new Date().toISOString() });
});

app.listen(PORT, () => console.log(`A+ scanner running on port ${PORT}`));
