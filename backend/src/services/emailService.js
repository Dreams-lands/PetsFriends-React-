const nodemailer = require('nodemailer');
const { formatCurrency } = require('../utils/mappers');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getApiPublicUrl() {
  const raw = String(
    process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}/api`
  )
    .trim()
    .replace(/\/+$/, '');
  return raw.endsWith('/api') ? raw : `${raw}/api`;
}

function getAppPublicUrl() {
  return String(process.env.APP_PUBLIC_URL || 'http://localhost:5175')
    .trim()
    .replace(/\/+$/, '');
}

function validateSafeRedirectOrigin(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const configured = getAppPublicUrl();
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    const isKnownProd =
      parsed.origin === configured ||
      host === 'petsfriend.online' ||
      host.endsWith('.petsfriend.online') ||
      host.endsWith('.netlify.app');
    if (!isLocal && !isKnownProd) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function resolveSmtpConfig() {
  const gmailUser = String(process.env.GMAIL_USER || '').trim();
  const gmailPass = String(process.env.GMAIL_APP_PASSWORD || '').trim();
  const smtpHost = String(process.env.SMTP_HOST || (gmailUser ? 'smtp.gmail.com' : '')).trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = String(process.env.SMTP_USER || gmailUser).trim();
  const smtpPass = String(process.env.SMTP_PASS || gmailPass).trim();

  return {
    smtpHost,
    smtpPort: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 587,
    smtpUser,
    smtpPass,
  };
}

function buildOrderConfirmationHtml({ order, confirmUrl }) {
  const itemsHtml = (Array.isArray(order.items) ? order.items : [])
    .map((item) => {
      const unitPrice = Number(item.price || 0);
      const qty = Number(item.quantity || 1);
      const lineTotal = unitPrice * qty;
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #eef2f7;color:#17324d;font-size:14px;">
            <strong>${escapeHtml(item.name)}</strong>
            ${item.variant ? `<div style="font-size:12px;color:#52657a;">Phân loại: ${escapeHtml(item.variant)}</div>` : ''}
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #eef2f7;text-align:center;color:#17324d;font-size:14px;">x${qty}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #eef2f7;text-align:right;color:#17324d;font-size:14px;font-weight:600;">${escapeHtml(formatCurrency(lineTotal))}</td>
        </tr>
      `;
    })
    .join('');

  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background:#f4f7fb;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#17324d;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #dfe6f0;overflow:hidden;">
    <div style="background:#0667d0;color:#ffffff;padding:24px 28px;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">PetsFriend Store & Spa</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">Xác nhận đơn hàng #${escapeHtml(order.orderCode)}</h1>
    </div>
    <div style="padding:24px 28px;">
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">
        Xin chào <strong>${escapeHtml(order.customerName || 'Quý khách')}</strong>,<br/>
        Cảm ơn bạn đã đặt hàng tại <strong>PetsFriend</strong>. Vui lòng nhấn nút bên dưới để xác nhận đơn hàng của bạn.
      </p>

      <div style="background:#f8fafd;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:20px;font-size:13px;line-height:1.6;">
        <div><strong>Mã đơn hàng:</strong> #${escapeHtml(order.orderCode)}</div>
        <div><strong>Số điện thoại:</strong> ${escapeHtml(order.customerPhone)}</div>
        <div><strong>Địa chỉ nhận hàng:</strong> ${escapeHtml(order.shippingAddress)}</div>
        <div><strong>Phương thức thanh toán:</strong> ${escapeHtml(order.paymentMethod)}</div>
      </div>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <thead>
          <tr style="background:#eff5ff;color:#0667d0;font-size:12px;text-transform:uppercase;">
            <th style="padding:10px 8px;text-align:left;">Sản phẩm</th>
            <th style="padding:10px 8px;text-align:center;">SL</th>
            <th style="padding:10px 8px;text-align:right;">Thành tiền</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>

      <div style="text-align:right;font-size:16px;margin-bottom:24px;">
        Tổng thanh toán: <strong style="color:#0667d0;font-size:18px;">${escapeHtml(formatCurrency(order.totalAmount))}</strong>
      </div>

      <div style="text-align:center;margin:28px 0;">
        <a href="${escapeHtml(confirmUrl)}"
           style="display:inline-block;background-color:#0667d0;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:12px;">
          Xác nhận đặt hàng
        </a>
      </div>

      <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
        Nếu nút không hoạt động, vui lòng mở liên kết sau trên trình duyệt:<br/>
        <a href="${escapeHtml(confirmUrl)}" style="color:#0667d0;word-break:break-all;">${escapeHtml(confirmUrl)}</a>
      </p>
    </div>
  </div>
