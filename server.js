const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// 提供 public 資料夾的靜態檔案
app.use(express.static(path.join(__dirname, 'public')));

// 根目錄路由防錯與自動指向
app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).send('錯誤：找不到 index.html。請確保 public 資料夾內有 index.html 檔案。');
  }
});

// 儲存所有房間的狀態
const rooms = new Map();
const RECONNECT_GRACE_MS = 10 * 60 * 1000; // 學生手機鎖屏/斷線保留分數 10 分鐘

// 產生隨機的 4 位數房間號碼
function generateRoomId() {
  let roomId;
  do {
    roomId = Math.floor(1000 + Math.random() * 9000).toString();
  } while (rooms.has(roomId));
  return roomId;
}

function getPublicPlayers(room) {
  return room.players.map(p => ({
    id: p.id,
    name: p.name,
    score: p.score,
    connected: p.connected !== false,
    joinedAt: p.joinedAt
  }));
}

function cleanupExpiredPlayers(room) {
  const now = Date.now();
  room.players = room.players.filter(p => {
    if (p.connected !== false) return true;
    return (now - (p.disconnectedAt || now)) < RECONNECT_GRACE_MS;
  });
}

io.on('connection', (socket) => {
  console.log(`連線已建立: ${socket.id}`);

  // 1. 房主建立房間
  socket.on('create-room', () => {
    const roomId = generateRoomId();
    rooms.set(roomId, {
      hostId: socket.id,
      players: [],
      status: 'lobby', // lobby, countdown, active
      mode: 'buzzer', // buzzer, written, mcq
      mcqScoring: 'all_correct', // 'all_correct' (答對都加分，最快再加1分) | 'first_only' (原版僅最快1人)
      correctAnswer: [],
      questionText: '',
      optionTexts: { A: '', B: '', C: '', D: '' },
      explanation: '',
      activeTime: null,
      buzzes: []
    });

    socket.join(roomId);
    socket.roomId = roomId;
    socket.isHost = true;

    socket.emit('room-created', { roomId });
    console.log(`房主 ${socket.id} 建立了房間: ${roomId}`);
  });

  // 2. 玩家加入或斷線重連房間（透過 clientId 保留分數）
  socket.on('join-room', ({ roomId, name, clientId } = {}) => {
    const cleanRoomId = String(roomId || '').trim();
    const cleanName = String(name || '').trim().substring(0, 12);
    const cleanClientId = String(clientId || '').trim();

    if (!rooms.has(cleanRoomId)) {
      return socket.emit('join-error', '找不到此房間號碼，請確認後再試！');
    }

    const room = rooms.get(cleanRoomId);
    cleanupExpiredPlayers(room);

    // 優先檢查是否為斷線重連（相同 clientId，或同名且目前為離線狀態）
    let existing = null;
    if (cleanClientId) {
      existing = room.players.find(p => p.clientId === cleanClientId);
    }
    if (!existing && cleanName) {
      existing = room.players.find(p => p.name === cleanName && p.connected === false);
    }

    if (existing) {
      const oldSocketId = existing.id;
      existing.id = socket.id;
      existing.connected = true;
      existing.disconnectedAt = null;
      if (cleanClientId) existing.clientId = cleanClientId;

      // 同步更新當前作答紀錄中的 socketId，避免重連後看不到自己名次
      room.buzzes.forEach(b => {
        if (b.id === oldSocketId) b.id = socket.id;
      });

      socket.join(cleanRoomId);
      socket.roomId = cleanRoomId;
      socket.isHost = false;
      socket.playerName = existing.name;
      socket.clientId = existing.clientId;

      socket.emit('join-success', {
        roomId: cleanRoomId,
        name: existing.name,
        score: existing.score,
        reconnected: true,
        status: room.status,
        mode: room.mode,
        questionText: room.questionText,
        optionTexts: room.optionTexts
      });

      io.to(cleanRoomId).emit('players-updated', getPublicPlayers(room));
      if (room.buzzes.length > 0) {
        socket.emit('buzz-updated', room.buzzes);
      }
      console.log(`玩家 ${existing.name} (${socket.id}) 重新連回房間 ${cleanRoomId}，保留分數: ${existing.score}`);
      return;
    }

    if (!cleanName) {
      return socket.emit('join-error', '請輸入有效的玩家暱稱！');
    }

    // 檢查名字是否與線上其他玩家重複
    const nameExists = room.players.some(p => p.name === cleanName && p.connected !== false);
    if (nameExists) {
      return socket.emit('join-error', '此名字已有人使用，請換一個名字！');
    }

    // 加入新玩家
    const player = {
      id: socket.id,
      clientId: cleanClientId || socket.id,
      name: cleanName,
      score: 0,
      connected: true,
      disconnectedAt: null,
      joinedAt: Date.now()
    };
    room.players.push(player);

    socket.join(cleanRoomId);
    socket.roomId = cleanRoomId;
    socket.isHost = false;
    socket.playerName = cleanName;
    socket.clientId = player.clientId;

    socket.emit('join-success', {
      roomId: cleanRoomId,
      name: cleanName,
      score: 0,
      reconnected: false,
      status: room.status,
      mode: room.mode,
      questionText: room.questionText,
      optionTexts: room.optionTexts
    });

    io.to(cleanRoomId).emit('players-updated', getPublicPlayers(room));
    console.log(`玩家 ${cleanName} (${socket.id}) 加入了房間 ${cleanRoomId}`);
  });

  // 3. 房主開始倒數（支援選填題幹、選項文字、解析與計分方式）
  socket.on('start-game', ({ mode, correctAnswer, mcqScoring, questionText, optionTexts, explanation } = {}) => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.status = 'countdown';
    room.mode = ['buzzer', 'written', 'mcq'].includes(mode) ? mode : 'buzzer';
    room.mcqScoring = mcqScoring === 'first_only' ? 'first_only' : 'all_correct';
    room.correctAnswer = Array.isArray(correctAnswer) ? correctAnswer : [];
    room.questionText = String(questionText || '').trim().substring(0, 200);
    room.optionTexts = {
      A: String((optionTexts && optionTexts.A) || '').trim().substring(0, 60),
      B: String((optionTexts && optionTexts.B) || '').trim().substring(0, 60),
      C: String((optionTexts && optionTexts.C) || '').trim().substring(0, 60),
      D: String((optionTexts && optionTexts.D) || '').trim().substring(0, 60)
    };
    room.explanation = String(explanation || '').trim().substring(0, 300);
    room.activeTime = null;
    room.buzzes = [];

    const serverTime = Date.now();
    // 注意：絕不在作答前把 correctAnswer 與 explanation 傳給學生
    io.to(roomId).emit('game-starting', {
      serverTime,
      countdownMs: 3000,
      mode: room.mode,
      mcqScoring: room.mcqScoring,
      questionText: room.questionText,
      optionTexts: room.optionTexts
    });
    console.log(`房間 ${roomId} 開始倒數，模式: ${room.mode} (${room.mcqScoring})`);

    setTimeout(() => {
      const currentRoom = rooms.get(roomId);
      if (currentRoom && currentRoom.status === 'countdown') {
        currentRoom.status = 'active';
        currentRoom.activeTime = Date.now();
        io.to(roomId).emit('buzzer-active', { activeTime: currentRoom.activeTime, mode: currentRoom.mode });
      }
    }, 3000);
  });

  // 4. 玩家按下搶答按鈕 (僅適用於 buzzer 模式)
  socket.on('buzz', () => {
    const roomId = socket.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room || room.status !== 'active' || room.mode !== 'buzzer') {
      return socket.emit('buzz-failed', '搶答尚未開始或已結束！');
    }

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    const alreadyBuzzed = room.buzzes.some(b => b.id === socket.id);
    if (alreadyBuzzed) return;

    const buzzTime = Date.now();
    const elapsed = buzzTime - room.activeTime;

    room.buzzes.push({
      id: player.id,
      name: player.name,
      time: buzzTime,
      elapsed
    });

    io.to(roomId).emit('buzz-updated', room.buzzes);
  });

  // 4.5 玩家送出作答 (適用於 written 與 mcq 模式)
  socket.on('submit-answer', ({ answer } = {}) => {
    const roomId = socket.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room || room.status !== 'active') return;
    if (room.mode !== 'written' && room.mode !== 'mcq') return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    const alreadySubmitted = room.buzzes.some(b => b.id === socket.id);
    if (alreadySubmitted) return;

    const submitTime = Date.now();
    const elapsed = submitTime - room.activeTime;

    const record = {
      id: player.id,
      name: player.name,
      time: submitTime,
      elapsed,
      answer,
      pointsEarned: 0
    };

    if (room.mode === 'mcq') {
      const sortedCorrect = Array.isArray(room.correctAnswer) ? [...room.correctAnswer].sort().join(',') : '';
      const sortedAnswer = Array.isArray(answer) ? [...answer].sort().join(',') : '';
      const isCorrect = sortedCorrect.length > 0 && (sortedCorrect === sortedAnswer);

      record.isCorrect = isCorrect;
      const hasPreviousCorrect = room.buzzes.some(b => b.isCorrect === true);

      if (isCorrect) {
        if (room.mcqScoring === 'all_correct') {
          // 教學友善模式：答對都能拿 1 分，最快答對額外加 1 分（共 +2）
          const pts = hasPreviousCorrect ? 1 : 2;
          player.score += pts;
          record.pointsEarned = pts;
          io.to(roomId).emit('players-updated', getPublicPlayers(room));
          if (!hasPreviousCorrect) {
            io.to(roomId).emit('answer-result', { playerId: player.id, name: player.name, result: 'correct', points: pts });
          }
        } else if (!hasPreviousCorrect) {
          // 原版模式：僅最快答對者 +1 分
          player.score += 1;
          record.pointsEarned = 1;
          io.to(roomId).emit('answer-result', { playerId: player.id, name: player.name, result: 'correct', points: 1 });
          io.to(roomId).emit('players-updated', getPublicPlayers(room));
        }
      }
    }

    room.buzzes.push(record);
    io.to(roomId).emit('buzz-updated', room.buzzes);
  });

  // 4.8 房主推送答案與課堂講解至所有學生畫面
  socket.on('reveal-explanation', ({ explanation } = {}) => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;
    const room = rooms.get(roomId);
    if (!room) return;

    const finalExp = (explanation !== undefined && String(explanation).trim())
      ? String(explanation).trim().substring(0, 300)
      : room.explanation;
    room.explanation = finalExp;

    io.to(roomId).emit('explanation-revealed', {
      correctAnswer: room.correctAnswer,
      explanation: finalExp || '老師已公布本題正解，請留意解說！'
    });
  });

  // 5. 房主判定：答對
  socket.on('answer-correct', ({ playerId } = {}) => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;

    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players.find(p => p.id === playerId);
    if (player) {
      player.score += 1;
      const publicPlayers = getPublicPlayers(room);
      io.to(roomId).emit('answer-result', { playerId, name: player.name, result: 'correct', points: 1, players: publicPlayers });
      io.to(roomId).emit('players-updated', publicPlayers);
    }
  });

  // 6. 房主判定：答錯
  socket.on('answer-incorrect', ({ playerId } = {}) => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;

    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players.find(p => p.id === playerId);
    if (player) {
      io.to(roomId).emit('answer-result', { playerId, name: player.name, result: 'incorrect' });
      room.buzzes = room.buzzes.filter(b => b.id !== playerId);
      io.to(roomId).emit('buzz-updated', room.buzzes);
    }
  });

  // 7. 房主重設所有玩家分數
  socket.on('reset-scores', () => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.players.forEach(p => { p.score = 0; });
    io.to(roomId).emit('players-updated', getPublicPlayers(room));
  });

  // 8. 房主重設搶答
  socket.on('reset-game', () => {
    const roomId = socket.roomId;
    if (!roomId || !socket.isHost) return;

    const room = rooms.get(roomId);
    if (!room) return;

    room.status = 'lobby';
    room.activeTime = null;
    room.buzzes = [];

    io.to(roomId).emit('game-reset');
  });

  // 9. 斷線處理：學生斷線保留 10 分鐘分數，房主斷線關閉房間
  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    if (socket.isHost) {
      io.to(roomId).emit('host-disconnected', '房主已離線，房間關閉。');
      rooms.delete(roomId);
      console.log(`房主斷線，刪除房間: ${roomId}`);
    } else {
      const player = room.players.find(p => p.id === socket.id);
      if (player) {
        player.connected = false;
        player.disconnectedAt = Date.now();
        console.log(`玩家 ${player.name} 暫時斷線，已保留分數 (${player.score}分) 等待重連`);
      }
      io.to(roomId).emit('players-updated', getPublicPlayers(room));
    }
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`伺服器正運行在 http://localhost:${PORT}`);
  });
}

module.exports = { app, server, io, rooms };
