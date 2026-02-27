package db

import (
	"context"
	"log"
	"time"

	"scale/internal/config"

	"github.com/jackc/pgx/v5/pgxpool"
)

func NewPool(cfg config.Config) *pgxpool.Pool {
	pcfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("unable to parse pgxpool config: %v", err)
	}

	// Apply sensible limits from env/config to avoid exhausting Postgres connections
	if cfg.PGMaxConns > 0 {
		pcfg.MaxConns = int32(cfg.PGMaxConns)
	}

	// Keep a small minimum and reasonable lifetimes
	pcfg.MinConns = 2
	pcfg.MaxConnLifetime = 30 * time.Minute
	pcfg.HealthCheckPeriod = 1 * time.Minute

	pool, err := pgxpool.NewWithConfig(context.Background(), pcfg)
	if err != nil {
		log.Fatalf("unable to create pgxpool: %v", err)
	}
	return pool
}
