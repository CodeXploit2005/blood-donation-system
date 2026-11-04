import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { HOSPITAL_NAME } from './config/hospital';
import authRoutes from './routes/authRoutes';
import eventRoutes from './routes/eventRoutes';
import registrationRoutes from './routes/registrationRoutes';
import checkinRoutes from './routes/checkinRoutes';
import reportRoutes from './routes/reportRoutes';
import userRoutes from './routes/userRoutes';
import { notFoundMiddleware, errorMiddleware } from './middleware/errorMiddleware';

const app: Application = express();

// Middlewares
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow local development ports and requests without origin (like Postman / mobile)
      callback(null, true);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Public API landing endpoint
app.get('/', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'API Nhịp Sống đang hoạt động. Truy cập giao diện ứng dụng tại link Vercel.',
    service: 'Blood Donation System API',
    health: '/api/health',
  });
});

// Health check endpoint
app.get('/api/health', (req: Request, res: Response) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'healthy' : 'unavailable',
    service: 'Blood Donation System API',
    hospital: HOSPITAL_NAME,
    database: databaseConnected ? 'connected' : 'unavailable',
    revision: process.env.RENDER_GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA || process.env.APP_REVISION || 'local',
    time: new Date().toISOString(),
  });
});

// API Routes Mounting
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/registrations', registrationRoutes);
app.use('/api/checkin', checkinRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/users', userRoutes);

// Catch 404 and Global Error Handlers
app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
