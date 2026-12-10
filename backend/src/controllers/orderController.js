const net = require('net');
const orderService = require('../services/orderService');
const emailService = require('../services/emailService');

const ORDER_STATUS_VI_LABELS = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao hàng',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
};

function isLocalOriginReachable(originUrl) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(originUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'localhost' && host !== '127.0.0.1') {
        resolve(true);
        return;
      }
      const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
      const socket = net.createConnection({ host, port });
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(200);
      socket.once('connect', () => done(true));
      socket.once('timeout', () => done(false));
      socket.once('error', () => done(false));
    } catch {
      resolve(false);
    }
  });
}

function sendError(res, err) {
  const statusCode = err?.statusCode || 500;
  return res.status(statusCode).json({
    message: err?.message || 'Lỗi máy chủ nội bộ.',
  });
}

async function listOrders(req, res) {
  try {
    const orders = await orderService.listOrders(req.query, req.user || null);
    return res.status(200).json(orders);
  } catch (err) {
    return sendError(res, err);
  }
}

async function getOrderById(req, res) {
  try {
    const order = await orderService.getOrderById(req.params.id, req.user || null);
    return res.status(200).json(order);
  } catch (err) {
    return sendError(res, err);
  }
}

async function getOrderItemsByOrderId(req, res) {
  try {
    const items = await orderService.getOrderItemsByOrderId(
      req.params.id,
      req.user || null
    );
    return res.status(200).json(items);
  } catch (err) {
    return sendError(res, err);
  }
}

async function createOrder(req, res) {
  try {
    const result = await orderService.createOrder(req.body, req.user || null);
    return res.status(201).json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

function renderConfirmHtmlPage({ success, order, message, targetAppUrl }) {
  const appUrl = targetAppUrl || emailService.getAppPublicUrl();
  const title = success
    ? `Xác nhận đơn hàng #${order?.orderCode || ''} thành công`
    : 'Không thể xác nhận đơn hàng';
  const accent = success ? '#0667d0' : '#dc2626';
  const statusLabel = order?.status
    ? ORDER_STATUS_VI_LABELS[order.status] || 'Đã xác nhận'
    : 'Đã xác nhận';
  const confirmUrlQuery = order?.orderCode
    ? `?orderCode=${encodeURIComponent(order.orderCode)}&confirmed=1&status=${encodeURIComponent(
        order.status || 'confirmed'
      )}`
    : '';
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${emailService.escapeHtml(title)} - PetsFriend</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4f7fb;font-family:system-ui,-apple-system,sans-serif;padding:16px;color:#17324d;">
  <div style="max-width:440px;width:100%;background:#fff;border:1px solid #dfe6f0;border-radius:20px;overflow:hidden;box-shadow:0 12px 32px rgba(23,50,77,.08);text-align:center;">
    <div style="background:${accent};color:#fff;padding:22px 24px;">
      <h1 style="margin:0;font-size:18px;">${emailService.escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;">${emailService.escapeHtml(message)}</p>
      ${order ? `<p style="margin:0 0 18px;font-size:13px;color:#52657a;">Mã đơn: <strong>#${emailService.escapeHtml(order.orderCode)}</strong> · Trạng thái: <strong>${emailService.escapeHtml(statusLabel)}</strong></p>` : ''}
      <a href="${emailService.escapeHtml(appUrl)}/xac-nhan-don-hang${confirmUrlQuery}" style="display:inline-block;background:#0667d0;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px;font-size:14px;">Quay lại PetsFriend</a>
    </div>
  </div>
</body>
</html>`;
}

async function confirmOrderEmailGet(req, res) {
  const orderCode = req.query?.orderCode || req.query?.code || '';
  const token = req.query?.token || '';
  const raw = String(req.query?.raw || '') === '1';
  const accept = String(req.headers?.accept || '');
  const targetAppUrl =
    emailService.validateSafeRedirectOrigin(req.query?.appUrl) ||
    emailService.getAppPublicUrl();

  try {
    const result = await orderService.confirmOrderEmail({ orderCode, token });
    const canRedirect = !raw && (await isLocalOriginReachable(targetAppUrl));
    if (!canRedirect) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        renderConfirmHtmlPage({
          success: true,
          order: result.order,
          message: result.message,
          targetAppUrl,
        })
      );
    }
    const redirectUrl = `${targetAppUrl}/xac-nhan-don-hang?orderCode=${encodeURIComponent(
      result.order.orderCode
    )}&confirmed=1&status=${encodeURIComponent(result.order.status)}`;
    return res.redirect(302, redirectUrl);
  } catch (err) {
    const statusCode = err?.statusCode || 400;
    const message = err?.message || 'Không thể xác nhận đơn hàng.';
    const wantsHtml = raw || accept.includes('text/html');
    if (raw) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(statusCode).send(
        renderConfirmHtmlPage({ success: false, order: null, message, targetAppUrl })
      );
    }
    if (wantsHtml && (await isLocalOriginReachable(targetAppUrl))) {
      return res.redirect(
        302,
        `${targetAppUrl}/xac-nhan-don-hang?orderCode=${encodeURIComponent(
          String(orderCode || '')
        )}&confirmed=0&error=${encodeURIComponent(message)}`
      );
    }
    if (wantsHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(statusCode).send(
        renderConfirmHtmlPage({ success: false, order: null, message, targetAppUrl })
      );
    }
    return res.status(statusCode).json({ success: false, message });
  }
}

async function confirmOrderEmailPost(req, res) {
  try {
    const body = req.body || {};
    const result = await orderService.confirmOrderEmail({
      orderCode: body.orderCode || body.code || req.query?.orderCode,
      token: body.token || req.query?.token,
    });
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      message: err?.message || 'Không thể xác nhận đơn hàng.',
    });
  }
}

async function updateOrderStatus(req, res) {
  try {
    const updatedOrder = await orderService.updateOrderStatus(
      req.params.id,
      req.body
    );
    return res.status(200).json(updatedOrder);
  } catch (err) {
    return sendError(res, err);
  }
}

async function cancelOrder(req, res) {
  try {
    const phone = (req.body && req.body.phone) || (req.query && req.query.phone) || '';
    const result = await orderService.cancelOrder(req.params.id, {
      requester: req.user || null,
      phone,
    });
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

async function deleteOrder(req, res) {
  try {
    const result = await orderService.deleteOrder(req.params.id);
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

async function listOrderItems(req, res) {
  try {
    const items = await orderService.listOrderItems(req.query);
    return res.status(200).json(items);
  } catch (err) {
    return sendError(res, err);
  }
}

async function getAnalyticsOverview(req, res) {
  try {
    const overview = await orderService.getAnalyticsOverview();
    return res.status(200).json(overview);
  } catch (err) {
    return sendError(res, err);
  }
}

async function getAnalyticsDaily(req, res) {
  try {
    const daily = await orderService.getAnalyticsDaily(req.query);
    return res.status(200).json(daily);
  } catch (err) {
    return sendError(res, err);
  }
}

async function getAnalyticsPeriod(req, res) {
  try {
    const periodStats = await orderService.getAnalyticsPeriod(req.query);
    return res.status(200).json(periodStats);
  } catch (err) {
    return sendError(res, err);
  }
}

module.exports = {
  listOrders,
  getOrderById,
  getOrderItemsByOrderId,
  createOrder,
  confirmOrderEmailGet,
  confirmOrderEmailPost,
  updateOrderStatus,
  cancelOrder,
  deleteOrder,
  listOrderItems,
  getAnalyticsOverview,
  getAnalyticsDaily,
  getAnalyticsPeriod,
};
