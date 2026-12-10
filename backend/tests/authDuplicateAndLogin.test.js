const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { normalizePhoneDigits } = require('../src/utils/mappers');

function createMockPool() {
  const users = [];
  let nextUserId = 1;
  let forceInsertDupEntry = false;

  return {
    setForceInsertDupEntry(val) {
      forceInsertDupEntry = Boolean(val);
    },
    async query(sql, params = []) {
      const q = String(sql).replace(/\s+/g, ' ').trim();

      if (/^SELECT UserId FROM Users WHERE LOWER\((?:TRIM\()?Email\)?\) = LOWER\(\?\)$/i.test(q)) {
        const needle = String(params[0] || '').trim().toLowerCase();
        return [
          users
            .filter((u) => u.Email.trim().toLowerCase() === needle)
            .map((u) => ({ UserId: u.UserId })),
        ];
      }

      if (/^SELECT UserId FROM Users WHERE LOWER\(Username\) = LOWER\(\?\)$/i.test(q)) {
        const needle = String(params[0] || '').trim().toLowerCase();
        return [
          users
            .filter((u) => (u.Username || '').trim().toLowerCase() === needle)
            .map((u) => ({ UserId: u.UserId })),
        ];
      }

      if (/^SELECT UserId FROM Users WHERE Role = 'customer' AND /i.test(q)) {
        const digits = normalizePhoneDigits(params[0]);
        return [
          users
            .filter((u) => u.Role === 'customer' && normalizePhoneDigits(u.Phone) === digits)
            .map((u) => ({ UserId: u.UserId })),
        ];
      }

      if (/^INSERT INTO Users /i.test(q)) {
        const [username, fullName, email, phone, passwordHash, gender] = params;
        if (
          forceInsertDupEntry ||
          users.some((u) => u.Email.trim().toLowerCase() === String(email).trim().toLowerCase())
        ) {
          const err = new Error(`Duplicate entry '${email}' for key 'Users.Email'`);
          err.code = 'ER_DUP_ENTRY';
          err.errno = 1062;
          throw err;
        }
        const row = {
          UserId: nextUserId++,
          Username: username,
          FullName: fullName,
          Email: email,
          Phone: phone,
          PasswordHash: passwordHash,
          Role: 'customer',
          Gender: gender || 'Nam',
          Status: 'active',
          CreatedAt: new Date().toISOString(),
        };
        users.push(row);
        return [{ insertId: row.UserId }];
      }

      if (/^SELECT \* FROM Users WHERE UserId = \?$/i.test(q)) {
        return [users.filter((u) => u.UserId === Number(params[0]))];
      }

      if (/FROM Users WHERE LOWER\(Email\) = LOWER\(\?\)/i.test(q)) {
        const key = String(params[0] || '').trim().toLowerCase();
        const digits = normalizePhoneDigits(params[2]);
        const matched = users.filter(
          (u) =>
            u.Email.trim().toLowerCase() === key ||
            (u.Username && u.Username.trim().toLowerCase() === key) ||
            (digits !== '' && normalizePhoneDigits(u.Phone) === digits)
        );
        return [matched];
      }

      if (/FROM Users WHERE Email = \?$/i.test(q)) {
        const key = String(params[0] || '').trim().toLowerCase();
        return [
          users
            .filter((u) => u.Email.trim().toLowerCase() === key)
            .map((u) => ({
              id: u.UserId,
              name: u.FullName,
              email: u.Email,
              role: u.Role,
              passwordHash: u.PasswordHash,
            })),
        ];
      }

      if (/FROM UserAddresses/i.test(q) || /FROM UserWishlists/i.test(q)) {
        return [[]];
      }

      throw new Error(`Unexpected SQL in mock pool: ${q}`);
    },
    async close() {},
    async end() {},
  };
}

const mockPool = createMockPool();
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
const errorHandler = require('../src/middlewares/errorHandler');
const authService = require('../src/services/authService');

