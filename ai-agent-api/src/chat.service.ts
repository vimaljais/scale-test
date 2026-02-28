import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

@Injectable()
export class ChatService {
  constructor(private readonly config: ConfigService) {}

  async *streamFromLMStudio(messages: ChatMessage[]): AsyncGenerator<string> {
    const baseUrlRaw =
      this.config.get<string>('LMSTUDIO_BASE_URL') ||
      'http://172.20.16.1:1234/v1';
    const baseUrl = baseUrlRaw.replace(/\/$/, '');
    const model = this.config.get<string>('LMSTUDIO_MODEL') || 'gemini-4b';
    const temperature = Number(
      this.config.get<string>('LMSTUDIO_TEMPERATURE') || '0.7',
    );
    const maxTokens = Number(
      this.config.get<string>('LMSTUDIO_MAX_TOKENS') || '256',
    );

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true,
        }),
      });
    } catch (err) {
      console.error('LM Studio fetch failed:', err);
      throw err;
    }

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => '');
      console.error('LM Studio error body:', text);
      throw new Error(`LM Studio error (${response.status}): ${text}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) {
          continue;
        }

        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') {
          continue;
        }

        try {
          const json = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };

          const token = json.choices?.[0]?.delta?.content;
          if (token) {
            yield token;
          }
        } catch {
          continue;
        }
      }
    }
  }
}
