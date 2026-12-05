const Tetris = (() => {
  const width = 10;
  const height = 22;
  const hiddenRows = 2;
  const emptyRow = ".".repeat(width);
  const spawnShapes = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]],
    J: [[0, 0], [0, 1], [1, 1], [2, 1]],
    L: [[2, 0], [0, 1], [1, 1], [2, 1]],
    O: [[1, 0], [2, 0], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]],
    T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    Z: [[0, 0], [1, 0], [1, 1], [2, 1]]
  };
  const rotations = Object.fromEntries(Object.entries(spawnShapes).map(([type, points]) => {
    const states = [points];
    const edge = type === "I" ? 3 : 2;
    for (let turn = 1; turn < 4 && type !== "O"; turn += 1) {
      states.push(states.at(-1).map(([x, y]) => [edge - y, x]));
    }
    return [type, states];
  }));

  // SRS kick offsets with positive y pointing down.
  const normalKicks = {
    "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]]
  };
  const iKicks = {
    "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
    "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]]
  };

  function field(bottomRows) {
    return [...Array(height - bottomRows.length).fill(emptyRow), ...bottomRows];
  }

  function spawn(type) {
    return { type, x: 3, y: hiddenRows, rotation: 0, kick: null };
  }

  function cells(piece) {
    return rotations[piece.type][piece.rotation].map(([x, y]) => [piece.x + x, piece.y + y]);
  }

  function fits(board, piece) {
    return cells(piece).every(([x, y]) => x >= 0 && x < width && board[y]?.[x] === ".");
  }

  function move(board, piece, dx, dy) {
    const next = { ...piece, x: piece.x + dx, y: piece.y + dy, kick: null };
    return fits(board, next) ? next : piece;
  }

  function rotate(board, piece, direction) {
    if (piece.type === "O") return piece;
    const rotation = (piece.rotation + direction + 4) % 4;
    const table = piece.type === "I" ? iKicks : normalKicks;
    const kicks = table[`${piece.rotation}>${rotation}`];
    for (const [kick, [dx, dy]] of kicks.entries()) {
      const next = { ...piece, x: piece.x + dx, y: piece.y + dy, rotation, kick };
      if (fits(board, next)) return next;
    }
    return piece;
  }

  function drop(board, piece) {
    let landing = piece;
    for (let next = move(board, landing, 0, 1); next !== landing; next = move(board, landing, 0, 1)) {
      landing = next;
    }
    return landing;
  }

  function isFullTSpin(board, piece) {
    if (piece.type !== "T" || piece.kick === null) return false;
    // The corners are in clockwise order, starting at the upper left.
    const corners = [[0, 0], [2, 0], [2, 2], [0, 2]]
      .map(([x, y]) => board[piece.y + y]?.[piece.x + x] !== ".");
    const front = piece.rotation;
    return corners.filter(Boolean).length >= 3
      && (piece.kick === 4 || (corners[front] && corners[(front + 1) % 4]));
  }

  function lock(board, piece) {
    const placed = board.map(row => [...row]);
    for (const [x, y] of cells(piece)) placed[y][x] = piece.type;
    const kept = placed.filter(row => row.includes(".")).map(row => row.join(""));
    const nextBoard = field(kept);
    return {
      board: nextBoard,
      lines: height - kept.length,
      perfectClear: nextBoard.every(row => row === emptyRow),
      toppedOut: nextBoard.slice(0, hiddenRows).some(row => row !== emptyRow)
    };
  }

  function canFinishTsd(board) {
    const piece = spawn("T");
    if (!fits(board, piece)) return false;

    // Search the same moves available to the player, including SRS kicks.
    const pending = [piece];
    const visited = new Set();
    for (let index = 0; index < pending.length; index += 1) {
      const current = pending[index];
      const key = `${current.x},${current.y},${current.rotation},${current.kick}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const down = move(board, current, 0, 1);
      if (down === current && isFullTSpin(board, current)) {
        const result = lock(board, current);
        if (result.lines === 2 && !result.toppedOut) return true;
      }
      for (const next of [
        down, move(board, current, -1, 0), move(board, current, 1, 0),
        rotate(board, current, -1), rotate(board, current, 1)
      ]) {
        if (next !== current) pending.push(next);
      }
    }
    return false;
  }

  function start(problem) {
    return {
      problem,
      board: field(problem.start),
      active: spawn(problem.queue[0]),
      next: 1,
      hold: problem.hold ?? null,
      holdUsed: false,
      placed: 0,
      lines: 0,
      status: "playing"
    };
  }

  function canHold(attempt) {
    return attempt.status === "playing" && !attempt.holdUsed
      && (attempt.hold !== null || attempt.next < attempt.problem.queue.length);
  }

  function afterLock(attempt) {
    const { board, lines, perfectClear, toppedOut } = lock(
      attempt.board, drop(attempt.board, attempt.active)
    );
    const placed = attempt.placed + 1;
    const next = { ...attempt, board, placed, lines, active: null, holdUsed: false };
    if (toppedOut) return { ...next, status: "topped-out" };
    if (placed === attempt.problem.queue.length) {
      const won = attempt.problem.goal === "tsd" ? canFinishTsd(board) : perfectClear;
      return { ...next, status: won ? "won" : "lost" };
    }

    const upcoming = attempt.problem.queue[attempt.next];
    next.active = spawn(upcoming ?? attempt.hold);
    if (upcoming) next.next += 1;
    else next.hold = null;
    return fits(board, next.active) ? next : { ...next, active: null, status: "topped-out" };
  }

  function play(attempt, action) {
    if (attempt.status !== "playing") return attempt;
    const { board, active } = attempt;
    if (action === "U") return afterLock(attempt);
    if (action === "H") {
      if (!canHold(attempt)) return attempt;
      const piece = spawn(attempt.hold ?? attempt.problem.queue[attempt.next]);
      const fitsAtSpawn = fits(board, piece);
      return {
        ...attempt,
        active: fitsAtSpawn ? piece : null,
        status: fitsAtSpawn ? "playing" : "topped-out",
        next: attempt.next + (attempt.hold === null ? 1 : 0),
        hold: active.type,
        holdUsed: true
      };
    }
    const piece = {
      L: () => move(board, active, -1, 0),
      R: () => move(board, active, 1, 0),
      D: () => move(board, active, 0, 1),
      Z: () => rotate(board, active, -1),
      X: () => rotate(board, active, 1)
    }[action]?.();
    return piece && piece !== active ? { ...attempt, active: piece } : attempt;
  }

  return { width, height, hiddenRows, spawnShapes, cells, drop, start, canHold, play };
})();
