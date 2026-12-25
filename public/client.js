// 初始化 Socket.io 連線
const socket = io();

// 網頁音效合成器 (使用 Web Audio API，不需外部音訊檔)
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
let soundEnabled = true;

function playSound(type) {
  if (!soundEnabled) return;
  
  // 每次播放都需要建立新的 AudioContext 連線，避免瀏覽器安全阻擋
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  const now = audioCtx.currentTime;

  switch (type) {
    case 'click': // 按鈕點擊音效
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
      break;

    case 'beep': // 倒數計時嗶聲
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
      break;

    case 'go': // 搶答開始音效
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(1046.50, now + 0.15); // C6
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
      break;

    case 'success': // 搶答成功 (第一名)
      osc.type = 'sine';
      // 歡樂的和弦音
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
      osc.frequency.setValueAtTime(1046.50, now + 0.24); // C6
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.5);
      break;

    case 'buzz-press': // 普通按壓搶答鈕
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.25);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
      break;

    case 'error': // 錯誤或中斷
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
      break;

    case 'correct': // 答對音效
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.setValueAtTime(800, now + 0.08);
      osc.frequency.setValueAtTime(1200, now + 0.16);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
      break;

    case 'incorrect': // 答錯音效
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.linearRampToValueAtTime(100, now + 0.25);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
      break;
  }
}

// 音效開關按鈕事件
const soundToggleBtn = document.getElementById('sound-toggle-btn');
soundToggleBtn.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    soundToggleBtn.classList.remove('muted');
    soundToggleBtn.innerHTML = '<span class="icon">🔊</span>';
    playSound('click');
  } else {
    soundToggleBtn.classList.add('muted');
    soundToggleBtn.innerHTML = '<span class="icon">🔇</span>';
  }
});

// --- 畫面 DOM 元素 ---
const screenLobby = document.getElementById('screen-lobby');
const screenHost = document.getElementById('screen-host');
const screenPlayer = document.getElementById('screen-player');

// 大廳分頁切換
const tabHostBtn = document.getElementById('tab-host-btn');
const tabPlayerBtn = document.getElementById('tab-player-btn');
const panelHostSetup = document.getElementById('panel-host-setup');
const panelPlayerSetup = document.getElementById('panel-player-setup');

tabHostBtn.addEventListener('click', () => {
  playSound('click');
  tabHostBtn.classList.add('active');
  tabPlayerBtn.classList.remove('active');
  panelHostSetup.classList.add('active');
  panelPlayerSetup.classList.remove('active');
});

tabPlayerBtn.addEventListener('click', () => {
  playSound('click');
  tabPlayerBtn.classList.add('active');
  tabHostBtn.classList.remove('active');
  panelPlayerSetup.classList.add('active');
  panelHostSetup.classList.remove('active');
});

// --- 角色與遊戲狀態暫存 ---
let isHost = false;
let myName = '';
let myRoomId = '';
let currentPlayers = [];
let hasBuzzed = false;
let currentGameMode = 'buzzer';
let currentMcqScoring = 'all_correct';

// 持久化的客戶端 ID，用於手機鎖屏或重新整理時保留原分數
function getOrCreateClientId() {
  try {
    let cid = localStorage.getItem('qa_client_id');
    if (!cid) {
      cid = 'cli_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('qa_client_id', cid);
    }
    return cid;
  } catch (e) {
    return 'cli_' + Math.random().toString(36).slice(2, 10);
  }
}
const myClientId = getOrCreateClientId();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 隱藏所有畫面，顯示指定畫面
function showScreen(screen) {
  screenLobby.classList.remove('active');
  screenHost.classList.remove('active');
  screenPlayer.classList.remove('active');
  screen.classList.add('active');
}

// 監聽模式選擇切換
const gameModeRadios = document.querySelectorAll('input[name="game-mode"]');
const mcqAnswerSetup = document.getElementById('mcq-answer-setup');

gameModeRadios.forEach(radio => {
  radio.addEventListener('change', (e) => {
    playSound('click');
    if (e.target.value === 'mcq') {
      mcqAnswerSetup.classList.remove('hidden');
    } else {
      mcqAnswerSetup.classList.add('hidden');
    }
  });
});

