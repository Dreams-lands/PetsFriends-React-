const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/authMiddleware');
const cartService = require('../services/cartService');

function sendCartError(res, err) {
  return res.status(err?.statusCode || 500).json({
    message: err?.message || 'Lỗi xử lý giỏ hàng.',
  });
}

router.get('/cart', verifyToken, async (req, res) => {
  try {
    const items = await cartService.getCart(req.user.userId);
    return res.status(200).json({ items });
  } catch (err) {
    return sendCartError(res, err);
  }
});

router.put('/cart', verifyToken, async (req, res) => {
  try {
    const items = await cartService.saveCart(req.user.userId, req.body?.items);
    return res.status(200).json({ items });
  } catch (err) {
    return sendCartError(res, err);
  }
});

router.post('/cart/merge', verifyToken, async (req, res) => {
  try {
    const items = await cartService.mergeCart(req.user.userId, req.body?.items);
    return res.status(200).json({ items });
  } catch (err) {
    return sendCartError(res, err);
  }
});

router.delete('/cart', verifyToken, async (req, res) => {
  try {
    const items = await cartService.clearCart(req.user.userId);
    return res.status(200).json({ items });
  } catch (err) {
    return sendCartError(res, err);
  }
});

module.exports = router;
