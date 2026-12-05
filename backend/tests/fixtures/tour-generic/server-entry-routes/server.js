const express = require('express');
const app = express();

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/*any', (req, res) => {
  res.status(404).json({ error: 'not found' });
});

app.listen(3000);

