require('dotenv').config({ quiet: true });
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const { encrypt } = require('./src/config/encryption');
const covers = require('./prisma/data/product-images.json');
const url = new URL(process.env.DATABASE_URL);
assert(
  url.origin === 'null' &&
    url.protocol === 'postgresql:' &&
    url.host === 'localhost:5432' &&
    url.pathname === '/vinyl_store'
);
for (const [key, value] of url.searchParams) assert(key === 'schema' && value === 'public');
const client = new PrismaClient();
const restore = process.argv.includes('--restore');
async function setup(p) {
  const [db] = await p.$queryRawUnsafe(
    'select current_database() as name,current_schema() as schema,system_identifier::text as sys from pg_control_system()'
  );
  assert(db.name === 'vinyl_store' && db.schema === 'public' && db.sys === '7703180119232667686');
  console.log('Verified local vinyl_store, public schema');
  const userId = 1,
    cartId = 11;
  assert((await p.cart.findUniqueOrThrow({ where: { id: cartId } })).userId === userId);
  if (process.argv.includes('--scenarios')) return scenarios(p, userId);
  if (restore) {
    assert(await p.category.findFirst({ where: { id: 5, name: 'CD' } }));
    assert(
      (await p.product.count({
        where: {
          id: { in: [77, 78] },
          serialNumber: { in: ['CS308-FINAL-CD-11', 'CS308-FINAL-CD-10'] },
        },
      })) === 2
    );
    assert(
      (await p.order.count({
        where: {
          id: { in: [49, 50] },
          paymentRef: { in: ['CS308-FINAL-DELIVERED', 'CS308-FINAL-CANCELLED'] },
        },
      })) === 2
    );
  }
  const cd = await p.category.upsert({ where: { name: 'CD' }, create: { name: 'CD' }, update: {} });
  console.log('CD category', cd.id);
  let updated = 0;
  for (const x of await p.product.findMany({ where: { id: { lte: 45 } } })) {
    const entry = covers[x.serialNumber];
    assert(entry.name === x.name && fs.existsSync('../frontend/public' + entry.imageUrl));
    if (x.imageUrl !== entry.imageUrl) {
      assert(!restore, 'Cover changed since setup, inspect before restoring');
      assert(/^https:\/\/(coverartarchive.org|images.universal-music.de)\//.test(x.imageUrl));
      await p.product.update({ where: { id: x.id }, data: { imageUrl: entry.imageUrl } });
      updated++;
    }
  }
  console.log('Covers updated', updated);
  const product = (id) => p.product.findUniqueOrThrow({ where: { id } });
  const cds = [];
  for (const [id, quantity, price, day, description] of [
    [
      11,
      1,
      790,
      27,
      'Led Zeppelin’s fourth album moves from the hard riff of Black Dog to the mandolin on Going to California.',
    ],
    [
      10,
      2,
      690,
      28,
      'Queen’s 1991 album pairs the flamenco interlude of its title track with the sweeping finale The Show Must Go On.',
    ],
  ]) {
    const { artistId, genreId, imageUrl, distributor, name, warrantyStatus } = await product(id);
    const serialNumber = 'CS308-FINAL-CD-' + id;
    const data = {
      serialNumber,
      name: name + ' (CD)',
      model: 'Remastered CD',
      artistId,
      genreId,
      imageUrl,
      distributor,
      warrantyStatus,
      categoryId: cd.id,
      description,
      quantity,
      price,
      createdAt: new Date(Date.UTC(2026, 11, day, 12)),
    };
    const x = await p.product.upsert({ where: { serialNumber }, create: data, update: {} });
    assert(x.name === data.name && x.quantity === quantity && !x.isHidden);
    cds.push(x.id);
    console.log(x.id, x.name);
  }
  for (const [id, q] of [
    [9, 10],
    [10, 6],
    [13, 5],
    [15, 18],
    [16, 7],
  ]) {
    const x = await product(id);
    assert(x.serialNumber === 'VS-LP-' + String(id).padStart(3, '0'));
    if (restore && id === 10 && x.quantity === 12)
      await p.product.update({ where: { id }, data: { quantity: q } });
    else assert(x.quantity === q, 'Check stock for ' + id);
    if (restore && id === 13 && x.isHidden)
      await p.product.update({ where: { id }, data: { isHidden: false } });
    else assert(!x.isHidden);
  }
  for (const [status, lines] of [
    [
      'DELIVERED',
      [
        [15, 5],
        [16, 3],
      ],
    ],
    ['CANCELLED', [[16, 8]]],
  ]) {
    const paymentRef = 'CS308-FINAL-' + status;
    let order = await p.order.findFirst({ where: { paymentRef }, include: { items: true } });
    if (!order) {
      const items = [];
      for (const [productId, quantity] of lines) {
        const x = await product(productId);
        items.push({
          productId,
          quantity,
          unitPrice: x.price,
          unitCost: x.cost ?? Number(x.price) / 2,
        });
      }
      const totalPrice = items.reduce((n, i) => n + i.quantity * Number(i.unitPrice), 0);
      order = await p.order.create({
        data: {
          userId,
          status,
          paymentRef,
          totalPrice,
          deliveryAddress: 'CS308 Demo, Istanbul',
          cardLast4: encrypt('4242'),
          items: { create: items },
          payment: {
            create: {
              amount: totalPrice,
              status: status === 'DELIVERED' ? 'SUCCESSFUL' : 'REFUNDED',
              bankRef: paymentRef,
            },
          },
        },
        include: { items: true },
      });
    }
    assert(order.userId === userId && order.status === status);
    console.log(status, order.id);
  }
  for (const [productId, value, content] of [
    [15, 5, 'The clocks on Time sound wonderfully clear on this pressing.'],
    [16, 4, 'Quiet vinyl and a beautiful gatefold. The second disc is my favourite.'],
  ]) {
    const key = { userId, productId };
    await p.rating.upsert({
      where: { userId_productId: key },
      create: { ...key, value },
      update: {},
    });
    if (!(await p.comment.findFirst({ where: key })))
      await p.comment.create({ data: { ...key, content, status: 'APPROVED' } });
  }
  for (const productId of [5, cds[1]]) {
    const key = { cartId, productId };
    const line = await p.cartItem.findUnique({ where: { cartId_productId: key } });
    if (!line) await p.cartItem.create({ data: { ...key, quantity: 1 } });
    else if (line.quantity !== 1) {
      assert(restore && line.quantity === (productId === 5 ? 3 : 2), 'Unexpected cart quantities');
      await p.cartItem.update({ where: { id: line.id }, data: { quantity: 1 } });
    }
  }
}
// Separate from cart restoration so a rehearsal never rewrites order history.
async function scenarios(p, userId) {
  const list = await p.wishList.upsert({ where: { userId }, create: { userId }, update: {} });
  const key = { wishListId: list.id, productId: 18 };
  await p.product.findFirstOrThrow({ where: { id: 18, name: 'Folklore', isHidden: false } });
  await p.wishListItem.upsert({ where: { wishListId_productId: key }, create: key, update: {} });
  for (const [letter, productId, name, days, status] of [
    ['B', 8, 'Morrison Hotel', 45, 'DELIVERED'],
    ['C', 19, 'After Hours', 7, 'DELIVERED'],
    ['D', 20, 'Starboy', 1, 'PROCESSING'],
  ]) {
    const paymentRef = 'CS308-FINAL-SCENARIO-' + letter;
    const x = await p.product.findFirstOrThrow({ where: { id: productId, name, isHidden: false } });
    const createdAt = new Date(Date.now() - days * 86400000);
    const existing = await p.order.findFirst({ where: { paymentRef }, include: { items: true } });
    if (existing) {
      assert(
        existing.userId === userId &&
          existing.items.length === 1 &&
          existing.items[0].productId === productId
      );
      console.log(letter, existing.id, existing.status, existing.createdAt);
      continue;
    }
    const order = await p.order.create({
      data: {
        userId,
        status,
        createdAt,
        paymentRef,
        totalPrice: x.price,
        deliveryAddress: 'CS308 Demo, Istanbul',
        cardLast4: encrypt('4242'),
        items: {
          create: {
            productId,
            quantity: 1,
            unitPrice: x.price,
            unitCost: x.cost ?? Number(x.price) / 2,
          },
        },
        payment: {
          create: { createdAt, amount: x.price, status: 'SUCCESSFUL', bankRef: paymentRef },
        },
        invoice: {
          create: { issuedAt: createdAt, totalAmount: x.price, invoiceNumber: paymentRef },
        },
      },
    });
    console.log(letter, order.id, order.status, order.createdAt);
  }
}
client
  .$transaction(setup, { isolationLevel: 'Serializable', timeout: 15000 })
  .then(() => console.log('Committed'))
  .catch((e) => {
    console.error(
      'Rolled back',
      e.code,
      e.code === 'ERR_ASSERTION' ? e.message : 'Check configuration'
    );
    process.exitCode = 1;
  })
  .finally(() => client.$disconnect());
