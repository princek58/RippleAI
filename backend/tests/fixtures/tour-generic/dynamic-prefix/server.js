const express = require('express');
const reportsRouter = require('./routes/reports');

const app = express();
const PREFIX = process.env.API_PREFIX || '/v1';
app.use(PREFIX + '/reports', reportsRouter);

app.listen(4000);

