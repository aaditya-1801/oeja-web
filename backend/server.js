import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import morgan from 'morgan';
import http from 'http'; // Required for Socket.io
import connectDB from './config/db.js';
import appRoutes from './routes/index.js';
import { initSocket } from './sockets/index.js'; // sk1 in your architect
import { errorHandler, notFound } from './middleware/error.middleware.js';

// Load environment variables
dotenv.config({ path: '../backend-.env' });

// Connect to MongoDB
connectDB();

const app = express();
app.use(cors()); // allow all origins

// --- MIDDLEWARE ---
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static("uploads"));

// --- ROUTES ---
// Mount all routes from the Master Router (r0)
app.use('/api', appRoutes);

app.get('/', (req, res) => {
  res.send('SwasthSetu API & Real-time Server is running...');
});

// --- ERROR HANDLING ---
app.use(notFound);
app.use(errorHandler);

// --- SERVER & SOCKET INITIALIZATION ---
// Create HTTP server to wrap the Express app
const httpServer = http.createServer(app);

// Initialize Socket.io (sk1)
const io = initSocket(httpServer);

const PORT = process.env.PORT || 5000;

// IMPORTANT: Listen on httpServer, NOT app
httpServer.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  console.log(`Socket.io initialized and listening for events`);
});
