const express = require('express');
const {
  getAssignments,
  getAssignmentById,
} = require('../controllers/assignmentController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', getAssignments);
router.get('/:id', getAssignmentById);

module.exports = router;