</body>
</html>`;
}

async function sendOrderConfirmationEmail({
  order,
  confirmToken,
  clientAppUrl = null,
  transportOverride = null,
}) {
  const recipientEmail = String(order?.customerEmail || '').trim();
  const isDevLog = String(process.env.MAIL_DEV_LOG || '').toLowerCase() === 'true';

  if (!recipientEmail || !isValidEmail(recipientEmail)) {
    return {
      sent: false,
      recipientEmail: recipientEmail || null,
      error: 'Đơn hàng không có email hợp lệ để gửi xác nhận.',
    };
  }

  const safeClientOrigin = validateSafeRedirectOrigin(clientAppUrl);
  const defaultOrigin = getAppPublicUrl();
  const appUrlSuffix =
    safeClientOrigin && safeClientOrigin !== defaultOrigin
      ? `&appUrl=${encodeURIComponent(safeClientOrigin)}`
      : '';
  const confirmUrl = `${getApiPublicUrl()}/orders/confirm-email?orderCode=${encodeURIComponent(
    order.orderCode
  )}&token=${encodeURIComponent(confirmToken)}${appUrlSuffix}`;

  const cfg = resolveSmtpConfig();
  if (!transportOverride && (!cfg.smtpHost || !cfg.smtpUser || !cfg.smtpPass)) {
    if (isDevLog) {
      console.info(
        `[MAIL_DEV_LOG] Order #${order.orderCode} -> ${recipientEmail} | Confirm URL: ${confirmUrl}`
      );
    }
    return {
      sent: false,
      recipientEmail,
      error: 'Chưa cấu hình tài khoản Gmail SMTP (GMAIL_USER / GMAIL_APP_PASSWORD).',
    };
  }

  try {
    const transporter =
      transportOverride ||
      nodemailer.createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpPort === 465,
        auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
        connectionTimeout: 6000,
        greetingTimeout: 6000,
        socketTimeout: 8000,
      });

    await transporter.sendMail({
      from: `"PetsFriend" <${cfg.smtpUser || 'no-reply@petsfriend.vn'}>`,
      to: recipientEmail,
      subject: `[PetsFriend] Xác nhận đơn hàng #${order.orderCode}`,
      html: buildOrderConfirmationHtml({ order, confirmUrl }),
      text: `Xác nhận đơn hàng #${order.orderCode} tại PetsFriend.\nTổng tiền: ${formatCurrency(
        order.totalAmount
      )}\nNhấn vào liên kết để xác nhận đặt hàng: ${confirmUrl}`,
    });

    if (isDevLog) {
      console.info(
        `[MAIL_DEV_LOG] Email sent for #${order.orderCode} -> ${recipientEmail} | Confirm URL: ${confirmUrl}`
      );
    }

    return {
      sent: true,
      recipientEmail,
    };
  } catch (err) {
    console.warn('[emailService] Failed to send confirmation email:', err?.message || err);
    return {
      sent: false,
      recipientEmail,
      error: err?.message || 'Không thể gửi email xác nhận đơn hàng.',
    };
  }
}

module.exports = {
  escapeHtml,
  getApiPublicUrl,
  getAppPublicUrl,
  validateSafeRedirectOrigin,
  buildOrderConfirmationHtml,
  sendOrderConfirmationEmail,
};
