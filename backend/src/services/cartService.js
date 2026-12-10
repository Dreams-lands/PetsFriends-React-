const { poolPromise } = require('../../../api/db');
const {
  DEFAULT_PRODUCT_IMAGE,
  formatCurrency,
  normalizeProductImagePath,
} = require('../utils/mappers');
const { AppError } = require('./userService');
const { ensureSchema } = require('../utils/ensureSchema');

async function withCartTableRetry(operation) {
  try {
    return await operation();
  } catch (err) {
    if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) {
      const pool = await poolPromise;
      await ensureSchema(pool);
      return operation();
    }
    throw err;
  }
}

const CATEGORY_LABELS = {
  food: 'Dinh dưỡng & Pate',
  hygiene: 'Thuốc & Làm đẹp',
  bed: 'Nệm & Không gian nghỉ',
  backpack: 'Balo & Phụ kiện',
  spa: 'Dịch vụ chăm sóc',
};

function validateUserId(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    throw new AppError('Mã người dùng không hợp lệ.', 400);
  }
  return uid;
}

function extractVariantLabel(item = {}) {
  const explicit = item.variantLabel ?? item.variant;
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
    return String(explicit).trim().slice(0, 100);
  }
  if (typeof item.desc === 'string' && item.desc.includes('·')) {
    const parts = item.desc.split('·');
    const last = String(parts[parts.length - 1] || '').trim();
    if (last) return last.slice(0, 100);
  }
  if (typeof item.name === 'string') {
    const m = item.name.match(/\(([^()]+)\)\s*$/);
    if (m && m[1] && m[1].trim()) {
      return m[1].trim().slice(0, 100);
    }
  }
  return 'Tiêu chuẩn';
}

function normalizeIncomingItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    throw new AppError('Danh sách sản phẩm trong giỏ hàng không hợp lệ.', 400);
  }

  const deduped = new Map();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const productId = String(raw.productId || raw.id || '').trim().slice(0, 60);
    if (!productId) {
      throw new AppError('Thiếu mã sản phẩm trong giỏ hàng.', 400);
    }

    const qty = Number(raw.quantity ?? 1);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new AppError('Số lượng sản phẩm trong giỏ hàng phải là số nguyên dương.', 400);
    }

    const variantLabel = extractVariantLabel(raw);
    const key = `${productId.toLowerCase()}::${variantLabel.toLowerCase()}`;
    const existing = deduped.get(key);
    const parsedPrice = Number(raw.price ?? raw.unitPrice ?? 0);
    const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice) : 0;

    if (existing) {
      existing.quantity = Math.min(999, existing.quantity + qty);
    } else {
      deduped.set(key, {
        productId,
        variantLabel,
        productName: String(raw.name || raw.productName || 'Sản phẩm PetsFriend').trim().slice(0, 200),
        productImage: normalizeProductImagePath(
          raw.image || raw.productImage || DEFAULT_PRODUCT_IMAGE
        ).slice(0, 500),
        unitPrice: safePrice,
        quantity: Math.min(999, qty),
      });
    }
  }

  return [...deduped.values()];
}

async function loadProductsMap(connOrPool, productIds) {
  const uniqueIds = [...new Set(productIds.map((id) => String(id).trim()).filter(Boolean))];
  const prodMap = new Map();
  if (uniqueIds.length === 0) return prodMap;

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const [rows] = await connOrPool.query(
    `
      SELECT p.ProductId, p.Brand, p.Name, p.Price, p.PrimaryImage, p.CategoryCode, c.Name AS CategoryName
      FROM Products p
      LEFT JOIN Categories c ON c.CategoryCode = p.CategoryCode
      WHERE p.ProductId IN (${placeholders})
    `,
    uniqueIds
  );

  for (const row of rows) {
    prodMap.set(String(row.ProductId).toLowerCase(), row);
  }
  return prodMap;
}

function resolveItemWithProduct(item, prod) {
  const variantLabel = String(item.variantLabel || 'Tiêu chuẩn').trim() || 'Tiêu chuẩn';
  if (!prod) {
    return {
      productId: item.productId,
      variantLabel,
      productName: item.productName,
      productImage: item.productImage,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    };
  }
  const baseName = String(prod.Name || item.productName);
  const fullName =
    variantLabel && !baseName.endsWith(`(${variantLabel})`)
      ? `${baseName} (${variantLabel})`
      : baseName;

  return {
    productId: String(prod.ProductId),
    variantLabel,
    productName: fullName.slice(0, 200),
    productImage: normalizeProductImagePath(
      prod.PrimaryImage || item.productImage || DEFAULT_PRODUCT_IMAGE
    ).slice(0, 500),
    unitPrice: Math.round(Number(prod.Price || 0)),
    quantity: item.quantity,
  };
}

