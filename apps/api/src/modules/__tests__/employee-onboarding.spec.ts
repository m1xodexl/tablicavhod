import { describe, expect, it, vi } from 'vitest';
import { createEmployeeSchema, selectEmployeeSchema } from '@processing/shared';
import { EmployeesService, verifyEmployeePassword } from '../employees/employees.module';

describe('Выдача пароля администратором', () => {
  const profile = { displayName: 'Новый сотрудник', role: 'EMPLOYEE' };
  const employeeId = 'c0d45712-0be2-4bc5-8e51-a236496c9739';

  it('требует пароль при создании для всех ролей', () => {
    for (const role of ['EMPLOYEE', 'TEAM_LEAD', 'ADMIN', 'TECH_ADMIN']) {
      for (const password of [undefined, '', '12345', '      ', 'x'.repeat(129)]) {
        expect(createEmployeeSchema.safeParse({ ...profile, role, password }).success).toBe(false);
      }
      expect(createEmployeeSchema.safeParse({ ...profile, role, password: 'a'.repeat(128) }).success).toBe(true);
    }
  });

  it('создаёт профиль с хешем без пароля и хеша в ответе и журнале', async () => {
    const password = 'example-for-unit-test';
    const create = vi.fn().mockResolvedValue({ ...profile, id: employeeId, isActive: true });
    const log = vi.fn();
    const tx = { employee: { create } };
    const service = new EmployeesService({ $transaction: (fn: any) => fn(tx) } as any, { log } as any);
    const result = await service.createEmployee('admin', createEmployeeSchema.parse({ ...profile, password }));
    const { data, select } = create.mock.calls[0]![0];
    expect(verifyEmployeePassword(password, data.passwordHash)).toBe(true);
    expect(data).not.toHaveProperty('password');
    expect(select).not.toHaveProperty('passwordHash');
    expect(result).toEqual({ ...profile, id: employeeId, isActive: true, hasPassword: true });
    expect(log.mock.calls[0]![1]).toEqual({
      employeeId: 'admin', entityId: employeeId, entityType: 'EMPLOYEE',
      action: 'EMPLOYEE_CREATED', newData: profile,
    });
  });

  it('не устанавливает пароль при первом входе в старый профиль', async () => {
    expect(selectEmployeeSchema.safeParse({ employeeId, newPassword: 'new-password' }).success).toBe(false);
    const db = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: employeeId, isActive: true, passwordHash: null }) },
      $transaction: vi.fn(), session: { create: vi.fn() },
    };
    const service = new EmployeesService(db as any, { log: vi.fn() } as any);
    await expect(service.selectEmployee(employeeId, { password: 'test-password' })).rejects.toThrow('администратору');
    await expect(service.changeOwnPassword({ employeeId } as any, 'current', 'test-password')).rejects.toThrow('неверно');
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('при повторной выдаче не заменяет уже установленный пароль', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const log = vi.fn();
    const db = {
      employee: { findUnique: vi.fn().mockResolvedValue({ id: employeeId, passwordHash: null }), updateMany },
      $transaction: (fn: any) => fn(db),
    };
    const service = new EmployeesService(db as any, { log } as any);
    await expect(service.setEmployeePassword('admin', employeeId, 'sample-password', true)).rejects.toThrow('уже изменился');
    expect(updateMany.mock.calls[0]![0].where).toEqual({ id: employeeId, deletedAt: null, passwordHash: null });
    expect(log).not.toHaveBeenCalled();
  });
});
