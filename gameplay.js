const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');

const ROWS = 6;
const COLS = 7;
const CELL_SIZE = 100;
const RADIUS = 38;

// Parse URL query parameter (?mode=single or ?mode=double)
const urlParams = new URLSearchParams(window.location.search);
const gameMode = urlParams.get('mode') || 'double';

// Initialize backend game engine & AI agent (Tigger plays as PLAYER_2)
const game = new Game();
const aiAgent = gameMode === 'single' ? new Agent(PLAYER_2, 'minimax', 2) : null;
let isAITurn = false; // Prevent human clicks while AI is thinking/moving

// Load character piece images
const poohImg = new Image();
poohImg.src = 'Graphics/pooh_face.png';

const tiggerImg = new Image();
tiggerImg.src = 'Graphics/tigger_face.png';

// Track mouse hover, falling animation, and sequential winning flash state
let hoverTarget = null;   // { row, col } in backend coordinates
let fallingPiece = null;  // { player, targetRow, col, currentY, targetY, velocity }
let winningFlash = null;  // { cells: [{ row, col }, ...], activeIndex }

// Helper: Convert backend row (0 at bottom) to canvas Y center (0 at top)
function getCanvasY(backendRow) {
  const canvasRow = ROWS - 1 - backendRow;
  return canvasRow * CELL_SIZE + CELL_SIZE / 2;
}

// Helper: Convert column to canvas X center
function getCanvasX(col) {
  return col * CELL_SIZE + CELL_SIZE / 2;
}

// Helper: Find the lowest valid backend row in a given column using backend rules
function findDropRow(col) {
  for (let r = 0; r < ROWS; r++) {
    if (game.isValidMove(game.currentPlayer, r, col)) {
      return r;
    }
  }
  return -1;
}

// Helper: Locate the 4 connected cells in sequence for the winning player
function findWinningCells(player) {
  const directions = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, 1],  // Diagonal up-right
    [1, -1]  // Diagonal up-left
  ];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (game.board.getCell(r, c) !== player) continue;

      for (const [dr, dc] of directions) {
        const cells = [];
        for (let step = 0; step < 4; step++) {
          const nr = r + step * dr;
          const nc = c + step * dc;
          if (!game.board.isValidPosition(nr, nc) || game.board.getCell(nr, nc) !== player) {
            break;
          }
          cells.push({ row: nr, col: nc });
        }

        if (cells.length === 4) {
          return cells;
        }
      }
    }
  }
  return null;
}

// Helper: Draw a circular clipped character face at (x, y) with optional flash pop
function drawPiece(player, x, y, isFlashing = false) {
  const img = player === PLAYER_1 ? poohImg : tiggerImg;
  const drawRadius = isFlashing ? RADIUS * 1.14 : RADIUS;

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, drawRadius - 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip(); // Clip image neatly inside the circular slot

  if (img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, x - drawRadius, y - drawRadius, drawRadius * 2, drawRadius * 2);
  } else {
    // Fallback color if image is still loading
    ctx.fillStyle = player === PLAYER_1 ? '#FFD15C' : '#FF7B29';
    ctx.fill();
  }

  // Soft warm highlight shimmer when this piece is actively flashing (no plastic outline)
  if (isFlashing) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fill();
  }

  ctx.restore();
}

// Helper: Flash the 4 winning pieces sequentially for 2 full rounds before redirecting
function startWinningFlash(winner) {
  const cells = findWinningCells(winner);
  const redirectUrl = winner === PLAYER_1 ? 'winnie.html' : 'tigger.html';

  // If won via full-board tiebreaker (no 4-in-a-row), redirect after a brief pause
  if (!cells) {
    render();
    setTimeout(() => {
      window.location.href = redirectUrl;
    }, 700);
    return;
  }

  let step = 0;
  const totalSteps = 8; // 4 pieces x 2 rounds
  winningFlash = {
    cells: cells,
    activeIndex: 0
  };
  render();

  const flashInterval = setInterval(() => {
    step++;
    if (step < totalSteps) {
      winningFlash.activeIndex = step % 4;
      render();
    } else {
      clearInterval(flashInterval);
      winningFlash = null;
      window.location.href = redirectUrl;
    }
  }, 170);
}

// Helper: Trigger free-fall animation for any move (human or AI)
function startDropAnimation(targetRow, col) {
  fallingPiece = {
    player: game.currentPlayer,
    targetRow: targetRow,
    col: col,
    currentY: -RADIUS,
    targetY: getCanvasY(targetRow),
    velocity: 0
  };
  hoverTarget = null;
  canvas.style.cursor = 'default';
  requestAnimationFrame(animateDrop);
}

// Trigger AI agent's turn with a short natural delay
function triggerAITurn() {
  if (!aiAgent || game.gameOver || game.currentPlayer !== aiAgent.player) return;

  isAITurn = true;
  setTimeout(() => {
    const move = aiAgent.chooseMove(game);
    isAITurn = false;
    if (move) {
      startDropAnimation(move.row, move.col);
    }
  }, 350); // 350ms pause so Tigger's move feels natural
}

