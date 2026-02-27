package routes

import (
	"scale/internal/handlers"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/segmentio/kafka-go"
)

func Setup(app *fiber.App, pool *pgxpool.Pool, writer *kafka.Writer, topic string) {
	app.Get("/ping", handlers.Ping())
	app.Post("/echo", handlers.Echo())
	app.Post("/trade", handlers.Trade(pool))
	app.Post("/trade/async", handlers.TradeAsync(writer, topic))
}
