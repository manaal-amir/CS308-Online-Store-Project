const { PrismaClient } = require('@prisma/client');
const { fieldEncryption } = require('./fieldEncryption');

//always use this client, a plain PrismaClient would save and return the sensitive fields unencrypted
const prisma = new PrismaClient().$extends(fieldEncryption);
module.exports = prisma;
