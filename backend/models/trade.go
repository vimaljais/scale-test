package models

import "time"

// TradePayload represents the exact JSON coming from the Trading Bots
type TradePayload struct {
	TradeID   string  `json:"trade_id"`
	BotID     string  `json:"bot_id"`
	Symbol    string  `json:"symbol"`
	Price     float64 `json:"price"`
	Quantity  float64 `json:"quantity"`
	Timestamp int64   `json:"timestamp"` // Unix epoch timestamp
}

// TradeDB represents the structure we will insert into PostgreSQL
type TradeDB struct {
	TradeID   string    `db:"trade_id"`
	BotID     string    `db:"bot_id"`
	Symbol    string    `db:"symbol"`
	Price     float64   `db:"price"`
	Quantity  float64   `db:"quantity"`
	Timestamp time.Time `db:"timestamp"`
}
