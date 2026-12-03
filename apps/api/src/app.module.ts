import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuditModule } from './modules/audit/audit.module';
import { DictionariesModule } from './modules/dictionaries/dictionaries.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { HealthModule } from './modules/health/health.module';
import { PreferencesModule } from './modules/preferences/preferences.module';
import { SheetOrdersModule } from './modules/sheet-orders/sheet-orders.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { PrismaModule } from './prisma/prisma.service';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    HealthModule,
    EmployeesModule,
    ShiftsModule,
    DictionariesModule,
    SheetOrdersModule,
    AnalyticsModule,
    PreferencesModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
