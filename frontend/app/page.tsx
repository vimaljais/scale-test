'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Streamdown } from 'streamdown';
import { TradeChart, type OHLCVPoint } from '@/components/TradeChart';

type ChartData = {
  symbol: string;
  timeRange: string;
  data: OHLCVPoint[];
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  chartData?: ChartData;
};

const apiBase =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:8000';

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollAnchorRef = useRef<HTMLDivElement>(null);

  const canSend = useMemo(() => input.trim().length > 0 && !isStreaming, [input, isStreaming]);

  // auto-scroll to bottom whenever messages update while streaming, or when done
  useEffect(() => {
    if (isStreaming || messages.length > 0) {
      scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isStreaming]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;

    const userText = input.trim();
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', content: userText },
      { role: 'assistant', content: '' },
    ];

    setMessages(nextMessages);
    setInput('');
    setIsStreaming(true);

    try {
      const response = await fetch(`${apiBase}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          messages: nextMessages
            .filter((m) => m.content.length > 0)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Request failed: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const eventChunk of events) {
          const lines = eventChunk.split('\n');
          const dataLine = lines.find((line) => line.startsWith('data:'));
          if (!dataLine) continue;

          const data = dataLine.slice(5).trim();
          if (!data || data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data) as {
              type?: string;
              token?: string;
              message?: string;
              symbol?: string;
              timeRange?: string;
              data?: OHLCVPoint[];
            };

            if (parsed.type === 'token' && parsed.token) {
              setMessages((prev) => {
                const copy = [...prev];
                if (copy.length === 0) return copy;
                const lastIndex = copy.length - 1;
                if (copy[lastIndex].role !== 'assistant') return copy;
                copy[lastIndex] = {
                  ...copy[lastIndex],
                  content: copy[lastIndex].content + parsed.token,
                };
                return copy;
              });
            } else if (
              parsed.type === 'chart_data' &&
              parsed.symbol &&
              parsed.data
            ) {
              setMessages((prev) => {
                const copy = [...prev];
                const lastIndex = copy.length - 1;
                if (lastIndex < 0 || copy[lastIndex].role !== 'assistant')
                  return copy;
                copy[lastIndex] = {
                  ...copy[lastIndex],
                  chartData: {
                    symbol: parsed.symbol!,
                    timeRange: parsed.timeRange ?? '1h',
                    data: parsed.data!,
                  },
                };
                return copy;
              });
            }

            if (parsed.message) {
              throw new Error(parsed.message);
            }
          } catch {
            continue;
          }
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setMessages((prev) => {
        const copy = [...prev];
        if (copy.length > 0 && copy[copy.length - 1].role === 'assistant') {
          copy[copy.length - 1] = {
            role: 'assistant',
            content: `Error: ${message}`,
          };
        }
        return copy;
      });
    } finally {
      setIsStreaming(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <main className="mx-auto flex h-screen max-w-4xl flex-col p-4">
        <section className="flex-1 space-y-3 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          {messages.length === 0 ? (
            <div className="text-sm text-zinc-500">Ask a question about your market data to start.</div>
          ) : (
            messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-6 ${
                  message.role === 'user'
                    ? 'ml-auto bg-blue-600 text-white'
                    : 'bg-zinc-800 text-zinc-100'
                }`}
              >
                {message.role === 'user' ? (
                  message.content
                ) : message.content === '' && !message.chartData && isStreaming ? (
                  /* waiting for first token — pulsing dots */
                  <span className="flex items-center gap-1 py-0.5">
                    <span className="size-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.3s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.15s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-zinc-400" />
                  </span>
                ) : (
                  <>
                    {message.chartData && (
                      <TradeChart
                        symbol={message.chartData.symbol}
                        timeRange={message.chartData.timeRange}
                        data={message.chartData.data}
                      />
                    )}
                    {(message.content || (!message.chartData && isStreaming)) && (
                      <Streamdown animated isAnimating={isStreaming && index === messages.length - 1}>
                        {message.content}
                      </Streamdown>
                    )}
                  </>
                )}
              </div>
            ))
          )}
          {/* scroll anchor */}
          <div ref={scrollAnchorRef} />
        </section>

        <form onSubmit={onSubmit} className="mt-4 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about BTC volume, trend, anomalies..."
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm outline-none ring-blue-500 focus:ring"
          />
          <button
            type="submit"
            disabled={!canSend}
            className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStreaming ? 'Streaming…' : 'Send'}
          </button>
        </form>
      </main>
    </div>
  );
}
