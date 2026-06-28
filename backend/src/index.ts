import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { db } from './db';
import { seedDatabase } from './db/seeder';

dotenv.config();

// 自動執行測試資料播種
seedDatabase();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// 註冊排程基礎設定 (產線與保養) 路由
import linesRouter from './routes/lines';
app.use('/api/lines', linesRouter);

// 註冊匯入框架路由
import importsRouter from './routes/imports';
app.use('/api/imports', importsRouter);

// 註冊 BOM 路由
import bomRouter from './routes/bom';
app.use('/api/bom', bomRouter);

// 註冊物料路由
import materialsRouter from './routes/materials';
app.use('/api/materials', materialsRouter);

// 註冊 SO 訂單路由
import soRouter from './routes/so';
app.use('/api/so', soRouter);

// 註冊庫存與預計入庫路由
import inventoryRouter from './routes/inventory';
app.use('/api/inventory', inventoryRouter);

// 註冊排程 Job 路由
import scheduleRouter from './routes/schedule';
app.use('/api/schedule', scheduleRouter);

// 測試路由
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', database: 'connected' });
});

// 啟動 Express 伺服器
app.listen(PORT, () => {
  console.log(`Web API server is running on http://localhost:${PORT}`);
});
