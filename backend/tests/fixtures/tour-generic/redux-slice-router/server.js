const express = require('express');
const app = express();
const itemsRouter = require('./routes/items');

app.use('/api/items', itemsRouter);

app.listen(3000);
