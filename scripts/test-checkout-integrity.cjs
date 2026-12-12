// Executes the production TypeScript handlers with isolated database/gateway doubles.
// No environment files, network calls, live orders or payments are used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const enums = require('@prisma/client');
const root = path.resolve(__dirname, '..');

function loader(mocks) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(root, file);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    vm.runInNewContext(code, { exports, Date, Math, Map, Set, Error, console: { log() {}, warn() {}, error() {} },
      require(name) {
        if (name in mocks) return mocks[name];
        if (name === '@prisma/client') return enums;
        if (name === 'crypto') return require('node:crypto');
        if (name.startsWith('@/')) return load(`src/${name.slice(2)}.ts`);
        throw new Error(`Unexpected dependency: ${name}`);
      },
    }, { filename: file });
    return exports;
  }
  return load;
}
const api = {
  apiSuccess: (data, _, status = 200) => ({ status, data }),
  apiError: (message, status = 500) => ({ status, message }),
  handleApiError: (err) => ({ status: 500, message: err.message }),
};
const json = (body, options) => ({ status: options?.status || 200, body });
const req = (body) => ({ json: async () => body, headers: { get: () => null } });

function checkoutFixture() {
  const address = { id: 'address', userId: 'user', fullName: 'Buyer', streetAddress: 'Original street', isOrderSnapshot: false };
  const product = { id: 'product', title: 'Product', isPublished: true, vendorId: 'vendor', vendor: { status: 'APPROVED' }, gstRatePercent: null };
  const variant = { id: 'variant', productId: 'product', price: 10000, inventories: [{ id: 'stock', quantity: 5, reservedQuantity: 0 }] };
  const item = { id: 'cart-item', productId: 'product', variantId: 'variant', product, variant, quantity: 1, sellerOfferId: null, offerVariantId: null };
  const state = { orders: [], snapshots: [], items: [item], decrements: 0, emails: 0, beforeCart: null };
  const findOrder = async ({ where }) => state.orders.find((o) => where.id ? o.id === where.id :
    o.checkoutKey === where.userId_checkoutKey?.checkoutKey && o.userId === where.userId_checkoutKey?.userId) || null;
  const prisma = {
    address: { findUnique: async () => address, findFirst: async () => address,
      create: async ({ data }) => { const a = { id: `snapshot-${state.snapshots.length}`, ...data }; state.snapshots.push(a); return a; } },
    cart: { findUnique: async ({ include }) => {
      if (state.beforeCart) await state.beforeCart();
      return include ? { id: 'cart', items: [...state.items] } : { id: 'cart' };
    } },
    cartItem: { count: async () => state.items.length, findMany: async () => state.items,
      deleteMany: async () => { state.items = []; } },
    order: { findUnique: findOrder, findFirst: async () => null,
      create: async ({ data }) => { const order = { id: 'order', ...data, items: [item], vendorShipments: [] }; state.orders.push(order); return order; } },
    platformSetting: { findUnique: async () => null }, vendorWarehouse: { findFirst: async () => null },
    vendorShipment: { create: async () => ({ id: 'shipment' }) }, orderItem: { create: async () => ({ id: 'line' }) },
    vendorShipmentItem: { create: async () => ({}) },
    $queryRaw: async () => [], $executeRaw: async () => { state.decrements++; return 1; },
  };
  // Serialize transactions to emulate the user row lock across handler instances.
  let tail = Promise.resolve();
  prisma.$transaction = async (callback) => {
    const previous = tail;
    let release;
    tail = new Promise((resolve) => { release = resolve; });
    await previous;
    try { return await callback(prisma); } finally { release(); }
  };
  const mocks = {
    '@/lib/prisma': { prisma }, '@/lib/auth': { requireAuth: async () => ({ userId: 'user' }) },
    '@/lib/api-response': api, '@/lib/cart': { validateAndResolveVariant: async () => ({ product, variant, availableStock: 5 }) },
    '@/lib/rate-limit': { checkRateLimit: async () => ({ allowed: true }) }, '@/lib/razorpay': {},
    '@/lib/cache-invalidation': { invalidateProduct() {} },
    '@/lib/email/order-notifications': { sendOrderEmail: async () => { state.emails++; } },
  };
  const handler = () => loader(mocks)('src/app/api/checkout/route.ts').POST;
  const body = { idempotencyKey: 'attempt', paymentMethod: 'COD', addressId: 'address' };
  return { state, prisma, mocks, handler, body, item, address };
}

test('checkout refuses payment identifiers on COD without creating an order', async () => {
  const f = checkoutFixture();
  for (const field of ['razorpayOrderId', 'razorpayPaymentId', 'razorpaySignature']) {
    assert.equal((await f.handler()(req({ ...f.body, [field]: 'untrusted' }))).status, 400);
  }
  assert.equal(f.state.orders.length, 0);
});

