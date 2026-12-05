import express from 'express';
import apiRouter from './routes/index.js';

const app = express();
app.use('/api', apiRouter);
app.listen(3000);

