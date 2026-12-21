const express = require('express');
const {
  getAllGroups,
  listAdminAssignments,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  getAnalytics,
  getTracking,
} = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Every admin route requires a valid JWT AND role === 'ADMIN'
router.use(authenticate, authorize('ADMIN'));

router.get('/groups', getAllGroups);
router.get('/assignments', listAdminAssignments);
router.post('/assignments', createAssignment);
router.put('/assignments/:id', updateAssignment);
router.delete('/assignments/:id', deleteAssignment);
router.get('/analytics', getAnalytics);
router.get('/tracking', getTracking);

module.exports = router;