describe('Auth duplicate email & wrong credentials standardization', () => {
  let server;
  let baseUrl;

  async function request(pathname, body) {
    const res = await fetch(`${baseUrl}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api', authAndUserRoutes);
    app.use(errorHandler);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers first customer with khoa.test@gmail.com -> 201 OK + token', async () => {
    const { status, data } = await request('/api/auth/register', {
      fullName: 'Khoa Test',
      email: 'khoa.test@gmail.com',
      phone: '0901234567',
      password: 'Password123',
    });

    assert.equal(status, 201);
    assert.ok(data.token && typeof data.token === 'string');
    assert.equal(data.user.email, 'khoa.test@gmail.com');
  });

  it('rejects duplicate Gmail (exact, uppercase, trimmed spaces, different or same phone) with 409 "Email đã tồn tại"', async () => {
    const cases = [
      { fullName: 'Dup Exact', email: 'khoa.test@gmail.com', phone: '0902222222', password: 'Password123' },
      { fullName: 'Dup Upper', email: 'KHOA.TEST@GMAIL.COM', phone: '0903333333', password: 'Password123' },
      { fullName: 'Dup Spaces', email: '  KHOA.TEST@GMAIL.COM  ', phone: '0904444444', password: 'Password123' },
      { fullName: 'Dup Same Phone', email: '  khoa.test@gmail.com ', phone: '0901234567', password: 'Password123' },
    ];

    for (const payload of cases) {
      // eslint-disable-next-line no-await-in-loop
      const { status, data } = await request('/api/auth/register', payload);
      assert.equal(status, 409);
      assert.equal(data.message, 'Email đã tồn tại');
    }
  });

  it('still checks phone uniqueness when email is not duplicated', async () => {
    const { status, data } = await request('/api/auth/register', {
      fullName: 'Different Email Same Phone',
      email: 'other.test@gmail.com',
      phone: '0901234567',
      password: 'Password123',
    });

    assert.equal(status, 409);
    assert.notEqual(data.message, 'Email đã tồn tại');
  });

  it('returns 401 "Email hoặc mật khẩu sai" for non-existent email or wrong password', async () => {
    const noUser = await request('/api/auth/login', {
      identifier: 'notfound@gmail.com',
      password: 'Password123',
    });
    assert.equal(noUser.status, 401);
    assert.equal(noUser.data.message, 'Email hoặc mật khẩu sai');

    const wrongPass = await request('/api/auth/login', {
      identifier: 'khoa.test@gmail.com',
      password: 'WrongPassword',
    });
    assert.equal(wrongPass.status, 401);
    assert.equal(wrongPass.data.message, 'Email hoặc mật khẩu sai');

    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret';
    await assert.rejects(
      () => authService.login({ email: 'khoa.test@gmail.com', password: 'WrongPassword' }),
      (err) => err.status === 401 && err.message === 'Email hoặc mật khẩu sai'
    );
  });

  it('returns 200 for login with correct email (case/space-insensitive) or phone + password', async () => {
    const byEmail = await request('/api/auth/login', {
      identifier: '  KHOA.TEST@GMAIL.COM  ',
      password: 'Password123',
    });
    assert.equal(byEmail.status, 200);
    assert.ok(byEmail.data.token);

    const byPhone = await request('/api/auth/login', {
      identifier: '0901234567',
      password: 'Password123',
    });
    assert.equal(byPhone.status, 200);
    assert.ok(byPhone.data.token);
  });

  it('maps ER_DUP_ENTRY via errorHandler to 409 "Email đã tồn tại" for Email and "Dữ liệu đã tồn tại" otherwise', async () => {
    mockPool.setForceInsertDupEntry(true);
    try {
      const { status, data } = await request('/api/auth/register', {
        fullName: 'Race Dup Email',
        email: 'race.dup@gmail.com',
        phone: '0905555555',
        password: 'Password123',
      });
      assert.equal(status, 409);
      assert.equal(data.message, 'Email đã tồn tại');
    } finally {
      mockPool.setForceInsertDupEntry(false);
    }

    let resStatus = null;
    let resBody = null;
    const mockRes = {
      status(code) {
        resStatus = code;
        return this;
      },
      json(body) {
        resBody = body;
        return this;
      },
    };
    errorHandler(
      { code: 'ER_DUP_ENTRY', errno: 1062, message: "Duplicate entry 'PH001' for key 'Orders.OrderCode'" },
      {},
      mockRes,
      () => {}
    );
    assert.equal(resStatus, 409);
    assert.equal(resBody.message, 'Dữ liệu đã tồn tại');
  });
});
