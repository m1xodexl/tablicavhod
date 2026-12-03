import { describe, expect, it, vi } from 'vitest';
import { EmployeesService } from '../employees/employees.module';

function setup(activeShift: unknown = null) {
  const tx = {
    employee: { findFirst: vi.fn().mockResolvedValue({ displayName: 'Сотрудник', role: 'EMPLOYEE', isActive: true }), update: vi.fn() },
    shift: { findFirst: vi.fn().mockResolvedValue(activeShift) },
    session: { findMany: vi.fn().mockResolvedValue([{ id: 'session-1' }]), updateMany: vi.fn() },
  };
  const audit = { log: vi.fn() };
  const prisma = { $transaction: vi.fn((fn) => fn(tx)) };
  return { tx, audit, service: new EmployeesService(prisma as any, audit as any) };
}

describe('Архивация сотрудника', () => {
  it('сохраняет историю, отключает учётную запись и отзывает сессии', async () => {
    const { tx, audit, service } = setup();
    const events: string[] = [];
    service.revokedSessions$.subscribe((id) => events.push(id));
    await expect(service.archiveEmployee('admin', 'employee')).resolves.toEqual({ archived: true });
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }) }));
    expect(tx.session.updateMany).toHaveBeenCalledOnce();
    expect(audit.log).toHaveBeenCalledOnce();
    expect(events).toEqual(['session-1']);
  });

  it('не позволяет удалить себя или сотрудника с активной сменой', async () => {
    const { tx, service } = setup({ id: 'shift' });
    await expect(service.archiveEmployee('admin', 'admin')).rejects.toThrow('собственную');
    await expect(service.archiveEmployee('admin', 'employee')).rejects.toThrow('активную смену');
    expect(tx.employee.update).not.toHaveBeenCalled();
  });
});
