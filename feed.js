#!/usr/bin/env node
// Usage: RPS=100 BOTS=10 SYMBOLS=BTCUSD,ETHUSD URL=http://localhost:3000/trade/async node feed.js

const RPS = parseInt(process.env.RPS || '1000', 10);
const BOTS = parseInt(process.env.BOTS || '5', 10);
const SYMBOLS = (process.env.SYMBOLS || 'BTCUSD,ETHUSD,ALTUSD').split(',');
const URL = process.env.URL || 'http://localhost:3000/trade/async';

const startPrices = {};
for (const s of SYMBOLS) startPrices[s] = (Math.random() * 10000) + (s.includes('BTC') ? 20000 : 100);

function randQuantity() {
  return +(Math.random() * 5).toFixed(4);
}

function nextPrice(symbol) {
  // simple random-walk
  const p = startPrices[symbol];
  const changePct = (Math.random() - 0.5) * 0.002; // +/-0.1%
  const next = Math.max(0.0001, p * (1 + changePct));
  startPrices[symbol] = next;
  return +next.toFixed(4);
}

async function sendTrade(botId, symbol) {
  const payload = {
    trade_id: "",
    bot_id: botId,
    symbol,
    price: nextPrice(symbol),
    quantity: randQuantity(),
    timestamp: Math.floor(Date.now() / 1000)
  };

  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.status;
  } catch (err) {
    return { err: err.message };
  }
}

async function tick() {
  const promises = [];
  for (let i = 0; i < RPS; i++) {
    const botId = `bot-${i % BOTS}`;
    const symbol = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
    promises.push(sendTrade(botId, symbol));
  }
  const results = await Promise.allSettled(promises);
  let ok = 0, err = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') {
      const v = r.value;
      if (typeof v === 'number' && v >= 200 && v < 300) ok++; else err++;
    } else {
      err++;
    }
  }
  console.log(new Date().toISOString(), `sent=${results.length} ok=${ok} err=${err}`);
}

(async function main() {
  console.log('Starting feeder', { RPS, BOTS, SYMBOLS, URL });
  // run once per second, sending RPS requests concurrently
  setInterval(() => { tick().catch(e => console.error('tick error', e)); }, 1000);
  // run first immediately
  await tick();
})();