const { Server } = require('socket.io');
const { verifyToken } = require('./auth');
const { verifyAdminJwt } = require('./middleware/adminAuth');
const { getAdminById } = require('./stores/adminStore');
const { getStore } = require('./db');

let ioInstance = null;

function initSocketIo(httpServer, corsOrigin) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: corsOrigin || '*',
      methods: ['GET', 'POST'],
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || '';
      const roleHint = socket.handshake.auth?.actorType;
      const strToken = String(token || '').trim();
      if (!strToken) {
        return next(new Error('Unauthorized'));
      }

      if (roleHint === 'admin') {
        const adminPayload = verifyAdminJwt(strToken);
        if (!adminPayload?.adminId) {
          return next(new Error('Unauthorized'));
        }
        const admin = await getAdminById(adminPayload.adminId);
        if (
          !admin ||
          admin.status !== 'active' ||
          Number(adminPayload.tv || 0) !== Number(admin.tokenVersion || 0)
        ) {
          return next(new Error('Unauthorized'));
        }
        socket.adminActor = {
          id: admin.id,
          role: admin.role,
          email: admin.email,
        };
        return next();
      }

      const payload = verifyToken(strToken);
      if (!payload || !payload.userId) {
        // Also try admin JWT cleanly if client didn't pass actorType
        const adminPayload = verifyAdminJwt(strToken);
        if (adminPayload?.adminId) {
          const admin = await getAdminById(adminPayload.adminId);
          if (
            admin &&
            admin.status === 'active' &&
            Number(adminPayload.tv || 0) === Number(admin.tokenVersion || 0)
          ) {
            socket.adminActor = { id: admin.id, role: admin.role, email: admin.email };
            return next();
          }
        }
        return next(new Error('Unauthorized'));
      }

      const user = await getStore().getUserById(payload.userId);
      if (!user) {
        return next(new Error('Unauthorized'));
      }
      if (
        user.safetySettings?.accountStatus === 'suspended' ||
        user.safetySettings?.accountStatus === 'deactivated'
      ) {
        return next(new Error('Unauthorized'));
      }
      if (typeof payload.tv !== 'number' || payload.tv !== Number(user.tokenVersion || 0)) {
        return next(new Error('Unauthorized'));
      }

      socket.userId = payload.userId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  ioInstance.on('connection', (socket) => {
    if (socket.adminActor) {
      socket.join('admin:all');
      socket.join(`admin:${socket.adminActor.id}`);
      socket.join(`admin:role:${socket.adminActor.role}`);
      socket.emit('admin:connected', { adminId: socket.adminActor.id });
      return;
    }

    const userRoom = `user:${socket.userId}`;
    socket.join(userRoom);
    socket.emit('connected', { userId: socket.userId });
    let lastTypingAt = 0;

    socket.on('typing:start', async (rawPayload) => {
      try {
        const nowTs = Date.now();
        if (nowTs - lastTypingAt < 200) return;
        lastTypingAt = nowTs;
        if (!rawPayload || typeof rawPayload !== 'object') return;
        const { recipientId, conversationId } = rawPayload;
        if (typeof recipientId !== 'string' || typeof conversationId !== 'string') return;
        const store = getStore();
        const conv = await store.getConversationById(conversationId);
        if (
          !conv ||
          !conv.participantIds.includes(socket.userId) ||
          !conv.participantIds.includes(recipientId)
        ) {
          return;
        }
        if (await store.isBlockedBetween(socket.userId, recipientId)) return;
        ioInstance.to(`user:${recipientId}`).emit('typing:start', {
          userId: socket.userId,
          conversationId,
        });
      } catch {
        // Ignore malformed typing events
      }
    });

    socket.on('typing:stop', async (rawPayload) => {
      try {
        if (!rawPayload || typeof rawPayload !== 'object') return;
        const { recipientId, conversationId } = rawPayload;
        if (typeof recipientId !== 'string' || typeof conversationId !== 'string') return;
        const store = getStore();
        const conv = await store.getConversationById(conversationId);
        if (
          !conv ||
          !conv.participantIds.includes(socket.userId) ||
          !conv.participantIds.includes(recipientId)
        ) {
          return;
        }
        if (await store.isBlockedBetween(socket.userId, recipientId)) return;
        ioInstance.to(`user:${recipientId}`).emit('typing:stop', {
          userId: socket.userId,
          conversationId,
        });
      } catch {
        // Ignore malformed typing events
      }
    });
  });

  return ioInstance;
}

function emitToUser(userId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

function emitToAdmins(event, payload = {}) {
  if (!ioInstance) return;
  ioInstance.to('admin:all').emit(event, { ...payload, timestamp: Date.now() });
}

function emitToAll(event, payload) {
  if (!ioInstance) return;
  ioInstance.emit(event, payload);
}

function disconnectUserSockets(userId) {
  if (!ioInstance) return;
  ioInstance.in(`user:${userId}`).disconnectSockets(true);
}

function disconnectAdminSockets(adminId) {
  if (!ioInstance) return;
  ioInstance.in(`admin:${adminId}`).disconnectSockets(true);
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
  emitToAdmins,
  emitToAll,
  disconnectUserSockets,
  disconnectAdminSockets,
  closeSocketIo,
};
