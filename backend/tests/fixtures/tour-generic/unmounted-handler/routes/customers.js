const express = require('express');

const router = express.Router();
router.get('/profile', (req, res) => {
  res.json({ name: 'Alice' });
});

module.exports = router;

