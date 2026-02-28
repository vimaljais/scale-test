import { Inject, Injectable, Logger } from '@nestjs/common';
import { Pool } from 'pg';

export type OHLCVPoint = {
  time: number; // epoch ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type TimeRange = '10m' | '1h' | '4h' | '1d' | '7d';

/**
 * bucketInterval — passed to TimescaleDB time_bucket() as the bucket width.
 * timeInterval   — the lookback window for the WHERE clause.
 *
 * Both are valid PostgreSQL interval literals.
 */
const TIME_RANGE_CONFIG: Record<
  TimeRange,
  { timeInterval: string; bucketInterval: string }
> = {
  '10m': { timeInterval: '10 minutes', bucketInterval: '10 seconds' },
  '1h': { timeInterval: '1 hour', bucketInterval: '1 minute' },
  '4h': { timeInterval: '4 hours', bucketInterval: '5 minutes' },
  '1d': { timeInterval: '1 day', bucketInterval: '15 minutes' },
  '7d': { timeInterval: '7 days', bucketInterval: '1 hour' },
};

type OHLCVRow = {
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
};

@Injectable()
export class TradeDataService {
  private readonly logger = new Logger(TradeDataService.name);

  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  async fetchOHLCV(
    symbol: string,
    timeRange: TimeRange,
  ): Promise<OHLCVPoint[]> {
    const cfg = TIME_RANGE_CONFIG[timeRange] ?? TIME_RANGE_CONFIG['1h'];

    /**
     * Uses TimescaleDB:
     *   time_bucket($1, timestamp) — buckets rows into fixed-size intervals.
     *   first(price, timestamp)    — price of the FIRST tick in each bucket (OPEN).
     *   last(price, timestamp)     — price of the LAST  tick in each bucket (CLOSE).
     *
     * $1 = bucket width interval  e.g. '1 minute'
     * $2 = symbol                 e.g. 'BTC'
     * $3 = lookback interval      e.g. '1 hour'
     */
    const query = `
      SELECT
        EXTRACT(EPOCH FROM time_bucket($1::interval, timestamp)) * 1000 AS time,
        first(price, timestamp)  AS open,
        MAX(price)               AS high,
        MIN(price)               AS low,
        last(price, timestamp)   AS close,
        SUM(quantity)            AS volume
      FROM trades
      WHERE
        UPPER(symbol)  LIKE UPPER($2) || '%'
        AND timestamp >= NOW() - $3::interval
      GROUP BY time_bucket($1::interval, timestamp)
      ORDER BY 1 ASC
    `;

    const { rows } = await this.pool.query<OHLCVRow>(query, [
      cfg.bucketInterval,
      symbol,
      cfg.timeInterval,
    ]);

    this.logger.log(
      `OHLCV ${symbol} (${timeRange}): ${rows.length} buckets — ` +
        `bucket=${cfg.bucketInterval}, lookback=${cfg.timeInterval}`,
    );

    return rows.map((r) => ({
      time: Number(r.time),
      open: parseFloat(r.open),
      high: parseFloat(r.high),
      low: parseFloat(r.low),
      close: parseFloat(r.close),
      volume: parseFloat(r.volume),
    }));
  }

  /** Distinct symbols present in the trades table. */
  async getAvailableSymbols(): Promise<string[]> {
    const { rows } = await this.pool.query<{ symbol: string }>(
      `SELECT DISTINCT symbol FROM trades ORDER BY symbol`,
    );
    return rows.map((r) => r.symbol);
  }
}
