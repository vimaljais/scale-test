import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { TradeDataService, OHLCVPoint, TimeRange } from './trade-data.service';
import { IntentService } from './intent.service';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type StreamEvent =
  | { type: 'token'; token: string }
  | {
      type: 'chart_data';
      symbol: string;
      timeRange: TimeRange;
      data: OHLCVPoint[];
    };

// ---------------------------------------------------------------------------
// System prompt — kept minimal so small local models actually follow it
// ---------------------------------------------------------------------------

const BASE_SYSTEM_PROMPT = `You are a quant trading assistant. When market data is provided in the user message, you MUST base your entire answer on that data only. Never use your training data for prices. Reference the exact numbers given.`;

function buildSystemPrompt(): string {
  return BASE_SYSTEM_PROMPT;
}

// ---------------------------------------------------------------------------
// Data summariser — compact, structured block the LLM must cite
// ---------------------------------------------------------------------------

function summariseChartData(
  symbol: string,
  timeRange: TimeRange,
  data: OHLCVPoint[],
): string {
  if (!data.length)
    return `No trade data found for ${symbol} in the last ${timeRange}.`;

  const $ = (n: number) =>
    '$' +
    n.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });

  const first = data[0];
  const last = data[data.length - 1];

  const periodHigh = Math.max(...data.map((d) => d.high));
  const periodLow = Math.min(...data.map((d) => d.low));
  const totalVolume = data.reduce((s, d) => s + d.volume, 0);
  const avgVolume = totalVolume / data.length;

  const pctChange =
    first.open > 0
      ? (((last.close - first.open) / first.open) * 100).toFixed(2)
      : '0.00';
  const direction =
    last.close > first.open
      ? 'UP ▲'
      : last.close < first.open
        ? 'DOWN ▼'
        : 'FLAT';

  const maxVolCandle = data.reduce(
    (b, d) => (d.volume > b.volume ? d : b),
    data[0],
  );
  const maxVolTime =
    new Date(maxVolCandle.time).toISOString().slice(11, 19) + ' UTC';

  const recentCloses = data
    .slice(-5)
    .map(
      (d) =>
        `${$(d.close)} at ${new Date(d.time).toISOString().slice(11, 19)} UTC`,
    )
    .join('\n    ');

  return `[LIVE DATA — ${symbol} — last ${timeRange} — ${data.length} candles]
Open  : ${$(first.open)}
Close : ${$(last.close)}
High  : ${$(periodHigh)}
Low   : ${$(periodLow)}
Change: ${pctChange}% ${direction}
Total volume : ${totalVolume.toFixed(4)} units
Avg volume   : ${avgVolume.toFixed(4)} units/candle
Peak volume  : ${maxVolCandle.volume.toFixed(4)} units at ${maxVolTime} (close ${$(maxVolCandle.close)})
Last 5 closes:
    ${recentCloses}
[END LIVE DATA]`;
}

// ---------------------------------------------------------------------------
// Augment the last user message so the model sees data as part of the question
// ---------------------------------------------------------------------------

function buildMessages(
  userMessages: ChatMessage[],
  dataContext: string | null,
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const system: OpenAI.Chat.ChatCompletionMessageParam = {
    role: 'system',
    content: buildSystemPrompt(),
  };

  if (!dataContext) {
    return [system, ...userMessages];
  }

  // Inject the live data block directly into the last user message so even
  // small local models see it as part of the question they must answer.
  const history = userMessages.slice(0, -1);
  const lastUser = userMessages[userMessages.length - 1];

  const augmentedLastUser: OpenAI.Chat.ChatCompletionMessageParam = {
    role: 'user',
    content: `${dataContext}\n\nUsing ONLY the live data above, answer this question:\n${lastUser.content}`,
  };

  return [system, ...history, augmentedLastUser];
}

// ---------------------------------------------------------------------------
// ChatService
// ---------------------------------------------------------------------------

@Injectable()
export class ChatService {
  private readonly openai: OpenAI;
  private readonly model: string;
  private readonly temperature: number;
  private readonly maxTokens: number;

  constructor(
    private readonly config: ConfigService,
    private readonly tradeDataService: TradeDataService,
    private readonly intentService: IntentService,
  ) {
    const baseUrl = (
      this.config.get<string>('LMSTUDIO_BASE_URL') ||
      'http://172.20.16.1:1234/v1'
    ).replace(/\/$/, '');

    this.openai = new OpenAI({
      baseURL: baseUrl,
      apiKey: this.config.get<string>('OPENAI_API_KEY') || 'lm-studio',
    });

    this.model =
      this.config.get<string>('LMSTUDIO_MODEL') || 'google/gemma-3-4b';
    this.temperature = Number(
      this.config.get<string>('LMSTUDIO_TEMPERATURE') || '0.7',
    );
    this.maxTokens = Number(
      this.config.get<string>('LMSTUDIO_MAX_TOKENS') || '512',
    );
  }

  async *streamChat(userMessages: ChatMessage[]): AsyncGenerator<StreamEvent> {
    // Detect intent from the most recent user message
    const lastUserMsg = [...userMessages]
      .reverse()
      .find((m) => m.role === 'user');
    const intent = lastUserMsg
      ? this.intentService.detect(lastUserMsg.content)
      : null;

    console.log('Detected intent:', intent);

    // Fetch chart data if intent matched
    let chartData: OHLCVPoint[] = [];
    let dataContext: string | null = null;

    if (intent) {
      try {
        chartData = await this.tradeDataService.fetchOHLCV(
          intent.symbol,
          intent.timeRange,
        );
        dataContext = summariseChartData(
          intent.symbol,
          intent.timeRange,
          chartData,
        );

        // Emit chart payload — frontend renders immediately
        yield {
          type: 'chart_data',
          symbol: intent.symbol,
          timeRange: intent.timeRange,
          data: chartData,
        };
      } catch (err) {
        console.error('DB fetch failed:', err);
        yield {
          type: 'token',
          token: `_Failed to fetch data for **${intent.symbol}** (${intent.timeRange}): ${err instanceof Error ? err.message : 'DB error'}_`,
        };
        return;
      }
    }

    // Build messages — data is embedded directly in the last user message
    const messages = buildMessages(userMessages, dataContext);

    // Low temperature: model must report facts, not hallucinate
    const stream = await this.openai.chat.completions.create({
      model: this.model,
      messages,
      temperature: 0.1,
      max_tokens: this.maxTokens,
      stream: true,
    });

    for await (const chunk of stream) {
      const token = chunk.choices[0]?.delta?.content;
      if (token) yield { type: 'token', token };
    }
  }
}
