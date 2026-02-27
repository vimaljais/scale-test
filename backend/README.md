```markdown
# 🚀 High-Throughput Trade Execution Logger

A highly scalable, distributed event-ingestion pipeline designed to process **1 Million Requests Per Second (RPS)**. 

This system mimics the architecture used by High-Frequency Trading (HFT) and Quant funds to ingest, queue, and persist millions of algorithmic trade executions without dropping data or overwhelming the database.

## 🏗 Architecture (The "Shock Absorber" Pattern)

To prevent the PostgreSQL database from crashing under massive write loads, this system implements an asynchronous event-driven architecture using **CQRS** principles.

1. **Ingestion API (Go / Fiber):** Receives massive JSON payloads from trading bots and pushes them to Redpanda in ~1 millisecond.
2. **Message Broker (Redpanda / Kafka):** Acts as the high-throughput shock absorber, holding millions of events in memory/disk.
3. **Batch Worker (Go):** Asynchronously consumes messages from the queue and executes **Bulk Inserts** into PostgreSQL.
4. **Client API (NestJS):** Handles business logic, auth, and queries the database to serve real-time dashboard data to a Next.js frontend.

```text
[ Trading Bots ] ===(350k+ RPS)==> [ Go HTTP Ingestion API ] 
                                          | (Push)
                                 [ REDPANDA QUEUE ]
                                          | (Pull & Batch)
                                 [ Go Batch Worker ]
                                          | (Bulk Insert)
                                   [ PostgreSQL ]
```

## 💻 Tech Stack
* **Language:** Golang (Ingestion & Workers), Node.js/TypeScript (Web API)
* **Frameworks:** Go Fiber, NestJS
* **Message Queue:** Redpanda (C++ Kafka Alternative)
* **Database:** PostgreSQL
* **Benchmarking:** Bombardier

## 🚀 Quick Start

### 1. Start the Infrastructure
Ensure Docker is running, then spin up Redpanda, the Redpanda UI, and PostgreSQL:
```bash
docker-compose up -d
```
* **Redpanda Console:** `http://localhost:8080`
* **Postgres:** `localhost:5432`

### 2. Run the Go Ingestion Server
```bash
go run main.go
```
*The Go server uses `Prefork` to span across all available CPU cores automatically.*

### 3. Load Testing (Unlocking Go's Speed)
Standard Node.js testing tools (like `autocannon`) are single-threaded and bottleneck around 30k-40k RPS. To test the true throughput of this Go API, use the compiled, multi-threaded tool `bombardier`.

Install Bombardier:
```bash
go install github.com/codesenberg/bombardier@latest
```

Blast the API with simulated Trade JSONs:
```bash
~/go/bin/bombardier -c 125 -d 10s -m POST -H "Content-Type: application/json" -b '{"trade_id":"uuid-1234","bot_id":"bot_99","symbol":"AAPL","price":150.25,"quantity":10,"timestamp":1700000000}' http://127.0.0.1:3000/trade
```

## 📊 Benchmark Results (Local Machine)
Tested on WSL2 (Windows Subsystem for Linux):
* **Throughput:** ~355,791 Requests / Second
* **Average Latency:** ~349 Microseconds (0.3ms)
* **CPU Utilization:** Across all available cores via `Prefork`.

*Note: To achieve 1,000,000 RPS in a production environment, this exact Go binary can be horizontally scaled across 3-4 nodes behind an Nginx/HAProxy load balancer.*
```