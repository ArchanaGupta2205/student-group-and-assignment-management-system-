const express = require('express');
const {
  createGroup,
  getMyGroups,
  addGroupMember,
  removeGroupMember,
} = require('../controllers/groupController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// All group routes require a valid JWT and STUDENT role
router.use(authenticate, authorize('STUDENT'));

router.post('/', createGroup);
router.get('/my', getMyGroups);
router.post('/:groupId/members', addGroupMember);
router.delete('/:groupId/members/:memberId', removeGroupMember);

module.exports = router;
