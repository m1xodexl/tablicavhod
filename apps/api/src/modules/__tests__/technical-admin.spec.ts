import { describe, expect, it } from 'vitest';
import { EmployeeRole } from '@prisma/client';
import { RolesGuard } from '../../common/auth-and-validation';

describe('Технический администратор', () => {
  it('получает доступ к маршрутам администратора, недоступным сотруднику', () => {
    const guard = new RolesGuard({ getAllAndOverride: () => [EmployeeRole.ADMIN] } as any);
    const context = (role: EmployeeRole) => ({ getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => ({ auth: { role } }) }) }) as any;
    expect(guard.canActivate(context(EmployeeRole.TECH_ADMIN))).toBe(true);
    expect(() => guard.canActivate(context(EmployeeRole.EMPLOYEE))).toThrow();
  });
});
