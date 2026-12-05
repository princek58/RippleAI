const express = require('express');
const router = express.Router();

router.get('/unmounted', (req, res) => {
  res.send('unmounted');
});

module.exports = router;

