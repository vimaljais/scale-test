import { Injectable } from '@nestjs/common';
import { TimeRange } from './trade-data.service';

export type ChartIntent = {
  symbol: string;
  timeRange: TimeRange;
};

// ---------------------------------------------------------------------------
// Symbol detection
// ---------------------------------------------------------------------------

/** Well-known symbols that get priority over short uppercased words. */
const KNOWN_SYMBOLS = new Set([
  // Base symbols
  'BTC',
  'ETH',
  'SOL',
  'BNB',
  'XRP',
  'ADA',
  'DOGE',
  'AVAX',
  'DOT',
  'MATIC',
  'ALT',
  'AAPL',
  'TSLA',
  'MSFT',
  'AMZN',
  'GOOGL',
  'META',
  'NVDA',
  'SPY',
  'QQQ',
  'NFLX',
  // USD pair variants the bots may store
  'BTCUSD',
  'ETHUSD',
  'SOLUSD',
  'ALTUSD',
  'BNBUSD',
  'XRPUSD',
]);

/**
 * Strip common quote-currency suffixes so "BTCUSD" → "BTC".
 * The SQL query uses a LIKE prefix match, so "BTC" correctly finds "BTCUSD".
 */
function normalizeSymbol(raw: string): string {
  return raw.replace(/USD[TC]?$/i, '').toUpperCase();
}

/** Human-readable aliases → base symbol (no USD suffix) */
const SYMBOL_ALIASES: Record<string, string> = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  ether: 'ETH',
  solana: 'SOL',
  ripple: 'XRP',
  cardano: 'ADA',
  dogecoin: 'DOGE',
  avalanche: 'AVAX',
  polkadot: 'DOT',
  polygon: 'MATIC',
  alt: 'ALT',
  altcoin: 'ALT',
  apple: 'AAPL',
  tesla: 'TSLA',
  microsoft: 'MSFT',
  amazon: 'AMZN',
  google: 'GOOGL',
  meta: 'META',
  nvidia: 'NVDA',
  netflix: 'NFLX',
};

function detectSymbol(text: string): string | null {
  const lower = text.toLowerCase();

  // 1 — alias match (longest first to avoid "sol" hitting "solana")
  for (const [alias, symbol] of Object.entries(SYMBOL_ALIASES).sort(
    (a, b) => b[0].length - a[0].length,
  )) {
    if (lower.includes(alias)) return symbol;
  }

  // 2 — explicit ticker in the original text, e.g. "BTC", "BTCUSD", "AAPL"
  const capsMatch = text.match(/\b([A-Z]{2,8})\b/g);
  if (capsMatch) {
    // Prefer known symbols; normalise USD pairs to base (BTCUSD → BTC)
    for (const m of capsMatch) {
      if (KNOWN_SYMBOLS.has(m)) return normalizeSymbol(m);
    }
    // Accept first caps word even if not in known list, still normalise
    if (capsMatch[0]) return normalizeSymbol(capsMatch[0]);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Time-range detection
// ---------------------------------------------------------------------------

/** Available ranges expressed in minutes for nearest-match arithmetic. */
const RANGE_MINUTES: { range: TimeRange; minutes: number }[] = [
  { range: '10m', minutes: 10 },
  { range: '1h', minutes: 60 },
  { range: '4h', minutes: 240 },
  { range: '1d', minutes: 1440 },
  { range: '7d', minutes: 10080 },
];

/**
 * Named shortcuts that don't have an obvious numeric form.
 * Checked before numeric extraction.
 */
const NAMED_RANGE_RULES: { pattern: RegExp; range: TimeRange }[] = [
  { pattern: /\b(today|daily|24\s*h(ou?r?s?)?)\b/i, range: '1d' },
  { pattern: /\b(week(ly)?|past\s+week|this\s+week)\b/i, range: '7d' },
  { pattern: /\brecent(ly)?\b/i, range: '10m' },
];

/**
 * Extract a user-supplied duration (e.g. "5min", "2 hours", "3d") and snap
 * it to the nearest available TimeRange using log-scale distance so that
 * "5min" → 10m, "30min" → 1h, "2h" → 1h, "6h" → 4h, "3d" → 1d, etc.
 */
function detectTimeRange(text: string): TimeRange {
  // 1 — named shortcuts first
  for (const { pattern, range } of NAMED_RANGE_RULES) {
    if (pattern.test(text)) return range;
  }

  // 2 — numeric extraction: capture  <number> <unit>
  const match = text.match(
    /(\d+(?:\.\d+)?)\s*(s(?:ec(?:ond)?s?)?|m(?:in(?:ute)?s?)?|h(?:ou?r?s?)?|d(?:ay?s?)?|w(?:ee?k?s?)?)/i,
  );

  if (match) {
    const value = parseFloat(match[1]);
    const unit = match[2].toLowerCase();

    let minutes: number;
    if (/^s/.test(unit)) minutes = value / 60;
    else if (/^m/.test(unit)) minutes = value;
    else if (/^h/.test(unit)) minutes = value * 60;
    else if (/^d/.test(unit)) minutes = value * 1440;
    else minutes = value * 10080; // weeks

    // Nearest range on a log scale (feels natural for time durations)
    const logMinutes = Math.log(minutes);
    let best = RANGE_MINUTES[0];
    let bestDist = Infinity;
    for (const entry of RANGE_MINUTES) {
      const dist = Math.abs(Math.log(entry.minutes) - logMinutes);
      if (dist < bestDist) {
        bestDist = dist;
        best = entry;
      }
    }
    return best.range;
  }

  return '1h'; // sensible default
}

// ---------------------------------------------------------------------------
// Chart-intent trigger words
// ---------------------------------------------------------------------------

const CHART_TRIGGER =
  /\b(price|chart|graph|plot|candle|ohlc|volume|high|low|open|close|trend|movement|spike|dip|rally|crash|pump|dump|performance|trading|trade|tick|data|show|display|render|visuali[sz]e)\b/i;

// ---------------------------------------------------------------------------
// IntentService
// ---------------------------------------------------------------------------

@Injectable()
export class IntentService {
  /**
   * Analyse the latest user message.
   * Returns a ChartIntent if the user wants chart/price data, otherwise null.
   */
  detect(userMessage: string): ChartIntent | null {
    // Must mention a recognisable symbol or a chart-related keyword.
    const symbol = detectSymbol(userMessage);
    const hasChartKeyword = CHART_TRIGGER.test(userMessage);

    if (!symbol && !hasChartKeyword) return null;

    // If we have chart keywords but no symbol yet, we still can't fetch.
    if (!symbol) return null;

    const timeRange = detectTimeRange(userMessage);
    return { symbol, timeRange };
  }
}
