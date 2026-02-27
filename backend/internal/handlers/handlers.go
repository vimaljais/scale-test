package handlers

import (
	"context"
	"encoding/json"
	"log"
	"time"

	"scale/models"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/segmentio/kafka-go"
)

func Ping() fiber.Handler {
	return func(c *fiber.Ctx) error {
		return c.SendString("pong")
	}
}

func Echo() fiber.Handler {
	return func(c *fiber.Ctx) error {
		var body map[string]interface{}
		if err := c.BodyParser(&body); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid body"})
		}
		return c.JSON(fiber.Map{"you_sent": body})
	}
}

func Trade(pool *pgxpool.Pool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		var tp models.TradePayload
		if err := c.BodyParser(&tp); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid body"})
		}

		if tp.TradeID == "" {
			tp.TradeID = uuid.NewString()
		}

		ts := time.Unix(tp.Timestamp, 0)

		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()

		_, err := pool.Exec(ctx, `INSERT INTO trades (trade_id, bot_id, symbol, price, quantity, timestamp) VALUES ($1,$2,$3,$4,$5,$6)`,
			tp.TradeID, tp.BotID, tp.Symbol, tp.Price, tp.Quantity, ts)
		if err != nil {
			log.Printf("db insert error: %v", err)
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "db error"})
		}

		return c.Status(fiber.StatusAccepted).JSON(fiber.Map{"status": "accepted"})
	}
}

func TradeAsync(writer *kafka.Writer, topic string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		var tp models.TradePayload
		if err := c.BodyParser(&tp); err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid body"})
		}

		if tp.TradeID == "" {
			tp.TradeID = uuid.NewString()
		}

		if tp.Timestamp <= 0 {
			tp.Timestamp = time.Now().Unix()
		}

		payload, err := json.Marshal(tp)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "encode error"})
		}

		msg := kafka.Message{
			Key:   []byte(tp.TradeID),
			Value: payload,
		}

		if err := writer.WriteMessages(c.Context(), msg); err != nil {
			log.Printf("queue publish error: %v", err)
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "queue error"})
		}

		return c.Status(fiber.StatusAccepted).JSON(fiber.Map{
			"status":   "queued",
			"topic":    topic,
			"trade_id": tp.TradeID,
		})
	}
}
