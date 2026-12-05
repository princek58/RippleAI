const express = require('express');
const itemsRouter = require('./routes/items');

const app = express();
app.use('/items', itemsRouter);

app.listen(5000);