test('checkout rejects mismatched persisted seller variants', async () => {
  const f = checkoutFixture();
  Object.assign(f.item, { sellerOfferId: 'offer', offerVariantId: 'cheap',
    sellerOffer: { id: 'offer', productId: 'product', vendorId: 'vendor', status: 'ACTIVE' },
    offerVariant: { id: 'cheap', sellerOfferId: 'offer', productVariantId: 'other-product', vendorId: 'vendor', status: 'ACTIVE', sellingPrice: 1 } });
  assert.equal((await f.handler()(req(f.body))).status, 400);
  assert.equal(f.state.decrements, 0);
});

test('offer resolver rejects invalid, inactive and cross-product input before cart insertion', async () => {
  const f = checkoutFixture();
  f.prisma.sellerOffer = { findFirst: async () => null };
  const { resolveCheckoutOffer } = loader(f.mocks)('src/lib/checkout-offer.ts');
  await assert.rejects(resolveCheckoutOffer('product', 'variant', 'wrong', 'cheap'));
  await assert.rejects(resolveCheckoutOffer('product', 'variant', undefined, 'cheap'));
  assert.equal(await resolveCheckoutOffer('product', 'variant'), null);
});

test('checkout and gateway amount calculator both reject malicious client cart synchronization', async () => {
  const f = checkoutFixture();
  f.state.items = [];
  f.prisma.sellerOffer = { findFirst: async () => null };
  let inserts = 0;
  f.prisma.cartItem.upsert = async () => { inserts++; };
  const clientItems = [{ productId: 'product', variantId: 'variant', sellerOfferId: 'other-product-offer', offerVariantId: 'cheap', quantity: 1 }];
  assert.equal((await f.handler()(req({ ...f.body, clientItems }))).status, 400);
  const { calculateTrustedCheckoutAmount } = loader(f.mocks)('src/lib/checkout-calculator.ts');
  await assert.rejects(calculateTrustedCheckoutAmount({ userId: 'user', clientItems, paymentMethod: 'UPI' }));
  assert.equal(inserts, 0);
});

test('online checkout validates gateway ownership, amount and payment-to-order binding', async () => {
  for (const kind of ['valid', 'wrong-owner', 'underpaid', 'wrong-order']) {
    const f = checkoutFixture();
    f.mocks['@/lib/razorpay'] = { verifyRazorpaySignature: () => true, getRazorpayClient: () => ({
      orders: { fetch: async () => ({ notes: { userId: kind === 'wrong-owner' ? 'other' : 'user' }, currency: 'INR', amount: 1004900 }) },
      payments: { fetch: async () => ({ status: 'captured', currency: 'INR', method: 'upi', amount: kind === 'underpaid' ? 100 : 1004900, order_id: kind === 'wrong-order' ? 'wrong' : 'gateway' }) },
    }) };
    const response = await f.handler()(req({ ...f.body, paymentMethod: 'UPI', razorpayOrderId: 'gateway', razorpayPaymentId: 'payment', razorpaySignature: 'signature' }));
    assert.equal(response.status, kind === 'valid' ? 201 : 400, kind);
    assert.equal(f.state.orders.length, kind === 'valid' ? 1 : 0, kind);
  }
});

test('valid seller links pass; inactive or mismatched links fail', () => {
  const f = checkoutFixture();
  const { assertCheckoutOffer } = loader(f.mocks)('src/lib/checkout-offer.ts');
  const item = { productId: 'p', variantId: 'v', sellerOfferId: 'o', offerVariantId: 'ov',
    sellerOffer: { id: 'o', productId: 'p', vendorId: 'seller', status: 'ACTIVE' },
    offerVariant: { id: 'ov', sellerOfferId: 'o', productVariantId: 'v', vendorId: 'seller', status: 'ACTIVE' } };
  assert.doesNotThrow(() => assertCheckoutOffer(item));
  for (const patch of [{ productVariantId: 'wrong' }, { sellerOfferId: 'wrong' }, { vendorId: 'wrong' }, { status: 'PAUSED' }]) {
    assert.throws(() => assertCheckoutOffer({ ...item, offerVariant: { ...item.offerVariant, ...patch } }));
  }
});

test('successful checkout snapshots the address and persists retry identity across instances', async () => {
  const f = checkoutFixture();
  assert.equal((await f.handler()(req(f.body))).status, 201);
  f.address.streetAddress = 'Edited street';
  assert.equal(f.state.snapshots[0].streetAddress, 'Original street');
  assert.equal(f.state.snapshots[0].isOrderSnapshot, true);
  assert.equal(f.state.orders[0].shippingAddressId, f.state.snapshots[0].id);
  const retry = await f.handler()(req(f.body)); // new module instance, empty in-memory locks
  assert.equal(retry.status, 200);
  assert.equal(retry.data.isDuplicateSuppressed, true);
  assert.equal(f.state.orders.length, 1);
  assert.equal(f.state.decrements, 1);
  assert.equal(f.state.emails, 1);
});

