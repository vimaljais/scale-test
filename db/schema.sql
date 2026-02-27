-- schema.sql

CREATE TABLE IF NOT EXISTS trades (
    trade_id UUID PRIMARY KEY,
    bot_id VARCHAR(50) NOT NULL,
    symbol VARCHAR(15) NOT NULL,
    price NUMERIC(15, 4) NOT NULL,
    quantity NUMERIC(15, 4) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Time-series index for ultra-fast dashboard queries
CREATE INDEX IF NOT EXISTS idx_symbol_time ON trades (symbol, timestamp DESC);
