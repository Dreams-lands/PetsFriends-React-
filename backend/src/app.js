const express = require('express');
const path = require('path');
const cors = require('cors');
require('dotenv').config();
require('./config/db');
const { ensureSchema } = require('./utils/ensureSchema');

ensureSchema().catch((err) => {
  console.warn('[ensureSchema]', err?.message || err);
});

const authAndUserRoutes = require('./routes/authAndUserRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const spaAndContactRoutes = require('./routes/spaAndContactRoutes');
const cartRoutes = require('./routes/cartRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const { requireAuth, requireRole } = require('./middlewares/auth');
const { requirePermission } = require('./middlewares/permission');
const errorHandler = require('./middlewares/errorHandler');

const app = express();
app.use(cors());
app.use(express.json({ limit: '6mb' }));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use('/images', express.static(path.join(__dirname, '../../frontend/public/images')));

app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', message: 'QLThuCung API is running' } });
});

// Routes có sẵn của Backend-Database
app.use('/api', authAndUserRoutes);
app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api', paymentRoutes);
app.use('/api', spaAndContactRoutes);
app.use('/api', cartRoutes);

// Routes mới bổ sung từ khanh-backend
app.use('/api/bookings', requireAuth, requirePermission('appointments'), bookingRoutes);
app.use('/api/dashboard', requireAuth, requireRole('admin', 'staff'), dashboardRoutes);
app.use('/api/settings', requireAuth, requireRole('admin', 'staff'), settingsRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: 'Không tìm thấy đường dẫn' }));
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Backend chay tai http://localhost:${PORT}/api`));