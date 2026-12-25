const express = require('express');
const {
  getCourses,
  getAvailableCourses,
  enrollInCourse,
  createCourse,
  getCourseDetail,
} = require('../controllers/courseController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', getCourses);
router.get('/available', authorize('STUDENT'), getAvailableCourses);
router.post('/enroll', authorize('STUDENT'), enrollInCourse);
router.post('/', authorize('ADMIN'), createCourse);
router.get('/:courseId', getCourseDetail);

module.exports = router;
