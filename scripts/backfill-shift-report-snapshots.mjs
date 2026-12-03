import prismaPackage from '@prisma/client';
import shiftsModule from '../apps/api/dist/modules/shifts/shifts.module.js';

const { PrismaClient } = prismaPackage;
const { ShiftsService } = shiftsModule;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const prisma = new PrismaClient();
const shifts = new ShiftsService(prisma, { log: async () => {} });

try {
  const finished = await prisma.shift.findMany({
    where: { status: 'FINISHED', reportSnapshot: { is: null } },
    select: { id: true },
    orderBy: { startedAt: 'asc' },
  });
  let saved = 0;
  for (const { id } of finished) {
    const summary = await shifts.getShiftSummary(id);
    const detail = await shifts.getAdminReportDetail(id);
    await prisma.shiftReportSnapshot.create({ data: { shiftId: id, summary, detail } });
    saved++;
  }
  process.stdout.write(`Saved ${saved} historical shift reports.\n`);
} finally {
  await prisma.$disconnect();
}
