package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"scale/internal/config"
	"scale/internal/db"
	"scale/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/segmentio/kafka-go"
)

func main() {
	cfg := config.Load()

	pool := db.NewPool(cfg)
	defer pool.Close()

	batchSize := cfg.BatchSize
	if batchSize <= 0 {
		batchSize = 5000
	}

	flushEvery := time.Duration(cfg.FlushMs) * time.Millisecond
	if flushEvery <= 0 {
		flushEvery = 500 * time.Millisecond
	}

	// Optimized Kafka reader config for high throughput
	reader := kafka.NewReader(kafka.ReaderConfig{
		Brokers:        parseBrokers(cfg.KafkaBrokers),
		Topic:          cfg.KafkaTopic,
		GroupID:        "trade-bulk-writer",
		MinBytes:       10e3, // 10KB minimum
		MaxBytes:       10e6, // 10MB maximum
		MaxWait:        100 * time.Millisecond,
		CommitInterval: time.Second,
		StartOffset:    kafka.LastOffset,
	})
	defer func() {
		if err := reader.Close(); err != nil {
			log.Printf("error closing kafka reader: %v", err)
		}
	}()

	log.Printf("bulk worker started topic=%s brokers=%s batch_size=%d flush_ms=%d", cfg.KafkaTopic, cfg.KafkaBrokers, batchSize, cfg.FlushMs)

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	ctx := context.Background()
	batch := make([]models.TradePayload, 0, batchSize)
	lastFlush := time.Now()
	totalProcessed := int64(0)
	var lastMsg *kafka.Message

	for {
		select {
		case <-sigCh:
			if len(batch) > 0 {
				if err := flushBatch(ctx, pool, batch); err != nil {
					log.Printf("final flush error: %v", err)
				} else {
					totalProcessed += int64(len(batch))
					if lastMsg != nil {
						_ = reader.CommitMessages(ctx, *lastMsg)
					}
				}
			}
			log.Printf("bulk worker shutting down, total processed=%d", totalProcessed)
			return
		default:
			// Check if we should flush due to timeout (even with partial batch)
			if len(batch) > 0 && time.Since(lastFlush) >= flushEvery {
				if err := flushBatch(ctx, pool, batch); err != nil {
					log.Printf("flush error: %v", err)
				} else {
					totalProcessed += int64(len(batch))
					if lastMsg != nil {
						if err := reader.CommitMessages(ctx, *lastMsg); err != nil {
							log.Printf("commit error: %v", err)
						}
					}
				}
				batch = batch[:0]
				lastFlush = time.Now()
			}

			// Batch read with short timeout to allow frequent checks
			readCtx, cancel := context.WithTimeout(ctx, 50*time.Millisecond)
			msg, err := reader.FetchMessage(readCtx)
			cancel()

			if err != nil {
				// No message available, loop will check timeout on next iteration
				continue
			}

			var tp models.TradePayload
			if err := json.Unmarshal(msg.Value, &tp); err != nil {
				log.Printf("skip invalid message offset=%d error=%v", msg.Offset, err)
				_ = reader.CommitMessages(ctx, msg) // still commit to avoid reprocessing bad messages
				continue
			}

			batch = append(batch, tp)
			lastMsg = &msg

			// Flush if batch is full
			if len(batch) >= batchSize {
				if err := flushBatch(ctx, pool, batch); err != nil {
					log.Printf("flush error: %v", err)
				} else {
					// Only commit after successful DB write
					if err := reader.CommitMessages(ctx, msg); err != nil {
						log.Printf("commit error: %v", err)
					}
					totalProcessed += int64(len(batch))
				}
				batch = batch[:0]
				lastFlush = time.Now()
			}
		}
	}
}

func flushBatch(ctx context.Context, pool *pgxpool.Pool, batch []models.TradePayload) error {
	start := time.Now()

	insertCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	// Use a transaction so SET LOCAL applies and the setting is scoped to this batch
	tx, err := pool.Begin(insertCtx)
	if err != nil {
		return err
	}
	// Ensure rollback on error
	defer func() {
		_ = tx.Rollback(context.Background())
	}()

	// Disable synchronous commit for this transaction for much faster writes
	// Trade-off: small risk of data loss on crash for recent writes
	if _, err := tx.Exec(insertCtx, "SET LOCAL synchronous_commit = OFF"); err != nil {
		return err
	}

	// Prepare batch insert with ON CONFLICT to handle duplicate trade_ids (idempotent inserts)
	batchInsert := &pgx.Batch{}
	for _, tp := range batch {
		timestamp := tp.Timestamp
		if timestamp <= 0 {
			timestamp = time.Now().Unix()
		}
		batchInsert.Queue(
			`INSERT INTO trades (trade_id, bot_id, symbol, price, quantity, timestamp) 
			 VALUES ($1, $2, $3, $4, $5, $6) 
			 ON CONFLICT (trade_id, timestamp) DO NOTHING`,
			tp.TradeID,
			tp.BotID,
			tp.Symbol,
			tp.Price,
			tp.Quantity,
			time.Unix(timestamp, 0),
		)
	}

	// Execute batch
	results := tx.SendBatch(insertCtx, batchInsert)
	var inserted int64
	for i := 0; i < len(batch); i++ {
		ct, err := results.Exec()
		if err != nil {
			results.Close()
			return err
		}
		inserted += ct.RowsAffected()
	}
	if err := results.Close(); err != nil {
		return err
	}

	if err := tx.Commit(insertCtx); err != nil {
		return err
	}

	duration := time.Since(start)
	throughput := float64(inserted) / duration.Seconds()
	skipped := int64(len(batch)) - inserted
	if skipped > 0 {
		log.Printf("bulk inserted rows=%d skipped=%d (duplicates) duration=%v throughput=%.0f/s", inserted, skipped, duration.Round(time.Millisecond), throughput)
	} else {
		log.Printf("bulk inserted rows=%d duration=%v throughput=%.0f/s", inserted, duration.Round(time.Millisecond), throughput)
	}
	return nil
}

func parseBrokers(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return []string{"localhost:19092"}
	}
	return out
}
