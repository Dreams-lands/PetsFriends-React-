const express = require('express');
const router = express.Router();
const { verifyToken, optionalAuth, requireRole } = require('../middlewares/authMiddleware');
const orderController = require('../controllers/orderController');

// 1. Orders & POS Endpoints (note: /orders/confirm-email MUST precede /orders/:id)
router.get('/orders', verifyToken, orderController.listOrders);
router.get('/orders/confirm-email', orderController.confirmOrderEmailGet);
router.post('/orders/confirm-email', orderController.confirmOrderEmailPost);
router.get('/orders/:id/items', verifyToken, orderController.getOrderItemsByOrderId);
router.get('/orders/:id', verifyToken, orderController.getOrderById);
router.post('/orders', verifyToken, orderController.createOrder);
router.patch(
  '/orders/:id/status',
  optionalAuth,
  requireRole('admin', 'staff'),
  orderController.updateOrderStatus
);
router.post('/orders/:id/cancel', verifyToken, orderController.cancelOrder);
router.delete(
  '/orders/:id',
  optionalAuth,
  requireRole('admin'),
  orderController.deleteOrder
);

// 2. Order Items Admin/Staff Endpoint
router.get(
  '/order-items',
  optionalAuth,
  requireRole('admin', 'staff'),
  orderController.listOrderItems
);

// 3. Analytics Endpoints
router.get(
  '/analytics/overview',
  optionalAuth,
  requireRole('admin', 'staff'),
  orderController.getAnalyticsOverview
);
router.get(
  '/analytics/daily',
  optionalAuth,
  requireRole('admin', 'staff'),
  orderController.getAnalyticsDaily
);
router.get(
  '/analytics/period',
  optionalAuth,
  requireRole('admin', 'staff'),
  orderController.getAnalyticsPeriod
);

module.exports = router;
