const express = require('express');
const app = express();
const itemsRouter = require('./routes/items');

// Mounted twice at the exact same prefix
app.use('/api/items', itemsRouter);
app.use('/api/items', itemsRouter);

app.listen(3000);
