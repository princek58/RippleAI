const express = require('express');

const router = express.Router();
router.get('/stats', (req, res) => {
  res.json({ users: 50 });
});

module.exports = router;

