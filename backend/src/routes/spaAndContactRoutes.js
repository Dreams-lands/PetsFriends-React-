const express = require('express');
const router = express.Router();
const { verifyToken, optionalAuth, requireRole } = require('../middlewares/authMiddleware');
const spaAndContactController = require('../controllers/spaAndContactController');

// 1. Spa Packages (SpaPackages)
router.get('/spa-packages', spaAndContactController.listSpaPackages);
router.get('/spa-packages/:id', spaAndContactController.getSpaPackageById);
router.post(
  '/spa-packages',
  optionalAuth,
  requireRole('admin'),
  spaAndContactController.createSpaPackage
);
router.put(
  '/spa-packages/:id',
  optionalAuth,
  requireRole('admin'),
  spaAndContactController.updateSpaPackage
);
router.delete(
  '/spa-packages/:id',
  optionalAuth,
  requireRole('admin'),
  spaAndContactController.deleteSpaPackage
);

// 2. Service Bookings (ServiceBookings)
router.get('/service-bookings', verifyToken, spaAndContactController.listServiceBookings);
router.get('/service-bookings/:id', verifyToken, spaAndContactController.getServiceBookingById);
router.post(
  '/service-bookings',
  verifyToken,
  spaAndContactController.createServiceBooking
);
router.put(
  '/service-bookings/:id',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.updateServiceBooking
);
router.patch(
  '/service-bookings/:id',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.updateServiceBooking
);
router.patch(
  '/service-bookings/:id/status',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.updateServiceBooking
);
router.patch(
  '/service-bookings/:id/assign-staff',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.updateServiceBooking
);
router.post(
  '/service-bookings/:id/cancel',
  verifyToken,
  spaAndContactController.cancelServiceBooking
);
router.delete(
  '/service-bookings/:id',
  optionalAuth,
  requireRole('admin'),
  spaAndContactController.deleteServiceBooking
);

// 3. Contact Messages (ContactMessages)
router.get(
  '/contact-messages',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.listContactMessages
);
router.get(
  '/contact-messages/:id',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.getContactMessageById
);
router.post('/contact-messages', verifyToken, spaAndContactController.createContactMessage);
router.patch(
  '/contact-messages/:id/status',
  optionalAuth,
  requireRole('admin', 'staff'),
  spaAndContactController.updateContactMessageStatus
);
router.delete(
  '/contact-messages/:id',
  optionalAuth,
  requireRole('admin'),
  spaAndContactController.deleteContactMessage
);

module.exports = router;
