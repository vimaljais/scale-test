import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { TradeDataService } from './trade-data.service';
import { IntentService } from './intent.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [AppController, ChatController],
  providers: [
    AppService,
    {
      provide: 'PG_POOL',
      useFactory: (config: ConfigService) =>
        new Pool({
          connectionString: config.get<string>(
            'DATABASE_URL',
            'postgres://quant:password123@localhost:5432/trades',
          ),
        }),
      inject: [ConfigService],
    },
    TradeDataService,
    IntentService,
    ChatService,
  ],
})
export class AppModule {}
