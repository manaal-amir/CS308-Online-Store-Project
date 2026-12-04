const { createHash } = require('node:crypto');
const prisma = require('../../config/prisma');

function digestToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function isTokenRevoked(token) {
  const revoked = await prisma.revokedToken.findUnique({
    where: { digest: digestToken(token) },
    select: { digest: true },
  });
  return Boolean(revoked);
}

async function revokeToken(token, expiration) {
  const digest = digestToken(token);
  const expiresAt = new Date(expiration * 1000);
  await prisma.$transaction([
    prisma.revokedToken.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
    prisma.revokedToken.upsert({
      where: { digest },
      create: { digest, expiresAt },
      update: {},
    }),
  ]);
}

module.exports = { isTokenRevoked, revokeToken };