test('rejected requests cannot release another checkout request lock', async () => {
  const f = checkoutFixture();
  let release, entered;
  const gate = new Promise((resolve) => { release = resolve; });
  const started = new Promise((resolve) => { entered = resolve; });
  f.state.beforeCart = async () => { entered(); await gate; };
  const post = f.handler();
  const first = post(req(f.body));
  await started;
  assert.equal((await post(req(f.body))).status, 429);
  assert.equal((await post(req(f.body))).status, 429);
  release();
  assert.equal((await first).status, 201);
});

test('parallel handler instances with the same key create one order and decrement once', async () => {
  const f = checkoutFixture();
  const results = await Promise.all([f.handler()(req(f.body)), f.handler()(req(f.body))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  assert.equal(f.state.orders.length, 1);
  assert.equal(f.state.decrements, 1);
});

function webhookFixture({ orderPatch = {}, paymentPatch = {}, owner = 'user', fail = false } = {}) {
  const state = { order: { id: 'order', userId: 'user', totalAmount: 100, paymentMethod: 'UPI', paymentStatus: 'PENDING', status: 'CONFIRMED', razorpayOrderId: 'gateway', razorpayPaymentId: null, ...orderPatch }, ledger: [], updates: 0, fail };
  const prisma = { paymentWebhookEvent: { findUnique: async ({ where }) => state.ledger.find((e) => e.eventId === where.eventId) } };
  prisma.$transaction = async (callback) => {
    const draft = structuredClone(state.order);
    const events = [];
    const result = await callback({ $queryRaw: async () => [],
      order: { findFirst: async () => draft, findUniqueOrThrow: async () => draft,
        update: async ({ data }) => { if (state.fail) throw new Error('database unavailable'); Object.assign(draft, data); state.updates++; } },
      paymentWebhookEvent: { create: async ({ data }) => { events.push(data); } },
    });
    state.order = draft; state.ledger.push(...events);
    return result;
  };
  const mocks = { 'next/server': { NextResponse: { json } }, '@/lib/prisma': { prisma },
    '@/lib/razorpay': { verifyRazorpayWebhookSignature: () => true, getRazorpayClient: () => ({ orders: { fetch: async () => ({ notes: { userId: owner }, amount: 10000, currency: 'INR' }) } }) },
    '@/lib/payments/return-refund': {}, '@/lib/payments/package-refund': {}, '@/lib/payments/cancellation-refund': {},
  };
  const post = loader(mocks)('src/app/api/payment/razorpay/webhook/route.ts').POST;
  const payload = { id: 'event', event: 'payment.captured', payload: { payment: { entity: { id: 'payment', order_id: 'gateway', amount: 10000, currency: 'INR', status: 'captured', ...paymentPatch } } } };
  const request = { text: async () => JSON.stringify(payload), headers: { get: () => 'signature' } };
  return { state, post: () => post(request) };
}

test('webhook refuses underpayment, wrong currency, wrong owner and COD bindings', async () => {
  for (const options of [{ paymentPatch: { amount: 100 } }, { paymentPatch: { currency: 'USD' } }, { owner: 'other' }, { orderPatch: { paymentMethod: 'COD' } }]) {
    const f = webhookFixture(options);
    await f.post();
    assert.equal(f.state.order.paymentStatus, 'PENDING');
    assert.equal(f.state.updates, 0);
  }
});

test('late payment never revives cancelled or refunded orders', async () => {
  for (const orderPatch of [{ status: 'CANCELLED' }, { paymentStatus: 'REFUNDED' }]) {
    const f = webhookFixture({ orderPatch });
    await f.post();
    assert.equal(f.state.updates, 0);
  }
});

test('payment update failure rolls back event; a retry succeeds once', async () => {
  const f = webhookFixture({ fail: true });
  assert.equal((await f.post()).status, 500);
  assert.equal(f.state.ledger.length, 0);
  f.state.fail = false;
  assert.equal((await f.post()).status, 200);
  assert.equal(f.state.order.paymentStatus, 'PAID');
  assert.equal(f.state.ledger.length, 1);
  assert.equal((await f.post()).status, 200);
  assert.equal(f.state.updates, 1);
});

test('valid captured payment preserves fulfillment progress', async () => {
  const f = webhookFixture({ orderPatch: { status: 'PROCESSING' } });
  assert.equal((await f.post()).status, 200);
  assert.equal(f.state.order.paymentStatus, 'PAID');
  assert.equal(f.state.order.status, 'PROCESSING');
});

test('address API rejects snapshot edits and deletes', async () => {
  let writes = 0;
  const load = loader({ 'next/server': {}, '@/lib/api-response': api,
    '@/lib/auth': { requireAuth: async () => ({ userId: 'user' }) },
    '@/lib/prisma': { prisma: { address: { findUnique: async () => ({ userId: 'user', isOrderSnapshot: true }), delete: async () => { writes++; } }, $transaction: async () => { writes++; } } },
  });
  const route = load('src/app/api/addresses/[id]/route.ts');
  for (const method of ['PATCH', 'DELETE']) assert.equal((await route[method](req({}), { params: { id: 'snapshot' } })).status, 404);
  assert.equal(writes, 0);
});
