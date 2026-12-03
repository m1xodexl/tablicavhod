import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { getAppConfig, loadRootEnv } from './config/env';

async function bootstrap() {
  loadRootEnv();
  const cfg = getAppConfig();
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({
    origin: cfg.frontendUrl,
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Processing Workspace API')
    .setDescription('Internal Financial Accounting Terminal API (IN: USDT/RUB)')
    .setVersion('2.0')
    .addApiKey({ type: 'apiKey', name: 'x-session-token', in: 'header' }, 'session-token')
    .build();
  const doc = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, doc);

  await app.listen(cfg.port, cfg.host);
  logger.log(`API запущен: http://${cfg.host}:${cfg.port}/api/v1`);
  logger.log(`Swagger UI: http://${cfg.host}:${cfg.port}/docs`);
}

bootstrap().catch((err) => {
  console.error('Критическая ошибка запуска API:', err);
  process.exit(1);
});
