package config

import (
	"fmt"
	"os"
	"strconv"

	"github.com/joho/godotenv"
)

type Config struct {
	Port         string
	DatabaseURL  string
	PGHost       string
	PGPort       string
	PGUser       string
	PGPassword   string
	PGDatabase   string
	PGMaxConns   int
	KafkaBrokers string
	KafkaTopic   string
	BatchSize    int
	FlushMs      int
}

func Load() Config {
	_ = godotenv.Load()

	cfg := Config{
		Port:         getEnv("PORT", "3000"),
		PGHost:       getEnv("POSTGRES_HOST", "localhost"),
		PGPort:       getEnv("POSTGRES_PORT", "5432"),
		PGUser:       getEnv("POSTGRES_USER", "quant"),
		PGPassword:   getEnv("POSTGRES_PASSWORD", "password123"),
		PGDatabase:   getEnv("POSTGRES_DB", "trades"),
		PGMaxConns:   getEnvInt("POSTGRES_MAX_CONNS", 20),
		KafkaBrokers: getEnv("KAFKA_BROKERS", "localhost:19092"),
		KafkaTopic:   getEnv("KAFKA_TOPIC_TRADES", "trades.ingest"),
		BatchSize:    getEnvInt("BULK_BATCH_SIZE", 1000),
		FlushMs:      getEnvInt("BULK_FLUSH_MS", 200),
	}

	cfg.DatabaseURL = getEnv("DATABASE_URL", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", cfg.PGUser, cfg.PGPassword, cfg.PGHost, cfg.PGPort, cfg.PGDatabase))

	return cfg
}

func getEnv(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return def
}

func getEnvInt(key string, def int) int {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if i, err := strconv.Atoi(v); err == nil {
			return i
		}
	}
	return def
}
