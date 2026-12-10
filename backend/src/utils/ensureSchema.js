const { poolPromise } = require('../../../api/db');

let cachedSchemaPromise = null;

function quoteIdentifier(name) {
  return `\`${String(name || '').replace(/`/g, '``')}\``;
}

async function getTableColumns(pool, tableName) {
  const [rows] = await pool.query(
    `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
    `,
    [tableName]
  );
  return new Set(rows.map((r) => String(r.COLUMN_NAME || '').toLowerCase()));
}

async function ensureColumns(pool, tableName, columnSpecs) {
  const existing = await getTableColumns(pool, tableName);
  for (const spec of columnSpecs) {
    if (!existing.has(spec.name.toLowerCase())) {
      // eslint-disable-next-line no-await-in-loop
      await pool.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN ${quoteIdentifier(spec.name)} ${spec.definition}`
      );
    }
  }
}

async function ensureOrdersStatusCheckConstraint(pool) {
  try {
    const [rows] = await pool.query(
      `
        SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
        FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
        INNER JOIN INFORMATION_SCHEMA.CHECK_CONSTRAINTS cc
          ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
         AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
        WHERE tc.TABLE_SCHEMA = DATABASE()
          AND tc.TABLE_NAME = 'Orders'
          AND tc.CONSTRAINT_TYPE = 'CHECK'
      `
    );

    const statusConstraints = rows.filter((r) =>
      /orderstatus/i.test(String(r.CHECK_CLAUSE || ''))
    );

    if (
      statusConstraints.length > 0 &&
      statusConstraints.every((r) => /'confirmed'/i.test(String(r.CHECK_CLAUSE || '')))
    ) {
      return;
    }

    for (const row of statusConstraints) {
      const cname = String(row.CONSTRAINT_NAME || '').trim();
      if (cname) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await pool.query(`ALTER TABLE Orders DROP CHECK ${quoteIdentifier(cname)}`);
        } catch (dropErr) {
          // MariaDB requires DROP CONSTRAINT instead of DROP CHECK
          if (dropErr && (dropErr.code === 'ER_PARSE_ERROR' || dropErr.errno === 1064)) {
            // eslint-disable-next-line no-await-in-loop
            await pool.query(`ALTER TABLE Orders DROP CONSTRAINT ${quoteIdentifier(cname)}`).catch(() => {});
          }
        }
      }
    }

    await pool.query(
      `
        ALTER TABLE Orders
        ADD CONSTRAINT CHK_Orders_OrderStatus
        CHECK (OrderStatus IN ('pending', 'confirmed', 'shipping', 'completed', 'cancelled'))
      `
    );
  } catch (err) {
    if (
      err &&
      (err.code === 'ER_UNKNOWN_TABLE' ||
        err.code === 'ER_BAD_TABLE_ERROR' ||
        err.code === 'ER_PARSE_ERROR' ||
        err.errno === 1109 ||
        err.errno === 1051 ||
        err.errno === 1064)
    ) {
      return;
    }
    console.warn('[ensureOrdersStatusCheckConstraint]', err?.message || err);
  }
}

async function ensureUserCartItemsTable(pool) {
  const [rows] = await pool.query(
    `
      SELECT TABLE_NAME
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'UserCartItems'
      LIMIT 1
    `
  );

  if (rows.length > 0) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS UserCartItems (
      CartItemId INT AUTO_INCREMENT PRIMARY KEY,
      UserId INT NOT NULL,
      ProductId VARCHAR(60) NOT NULL,
      VariantLabel VARCHAR(100) NOT NULL DEFAULT 'Tiêu chuẩn',
      ProductName VARCHAR(200) NOT NULL,
      ProductImage VARCHAR(500) NOT NULL,
      UnitPrice DECIMAL(18,0) NOT NULL,
      Quantity INT NOT NULL DEFAULT 1,
      UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY UQ_UserCart_ProductVariant (UserId, ProductId, VariantLabel),
      INDEX IX_UserCartItems_User (UserId),
      CONSTRAINT FK_UserCartItems_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function migrateLegacyImageUrls(pool) {
  const statements = [
    `UPDATE Products SET PrimaryImage = REPLACE(PrimaryImage, '/images/products/', '/uploads/products/') WHERE PrimaryImage LIKE '/images/products/%'`,
    `UPDATE Products SET PrimaryImage = '/uploads/products/19-bat-an-gom-su-chan-go-chong-truot/1.jpg' WHERE PrimaryImage LIKE '/images/prod-%'`,
    `UPDATE OrderItems SET ProductImage = REPLACE(ProductImage, '/images/products/', '/uploads/products/') WHERE ProductImage LIKE '/images/products/%'`,
    `UPDATE OrderItems SET ProductImage = '/uploads/products/19-bat-an-gom-su-chan-go-chong-truot/1.jpg' WHERE ProductImage LIKE '/images/prod-%'`,
    `UPDATE UserCartItems SET ProductImage = REPLACE(ProductImage, '/images/products/', '/uploads/products/') WHERE ProductImage LIKE '/images/products/%'`,
    `UPDATE UserCartItems SET ProductImage = '/uploads/products/19-bat-an-gom-su-chan-go-chong-truot/1.jpg' WHERE ProductImage LIKE '/images/prod-%'`,
  ];

  for (const sql of statements) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await pool.query(sql);
    } catch {
      // Ignore if a table has not been seeded yet or in mock test pools
    }
  }
}

async function runEnsureSchema(pool) {
  await ensureUserCartItemsTable(pool);

  try {
    await ensureColumns(pool, 'Users', [
      { name: 'AuthProvider', definition: "VARCHAR(20) NOT NULL DEFAULT 'local'" },
      { name: 'ProviderId', definition: 'VARCHAR(120) NULL' },
      { name: 'HasLocalPassword', definition: 'TINYINT(1) NOT NULL DEFAULT 1' },
    ]);
  } catch (err) {
    console.warn('[ensureSchema:Users]', err?.message || err);
  }

  try {
    await ensureColumns(pool, 'Orders', [
      { name: 'ConfirmToken', definition: 'VARCHAR(120) NULL' },
      { name: 'CustomerConfirmedAt', definition: 'DATETIME NULL' },
    ]);
  } catch (err) {
    console.warn('[ensureSchema:Orders]', err?.message || err);
  }

  await ensureOrdersStatusCheckConstraint(pool);
  await migrateLegacyImageUrls(pool);
  return true;
}

/**
 * Idempotently ensure schema updates for OAuth, email order confirmation, and DB cart.
 */
async function ensureSchema(poolOverride = null) {
  if (poolOverride) {
    return runEnsureSchema(poolOverride);
  }
  if (!cachedSchemaPromise) {
    cachedSchemaPromise = (async () => {
      const pool = await poolPromise;
      return runEnsureSchema(pool);
    })().catch((err) => {
      cachedSchemaPromise = null;
      throw err;
    });
  }
  return cachedSchemaPromise;
}

module.exports = {
  ensureSchema,
  runEnsureSchema,
};