// --- 房主邏輯 ---
const createRoomBtn = document.getElementById('create-room-btn');
const hostRoomIdText = document.getElementById('host-room-id');
const hostQrImg = document.getElementById('host-qr-img');
const copyJoinLinkBtn = document.getElementById('copy-join-link-btn');
const hostQuestionInput = document.getElementById('host-question-input');
const hostExplanationInput = document.getElementById('host-explanation-input');
const revealExplanationBtn = document.getElementById('reveal-explanation-btn');
const playersList = document.getElementById('players-list');
const connectedCountText = document.getElementById('connected-count');
const playersEmptyState = document.getElementById('players-empty-state');
const startGameBtn = document.getElementById('start-game-btn');
const resetGameBtn = document.getElementById('reset-game-btn');
const resultsEmptyState = document.getElementById('results-empty-state');
const winnerBanner = document.getElementById('winner-banner');
const winnerNameText = document.getElementById('winner-name');
const winnerTimeText = document.getElementById('winner-time');
const resultsList = document.getElementById('results-list');
const gameStatusBadge = document.getElementById('game-status-badge');
const resetScoresBtn = document.getElementById('reset-scores-btn');
const judgeCorrectBtn = document.getElementById('judge-correct-btn');
const judgeIncorrectBtn = document.getElementById('judge-incorrect-btn');

let currentAnsweringPlayerId = null;

createRoomBtn.addEventListener('click', () => {
  playSound('click');
  socket.emit('create-room');
});

