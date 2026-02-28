-- schema.sql

-- Enable TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

CREATE TABLE IF NOT EXISTS trades (
    trade_id  UUID        NOT NULL,
    bot_id    TEXT        NOT NULL,
    symbol    TEXT        NOT NULL,
    price     NUMERIC(15, 4) NOT NULL,
    quantity  NUMERIC(15, 4) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Convert to hypertable — partitioned by time automatically.
-- TimescaleDB will skip this if it is already a hypertable.
SELECT create_hypertable('trades', 'timestamp', if_not_exists => TRUE);

-- Drop old single-column unique index / primary key if it exists from a previous schema.
-- TimescaleDB forbids uniqueness on a column that does not include the partition key.
DROP INDEX IF EXISTS trades_trade_id_idx;

-- Composite unique index: trade_id + timestamp.
-- timestamp MUST be included because it is the hypertable partition column.
CREATE UNIQUE INDEX IF NOT EXISTS trades_trade_id_timestamp_idx ON trades (trade_id, timestamp);

-- Composite index TimescaleDB uses for per-symbol time-range scans.
CREATE INDEX IF NOT EXISTS idx_symbol_time ON trades (symbol, timestamp DESC);
