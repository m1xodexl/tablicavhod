const { randomBytes, scryptSync } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

async function main() {
  const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!name || !password?.trim() || password.length < 6 || password.length > 128) {
    throw new Error('Укажите имя администратора и пароль длиной от 6 до 128 символов.');
  }

  const prisma = new PrismaClient();
  try {
    const existing = await prisma.employee.findFirst({
      where: { role: { in: ['ADMIN', 'TECH_ADMIN'] }, isActive: true, deletedAt: null, passwordHash: { not: null } },
      select: { id: true },
    });
    if (existing) throw new Error('Активный администратор уже существует. Создание отменено.');

    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(password, salt, 64).toString('hex');
    await prisma.employee.create({
      data: { displayName: name, role: 'ADMIN', passwordHash: `scrypt$${salt}$${hash}` },
    });
    console.log('Администратор создан. Войдите на сайте под указанным именем.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
