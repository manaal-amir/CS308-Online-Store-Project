//encrypts rows that were saved before encryption was added, safe to run more than once
//run it after the migration: npm run encrypt:existing
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { encrypt, isEncrypted } = require('../src/config/encryption');

const TABLES = {
  user: ['taxId', 'homeAddress'],
  order: ['cardLast4', 'paymentRef', 'deliveryAddress'],
  payment: ['bankRef'],
};

async function encryptExisting(prisma) {
  for (const [model, fields] of Object.entries(TABLES)) {
    const select = Object.fromEntries(['id', ...fields].map((field) => [field, true]));
    const rows = await prisma[model].findMany({ select });
    let changed = 0;

    for (const row of rows) {
      const data = {};
      for (const field of fields) {
        if (row[field] !== null && !isEncrypted(row[field])) data[field] = encrypt(row[field]);
      }
      if (Object.keys(data).length > 0) {
        await prisma[model].update({ where: { id: row.id }, data, select: { id: true } });
        changed += 1;
      }
    }

    console.log(`${model}: encrypted ${changed} of ${rows.length} rows`);
  }
}

if (require.main === module) {
  //a plain client on purpose, it has to see what is really stored
  const prisma = new PrismaClient();
  encryptExisting(prisma)
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

module.exports = { encryptExisting };
