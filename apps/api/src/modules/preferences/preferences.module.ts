import { Body, Controller, ForbiddenException, Get, Injectable, Module, Patch, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, Prisma } from '@prisma/client';
import {
  AuthenticatedContext,
  CurrentEmployee,
  Roles,
  RolesGuard,
  SessionGuard,
} from '../../common/auth-and-validation';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(employeeId: string) {
    let pref = await this.prisma.userPreference.findUnique({ where: { employeeId } });
    if (!pref) {
      pref = await this.prisma.userPreference.create({ data: { employeeId } });
    }
    return pref;
  }

  async update(
    employeeId: string,
    patch: {
      theme?: string;
      timezone?: string;
      tablePreferences?: Record<string, unknown>;
      layoutPreferences?: Record<string, unknown>;
    },
  ) {
    const existing = await this.get(employeeId);
    return this.prisma.userPreference.update({
      where: { employeeId },
      data: {
        theme: patch.theme ?? existing.theme,
        timezone: patch.timezone ?? existing.timezone,
        tablePreferences: (patch.tablePreferences ?? existing.tablePreferences) as Prisma.InputJsonValue,
        layoutPreferences: (patch.layoutPreferences ?? existing.layoutPreferences) as Prisma.InputJsonValue,
      },
    });
  }

  async getSystemSettings() {
    let sys = await this.prisma.systemSettings.findFirst();
    if (!sys) {
      sys = await this.prisma.systemSettings.create({ data: {} });
    }
    return {
      ...sys,
      defaultBuyRate: sys.defaultBuyRate.toString(),
      defaultSellRate: sys.defaultSellRate.toString(),
    };
  }

  async updateSystemSettings(
    auth: AuthenticatedContext,
    patch: {
      timezone?: string;
      rubPrecision?: number;
      usdtPrecision?: number;
      ratePrecision?: number;
      defaultBuyRate?: string;
      defaultSellRate?: string;
      teamLeadCanEditRates?: boolean;
    },
  ) {
    const sys = await this.prisma.systemSettings.findFirst() ?? (await this.prisma.systemSettings.create({ data: {} }));
    if (auth.role === EmployeeRole.TEAM_LEAD && !sys.teamLeadCanEditRates) {
      throw new ForbiddenException('Изменение финансовых параметров тимлидом отключено администратором');
    }
    const data: any = {};
    if (patch.defaultBuyRate !== undefined) data.defaultBuyRate = patch.defaultBuyRate;
    if (patch.defaultSellRate !== undefined) data.defaultSellRate = patch.defaultSellRate;
    if (auth.role === EmployeeRole.ADMIN || auth.role === EmployeeRole.TECH_ADMIN) {
      if (patch.timezone !== undefined) data.timezone = patch.timezone;
      if (patch.rubPrecision !== undefined) data.rubPrecision = patch.rubPrecision;
      if (patch.usdtPrecision !== undefined) data.usdtPrecision = patch.usdtPrecision;
      if (patch.ratePrecision !== undefined) data.ratePrecision = patch.ratePrecision;
      if (patch.teamLeadCanEditRates !== undefined) data.teamLeadCanEditRates = patch.teamLeadCanEditRates;
    }
    const updated = await this.prisma.systemSettings.update({
      where: { id: sys.id },
      data,
    });
    return {
      ...updated,
      defaultBuyRate: updated.defaultBuyRate.toString(),
      defaultSellRate: updated.defaultSellRate.toString(),
    };
  }
}

@ApiTags('preferences')
@UseGuards(SessionGuard, RolesGuard)
@Controller('preferences')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get()
  get(@CurrentEmployee() auth: AuthenticatedContext) {
    return this.preferences.get(auth.employeeId);
  }

  @Patch()
  update(@CurrentEmployee() auth: AuthenticatedContext, @Body() body: Record<string, unknown>) {
    return this.preferences.update(auth.employeeId, body);
  }

  @Get('system')
  getSystem() {
    return this.preferences.getSystemSettings();
  }

  @Roles(EmployeeRole.TEAM_LEAD, EmployeeRole.ADMIN)
  @Patch('system')
  updateSystem(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Body() body: Record<string, unknown>,
  ) {
    return this.preferences.updateSystemSettings(auth, body as any);
  }
}

@Module({
  controllers: [PreferencesController],
  providers: [PreferencesService],
  exports: [PreferencesService],
})
export class PreferencesModule {}
