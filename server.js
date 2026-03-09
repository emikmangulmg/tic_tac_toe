const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files from the current directory
app.use(express.static(__dirname));

const rooms = {};

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // Create a new room
    socket.on('create_room', () => {
        // Generate a simple 4-character room code
        const roomId = Math.random().toString(36).substring(2, 6).toUpperCase();
        rooms[roomId] = {
            players: [socket.id],
            board: ['', '', '', '', '', '', '', '', ''],
            currentPlayer: 'X',
            isActive: true
        };
        socket.join(roomId);
        socket.emit('room_created', roomId);
        socket.emit('player_assignment', 'X'); // Creator is always X
    });

    // Join an existing room
    socket.on('join_room', (roomId) => {
        roomId = roomId.toUpperCase();
        const room = rooms[roomId];

        if (room) {
            if (room.players.length === 1) {
                room.players.push(socket.id);
                socket.join(roomId);
                socket.emit('room_joined', roomId);
                socket.emit('player_assignment', 'O'); // Joiner is always O
                
                // Notify both players that the game can start
                io.to(roomId).emit('game_start', room);
            } else {
                socket.emit('error_message', 'Room is full!');
            }
        } else {
            socket.emit('error_message', 'Room not found!');
        }
    });

    // Handle a move
    socket.on('make_move', ({ roomId, index }) => {
        const room = rooms[roomId];
        if (!room || !room.isActive) return;

        // Verify it's the correct player's turn
        const playerSign = room.players[0] === socket.id ? 'X' : 'O';
        if (playerSign !== room.currentPlayer) return;

        // Verify the spot is empty
        if (room.board[index] !== '') return;

        // Make the move
        room.board[index] = playerSign;
        room.currentPlayer = room.currentPlayer === 'X' ? 'O' : 'X';

        // Broadcast the updated board back to the room
        io.to(roomId).emit('update_board', {
            board: room.board,
            currentPlayer: room.currentPlayer,
            lastMoveIndex: index,
            lastMoveSign: playerSign
        });
    });

    // Handle game over state updates
    socket.on('game_over', ({ roomId, winner }) => {
       const room = rooms[roomId];
       if(room) {
           room.isActive = false;
           // Notify everyone who the winner was, or if it was a draw
           io.to(roomId).emit('game_ended', winner);
       }
    });

    // Handle game reset requests
    socket.on('restart_game', (roomId) => {
        const room = rooms[roomId];
        if (room) {
            room.board = ['', '', '', '', '', '', '', '', ''];
            room.currentPlayer = 'X';
            room.isActive = true;
            io.to(roomId).emit('game_restarted', room);
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        // Find if they were in any room and notify the other player
        for (const roomId in rooms) {
            const room = rooms[roomId];
            if (room.players.includes(socket.id)) {
                io.to(roomId).emit('opponent_disconnected');
                delete rooms[roomId]; // Clean up the room
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
});
