import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ChatService, ChatMessage } from './chat.service';

type ChatRequestBody = {
  messages?: ChatMessage[];
};

@Controller()
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('chat')
  @HttpCode(200)
  async chat(@Body() body: ChatRequestBody, @Res() res: Response) {
    console.log('Received chat request with messages:', body.messages);
    const messages = Array.isArray(body?.messages) ? body.messages : [];

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    try {
      for await (const token of this.chatService.streamFromLMStudio(messages)) {
        res.write(`data: ${JSON.stringify({ type: 'token', token })}\n\n`);
      }

      res.write('event: done\n');
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.write(`event: error\n`);
      res.write(`data: ${JSON.stringify({ message })}\n\n`);
      res.end();
    }
  }
}
