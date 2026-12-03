import { Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      await this.$queryRaw`SELECT 1`;
      this.logger.log('PostgreSQL подключён успешно.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(
        [
          '====================================================================',
          'ОШИБКА ПОДКЛЮЧЕНИЯ К POSTGRESQL',
          `Причина: ${msg}`,
          'Как устранить:',
          '1. Убедитесь, что локальная служба PostgreSQL 17 запущена (порт 5432).',
          '2. Проверьте DATABASE_URL в файле .env (см. .env.example).',
          '3. Выполните миграции и сид: npm run db:migrate && npm run db:seed',
          '====================================================================',
        ].join('\n'),
      );
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