socket.on('room-created', ({ roomId }) => {
  isHost = true;
  myRoomId = roomId;
  hostRoomIdText.textContent = roomId;

  // 產生一鍵掃碼加入 QR Code 與連結
  const joinUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
  if (hostQrImg) {
    hostQrImg.style.display = 'block';
    hostQrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=8&data=${encodeURIComponent(joinUrl)}`;
  }
  if (copyJoinLinkBtn) {
    copyJoinLinkBtn.onclick = () => {
      playSound('click');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(joinUrl).then(() => {
          copyJoinLinkBtn.textContent = '✅ 已複製加入連結！';
          setTimeout(() => { copyJoinLinkBtn.textContent = '📋 複製加入連結（免打房號）'; }, 2000);
        }).catch(() => prompt('請複製以下連結分享給學生：', joinUrl));
      } else {
        prompt('請複製以下連結分享給學生：', joinUrl);
      }
    };
  }
  
  // 更新狀態與按鈕
  gameStatusBadge.textContent = '等待玩家連線';
  gameStatusBadge.className = 'badge';
  
  showScreen(screenHost);
});

// 房主：更新連線玩家清單
socket.on('players-updated', (players) => {
  currentPlayers = players;
  connectedCountText.textContent = players.length;

  if (players.length > 0) {
    playersEmptyState.classList.add('hidden');
    // 如果有玩家連線，啟用「開始搶答」與「重設分數」按鈕
    startGameBtn.removeAttribute('disabled');
    resetScoresBtn.removeAttribute('disabled');
  } else {
    playersEmptyState.classList.remove('hidden');
    startGameBtn.setAttribute('disabled', 'true');
    resetScoresBtn.setAttribute('disabled', 'true');
  }

  // 渲染玩家列表卡片（依分數排序，並標示離線保留狀態）
  playersList.innerHTML = '';
  const sortedPlayers = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
  sortedPlayers.forEach(player => {
    const li = document.createElement('li');
    if (player.connected === false) li.classList.add('player-offline');
    
    const nameSpan = document.createElement('span');
    nameSpan.textContent = player.connected === false ? `${player.name} (暫離)` : player.name;
    li.appendChild(nameSpan);

    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'player-score';
    scoreSpan.textContent = `${player.score || 0} 分`;
    li.appendChild(scoreSpan);

    playersList.appendChild(li);
  });

  // 玩家自己也更新頭部徽章的分數
  if (!isHost) {
    const me = players.find(p => p.name === myName);
    if (me) {
      playerScreenName.textContent = `${me.name} (${me.score || 0} 分)`;
    }
  }
});

// 房主：開始搶答倒數
startGameBtn.addEventListener('click', () => {
  playSound('click');
  
  // 獲取當前選擇的遊戲模式
  const selectedModeEl = document.querySelector('input[name="game-mode"]:checked');
  const mode = selectedModeEl ? selectedModeEl.value : 'buzzer';
  
  let correctAnswer = [];
  let mcqScoring = 'all_correct';
  const optionTexts = {
    A: (document.getElementById('mcq-text-A')?.value || '').trim(),
    B: (document.getElementById('mcq-text-B')?.value || '').trim(),
    C: (document.getElementById('mcq-text-C')?.value || '').trim(),
    D: (document.getElementById('mcq-text-D')?.value || '').trim()
  };

  if (mode === 'mcq') {
    const checkedBoxes = document.querySelectorAll('#mcq-answer-setup input[type="checkbox"]:checked');
    correctAnswer = Array.from(checkedBoxes).map(cb => cb.value);
    if (correctAnswer.length === 0) {
      alert('多選題模式請先勾選至少一個正確答案 (A/B/C/D)！');
      return;
    }
    const scoringEl = document.querySelector('input[name="mcq-scoring"]:checked');
    mcqScoring = scoringEl ? scoringEl.value : 'all_correct';
  }

  startGameBtn.setAttribute('disabled', 'true');
  if (revealExplanationBtn) revealExplanationBtn.removeAttribute('disabled');

  const questionText = hostQuestionInput ? hostQuestionInput.value.trim() : '';
  const explanation = hostExplanationInput ? hostExplanationInput.value.trim() : '';
  
  socket.emit('start-game', { mode, correctAnswer, mcqScoring, questionText, optionTexts, explanation });
});

// 房主：一鍵公布正解與解析到學生畫面
if (revealExplanationBtn) {
  revealExplanationBtn.addEventListener('click', () => {
    playSound('click');
    const explanation = hostExplanationInput ? hostExplanationInput.value.trim() : '';
    socket.emit('reveal-explanation', { explanation });
  });
}

// 房主：重設搶答
resetGameBtn.addEventListener('click', () => {
  playSound('click');
  socket.emit('reset-game');
});

// 房主：重設所有玩家分數
resetScoresBtn.addEventListener('click', () => {
  playSound('click');
  if (confirm('確定要將所有玩家的分數歸零嗎？')) {
    socket.emit('reset-scores');
  }
});

// 房主：判定答對
judgeCorrectBtn.addEventListener('click', () => {
  if (currentAnsweringPlayerId) {
    playSound('click');
    socket.emit('answer-correct', { playerId: currentAnsweringPlayerId });
  }
});

// 房主：判定答錯
judgeIncorrectBtn.addEventListener('click', () => {
  if (currentAnsweringPlayerId) {
    playSound('click');
    socket.emit('answer-incorrect', { playerId: currentAnsweringPlayerId });
  }
});

// --- 玩家邏輯 ---
const joinRoomForm = document.getElementById('join-room-form');
const playerNameInput = document.getElementById('player-name-input');
const roomIdInput = document.getElementById('room-id-input');
const playerScreenName = document.getElementById('player-screen-name');
const playerScreenRoom = document.getElementById('player-screen-room');
const buzzerStatusText = document.getElementById('buzzer-status-text');
const buzzerBtn = document.getElementById('buzzer-btn');
const playerResultCard = document.getElementById('player-result-card');
const playerResultIcon = document.getElementById('player-result-icon');
const playerResultTitle = document.getElementById('player-result-title');
const playerResultDetail = document.getElementById('player-result-detail');
const playerQuestionBox = document.getElementById('player-question-box');
const playerExplanationCard = document.getElementById('player-explanation-card');
const playerExplanationAnswer = document.getElementById('player-explanation-answer');
const playerExplanationText = document.getElementById('player-explanation-text');

// 玩家 MCQ 答案按鈕事件與手寫作答按鈕
const playerWrittenInput = document.getElementById('player-written-input');
const submitWrittenBtn = document.getElementById('submit-written-btn');
const mcqOptBtns = document.querySelectorAll('.mcq-opt-btn');
const submitMcqBtn = document.getElementById('submit-mcq-btn');

// MCQ 選項按鈕點擊效果
mcqOptBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    playSound('click');
    btn.classList.toggle('selected');
  });
});

// 送出問答答案
submitWrittenBtn.addEventListener('click', () => {
  const answer = playerWrittenInput.value.trim();
  if (!answer) {
    alert('請輸入答案內容！');
    return;
  }
  
  hasBuzzed = true;
  playSound('buzz-press');
  
  submitWrittenBtn.disabled = true;
  playerWrittenInput.disabled = true;
  buzzerStatusText.textContent = '作答提交中...';
  
  socket.emit('submit-answer', { answer });
});

// 送出多選題選項
submitMcqBtn.addEventListener('click', () => {
  const selectedOpts = [];
  document.querySelectorAll('.mcq-opt-btn.selected').forEach(btn => {
    selectedOpts.push(btn.getAttribute('data-option'));
  });

  if (selectedOpts.length === 0) {
    if (!confirm('您尚未選擇任何選項，確定要送出空白答案嗎？')) {
      return;
    }
  }

  hasBuzzed = true;
  playSound('buzz-press');

  submitMcqBtn.disabled = true;
  mcqOptBtns.forEach(btn => btn.disabled = true);
  buzzerStatusText.textContent = '選項提交中...';

  socket.emit('submit-answer', { answer: selectedOpts });
});

joinRoomForm.addEventListener('submit', (e) => {
  e.preventDefault();
  playSound('click');
  
  myName = playerNameInput.value.trim();
  myRoomId = roomIdInput.value.trim();

  if (myName && myRoomId) {
    try {
      localStorage.setItem('qa_player_name', myName);
      sessionStorage.setItem('qa_active_room', myRoomId);
    } catch (err) {}
    socket.emit('join-room', { roomId: myRoomId, name: myName, clientId: myClientId });
  }
});

socket.on('join-success', ({ roomId, name, score, reconnected, questionText, optionTexts }) => {
  myName = name;
  myRoomId = roomId;
  playerScreenName.textContent = `${name} (${score || 0} 分)`;
  playerScreenRoom.textContent = roomId;
  resetBuzzerUI();
  renderPlayerQuestion(questionText, optionTexts);
  if (reconnected) {
    buzzerStatusText.textContent = `🔄 已自動重連並保留您的分數（${score || 0} 分）！`;
    buzzerStatusText.style.color = 'var(--success-green)';
  }
  showScreen(screenPlayer);
});

// Socket 自動重連機制（手機鎖屏喚醒後自動歸隊，分數不遺失）
socket.on('connect', () => {
  if (!isHost && myName && myRoomId && screenPlayer.classList.contains('active')) {
    socket.emit('join-room', { roomId: myRoomId, name: myName, clientId: myClientId });
  }
});

// 解析網址 ?room=XXXX 自動帶入房號與切換到玩家分頁
(function initFromQueryParams() {
  try {
    const savedName = localStorage.getItem('qa_player_name');
    if (savedName && playerNameInput && !playerNameInput.value) {
      playerNameInput.value = savedName;
    }
    const params = new URLSearchParams(window.location.search);
    const qRoom = (params.get('room') || '').trim();
    if (/^\d{4}$/.test(qRoom)) {
      tabPlayerBtn.click();
      roomIdInput.value = qRoom;
      playerNameInput.focus();
    }
  } catch (e) {}
})();

function renderPlayerQuestion(questionText, optionTexts) {
  if (playerQuestionBox) {
    if (questionText) {
      playerQuestionBox.textContent = `📌 題目：${questionText}`;
      playerQuestionBox.classList.remove('hidden');
    } else {
      playerQuestionBox.classList.add('hidden');
    }
  }
  if (optionTexts) {
    mcqOptBtns.forEach(btn => {
      const opt = btn.getAttribute('data-option');
      const label = optionTexts[opt];
      btn.innerHTML = label
        ? `<span class="opt-letter">${opt}</span><span class="opt-subtext">${escapeHtml(label)}</span>`
        : opt;
    });
  }
}

socket.on('join-error', (errorMsg) => {
  playSound('error');
  alert(errorMsg);
});

// 玩家按鈕搶答事件 (僅 Buzzer 模式)
buzzerBtn.addEventListener('click', () => {
  if (!buzzerBtn.classList.contains('active') || hasBuzzed) return;

  hasBuzzed = true;
  playSound('buzz-press');
  
  // 立即將按鈕改為已搶答外觀，防止連續點擊
  buzzerBtn.classList.remove('active');
  buzzerBtn.classList.add('buzzed');
  buzzerStatusText.textContent = '搶答送出中...';
  
  socket.emit('buzz');
});

// 重設玩家搶答按鈕與狀態
function resetBuzzerUI() {
  hasBuzzed = false;
  
  // Buzzer 重設
  buzzerBtn.disabled = true;
  buzzerBtn.className = 'buzzer-button';
  
  // Written 重設
  if (playerWrittenInput) {
    playerWrittenInput.value = '';
    playerWrittenInput.disabled = true;
  }
  if (submitWrittenBtn) {
    submitWrittenBtn.disabled = true;
  }
  
  // MCQ 重設
  mcqOptBtns.forEach(btn => {
    btn.classList.remove('selected');
    btn.disabled = true;
  });
  if (submitMcqBtn) {
    submitMcqBtn.disabled = true;
  }
  
  buzzerStatusText.textContent = '等待房主開始...';
  buzzerStatusText.style.color = 'var(--text-secondary)';
  playerResultCard.classList.add('hidden');
  if (playerExplanationCard) playerExplanationCard.classList.add('hidden');
}

// --- 同步倒數邏輯 (雙端共用) ---
const countdownOverlay = document.getElementById('countdown-overlay');
const countdownNumber = document.getElementById('countdown-number');
const countdownProgressBar = document.getElementById('countdown-progress-bar');

socket.on('game-starting', ({ serverTime, countdownMs, mode, mcqScoring, questionText, optionTexts }) => {
  currentGameMode = mode || 'buzzer';
  currentMcqScoring = mcqScoring || 'all_correct';
  hasBuzzed = false;
  if (playerExplanationCard) playerExplanationCard.classList.add('hidden');
  if (playerResultCard) playerResultCard.classList.add('hidden');
  if (!isHost) {
    renderPlayerQuestion(questionText, optionTexts);
  }
  
  // 開啟倒數覆蓋層
  countdownOverlay.classList.add('active');
  
  // 更新狀態標籤與隱藏/顯示對應作答面板
  if (isHost) {
    gameStatusBadge.textContent = '準備搶答倒數中';
    gameStatusBadge.className = 'badge countdown';
  } else {
    buzzerStatusText.textContent = '預備作答...';
    
    // 切換面板顯示
    const buzzerPanel = document.getElementById('player-buzzer-panel');
    const writtenPanel = document.getElementById('player-written-panel');
    const mcqPanel = document.getElementById('player-mcq-panel');
    
    buzzerPanel.classList.add('hidden');
    writtenPanel.classList.add('hidden');
    mcqPanel.classList.add('hidden');
    
    if (currentGameMode === 'buzzer') {
      buzzerPanel.classList.remove('hidden');
    } else if (currentGameMode === 'written') {
      writtenPanel.classList.remove('hidden');
      playerWrittenInput.value = '';
      playerWrittenInput.disabled = true;
      submitWrittenBtn.disabled = true;
    } else if (currentGameMode === 'mcq') {
      mcqPanel.classList.remove('hidden');
      mcqOptBtns.forEach(btn => {
        btn.classList.remove('selected');
        btn.disabled = true;
      });
      submitMcqBtn.disabled = true;
    }
  }

  let count = 3;
  countdownNumber.textContent = count;
  playSound('beep');

  // 設定 SVG 圓環倒數動畫
  const totalLength = 565.48; // 2 * Math.PI * 90
  countdownProgressBar.style.strokeDashoffset = '0';

  // 使用精確的定時器進行 3 秒倒數
  const startTime = Date.now();
  const duration = countdownMs; // 3000ms

  const interval = setInterval(() => {
    const elapsed = Date.now() - startTime;
    const progress = Math.min(elapsed / duration, 1);
    
    // 更新圓環進度
    countdownProgressBar.style.strokeDashoffset = (totalLength * progress).toString();

    // 換算剩餘秒數
    const newCount = 3 - Math.floor(elapsed / 1000);
    if (newCount !== count && newCount > 0) {
      count = newCount;
      countdownNumber.textContent = count;
      playSound('beep');
    }

    if (elapsed >= duration) {
      clearInterval(interval);
      countdownOverlay.classList.remove('active');
      playSound('go');

      if (isHost) {
        gameStatusBadge.textContent = '作答中！';
        gameStatusBadge.className = 'badge active';
        resetGameBtn.removeAttribute('disabled');
      } else {
        // 啟用目前模式對應的玩家輸入元件
        if (currentGameMode === 'buzzer') {
          buzzerStatusText.textContent = '請搶答！！！';
          buzzerStatusText.style.color = 'var(--primary-cyan)';
          buzzerBtn.disabled = false;
          buzzerBtn.classList.add('active');
        } else if (currentGameMode === 'written') {
          buzzerStatusText.textContent = '請輸入答案並點擊送出！';
          buzzerStatusText.style.color = 'var(--primary-cyan)';
          playerWrittenInput.disabled = false;
          submitWrittenBtn.disabled = false;
          playerWrittenInput.focus();
        } else if (currentGameMode === 'mcq') {
          buzzerStatusText.textContent = '請點選選項並送出！';
          buzzerStatusText.style.color = 'var(--primary-cyan)';
          mcqOptBtns.forEach(btn => btn.disabled = false);
          submitMcqBtn.disabled = false;
        }
      }
    }
  }, 30);
});

// --- 搶答與答案提交結果即時更新 ---
socket.on('buzz-updated', (buzzes) => {
  if (buzzes.length === 0) {
    if (isHost) {
      winnerBanner.classList.add('hidden');
      resultsList.innerHTML = '';
      resultsEmptyState.classList.remove('hidden');
      currentAnsweringPlayerId = null;
    }
    return;
  }

  // 1. 播放搶答/提交成功的音效 (如果是第一個按下的)
  if (buzzes.length === 1) {
    playSound('success');
  }

  // --- 房主畫面更新 ---
  if (isHost) {
    resultsEmptyState.classList.add('hidden');
    
    // 渲染第一名 Banner
    const winner = buzzes[0];
    currentAnsweringPlayerId = winner.id; // 記錄當前答題者 ID
    winnerNameText.textContent = winner.name;
    
    if (currentGameMode === 'buzzer') {
      winnerTimeText.textContent = `反應時間: ${(winner.elapsed / 1000).toFixed(3)} 秒`;
    } else if (currentGameMode === 'written') {
      winnerTimeText.innerHTML = `答案: <span class="answer-highlight">"${escapeHtml(winner.answer)}"</span><br>反應時間: ${(winner.elapsed / 1000).toFixed(3)} 秒`;
    } else if (currentGameMode === 'mcq') {
      const checkIcon = winner.isCorrect ? '✅ 正確' : '❌ 錯誤';
      const colorClass = winner.isCorrect ? 'text-success' : 'text-danger';
      const selectedStr = Array.isArray(winner.answer) ? escapeHtml(winner.answer.join(', ')) : '無';
      winnerTimeText.innerHTML = `已選: <span class="answer-highlight">${selectedStr}</span> (<span class="${colorClass}">${checkIcon}</span>)<br>反應時間: ${(winner.elapsed / 1000).toFixed(3)} 秒`;
    }
    
    // 多選題模式下由系統自動評分，隱藏手動審核判定按鈕
    const judgeActions = document.querySelector('.judge-actions');
    if (currentGameMode === 'mcq') {
      judgeActions.classList.add('hidden');
    } else {
      judgeActions.classList.remove('hidden');
    }
    
    winnerBanner.classList.remove('hidden');

    // 渲染後續排名與答案
    resultsList.innerHTML = '';
    buzzes.slice(1).forEach((buzz, index) => {
      const li = document.createElement('li');
      
      const rank = document.createElement('span');
      rank.className = 'rank-badge';
      rank.textContent = index + 2; // 因為是 slice(1)，所以從第二名開始

      const nameSpan = document.createElement('span');
      nameSpan.className = 'runner-name';
      nameSpan.textContent = buzz.name;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'runner-time';
      
      let extraInfo = '';
      if (currentGameMode === 'written') {
        extraInfo = `<span class="runner-answer">"${escapeHtml(buzz.answer)}"</span>`;
      } else if (currentGameMode === 'mcq') {
        const checkIcon = buzz.isCorrect ? '✅' : '❌';
        const selectedStr = Array.isArray(buzz.answer) ? escapeHtml(buzz.answer.join(', ')) : '無';
        extraInfo = `<span class="runner-answer">${selectedStr} (${checkIcon})</span>`;
      }

      timeSpan.innerHTML = `${extraInfo} +${((buzz.elapsed - winner.elapsed) / 1000).toFixed(3)} 秒`;

      const leftDiv = document.createElement('div');
      leftDiv.appendChild(rank);
      leftDiv.appendChild(nameSpan);

      li.appendChild(leftDiv);
      li.appendChild(timeSpan);
      resultsList.appendChild(li);
    });
  }

  // --- 玩家畫面更新 ---
  if (!isHost) {
    // 找出自己的作答順序
    const myRankIndex = buzzes.findIndex(b => b.id === socket.id);
    
    if (myRankIndex !== -1) {
      const myRecord = buzzes[myRankIndex];
      playerResultCard.classList.remove('hidden');

      if (currentGameMode === 'buzzer') {
        // 關閉按鈕狀態
        buzzerBtn.disabled = true;
        buzzerBtn.className = 'buzzer-button buzzed';

        if (myRankIndex === 0) {
          playerResultIcon.textContent = '👑';
          playerResultTitle.textContent = '您搶到了第一名！';
          playerResultTitle.style.color = 'var(--warning-amber)';
          playerResultDetail.textContent = `反應速度極快！時間：${(myRecord.elapsed / 1000).toFixed(3)} 秒。`;
          buzzerStatusText.textContent = '搶答結束！您是第一名！';
          buzzerStatusText.style.color = 'var(--warning-amber)';
        } else {
          const winnerRecord = buzzes[0];
          const gap = ((myRecord.elapsed - winnerRecord.elapsed) / 1000).toFixed(3);
          playerResultIcon.textContent = '🥈';
          playerResultTitle.textContent = `搶答成功！獲得第 ${myRankIndex + 1} 名`;
          playerResultTitle.style.color = 'var(--text-primary)';
          playerResultDetail.textContent = `您的反應時間：${(myRecord.elapsed / 1000).toFixed(3)} 秒 (落後第一名 ${gap} 秒)。`;
          buzzerStatusText.textContent = `搶答結束！您獲得第 ${myRankIndex + 1} 名`;
          buzzerStatusText.style.color = 'var(--text-secondary)';
        }
      } else if (currentGameMode === 'written') {
        playerWrittenInput.disabled = true;
        submitWrittenBtn.disabled = true;

        if (myRankIndex === 0) {
          playerResultIcon.textContent = '✍️';
          playerResultTitle.textContent = '您是最快送出答案的！';
          playerResultTitle.style.color = 'var(--primary-cyan)';
          playerResultDetail.textContent = `答案內容: "${myRecord.answer}"。請等待房主審核是否正確...`;
          buzzerStatusText.textContent = '答案已送出，等待審核中...';
          buzzerStatusText.style.color = 'var(--primary-cyan)';
        } else {
          playerResultIcon.textContent = '📝';
          playerResultTitle.textContent = `答案已送出！順位為第 ${myRankIndex + 1}`;
          playerResultTitle.style.color = 'var(--text-secondary)';
          playerResultDetail.textContent = `答案內容: "${myRecord.answer}"。前面還有 ${myRankIndex} 位玩家正在審核。`;
          buzzerStatusText.textContent = `答案已送出，順位第 ${myRankIndex + 1}`;
          buzzerStatusText.style.color = 'var(--text-secondary)';
        }
      } else if (currentGameMode === 'mcq') {
        mcqOptBtns.forEach(btn => btn.disabled = true);
        submitMcqBtn.disabled = true;

        const selectedStr = Array.isArray(myRecord.answer) ? myRecord.answer.join(', ') : '無';

        if (myRecord.isCorrect) {
          const firstCorrectIndex = buzzes.findIndex(b => b.isCorrect === true);
          const isFirstCorrect = (firstCorrectIndex !== -1 && buzzes[firstCorrectIndex].id === socket.id);
          const pts = myRecord.pointsEarned || 0;

          playerResultIcon.textContent = '🎉';
          playerResultTitle.style.color = 'var(--success-green)';

          if (isFirstCorrect) {
            playerResultTitle.textContent = `答對了！(最快答對 👑 +${pts || 1} 分)`;
            playerResultDetail.textContent = `您的選擇是: [${selectedStr}]。恭喜您成為最快答對的玩家！`;
            buzzerStatusText.textContent = `最快答對！+${pts || 1} 分！`;
            buzzerStatusText.style.color = 'var(--success-green)';
          } else if (currentMcqScoring === 'all_correct') {
            playerResultTitle.textContent = `答對了！(+${pts || 1} 分)`;
            playerResultDetail.textContent = `您的選擇是: [${selectedStr}]。恭喜答對獲得 1 分，穩紮穩打最棒！`;
            buzzerStatusText.textContent = `答對了！+${pts || 1} 分！`;
            buzzerStatusText.style.color = 'var(--success-green)';
          } else {
            playerResultTitle.textContent = '答對了！';
            playerResultDetail.textContent = `您的選擇是: [${selectedStr}]。答案正確，可惜前面有其他玩家更早答對喔。`;
            buzzerStatusText.textContent = '答對了！';
            buzzerStatusText.style.color = 'var(--success-green)';
          }
        } else {
          playerResultIcon.textContent = '❌';
          playerResultTitle.textContent = '答錯了！';
          playerResultTitle.style.color = 'var(--danger-red)';
          playerResultDetail.textContent = `您的選擇是: [${selectedStr}]。請再接再厲！`;
          buzzerStatusText.textContent = '答錯了！';
          buzzerStatusText.style.color = 'var(--danger-red)';
        }
      }
    }
  }
});

// --- 老師公布正解與解析 ---
socket.on('explanation-revealed', ({ correctAnswer, explanation }) => {
  playSound('correct');
  if (!isHost && playerExplanationCard) {
    const ansStr = Array.isArray(correctAnswer) && correctAnswer.length > 0
      ? `正確選項：${correctAnswer.join('、')}`
      : '本題重點解析';
    if (playerExplanationAnswer) playerExplanationAnswer.textContent = ansStr;
    if (playerExplanationText) playerExplanationText.textContent = explanation || '';
    playerExplanationCard.classList.remove('hidden');
  } else if (isHost) {
    gameStatusBadge.textContent = '已公布解析';
    gameStatusBadge.className = 'badge active';
  }
});

// --- 重設遊戲狀態 ---
socket.on('game-reset', () => {
  if (isHost) {
    gameStatusBadge.textContent = '等待開始';
    gameStatusBadge.className = 'badge';
    
    startGameBtn.removeAttribute('disabled');
    resetGameBtn.setAttribute('disabled', 'true');
    if (revealExplanationBtn) revealExplanationBtn.setAttribute('disabled', 'true');
    
    // 重設模式控制項
    const buzzerRadio = document.querySelector('input[value="buzzer"]');
    if (buzzerRadio) {
      buzzerRadio.checked = true;
    }
    mcqAnswerSetup.classList.add('hidden');
    const checkedBoxes = document.querySelectorAll('#mcq-answer-setup input[type="checkbox"]');
    checkedBoxes.forEach(cb => cb.checked = false);
    
    // 清空房主排行畫面
    winnerBanner.classList.add('hidden');
    resultsList.innerHTML = '';
    resultsEmptyState.classList.remove('hidden');
  } else {
    resetBuzzerUI();
  }
});

// --- 房主斷線處理 ---
socket.on('host-disconnected', (msg) => {
  playSound('error');
  alert(msg);
  // 重新整理頁面回到大廳
  window.location.reload();
});

// --- 監聽回答判定結果 ---
socket.on('answer-result', ({ playerId, name, result, players }) => {
  if (result === 'correct') {
    playSound('correct');

    if (isHost) {
      gameStatusBadge.textContent = '答對了！';
      gameStatusBadge.className = 'badge';
      // 答對後清空答題者 ID，等待下一輪搶答
      currentAnsweringPlayerId = null;
    } else {
      if (myName === name) {
        playerResultIcon.textContent = '🎉';
        playerResultTitle.textContent = '答對了！加 1 分';
        playerResultTitle.style.color = 'var(--success-green)';
        playerResultDetail.textContent = '恭喜！您的分數已更新。';
        buzzerStatusText.textContent = '答對了！加 1 分';
        buzzerStatusText.style.color = 'var(--success-green)';
      } else {
        buzzerStatusText.textContent = `玩家 ${name} 答對了！`;
        buzzerStatusText.style.color = 'var(--text-secondary)';
      }
      // 關閉搶答狀態
      buzzerBtn.disabled = true;
      buzzerBtn.className = 'buzzer-button';
    }
  } else if (result === 'incorrect') {
    playSound('incorrect');

    if (isHost) {
      gameStatusBadge.textContent = '答錯！機會遞補';
      gameStatusBadge.className = 'badge countdown';
    } else {
      if (myName === name) {
        playerResultIcon.textContent = '❌';
        playerResultTitle.textContent = '答錯了！';
        playerResultTitle.style.color = 'var(--danger-red)';
        playerResultDetail.textContent = '很遺憾，機會已讓給下一位搶答玩家。';
        buzzerStatusText.textContent = '答錯了！';
        buzzerStatusText.style.color = 'var(--danger-red)';
      } else {
        buzzerStatusText.textContent = `玩家 ${name} 答錯，機會遞補中...`;
        buzzerStatusText.style.color = 'var(--warning-amber)';
      }
    }
  }
});
