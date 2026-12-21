const express = require('express');
const {
  confirmSubmission,
  getGroupSubmissions,
} = require('../controllers/submissionController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.post('/confirm', authorize('STUDENT'), confirmSubmission);
router.get('/group/:groupId', getGroupSubmissions);

module.exports = router;
