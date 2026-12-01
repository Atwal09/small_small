const { Server } = require('socket.io');
const { verifyToken } = require('./auth');

let ioInstance = null;

function initSocketIo(httpServer, corsOrigin) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: corsOrigin || '*',
      methods: ['GET', 'POST'],
    },
  });

  ioInstance.use((socket, next) => {
    const token =
      socket.handshake.auth?.token || socket.handshake.query?.token || '';
    const payload = verifyToken(String(token));
    if (!payload || !payload.userId) {
      return next(new Error('Unauthorized'));
    }
    socket.userId = payload.userId;
    next();
  });

  ioInstance.on('connection', (socket) => {
    const userRoom = `user:${socket.userId}`;
    socket.join(userRoom);
    socket.emit('connected', { userId: socket.userId });

    socket.on('typing:start', ({ recipientId, conversationId }) => {
      if (recipientId) {
        ioInstance.to(`user:${recipientId}`).emit('typing:start', {
          userId: socket.userId,
          conversationId,
        });
      }
    });

    socket.on('typing:stop', ({ recipientId, conversationId }) => {
      if (recipientId) {
        ioInstance.to(`user:${recipientId}`).emit('typing:stop', {
          userId: socket.userId,
          conversationId,
        });
      }
    });
  });

  return ioInstance;
}

function emitToUser(userId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

function emitToAll(event, payload) {
  if (!ioInstance) return;
  ioInstance.emit(event, payload);
}

function closeSocketIo() {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
}

module.exports = {
  initSocketIo,
  emitToUser,
  emitToAll,
  closeSocketIo,
};
