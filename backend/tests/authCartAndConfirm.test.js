const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { normalizePhoneDigits } = require('../src/utils/mappers');

function createComprehensiveMockPool() {
  const state = {
    users: [],
    products: [
      {
        ProductId: 'prod-rc-mini',
        Brand: 'ROYAL CANIN',
        Name: 'Hạt Mini Adult',
        CategoryCode: 'food',
        CategoryName: 'Dinh dưỡng & Pate',
        Price: 389000,
        PrimaryImage: '/uploads/products/01-hat-royal-canin-mini-adult/1.jpg',
        StockCount: 10,
        IsActive: 1,
      },
      {
        ProductId: 'prod-slow-bowl',
        Brand: 'PETSFRIEND HOME',
        Name: 'Bát ăn chậm',
        CategoryCode: 'backpack',
        CategoryName: 'Balo & Phụ kiện',
        Price: 145000,
        PrimaryImage: '/uploads/products/30-bat-an-chong-nuot-nhanh-slow-feeder/1.jpg',
        StockCount: 8,
        IsActive: 1,
      },
    ],
    orders: [],
    orderItems: [],
    bookings: [],
    cartItems: [],
    gateways: [
      { Gateway: 'cod', DisplayName: 'COD', IsEnabled: 1, Environment: 'production' },
      { Gateway: 'vnpay', DisplayName: 'VNPay', IsEnabled: 1, Environment: 'sandbox', MerchantCode: 'PETHUB01', SecretKey: 'TESTSECRET' },
      { Gateway: 'momo', DisplayName: 'MoMo', IsEnabled: 1, Environment: 'sandbox', MerchantCode: 'MOMO', AccessKey: 'AK', SecretKey: 'SK' },
    ],
    schema: {
      usersCols: new Set(['UserId', 'Username', 'FullName', 'Email', 'Phone', 'Gender', 'PasswordHash', 'Role', 'Status', 'CreatedAt']),
      ordersCols: new Set(['OrderId', 'OrderCode', 'UserId', 'IsGuest', 'CustomerName', 'CustomerPhone', 'CustomerEmail', 'DeliveryMethod', 'ShippingAddress', 'PaymentMethod', 'PaymentStatus', 'PaidAt', 'OrderStatus', 'OrderSource', 'TotalAmount', 'StaffName', 'CreatedAt']),
      ordersStatusCheck: "(`OrderStatus` in (_utf8mb4'pending',_utf8mb4'shipping',_utf8mb4'completed',_utf8mb4'cancelled'))",
      hasUserCartItemsTable: false,
    },
    nextUserId: 1,
    nextOrderId: 1,
    nextOrderItemId: 1,
    nextCartItemId: 1,
    nextBookingId: 1,
    nextMessageId: 1,
  };

  async function runQuery(sql, params = []) {
    const q = String(sql).replace(/\s+/g, ' ').trim();

    // --- INFORMATION_SCHEMA & DDL (ensureSchema tests) ---
    if (/FROM INFORMATION_SCHEMA\.COLUMNS/i.test(q)) {
      const tbl = String(params[0] || '');
      const set = tbl === 'Users' ? state.schema.usersCols : state.schema.ordersCols;
      return [[...set].map((c) => ({ COLUMN_NAME: c }))];
    }
    if (/FROM INFORMATION_SCHEMA\.TABLE_CONSTRAINTS/i.test(q)) {
      if (!state.schema.ordersStatusCheck) return [[]];
      return [[{ CONSTRAINT_NAME: 'Orders_chk_1', CHECK_CLAUSE: state.schema.ordersStatusCheck }]];
    }
    if (/FROM INFORMATION_SCHEMA\.TABLES/i.test(q)) {
      return [state.schema.hasUserCartItemsTable ? [{ TABLE_NAME: 'UserCartItems' }] : []];
    }
    if (/^ALTER TABLE `Users` ADD COLUMN `([^`]+)`/i.test(q)) {
      const col = q.match(/^ALTER TABLE `Users` ADD COLUMN `([^`]+)`/i)[1];
      state.schema.usersCols.add(col);
      return [{ affectedRows: 0 }];
    }
    if (/^ALTER TABLE `Orders` ADD COLUMN `([^`]+)`/i.test(q)) {
      const col = q.match(/^ALTER TABLE `Orders` ADD COLUMN `([^`]+)`/i)[1];
      state.schema.ordersCols.add(col);
      return [{ affectedRows: 0 }];
    }
    if (/^ALTER TABLE Orders DROP CHECK/i.test(q)) {
      state.schema.ordersStatusCheck = null;
      return [{ affectedRows: 0 }];
    }
    if (/^ALTER TABLE Orders ADD CONSTRAINT CHK_Orders_OrderStatus/i.test(q)) {
      state.schema.ordersStatusCheck = "(`OrderStatus` in ('pending','confirmed','shipping','completed','cancelled'))";
      return [{ affectedRows: 0 }];
    }
    if (/^CREATE TABLE IF NOT EXISTS UserCartItems/i.test(q)) {
      state.schema.hasUserCartItemsTable = true;
      return [{ affectedRows: 0 }];
    }

    // --- Users / Auth ---
    if (/^SELECT UserId FROM Users WHERE LOWER\(TRIM\(Email\)\) = LOWER\(\?\)$/i.test(q)) {
      const needle = String(params[0] || '').trim().toLowerCase();
      return [state.users.filter((u) => u.Email.trim().toLowerCase() === needle).map((u) => ({ UserId: u.UserId }))];
    }
    if (/^SELECT UserId FROM Users WHERE LOWER\(Username\) = LOWER\(\?\)$/i.test(q)) {
      const needle = String(params[0] || '').trim().toLowerCase();
      return [state.users.filter((u) => (u.Username || '').trim().toLowerCase() === needle).map((u) => ({ UserId: u.UserId }))];
    }
    if (/^SELECT UserId FROM Users WHERE Role = 'customer'/i.test(q)) {
      const digits = normalizePhoneDigits(params[0]);
      return [state.users.filter((u) => u.Role === 'customer' && normalizePhoneDigits(u.Phone) === digits).map((u) => ({ UserId: u.UserId }))];
    }
    if (/^INSERT INTO Users \(Username, FullName, Email, Phone, PasswordHash, Role, Gender, Status\)/i.test(q)) {
      const [username, fullName, email, phone, passwordHash, gender] = params;
      const row = {
        UserId: state.nextUserId++,
        Username: username,
        FullName: fullName,
        Email: email,
        Phone: phone,
        PasswordHash: passwordHash,
        Role: 'customer',
        Gender: gender || 'Nam',
        Status: 'active',
        AuthProvider: 'local',
        ProviderId: null,
        HasLocalPassword: 1,
        CreatedAt: new Date().toISOString(),
      };
      state.users.push(row);
      return [{ insertId: row.UserId }];
    }
    if (/^INSERT INTO Users \(\s*Username, FullName, Email, Phone, PasswordHash, Role, Gender, Status, AuthProvider, ProviderId, HasLocalPassword/i.test(q)) {
      const [fullName, email, passwordHash, authProvider, providerId] = params;
      const row = {
        UserId: state.nextUserId++,
        Username: null,
        FullName: fullName,
        Email: email,
        Phone: null,
        PasswordHash: passwordHash,
        Role: 'customer',
        Gender: 'Nam',
        Status: 'active',
        AuthProvider: authProvider,
        ProviderId: providerId,
        HasLocalPassword: 0,
        CreatedAt: new Date().toISOString(),
      };
      state.users.push(row);
      return [{ insertId: row.UserId }];
    }
    if (/FROM Users WHERE LOWER\(TRIM\(Email\)\) = LOWER\(\?\) OR \(AuthProvider = \? AND ProviderId = \?\)/i.test(q)) {
      const email = String(params[0] || '').trim().toLowerCase();
      const prov = String(params[1] || '');
      const pid = String(params[2] || '');
      const matched = state.users.filter(
        (u) => u.Email.trim().toLowerCase() === email || (u.AuthProvider === prov && u.ProviderId === pid)
      );
      return [matched];
    }
    if (/^UPDATE Users SET AuthProvider = \?, ProviderId = \?,/i.test(q)) {
      const [prov, pid, fullName, uid] = params;
      const u = state.users.find((x) => x.UserId === Number(uid));
      if (u) {
        u.AuthProvider = prov;
        u.ProviderId = pid;
        if (!u.FullName) u.FullName = fullName;
      }
      return [{ affectedRows: u ? 1 : 0 }];
    }
    if (/^SELECT PasswordHash, HasLocalPassword FROM Users WHERE UserId = \?$/i.test(q)) {
      return [state.users.filter((u) => u.UserId === Number(params[0])).map((u) => ({ PasswordHash: u.PasswordHash, HasLocalPassword: u.HasLocalPassword }))];
    }
    if (/^UPDATE Users SET PasswordHash = \?, HasLocalPassword = 1 WHERE UserId = \?$/i.test(q)) {
      const u = state.users.find((x) => x.UserId === Number(params[1]));
      if (u) {
        u.PasswordHash = params[0];
        u.HasLocalPassword = 1;
      }
      return [{ affectedRows: u ? 1 : 0 }];
    }
    if (/^SELECT \* FROM Users WHERE UserId = \?$/i.test(q)) {
      return [state.users.filter((u) => u.UserId === Number(params[0]))];
    }
    if (/^SELECT UserId(?:, Email)? FROM Users WHERE UserId = \? LIMIT 1$/i.test(q)) {
      return [state.users.filter((u) => u.UserId === Number(params[0])).map((u) => ({ UserId: u.UserId, Email: u.Email }))];
    }
    if (/FROM Users WHERE LOWER\(Email\) = LOWER\(\?\)/i.test(q)) {
      const key = String(params[0] || '').trim().toLowerCase();
      const digits = normalizePhoneDigits(params[2]);
      return [
        state.users.filter(
          (u) =>
            u.Email.trim().toLowerCase() === key ||
            (u.Username && u.Username.trim().toLowerCase() === key) ||
            (digits !== '' && normalizePhoneDigits(u.Phone) === digits)
        ),
      ];
    }
    if (/FROM UserAddresses/i.test(q) || /FROM UserWishlists/i.test(q)) {
      return [[]];
    }

    // --- Products ---
    if (/FROM Products p LEFT JOIN Categories c ON c\.CategoryCode = p\.CategoryCode WHERE p\.ProductId IN/i.test(q)) {
      const ids = new Set(params.map((x) => String(x).toLowerCase()));
      return [state.products.filter((p) => ids.has(p.ProductId.toLowerCase()))];
    }
    if (/SELECT ProductId, Name, PrimaryImage, Price, StockCount, IsActive FROM Products WHERE ProductId = \?/i.test(q)) {
      return [state.products.filter((p) => p.ProductId === params[0])];
    }
    if (/^UPDATE Products SET StockCount = StockCount - \? WHERE ProductId = \?$/i.test(q)) {
      const p = state.products.find((x) => x.ProductId === params[1]);
      if (p) p.StockCount -= Number(params[0]);
      return [{ affectedRows: p ? 1 : 0 }];
    }
    if (/^UPDATE Products SET StockCount = StockCount \+ \? WHERE ProductId = \?$/i.test(q)) {
      const p = state.products.find((x) => x.ProductId === params[1]);
      if (p) p.StockCount += Number(params[0]);
      return [{ affectedRows: p ? 1 : 0 }];
    }

    // --- UserCartItems ---
    if (/FROM UserCartItems WHERE UserId = \?/i.test(q)) {
      const rows = state.cartItems
        .filter((c) => c.UserId === Number(params[0]))
        .sort((a, b) => b.CartItemId - a.CartItemId);
      return [rows];
    }
    if (/^DELETE FROM UserCartItems WHERE UserId = \?$/i.test(q)) {
      state.cartItems = state.cartItems.filter((c) => c.UserId !== Number(params[0]));
      return [{ affectedRows: 1 }];
    }
    if (/^INSERT INTO UserCartItems/i.test(q)) {
      const [userId, productId, variantLabel, productName, productImage, unitPrice, quantity] = params;
      const isMerge = /ON DUPLICATE KEY UPDATE/i.test(q);
      const existing = state.cartItems.find(
        (c) =>
          c.UserId === Number(userId) &&
          c.ProductId.toLowerCase() === String(productId).toLowerCase() &&
          c.VariantLabel.toLowerCase() === String(variantLabel).toLowerCase()
      );
      if (existing && isMerge) {
        existing.ProductName = productName;
        existing.ProductImage = productImage;
        existing.UnitPrice = unitPrice;
        existing.Quantity = Math.min(999, existing.Quantity + Number(quantity));
        existing.UpdatedAt = new Date().toISOString();
        return [{ insertId: existing.CartItemId }];
      }
      const row = {
        CartItemId: state.nextCartItemId++,
        UserId: Number(userId),
        ProductId: productId,
        VariantLabel: variantLabel,
        ProductName: productName,
        ProductImage: productImage,
        UnitPrice: unitPrice,
        Quantity: Number(quantity),
        UpdatedAt: new Date().toISOString(),
      };
      state.cartItems.push(row);
      return [{ insertId: row.CartItemId }];
    }

    // --- Gateways ---
    if (/SELECT DisplayName, IsEnabled FROM PaymentGatewayConfigs WHERE Gateway = \? LIMIT 1/i.test(q)) {
      return [state.gateways.filter((g) => g.Gateway === params[0])];
    }

    // --- Orders & OrderItems ---
    if (/^SELECT OrderId FROM Orders WHERE UPPER\(OrderCode\) = UPPER\(\?\)/i.test(q)) {
      const needle = String(params[0] || '').toUpperCase();
      return [state.orders.filter((o) => o.OrderCode.toUpperCase() === needle).map((o) => ({ OrderId: o.OrderId }))];
    }
    if (/^INSERT INTO Orders /i.test(q)) {
      const [
        OrderCode, UserId, IsGuest, CustomerName, CustomerPhone, CustomerEmail,
        DeliveryMethod, ShippingAddress, PaymentMethod, OrderStatus, OrderSource,
        TotalAmount, StaffName, ConfirmToken, PaymentStatus,
      ] = params;
      const row = {
        OrderId: state.nextOrderId++,
        OrderCode,
        UserId,
        IsGuest,
        CustomerName,
        CustomerPhone,
        CustomerEmail,
        DeliveryMethod,
        ShippingAddress,
        PaymentMethod,
        OrderStatus,
        OrderSource,
        TotalAmount,
        StaffName,
        ConfirmToken,
        CustomerConfirmedAt: null,
        PaymentStatus,
        PaidAt: PaymentStatus === 'paid' ? new Date().toISOString() : null,
        CreatedAt: new Date().toISOString(),
      };
      state.orders.push(row);
      return [{ insertId: row.OrderId }];
    }
    if (/^SELECT \* FROM Orders WHERE OrderId = \?$/i.test(q)) {
      return [state.orders.filter((o) => o.OrderId === Number(params[0]))];
    }
    if (/^SELECT \* FROM Orders WHERE UPPER\(OrderCode\) = \? LIMIT 1 FOR UPDATE$/i.test(q)) {
      const needle = String(params[0] || '').toUpperCase();
      return [state.orders.filter((o) => o.OrderCode.toUpperCase() === needle)];
    }
    if (/^SELECT \* FROM Orders WHERE UPPER\(OrderCode\) = (?:UPPER\()?(\?)\)? OR OrderId = \? LIMIT 1/i.test(q)) {
      const code = String(params[0] || '').toUpperCase();
      const oid = Number(params[1]);
      return [state.orders.filter((o) => o.OrderCode.toUpperCase() === code || o.OrderId === oid)];
    }
    if (/^UPDATE Orders SET OrderStatus = 'confirmed', CustomerConfirmedAt = COALESCE\(CustomerConfirmedAt, UTC_TIMESTAMP\(\)\) WHERE OrderId = \?$/i.test(q)) {
      const o = state.orders.find((x) => x.OrderId === Number(params[0]));
      if (o) {
        o.OrderStatus = 'confirmed';
        if (!o.CustomerConfirmedAt) o.CustomerConfirmedAt = new Date().toISOString();
      }
      return [{ affectedRows: o ? 1 : 0 }];
    }
    if (/^SELECT \* FROM Orders WHERE 1=1/i.test(q)) {
      let rows = [...state.orders];
      if (/AND UserId = \?/i.test(q)) {
        rows = rows.filter((o) => Number(o.UserId) === Number(params[0]));
      }
      return [rows.sort((a, b) => b.OrderId - a.OrderId)];
    }
    if (/^INSERT INTO OrderItems/i.test(q)) {
      const [OrderId, ProductId, ProductName, ProductImage, VariantLabel, UnitPrice, Quantity] = params;
      const row = {
        OrderItemId: state.nextOrderItemId++,
        OrderId,
        ProductId,
        ProductName,
        ProductImage,
        VariantLabel,
        UnitPrice,
        Quantity,
      };
      state.orderItems.push(row);
      return [{ insertId: row.OrderItemId }];
    }
    if (/^SELECT \* FROM OrderItems WHERE OrderItemId = \?$/i.test(q)) {
      return [state.orderItems.filter((i) => i.OrderItemId === Number(params[0]))];
    }
    if (/FROM OrderItems WHERE OrderId IN/i.test(q)) {
      const ids = new Set(params.map(Number));
      return [state.orderItems.filter((i) => ids.has(i.OrderId))];
    }
    if (/FROM OrderItems WHERE OrderId = \?/i.test(q)) {
      return [state.orderItems.filter((i) => i.OrderId === Number(params[0]))];
    }

    // --- Analytics overview ---
    if (/AS pendingOrders/i.test(q)) {
      const totalOrders = state.orders.length;
      const pendingOrders = state.orders.filter((o) => ['pending', 'confirmed'].includes(o.OrderStatus)).length;
      const completedOrders = state.orders.filter((o) => o.OrderStatus === 'completed').length;
      return [[{ totalOrders, pendingOrders, completedOrders, transferRevenue: 0, cashRevenue: 0, collectedRevenue: 0 }]];
    }
    if (/FROM ServiceBookings/i.test(q) && /AS totalBookings/i.test(q)) {
      return [[{ totalBookings: state.bookings.length, upcomingBookings: 0, spaRevenue: 0 }]];
    }
    if (/FROM Products WHERE IsActive = 1 AND StockCount <= 15/i.test(q)) {
      return [state.products.filter((p) => p.IsActive && p.StockCount <= 15)];
    }
    if (/GROUP BY MONTH\(CreatedAt\)/i.test(q) || /GROUP BY COALESCE\(oi\.ProductId/i.test(q)) {
      return [[]];
    }

    // --- ServiceBookings & SpaPackages ---
    if (/^SELECT \* FROM SpaPackages WHERE PackageId = \?$/i.test(q)) {
      return [[{ PackageId: params[0], Name: 'Tắm thảo mộc', Price: 180000, DurationLabel: '45 phút' }]];
    }
    if (/^SELECT StaffName FROM StaffRoster/i.test(q)) {
      return [[{ StaffName: 'Linh Phạm' }]];
    }
    if (/^SELECT DISTINCT StaffName FROM ServiceBookings/i.test(q)) {
      return [[]];
    }
    if (/^SELECT BookingId FROM ServiceBookings WHERE /i.test(q)) {
      const code = String(params[0] || '').toUpperCase();
      return [state.bookings.filter((b) => b.BookingCode.toUpperCase() === code).map((b) => ({ BookingId: b.BookingId }))];
    }
    if (/^INSERT INTO ServiceBookings /i.test(q)) {
      const [
        BookingCode, UserId, PackageId, ServiceName, PetNameOrType,
        BookingDate, TimeSlot, Price, CustomerName, CustomerPhone, StaffName, Note,
      ] = params;
      const row = {
        BookingId: state.nextBookingId++,
        BookingCode,
        UserId,
        PackageId,
        ServiceName,
        PetNameOrType,
        BookingDate,
        TimeSlot,
        Price,
        Status: 'upcoming',
        CustomerName,
        CustomerPhone,
        StaffName,
        Note,
        CreatedAt: new Date().toISOString(),
      };
      state.bookings.push(row);
      return [{ insertId: row.BookingId }];
    }
    if (/^SELECT \* FROM ServiceBookings WHERE BookingId = \?$/i.test(q)) {
      return [state.bookings.filter((b) => b.BookingId === Number(params[0]))];
    }
    if (/^UPDATE ServiceBookings SET Status = 'cancelled' WHERE BookingId = \?$/i.test(q)) {
      const b = state.bookings.find((x) => x.BookingId === Number(params[0]));
      if (b) b.Status = 'cancelled';
      return [{ affectedRows: b ? 1 : 0 }];
    }
    if (/^SELECT \* FROM ServiceBookings WHERE 1=1/i.test(q)) {
      let rows = [...state.bookings];
      if (/AND UserId = \?/i.test(q)) {
        rows = rows.filter((b) => Number(b.UserId) === Number(params[0]));
      }
      return [rows];
    }
    if (/^SELECT \* FROM ServiceBookings WHERE BookingCode = \? OR BookingId = \?/i.test(q)) {
      return [state.bookings.filter((b) => b.BookingCode === params[0] || b.BookingId === Number(params[1]))];
    }

    throw new Error(`Unexpected SQL in comprehensive mock pool: ${q}`);
  }

  return {
    state,
    query: runQuery,
    async getConnection() {
      return {
        query: runQuery,
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
      };
    },
    async close() {},
    async end() {},
  };
}

