const express = require('express');
const router = express.Router();

router.post('/login', (req, res) => res.json({ token: 'abc' }));
router.get('/me', (req, res) => res.json({ user: 'alice' }));

module.exports = router;
