// Run against an isolated in-memory PostgreSQL engine (PGlite), never the app database.
// Usage: node scripts/test-checkout-migration.cjs [path-to-@electric-sql/pglite]
const { PGlite } = require(process.argv[2] || '@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE "Address" (
        "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "fullName" TEXT, "phone" TEXT,
        "streetAddress" TEXT, "locality" TEXT, "landmark" TEXT, "city" TEXT,
        "state" TEXT, "postalCode" TEXT, "country" TEXT, "addressType" TEXT,
        "isDefault" BOOLEAN DEFAULT false, "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE "Order" (
        "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL,
        "shippingAddressId" TEXT REFERENCES "Address"("id")
      );
      INSERT INTO "Address" ("id", "userId", "streetAddress", "isDefault")
        VALUES ('saved', 'user', 'Original street', true), ('unused', 'user', 'Unused street', false);
      INSERT INTO "Order" ("id", "userId", "shippingAddressId")
        VALUES ('one', 'user', 'saved'), ('two', 'user', 'saved'), ('legacy-null', 'user', NULL);
    `);
    await db.exec(fs.readFileSync(path.resolve(__dirname, '../prisma/migrations/26_checkout_integrity/migration.sql'), 'utf8'));
    await db.exec(`UPDATE "Address" SET "streetAddress" = 'Changed street' WHERE "id" = 'saved'`);
    const { rows } = await db.query(`SELECT a."streetAddress", a."isOrderSnapshot", a."isDefault"
      FROM "Order" o JOIN "Address" a ON a."id" = o."shippingAddressId" ORDER BY o."id"`);
    assert.equal(rows.length, 2);
    for (const row of rows) {
      assert.equal(row.streetAddress, 'Original street');
      assert.equal(row.isOrderSnapshot, true);
      assert.equal(row.isDefault, false);
    }
    const saved = await db.query(`SELECT "id" FROM "Address" WHERE "userId" = 'user' AND NOT "isOrderSnapshot"`);
    assert.equal(saved.rows.length, 2);
    await db.exec(`UPDATE "Order" SET "checkoutKey" = 'attempt' WHERE "id" = 'one'`);
    await assert.rejects(db.exec(`UPDATE "Order" SET "checkoutKey" = 'attempt' WHERE "id" = 'two'`), /unique constraint/);
    await db.exec(`INSERT INTO "Order" ("id", "userId", "checkoutKey") VALUES ('another-user', 'other', 'attempt')`);
    console.log('PASS: migration preserves legacy order addresses, hides snapshots, accepts null legacy keys, and enforces user-scoped idempotency.');
  } finally {
    await db.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