const mockPool = createComprehensiveMockPool();
const dbPath = require.resolve('../../api/db');
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    mysql: {},
    poolPromise: Promise.resolve(mockPool),
  },
};

const authAndUserRoutes = require('../src/routes/authAndUserRoutes');
const productRoutes = require('../src/routes/productRoutes');
const orderRoutes = require('../src/routes/orderRoutes');
const paymentRoutes = require('../src/routes/paymentRoutes');
const spaAndContactRoutes = require('../src/routes/spaAndContactRoutes');
const cartRoutes = require('../src/routes/cartRoutes');
const errorHandler = require('../src/middlewares/errorHandler');
const { ensureSchema } = require('../src/utils/ensureSchema');
const orderService = require('../src/services/orderService');
const emailService = require('../src/services/emailService');

describe('Auth enforcement, Social OAuth, ChangePassword, Persistent Cart & Order Email Confirmation', () => {
  let server;
  let baseUrl;
  let customerToken;
  let customer2Token;
  let createdOrderCode;
  let createdConfirmToken;
  const realFetch = globalThis.fetch;

  async function req(pathname, { method = 'GET', token = '', body, headers = {} } = {}) {
    const reqHeaders = { Accept: 'application/json', ...headers };
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
    const res = await realFetch(`${baseUrl}${pathname}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data };
  }

  before(async () => {
    process.env.JWT_SECRET = 'test_jwt_secret_2026';
    process.env.APP_PUBLIC_URL = 'http://localhost:5175';
    process.env.API_PUBLIC_URL = 'http://localhost:5000/api';
    process.env.MAIL_DEV_LOG = 'true';
    process.env.GMAIL_USER = '';
    process.env.GMAIL_APP_PASSWORD = '';

    const app = express();
    app.use(express.json());
    app.use('/api', authAndUserRoutes);
    app.use('/api', productRoutes);
    app.use('/api', orderRoutes);
    app.use('/api', paymentRoutes);
    app.use('/api', spaAndContactRoutes);
    app.use('/api', cartRoutes);
    app.use(errorHandler);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const reg1 = await req('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Khách Hàng Một',
        email: 'member1@gmail.com',
        phone: '0901111111',
        password: 'OldPassword123',
      },
    });
    assert.equal(reg1.status, 201);
    customerToken = reg1.data.token;

    const reg2 = await req('/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Khách Hàng Hai',
        email: 'member2@gmail.com',
        phone: '0902222222',
        password: 'Password222',
      },
    });
    assert.equal(reg2.status, 201);
    customer2Token = reg2.data.token;
  });

  after(async () => {
    globalThis.fetch = realFetch;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('1. ensureSchema idempotently adds missing columns, upgrades CHECK constraint, creates UserCartItems, and skips on second run', async () => {
    await ensureSchema(mockPool);
    assert.ok(mockPool.state.schema.usersCols.has('AuthProvider'));
    assert.ok(mockPool.state.schema.usersCols.has('ProviderId'));
    assert.ok(mockPool.state.schema.usersCols.has('HasLocalPassword'));
    assert.ok(mockPool.state.schema.ordersCols.has('ConfirmToken'));
    assert.ok(mockPool.state.schema.ordersCols.has('CustomerConfirmedAt'));
    assert.match(mockPool.state.schema.ordersStatusCheck, /'confirmed'/);
    assert.equal(mockPool.state.schema.hasUserCartItemsTable, true);

    // Second run is a clean no-op
    await ensureSchema(mockPool);
  });

  it('2. Rejects unauthenticated requests (401) across orders, bookings, contact, reviews, payments, cart, and removes lookup endpoints', async () => {
    const protectedEndpoints = [
      ['GET', '/api/orders'],
      ['POST', '/api/orders'],
      ['POST', '/api/orders/PH123/cancel'],
      ['GET', '/api/service-bookings'],
      ['POST', '/api/service-bookings'],
      ['POST', '/api/service-bookings/BK123/cancel'],
      ['POST', '/api/contact-messages'],
      ['POST', '/api/products/prod-rc-mini/reviews'],
      ['PUT', '/api/product-reviews/1'],
      ['DELETE', '/api/product-reviews/1'],
      ['POST', '/api/payments/vnpay/create'],
      ['POST', '/api/payments/momo/create'],
      ['GET', '/api/payments/orders/PH123'],
      ['POST', '/api/payments/orders/PH123/sandbox-complete'],
      ['GET', '/api/cart'],
      ['PUT', '/api/cart'],
      ['POST', '/api/cart/merge'],
      ['DELETE', '/api/cart'],
    ];

    for (const [method, path] of protectedEndpoints) {
      // eslint-disable-next-line no-await-in-loop
      const res = await req(path, { method, body: method !== 'GET' ? {} : undefined });
      assert.equal(res.status, 401, `Expected 401 on ${method} ${path}, got ${res.status}`);
    }

    const oldOrderLookup = await req('/api/orders/lookup?phone=0901111111&orderCode=PH123');
    assert.notEqual(oldOrderLookup.status, 200);
    const oldBookingLookup = await req('/api/service-bookings/lookup?phone=0901111111&bookingCode=BK123');
    assert.notEqual(oldBookingLookup.status, 200);
  });

  it('3. changePassword strictly verifies currentPassword, blocks login with old password (401), allows new password (200)', async () => {
    const badChange = await req('/api/auth/change-password', {
      method: 'PUT',
      token: customerToken,
      body: { currentPassword: 'WrongPassword', newPassword: 'NewPassword123' },
    });
    assert.equal(badChange.status, 400);
    assert.equal(badChange.data.message, 'Mật khẩu hiện tại không chính xác.');

    const goodChange = await req('/api/auth/change-password', {
      method: 'PUT',
      token: customerToken,
      body: { currentPassword: 'OldPassword123', newPassword: 'NewPassword123' },
    });
    assert.equal(goodChange.status, 200);

    const oldLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'member1@gmail.com', password: 'OldPassword123' },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'member1@gmail.com', password: 'NewPassword123' },
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);
  });

  it('4. socialLogin validates env config, verifies Google token, creates/links users, rejects non-Google, and lets user set first local password', async () => {
    process.env.GOOGLE_CLIENT_ID = '';
    const missingGoogleCfg = await req('/api/auth/social', {
      method: 'POST',
      body: { provider: 'google', idToken: 'fake' },
    });
    assert.equal(missingGoogleCfg.status, 400);

    const unsupportedProvider = await req('/api/auth/social', {
      method: 'POST',
      body: { provider: 'facebook', accessToken: 'fake' },
    });
    assert.equal(unsupportedProvider.status, 400);

    process.env.GOOGLE_CLIENT_ID = 'google-client-123.apps.googleusercontent.com';

    globalThis.fetch = async (url, opts) => {
      const s = String(url);
      if (s.startsWith('https://oauth2.googleapis.com/tokeninfo?id_token=')) {
        return new Response(
          JSON.stringify({
            aud: 'google-client-123.apps.googleusercontent.com',
            sub: 'g-sub-999',
            email: 'google.user@gmail.com',
            email_verified: 'true',
            name: 'Google Pet Lover',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return realFetch(url, opts);
    };

    const gRes = await req('/api/auth/social', {
      method: 'POST',
      body: { provider: 'google', idToken: 'valid-google-id-token' },
    });
    assert.equal(gRes.status, 200);
    assert.ok(gRes.data.token);
    assert.equal(gRes.data.user.email, 'google.user@gmail.com');
    assert.equal(gRes.data.user.authProvider, 'google');
    assert.equal(gRes.data.user.hasLocalPassword, false);

    // Social user can set initial password without currentPassword
    const setPass = await req('/api/auth/change-password', {
      method: 'PUT',
      token: gRes.data.token,
      body: { newPassword: 'SocialSetPass99' },
    });
    assert.equal(setPass.status, 200);

    const meAfter = await req('/api/auth/me', { token: gRes.data.token });
    assert.equal(meAfter.data.user.hasLocalPassword, true);

    const localLoginAfter = await req('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'google.user@gmail.com', password: 'SocialSetPass99' },
    });
    assert.equal(localLoginAfter.status, 200);

    // Banned Google user blocked with 403
    const gUserRow = mockPool.state.users.find((u) => u.Email === 'google.user@gmail.com');
    gUserRow.Status = 'banned';
    const gBanned = await req('/api/auth/social', {
      method: 'POST',
      body: { provider: 'google', idToken: 'valid-google-id-token' },
    });
    assert.equal(gBanned.status, 403);
  });

  it('5. Persistent cart supports GET, PUT (latest Products info), POST /merge (sums variants), and DELETE', async () => {
    const empty = await req('/api/cart', { token: customerToken });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.items, []);

    const putRes = await req('/api/cart', {
      method: 'PUT',
      token: customerToken,
      body: {
        items: [
          {
            productId: 'prod-rc-mini',
            name: 'Tampered Name',
            desc: 'ROYAL CANIN · 2 kg',
            price: 1, // Should be overridden by latest Products.Price (389000)
            quantity: 2,
            image: '/bad.jpg',
          },
        ],
      },
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.data.items.length, 1);
    assert.equal(putRes.data.items[0].price, 389000);
    assert.equal(putRes.data.items[0].priceStr, '389.000₫');
    assert.equal(putRes.data.items[0].name, 'Hạt Mini Adult (2 kg)');
    assert.equal(putRes.data.items[0].quantity, 2);
    assert.equal(putRes.data.items[0].category, 'Dinh dưỡng & Pate');

    const mergeRes = await req('/api/cart/merge', {
      method: 'POST',
      token: customerToken,
      body: {
        items: [
          { productId: 'prod-rc-mini', desc: 'ROYAL CANIN · 2 kg', quantity: 3 },
          { productId: 'prod-slow-bowl', desc: 'PETSFRIEND HOME · Size M', quantity: 1 },
        ],
      },
    });
    assert.equal(mergeRes.status, 200);
    assert.equal(mergeRes.data.items.length, 2);
    const mini = mergeRes.data.items.find((i) => i.productId === 'prod-rc-mini');
    assert.equal(mini.quantity, 5);

    const clearRes = await req('/api/cart', {
      method: 'DELETE',
      token: customerToken,
    });
    assert.equal(clearRes.status, 200);
    assert.deepEqual(clearRes.data.items, []);
  });

  it('6. Online order forces req.user.userId, generates confirmToken without leaking it, and confirms via email webhook -> confirmed', async () => {
    const posBlocked = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        customerName: 'Customer POS Attempt',
        customerPhone: '0901111111',
        deliveryMethod: 'pickup',
        paymentMethod: 'cod',
        orderSource: 'pos',
        items: [{ productId: 'prod-rc-mini', quantity: 1 }],
      },
    });
    assert.equal(posBlocked.status, 403);

    const createRes = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 99999, // Must be ignored in favor of req.user.userId
        isGuest: true,
        customerName: 'Khách Hàng Một',
        customerPhone: '0901111111',
        deliveryMethod: 'delivery',
        shippingAddress: '128 Nguyễn Huệ, Quận 1',
        paymentMethod: 'cod',
        orderSource: 'online',
        items: [{ productId: 'prod-rc-mini', quantity: 1 }],
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.order.isGuest, false);
    assert.equal(createRes.data.order.userId, 1);
    assert.equal(createRes.data.order.status, 'pending');
    assert.equal(createRes.data.order.customerConfirmed, false);
    assert.equal(createRes.data.order.ConfirmToken, undefined);
    assert.equal(createRes.data.order.confirmToken, undefined);
    assert.ok(createRes.data.emailConfirmation);
    assert.equal(createRes.data.emailConfirmation.recipientEmail, 'member1@gmail.com');
    assert.equal(createRes.data.emailConfirmation.devConfirmUrl, undefined);

    createdOrderCode = createRes.data.order.orderCode;
    const insertedRow = mockPool.state.orders.find(
      (o) => String(o.OrderCode).toUpperCase() === String(createdOrderCode).toUpperCase()
    );
    createdConfirmToken = insertedRow?.ConfirmToken;
    assert.ok(createdConfirmToken);

    // Other customer cannot list or access member1's order
    const list2 = await req('/api/orders', { token: customer2Token });
    assert.equal(list2.status, 200);
    assert.equal(list2.data.length, 0);

    const otherPayment = await req(`/api/payments/orders/${createdOrderCode}`, {
      token: customer2Token,
    });
    assert.equal(otherPayment.status, 403);

    // Invalid token rejected with 400
    const badGet = await req(
      `/api/orders/confirm-email?orderCode=${createdOrderCode}&token=wrong_token`
    );
    assert.equal(badGet.status, 400);

    const badPost = await req('/api/orders/confirm-email', {
      method: 'POST',
      body: { orderCode: createdOrderCode, token: 'wrong_token' },
    });
    assert.equal(badPost.status, 400);

    // Valid GET confirm-email returns 200 HTML page directly when local frontend target is unreachable (prevents ERR_CONNECTION_REFUSED)
    const fallbackHtmlGet = await req(
      `/api/orders/confirm-email?orderCode=${createdOrderCode}&token=${encodeURIComponent(
        createdConfirmToken
      )}&appUrl=${encodeURIComponent('http://127.0.0.1:59999')}`,
      { headers: { Accept: 'text/html' } }
    );
    assert.equal(fallbackHtmlGet.status, 200);
    assert.match(String(fallbackHtmlGet.data), /Xác nhận đơn hàng/);

    // When a local frontend target is reachable via appUrl, GET confirm-email redirects 302
    const http = require('http');
    const dummyFrontend = http.createServer((_req, r) => {
      r.writeHead(200);
      r.end('ok');
    });
    await new Promise((resolve) => dummyFrontend.listen(0, '127.0.0.1', resolve));
    try {
      const dummyPort = dummyFrontend.address().port;
      const appUrl = `http://127.0.0.1:${dummyPort}`;
      const okGet = await req(
        `/api/orders/confirm-email?orderCode=${createdOrderCode}&token=${encodeURIComponent(createdConfirmToken)}&appUrl=${encodeURIComponent(appUrl)}`
      );
      assert.equal(okGet.status, 302);
      const location = okGet.headers.get('location') || '';
      assert.ok(location.startsWith(`${appUrl}/xac-nhan-don-hang?`));
      assert.match(location, /confirmed=1/);
      assert.match(location, /status=confirmed/);
    } finally {
      await new Promise((resolve) => dummyFrontend.close(resolve));
    }

    // Idempotent POST confirm-email returns 200 + confirmed order
    const okPost = await req('/api/orders/confirm-email', {
      method: 'POST',
      body: { orderCode: createdOrderCode, token: createdConfirmToken },
    });
    assert.equal(okPost.status, 200);
    assert.equal(okPost.data.success, true);
    assert.equal(okPost.data.order.status, 'confirmed');
    assert.equal(okPost.data.order.customerConfirmed, true);
    assert.ok(okPost.data.order.customerConfirmedAt);

    // Analytics overview counts pending + confirmed in pendingOrders
    const overview = await orderService.getAnalyticsOverview();
    assert.equal(overview.orders.pendingOrders, 1);
  });

  it('7. Service bookings force req.user.userId, isolate member lists, and enforce ownership on cancel', async () => {
    const bkRes = await req('/api/service-bookings', {
      method: 'POST',
      token: customerToken,
      body: {
        userId: 99999, // Must be ignored in favor of req.user.userId
        packageId: 'pkg-1',
        petName: 'Milo (Corgi)',
        date: '2026-12-28',
        timeSlot: '09:00 Sáng',
        customerName: 'Khách Hàng Một',
        customerPhone: '0901111111',
      },
    });
    assert.equal(bkRes.status, 201);
    assert.equal(bkRes.data.booking.userId, 1);
    const bookingCode = bkRes.data.booking.bookingCode;

    const list1 = await req('/api/service-bookings', { token: customerToken });
    assert.equal(list1.status, 200);
    assert.equal(list1.data.length, 1);

    const list2 = await req('/api/service-bookings', { token: customer2Token });
    assert.equal(list2.status, 200);
    assert.equal(list2.data.length, 0);

    const cancelByOther = await req(`/api/service-bookings/${bookingCode}/cancel`, {
      method: 'POST',
      token: customer2Token,
    });
    assert.equal(cancelByOther.status, 403);

    const cancelByOwner = await req(`/api/service-bookings/${bookingCode}/cancel`, {
      method: 'POST',
      token: customerToken,
    });
    assert.equal(cancelByOwner.status, 200);
    assert.equal(cancelByOwner.data.booking.status, 'cancelled');
  });

  it('8. emailService sends HTML confirmation with #0667d0 CTA and hides devConfirmUrl when MAIL_DEV_LOG !== true', async () => {
    let sentPayload = null;
    const mockTransport = {
      async sendMail(mail) {
        sentPayload = mail;
        return { messageId: 'msg-1' };
      },
    };

    const prevDevLog = process.env.MAIL_DEV_LOG;
    process.env.MAIL_DEV_LOG = 'false';
    try {
      const res = await emailService.sendOrderConfirmationEmail({
        order: {
          orderCode: 'PH888999',
          customerName: 'Nguyễn An',
          customerPhone: '0909123456',
          customerEmail: 'an@gmail.com',
          shippingAddress: '128 Nguyễn Huệ, Q1',
          paymentMethod: 'COD',
          totalAmount: 389000,
          items: [{ name: 'Hạt Mini Adult', variant: '2 kg', quantity: 1, price: 389000 }],
        },
        confirmToken: 'tok123',
        transportOverride: mockTransport,
      });

      assert.equal(res.sent, true);
      assert.equal(res.recipientEmail, 'an@gmail.com');
      assert.equal(res.devConfirmUrl, undefined);
      assert.ok(sentPayload);
      assert.match(sentPayload.html, /#0667d0/i);
      assert.match(sentPayload.html, /Xác nhận đặt hàng/);
      assert.match(sentPayload.html, /http:\/\/localhost:5000\/api\/orders\/confirm-email\?orderCode=PH888999&amp;token=tok123/);
    } finally {
      process.env.MAIL_DEV_LOG = prevDevLog;
    }
  });

  it('9. normalizes legacy /images paths and scans backend/uploads/products subfolders for gallery', () => {
    const {
      DEFAULT_PRODUCT_IMAGE,
      normalizeProductImagePath,
      buildProductGallery,
    } = require('../src/utils/mappers');

    assert.equal(
      normalizeProductImagePath('/images/products/01-hat-royal-canin-mini-adult/1.jpg'),
      '/uploads/products/01-hat-royal-canin-mini-adult/1.jpg'
    );
    assert.equal(
      normalizeProductImagePath('/images/hero-vet-banner.jpg'),
      '/uploads/products/hero-banners/hero-vet-banner.jpg'
    );
    assert.equal(normalizeProductImagePath('/images/prod-ceramic-bowl.jpg'), DEFAULT_PRODUCT_IMAGE);

    const gallery = buildProductGallery('/uploads/products/01-hat-royal-canin-mini-adult/1.jpg');
    assert.equal(gallery.length, 4);
    assert.ok(gallery.every((u) => u.startsWith('/uploads/products/01-hat-royal-canin-mini-adult/')));
  });
});
