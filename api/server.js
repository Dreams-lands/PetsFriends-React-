const express = require('express');
const path = require('path');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { poolPromise } = require('./db');
const { ensureSchema } = require('../backend/src/utils/ensureSchema');

const schemaReadyPromise = ensureSchema().catch((err) => {
  console.warn('[ensureSchema]', err?.message || err);
});

const authAndUserRoutes = require('../backend/src/routes/authAndUserRoutes');
const productRoutes = require('../backend/src/routes/productRoutes');
const orderRoutes = require('../backend/src/routes/orderRoutes');
const spaAndContactRoutes = require('../backend/src/routes/spaAndContactRoutes');
const paymentRoutes = require('../backend/src/routes/paymentRoutes');
const cartRoutes = require('../backend/src/routes/cartRoutes');

const app = express();
const PORT = process.env.PORT || 5000;
const specPath = path.join(__dirname, 'specs', 'openapi.yaml');

app.use(cors());
app.use(express.json({ limit: '6mb' }));

// Xử lý lỗi cú pháp JSON gửi lên không hợp lệ
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ message: 'Dữ liệu JSON gửi lên không hợp lệ.' });
  }
  return next(err);
});

// Phục vụ ảnh tĩnh tải lên (sản phẩm, v.v.) và thư mục ảnh public của storefront
app.use('/uploads', express.static(path.join(__dirname, '../backend/uploads')));
app.use('/images', express.static(path.join(__dirname, '../frontend/public/images')));

// Swagger UI & OpenAPI JSON
app.get('/openapi.json', (req, res, next) => {
  try {
    const swaggerDocument = YAML.load(specPath);
    res.json(swaggerDocument);
  } catch (err) {
    next(err);
  }
});

app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(null, {
    swaggerOptions: {
      url: '/openapi.json',
    },
  })
);

app.get('/', (req, res) => {
  res.redirect('/api-docs');
});

// Kiểm tra trạng thái kết nối API & MySQL
app.get('/api/health', async (req, res) => {
  try {
    const pool = await poolPromise;
    await pool.query('SELECT 1 AS ok');
    await schemaReadyPromise;
    res.status(200).json({
      status: 'OK',
      uptime: process.uptime(),
      message: 'API & MySQL QLThuCung đang hoạt động tốt!',
    });
  } catch (err) {
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// Gắn đầy đủ các phân hệ RESTful API
app.use('/api', authAndUserRoutes);
app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api', spaAndContactRoutes);
app.use('/api', paymentRoutes);
app.use('/api', cartRoutes);

// Xử lý đường dẫn API không tồn tại
app.use('/api/*', (req, res) => {
  res.status(404).json({ message: `Không tìm thấy đường dẫn ${req.originalUrl}` });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ message: 'Dữ liệu JSON gửi lên không hợp lệ.' });
  }
  return res.status(err.statusCode || 500).json({
    message: err.message || 'Lỗi máy chủ nội bộ.',
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server đang chạy tại: http://localhost:${PORT}`);
    console.log(`Swagger UI: http://localhost:${PORT}/api-docs`);
  });
}

module.exports = app;
