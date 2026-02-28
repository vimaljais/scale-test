import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = parseInt(process.env.PORT || process.env.APP_PORT || '8000', 10);
  await app.listen(port);
}
bootstrap();
