document.addEventListener('DOMContentLoaded', () => {
    // Determine the host dynamically based on where the app is served from
    const socket = io(); 

    // DOM Elements
    const statusText = document.getElementById('status');
    const roomInfo = document.getElementById('room-info');
    const roomIdDisplay = document.getElementById('room-id-display');
    const lobbyDiv = document.getElementById('lobby');
    const waitingScreenDiv = document.getElementById('waiting-screen');
    const gameContainerDiv = document.getElementById('game-container');
    const playerIndicator = document.getElementById('player-indicator');
    
    // Inputs/Buttons
    const createRoomBtn = document.getElementById('create-room-btn');
    const joinRoomBtn = document.getElementById('join-room-btn');
    const roomCodeInput = document.getElementById('room-code-input');
    const joinError = document.getElementById('join-error');
    const resetBtn = document.getElementById('reset-btn');
    const bigRoomCode = document.getElementById('big-room-code');

    const cells = document.querySelectorAll('.cell');

    // Local State
    let currentRoom = null;
    let myPlayer = null; // 'X' or 'O'
    let localBoard = ['', '', '', '', '', '', '', '', ''];
    let localCurrentTurn = 'X';
    let isGameOver = false;

    const WINNING_CONDITIONS = [
        [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
        [0, 3, 6], [1, 4, 7], [2, 5, 8], // Cols
        [0, 4, 8], [2, 4, 6]             // Diagonals
    ];

    statusText.textContent = 'Welcome! Create or Join a Room.';

    // --- Socket Setup & UI Events ---

    createRoomBtn.addEventListener('click', () => {
        socket.emit('create_room');
    });

    joinRoomBtn.addEventListener('click', () => {
        const code = roomCodeInput.value.trim().toUpperCase();
        if (code.length === 4) {
            joinError.textContent = '';
            socket.emit('join_room', code);
        } else {
            joinError.textContent = 'Please enter a 4-letter code';
        }
    });

    socket.on('room_created', (roomId) => {
        currentRoom = roomId;
        showWaitingScreen(roomId);
    });

    socket.on('player_assignment', (playerSign) => {
        myPlayer = playerSign;
        playerIndicator.textContent = `You are: ${myPlayer}`;
    });

    socket.on('room_joined', (roomId) => {
        currentRoom = roomId;
    });

    socket.on('game_start', (roomData) => {
        localBoard = roomData.board;
        localCurrentTurn = roomData.currentPlayer;
        isGameOver = false;
        showGameUI();
        updateBoardUI();
        updateStatus();
    });

    socket.on('update_board', ({ board, currentPlayer, lastMoveIndex, lastMoveSign }) => {
        localBoard = board;
        localCurrentTurn = currentPlayer;
        
        // Update the specific cell without rewriting everything for animation
        const cell = cells[lastMoveIndex];
        cell.textContent = lastMoveSign;
        cell.classList.add(lastMoveSign.toLowerCase());
        
        checkLocalWinState(); // Check if this new move resulted in a win

        if (!isGameOver) {
            updateStatus();
        }
    });

    socket.on('game_ended', (winner) => {
        isGameOver = true;
        setTurnStateClass(false); // disable hovers

        if (winner === 'Draw') {
            statusText.textContent = 'Game Ended in a Draw!';
            statusText.className = 'status';
        } else {
            statusText.textContent = `Player ${winner} Wins!`;
            statusText.className = 'status winner';
        }
        
        resetBtn.style.display = 'block';
    });

    socket.on('game_restarted', (roomData) => {
        localBoard = roomData.board;
        localCurrentTurn = roomData.currentPlayer;
        isGameOver = false;
        
        cells.forEach(cell => {
            cell.textContent = '';
            cell.className = 'cell'; 
            cell.style.color = '';
        });

        resetBtn.style.display = 'none';
        updateStatus();
        updateBoardUI(); // Reset classes
    });

    socket.on('error_message', (msg) => {
        joinError.textContent = msg;
    });

    socket.on('opponent_disconnected', () => {
        isGameOver = true;
        setTurnStateClass(false);
        statusText.textContent = 'Opponent disconnected.';
        statusText.className = 'status error';
        resetBtn.style.display = 'none';
        
        // Return to lobby after 3 seconds
        setTimeout(() => {
            currentRoom = null;
            myPlayer = null;
            showLobbyScreen();
        }, 3000);
    });

    // --- Game Logic ---

    cells.forEach(cell => {
        cell.addEventListener('click', handleCellClick);
    });

    resetBtn.addEventListener('click', () => {
        if (!currentRoom) return;
        socket.emit('restart_game', currentRoom);
    });

    function handleCellClick(e) {
        if (isGameOver) return;
        
        const cell = e.target;
        const index = parseInt(cell.getAttribute('data-index'));

        // Prevent moving if not my turn or cell taken
        if (localCurrentTurn !== myPlayer || localBoard[index] !== '') {
            return; 
        }

        // Optimistically make move locally (server will confirm)
        localBoard[index] = myPlayer;
        socket.emit('make_move', { roomId: currentRoom, index: index });
    }

    function checkLocalWinState() {
        let roundWon = false;
        let winNodes = [];

        for (let i = 0; i < WINNING_CONDITIONS.length; i++) {
            const [a, b, c] = WINNING_CONDITIONS[i];
            
            if (localBoard[a] && localBoard[a] === localBoard[b] && localBoard[a] === localBoard[c]) {
                roundWon = true;
                winNodes = [a, b, c];
                break;
            }
        }

        if (roundWon) {
            isGameOver = true;
            const winningPlayer = localBoard[winNodes[0]];

            // Highlight win path immediately
            winNodes.forEach(index => {
                cells[index].classList.add('win');
                const color = winningPlayer === 'X' ? '#374151' : '#9ca3af';
                cells[index].style.color = color; 
            });

            // If we are the ones who just played the winning move, tell the server
            if (winningPlayer === myPlayer) {
                socket.emit('game_over', { roomId: currentRoom, winner: winningPlayer });
            }
            return;
        }

        if (!localBoard.includes('')) {
            isGameOver = true;
            // Tell server about draw
            if (localCurrentTurn !== myPlayer) { // Means it was our move that drew the game
                 socket.emit('game_over', { roomId: currentRoom, winner: 'Draw' });
            }
        }
    }

    // --- Visual Helper Functions ---

    function showLobbyScreen() {
        lobbyDiv.style.display = 'flex';
        waitingScreenDiv.style.display = 'none';
        gameContainerDiv.style.display = 'none';
        roomInfo.style.display = 'none';
        statusText.textContent = 'Welcome! Create or Join a Room.';
        statusText.className = 'status';
        joinError.textContent = '';
        roomCodeInput.value = '';
    }

    function showWaitingScreen(roomId) {
        lobbyDiv.style.display = 'none';
        gameContainerDiv.style.display = 'none';
        waitingScreenDiv.style.display = 'block';
        bigRoomCode.textContent = roomId;
        statusText.textContent = 'Connecting...';
    }

    function showGameUI() {
        lobbyDiv.style.display = 'none';
        waitingScreenDiv.style.display = 'none';
        gameContainerDiv.style.display = 'block';
        roomInfo.style.display = 'inline-block';
        roomIdDisplay.textContent = currentRoom;
        resetBtn.style.display = 'none';
    }

    function updateBoardUI() {
        cells.forEach((cell, i) => {
            const sign = localBoard[i];
            cell.textContent = sign;
            cell.className = 'cell'; // remove x, o, win classes
            if (sign) {
                cell.classList.add(sign.toLowerCase());
            }
        });
    }

    function updateStatus() {
        statusText.className = 'status';
        if (localCurrentTurn === myPlayer) {
            statusText.textContent = "Your Turn";
            statusText.classList.add('x-turn'); // For styling
            setTurnStateClass(true);
        } else {
            statusText.textContent = "Opponent's Turn";
            statusText.classList.add('o-turn'); // For styling
            setTurnStateClass(false);
        }
    }

    // Adds/removes a class that enables the cursor:pointer and hover effects on empty cells
    function setTurnStateClass(isMyTurn) {
        cells.forEach((cell, i) => {
            if (isMyTurn && localBoard[i] === '') {
                cell.classList.add('enabled');
            } else {
                cell.classList.remove('enabled');
            }
        });
    }
});
