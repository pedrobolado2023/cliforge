require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const uploadRoutes = require('./routes/upload');
const processRoutes = require('./routes/process');
const clipsRoutes = require('./routes/clips');
const publishRoutes = require('./routes/publish');
const authRoutes = require('./routes/auth');
const downloadRoutes = require('./routes/download');
const schedulerRoutes = require('./routes/scheduler');
const schedulerService = require('./services/scheduler');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 1e9 // 1GB for socket messages
});

// Make io available globally for emitting progress
global.io = io;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

// Ensure required directories exist
const dirs = ['uploads', 'output'].map(d =>
  path.join(__dirname, '..', d)
);
dirs.forEach(d => { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); });

// Routes
app.use('/api/upload', uploadRoutes);
app.use('/api/process', processRoutes);
app.use('/api/clips', clipsRoutes);
app.use('/api/publish', publishRoutes);
app.use('/auth', authRoutes);
app.use('/api/download', downloadRoutes);
app.use('/api/scheduler', schedulerRoutes);

// Prevent 404 for favicon
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Serve output videos statically
app.use('/output', express.static(path.join(__dirname, '../output')));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    name: 'ClipForge AI',
    timestamp: new Date().toISOString()
  });
});

// Socket.IO connection
io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  socket.on('join-job', (jobId) => {
    socket.join(`job-${jobId}`);
    console.log(`[Socket] Client ${socket.id} joined job room: ${jobId}`);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('\n🎬 ======================================');
  console.log('   ClipForge AI — Server Started');
  console.log(`   http://localhost:${PORT}`);
  console.log('========================================\n');

  // Start the background scheduler
  schedulerService.startScheduler();
});

module.exports = { app, io };