// Render the entire board, pieces, hover highlight, and active animations
function render() {
  // 1. Honey board base
  ctx.fillStyle = '#F4A938';
  ctx.fillRect(0, 0, COLS * CELL_SIZE, ROWS * CELL_SIZE);

  // 2. Draw empty slots & settled pieces from backend board
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const centerX = getCanvasX(c);
      const centerY = getCanvasY(r);
      const isHoveredValidSlot =
        hoverTarget &&
        hoverTarget.row === r &&
        hoverTarget.col === c &&
        !fallingPiece &&
        !isAITurn &&
        !game.gameOver;

      // Check if this cell is the active piece in the 2-round sequential flash
      let isFlashing = false;
      if (winningFlash) {
        const activeCell = winningFlash.cells[winningFlash.activeIndex];
        isFlashing = activeCell && activeCell.row === r && activeCell.col === c;
      }

      // Empty slot background
      ctx.beginPath();
      ctx.arc(centerX, centerY, RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFDF5';
      ctx.fill();

      // Highlight valid drop target in Winnie's warm honey yellow
      if (isHoveredValidSlot) {
        ctx.fillStyle = 'rgba(255, 209, 92, 0.55)';
        ctx.fill();
      }

      // Slot border shadow
      ctx.beginPath();
      ctx.arc(centerX, centerY, RADIUS, 0, Math.PI * 2);
      ctx.lineWidth = isHoveredValidSlot ? 4 : 3;
      ctx.strokeStyle = isHoveredValidSlot ? '#E08E0B' : '#B86B11';
      ctx.stroke();

      // Draw settled piece on top so flash pop feels crisp and clean
      const cellValue = game.board.getCell(r, c);
      if (cellValue !== EMPTY) {
        drawPiece(cellValue, centerX, centerY, isFlashing);
      }
    }
  }

  // 3. Draw currently falling piece during free-fall animation
  if (fallingPiece) {
    const x = getCanvasX(fallingPiece.col);
    drawPiece(fallingPiece.player, x, fallingPiece.currentY);
  }
}

// Free-fall animation loop using gravity acceleration
function animateDrop() {
  if (!fallingPiece) return;

  const gravity = 1.8; // Acceleration per frame
  fallingPiece.velocity += gravity;
  fallingPiece.currentY += fallingPiece.velocity;

  // Check if piece reached its target slot
  if (fallingPiece.currentY >= fallingPiece.targetY) {
    const { targetRow, col } = fallingPiece;
    fallingPiece = null;

    // Update backend state once the piece lands
    game.runTurn(targetRow, col);
    const winner = game.updateWinner();

    if (winner !== EMPTY) {
      startWinningFlash(winner);
      return;
    }

    render();

    // If Single Player mode, and it's now AI's turn, let Tigger play!
    if (gameMode === 'single' && game.currentPlayer === aiAgent.player) {
      triggerAITurn();
    }
    return;
  }

  render();
  requestAnimationFrame(animateDrop);
}

// Mouse move: highlight ONLY when the cursor is directly over the exact valid drop slot
canvas.addEventListener('mousemove', (e) => {
  if (game.gameOver || fallingPiece || isAITurn) {
    canvas.style.cursor = 'default';
    hoverTarget = null;
    render();
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  const col = Math.floor(mouseX / CELL_SIZE);
  const canvasRow = Math.floor(mouseY / CELL_SIZE);
  const hoveredBackendRow = ROWS - 1 - canvasRow;

  if (col >= 0 && col < COLS && hoveredBackendRow >= 0 && hoveredBackendRow < ROWS) {
    const validDropRow = findDropRow(col);

    // Only highlight and show hand cursor if hovering over the exact valid landing slot
    if (validDropRow !== -1 && hoveredBackendRow === validDropRow) {
      hoverTarget = { row: validDropRow, col };
      canvas.style.cursor = 'pointer';
      render();
      return;
    }
  }

  // Otherwise keep normal arrow cursor and no highlight
  hoverTarget = null;
  canvas.style.cursor = 'default';
  render();
});

// Clear highlight when mouse leaves the canvas
canvas.addEventListener('mouseleave', () => {
  hoverTarget = null;
  canvas.style.cursor = 'default';
  render();
});

// Click: trigger free-fall drop only when clicking a valid drop slot on human's turn
canvas.addEventListener('click', (e) => {
  if (game.gameOver || fallingPiece || isAITurn) return;

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  const col = Math.floor(mouseX / CELL_SIZE);
  const canvasRow = Math.floor(mouseY / CELL_SIZE);
  const clickedBackendRow = ROWS - 1 - canvasRow;

  if (col < 0 || col >= COLS || clickedBackendRow < 0 || clickedBackendRow >= ROWS) return;

  const targetRow = findDropRow(col);

  // Only drop if the clicked cell is the exact valid slot
  if (targetRow === -1 || clickedBackendRow !== targetRow) return;

  startDropAnimation(targetRow, col);
});

// Ensure board renders once images finish loading
poohImg.onload = render;
tiggerImg.onload = render;
render();