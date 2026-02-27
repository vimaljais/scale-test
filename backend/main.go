package main

import (
	"log"

	"scale/internal/config"
	"scale/internal/db"
	"scale/internal/queue"
	"scale/internal/routes"

	"github.com/gofiber/fiber/v2"
)

func main() {
	cfg := config.Load()

	pool := db.NewPool(cfg)
	defer pool.Close()

	writer := queue.NewWriter(cfg.KafkaBrokers, cfg.KafkaTopic)
	defer func() {
		if err := writer.Close(); err != nil {
			log.Printf("error closing kafka writer: %v", err)
		}
	}()

	app := fiber.New(fiber.Config{Prefork: true})

	routes.Setup(app, pool, writer, cfg.KafkaTopic)

	log.Printf("Starting Fiber ingestion server on :%s", cfg.Port)
	log.Fatal(app.Listen(":" + cfg.Port))
}