function mapCartRow(row, prod) {
  const variantLabel = String(row.VariantLabel || 'Tiêu chuẩn').trim() || 'Tiêu chuẩn';
  const unitPrice = prod ? Number(prod.Price || 0) : Number(row.UnitPrice || 0);
  const image = normalizeProductImagePath(
    (prod && prod.PrimaryImage) || row.ProductImage || DEFAULT_PRODUCT_IMAGE
  );
  const baseName = prod ? String(prod.Name) : String(row.ProductName || 'Sản phẩm PetsFriend');
  const name =
    prod && variantLabel && !baseName.endsWith(`(${variantLabel})`)
      ? `${baseName} (${variantLabel})`
      : baseName;
  const desc = prod ? `${prod.Brand} · ${variantLabel}` : variantLabel;
  const category = prod
    ? CATEGORY_LABELS[prod.CategoryCode] || prod.CategoryName || 'Sản phẩm PetsFriend'
    : 'Sản phẩm PetsFriend';

  return {
    id: `${row.ProductId}::${variantLabel}`,
    productId: row.ProductId,
    name,
    desc,
    price: unitPrice,
    priceStr: formatCurrency(unitPrice),
    quantity: Number(row.Quantity || 1),
    image,
    category,
  };
}

async function getCart(userId, connOverride = null) {
  return withCartTableRetry(async () => {
    const uid = validateUserId(userId);
    const db = connOverride || (await poolPromise);

    const [rows] = await db.query(
      `
        SELECT CartItemId, UserId, ProductId, VariantLabel, ProductName, ProductImage, UnitPrice, Quantity, UpdatedAt
        FROM UserCartItems
        WHERE UserId = ?
        ORDER BY UpdatedAt DESC, CartItemId DESC
      `,
      [uid]
    );

    if (rows.length === 0) return [];

    const prodMap = await loadProductsMap(
      db,
      rows.map((r) => r.ProductId)
    );

    return rows.map((row) => mapCartRow(row, prodMap.get(String(row.ProductId).toLowerCase()) || null));
  });
}

async function saveCart(userId, rawItems = []) {
  return withCartTableRetry(async () => {
    const uid = validateUserId(userId);
    const items = normalizeIncomingItems(rawItems);
    const pool = await poolPromise;
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      const prodMap = await loadProductsMap(
        conn,
        items.map((it) => it.productId)
      );

      await conn.query('DELETE FROM UserCartItems WHERE UserId = ?', [uid]);

      for (const item of items) {
        const resolved = resolveItemWithProduct(
          item,
          prodMap.get(item.productId.toLowerCase()) || null
        );
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          `
            INSERT INTO UserCartItems (
              UserId, ProductId, VariantLabel, ProductName, ProductImage, UnitPrice, Quantity
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          [
            uid,
            resolved.productId,
            resolved.variantLabel,
            resolved.productName,
            resolved.productImage,
            resolved.unitPrice,
            resolved.quantity,
          ]
        );
      }

      await conn.commit();
      return getCart(uid);
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  });
}

async function mergeCart(userId, rawItems = []) {
  return withCartTableRetry(async () => {
    const uid = validateUserId(userId);
    const items = normalizeIncomingItems(rawItems);
    if (items.length === 0) {
      return getCart(uid);
    }

    const pool = await poolPromise;
    const conn = await pool.getConnection();

    try {
      await conn.beginTransaction();

      const prodMap = await loadProductsMap(
        conn,
        items.map((it) => it.productId)
      );

      for (const item of items) {
        const resolved = resolveItemWithProduct(
          item,
          prodMap.get(item.productId.toLowerCase()) || null
        );
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          `
            INSERT INTO UserCartItems (
              UserId, ProductId, VariantLabel, ProductName, ProductImage, UnitPrice, Quantity
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
              ProductName = VALUES(ProductName),
              ProductImage = VALUES(ProductImage),
              UnitPrice = VALUES(UnitPrice),
              Quantity = LEAST(999, Quantity + VALUES(Quantity)),
              UpdatedAt = CURRENT_TIMESTAMP
          `,
          [
            uid,
            resolved.productId,
            resolved.variantLabel,
            resolved.productName,
            resolved.productImage,
            resolved.unitPrice,
            resolved.quantity,
          ]
        );
      }

      await conn.commit();
      return getCart(uid);
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  });
}

async function clearCart(userId) {
  return withCartTableRetry(async () => {
    const uid = validateUserId(userId);
    const pool = await poolPromise;
    await pool.query('DELETE FROM UserCartItems WHERE UserId = ?', [uid]);
    return [];
  });
}

module.exports = {
  getCart,
  saveCart,
  mergeCart,
  clearCart,
};
