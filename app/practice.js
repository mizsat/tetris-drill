const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(element => [element.id, element]));
const filterButtons = [...document.querySelectorAll("[data-filter]")];
const moveButtons = [...document.querySelectorAll(".touch-controls button")];
const cells = Array.from({ length: Tetris.width * (Tetris.height - Tetris.hiddenRows) }, () => {
  const cell = document.createElement("span");
  cell.className = "cell";
  cell.setAttribute("aria-hidden", "true");
  return cell;
});
ui.board.replaceChildren(...cells);

const actionForKey = {
  ArrowLeft: "L", ArrowRight: "R", ArrowDown: "D", ArrowUp: "U",
  KeyZ: "Z", KeyX: "X", Space: "H", KeyR: "reset", KeyB: "previous", KeyN: "next", KeyC: "mark"
};
const keyLabel = { L: "←", R: "→", D: "↓", U: "↑", Z: "Z", X: "X", H: "Space" };
const repeatable = new Set(["L", "R", "D"]);
const progressKey = "stack-lab-puzzles-v1";
const marksKey = "stack-lab-review-marks-v1";

// Keep saved progress and links from before the TSD problems were renumbered.
function currentProblemId(id) {
  const oldId = /^tsd-(second|third)-(\d+)$/.exec(id);
  if (!oldId) return id;
  const number = Number(oldId[2]);
  if (oldId[1] === "second" && number >= 1 && number <= 32) return `tsd-basic-${90 + number}`;
  if (oldId[1] === "third" && number >= 1 && number <= 26) return `tsd-basic-${122 + number}`;
  return id;
}

function loadProblemIds(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(saved)) {
      return new Set(saved.filter(id => typeof id === "string").map(currentProblemId));
    }
  } catch {
    // Play still works if the browser blocks storage for local files.
  }
  return new Set();
}

function saveProblemIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Keep changes in this session when storage is unavailable.
  }
}

const solved = loadProblemIds(progressKey);
const marked = loadProblemIds(marksKey);
let filter = "all";
let onlyMarked = ui["marked-only"].checked;
let available = onlyMarked ? puzzles.filter(problem => marked.has(problem.id)) : puzzles;
let listedProblems;
let attempt;
let press;

function createMino(type) {
  const span = document.createElement("span");
  if (!type) {
    span.className = "empty-piece";
    span.textContent = "—";
    return span;
  }
  span.className = "mino";
  span.dataset.piece = type;
  span.setAttribute("role", "img");
  span.setAttribute("aria-label", `${type}ミノ`);
  for (const [x, y] of Tetris.spawnShapes[type]) {
    const block = document.createElement("i");
    block.style.gridColumn = x + 1;
    block.style.gridRow = y + 1;
    span.append(block);
  }
  return span;
}

function renderBoard() {
  const { board, active } = attempt;
  const ghost = active && Tetris.drop(board, active);
  const ghostCells = new Set(ghost ? Tetris.cells(ghost).map(([x, y]) => y * Tetris.width + x) : []);
  const activeCells = new Set(active ? Tetris.cells(active).map(([x, y]) => y * Tetris.width + x) : []);
  const hidden = Tetris.hiddenRows * Tetris.width;
  for (const [index, cell] of cells.entries()) {
    const position = index + hidden;
    const isActive = activeCells.has(position);
    const isGhost = !isActive && ghostCells.has(position);
    const type = isActive || isGhost ? active.type : board[Math.floor(position / Tetris.width)][position % Tetris.width];
    if (type === ".") delete cell.dataset.piece;
    else cell.dataset.piece = type;
    cell.classList.toggle("ghost", isGhost);
  }
  ui.board.setAttribute("aria-label", active ? `練習盤面。操作中は${active.type}ミノ` : "練習盤面");
}

function renderStatus() {
  const { status, placed, lines, problem } = attempt;
  const messages = {
    won: problem.goal === "tsd" ? "クリア！ TSD待ち完成" : "クリア！ パーフェクトクリア",
    lost: problem.goal === "tsd" ? "この盤面からはTSDを打てません。" : "盤面にブロックが残っています。",
    "topped-out": "盤面の上までブロックが積み上がりました。"
  };
  const lineText = lines ? ` · ${lines}ライン消去` : "";
  const message = messages[status] ?? `${placed} / ${problem.queue.length} ミノ設置${lineText}`;
  if (ui.status.textContent !== message) ui.status.textContent = message;
  ui.status.dataset.status = status;
}

function renderAttempt(refreshPieces = true) {
  renderBoard();
  renderStatus();
  if (!refreshPieces) return;

  const { problem, next, hold, status } = attempt;
  ui["hold-piece"].replaceChildren(createMino(hold));
  ui["hold-button"].disabled = !Tetris.canHold(attempt);
  const upcoming = [...problem.queue.slice(next)];
  ui.queue.replaceChildren(...(upcoming.length ? upcoming : [null]).map(type => {
    const item = document.createElement("li");
    item.append(createMino(type));
    return item;
  }));
  for (const button of moveButtons) button.disabled = status !== "playing";
}

function renderSolution() {
  let example = Tetris.start(attempt.problem);
  const steps = attempt.problem.solution.map(path => {
    const step = document.createElement("li");
    const active = (path.startsWith("H") ? Tetris.play(example, "H") : example).active;
    step.append(`${active.type}ミノ `);
    for (const group of path.match(/(.)\1*/g)) {
      const key = document.createElement("kbd");
      key.textContent = keyLabel[group[0]];
      step.append(key);
      if (group.length > 1) step.append(`×${group.length}`);
    }
    for (const action of path) example = Tetris.play(example, action);
    return step;
  });
  ui["solution-steps"].replaceChildren(...steps);
}

function renderList(revealCurrent = false) {
  for (const button of filterButtons) {
    button.setAttribute("aria-pressed", String(filter === button.dataset.filter));
  }
  const list = ui["problem-list"];
  if (listedProblems !== available) {
    const items = available.map(problem => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      const title = document.createElement("span");
      const meta = document.createElement("span");
      const status = document.createElement("span");
      const mark = document.createElement("span");
      button.type = "button";
      button.dataset.problem = problem.id;
      title.className = "problem-name";
      meta.className = "problem-meta";
      status.className = "problem-status";
      mark.className = "problem-mark check-icon";
      mark.setAttribute("role", "img");
      mark.setAttribute("aria-label", "チェック済み");
      title.textContent = problem.title;
      meta.append(status, mark);
      button.append(title, meta);
      item.append(button);
      return item;
    });
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "problem-empty";
      empty.textContent = "この種類にチェック済みの問題はありません。";
      items.push(empty);
    }
    list.replaceChildren(...items);
    listedProblems = available;
    revealCurrent = true;
  }

  const buttons = list.querySelectorAll("[data-problem]");
  const currentIsListed = available.includes(attempt.problem);
  for (const button of buttons) {
    const isCurrent = button.dataset.problem === attempt.problem.id;
    const isSolved = solved.has(button.dataset.problem);
    button.tabIndex = isCurrent || (!currentIsListed && button === buttons[0]) ? 0 : -1;
    if (isCurrent) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
    button.classList.toggle("solved", isSolved);
    const { firstElementChild: status, lastElementChild: mark } = button.lastElementChild;
    const message = isSolved ? "✓ クリア済み" : "未クリア";
    if (status.textContent !== message) status.textContent = message;
    mark.hidden = !marked.has(button.dataset.problem);
  }
  if (revealCurrent) revealProblem(list.querySelector('[aria-current="true"]'));

  ui.previous.disabled = !adjacentProblem(-1);
  ui.next.disabled = !adjacentProblem(1);
  ui["clear-history"].disabled = solved.size === 0;
  ui.progress.textContent = `クリア ${available.filter(problem => solved.has(problem.id)).length} / ${available.length}`;
  const hasMark = marked.has(attempt.problem.id);
  ui["mark-problem"].setAttribute("aria-pressed", String(hasMark));
  ui["mark-problem"].title = hasMark ? "チェックを外す（C）" : "チェックする（C）";
}

function revealProblem(button) {
  if (!button) return;
  const list = ui["problem-list"];
  const row = button.getBoundingClientRect();
  const viewport = list.getBoundingClientRect();
  if (row.top < viewport.top + 4) list.scrollTop -= viewport.top + 4 - row.top;
  else if (row.bottom > viewport.bottom - 4) list.scrollTop += row.bottom - viewport.bottom + 4;
}

function selectProblem(problem) {
  attempt = Tetris.start(problem);
  const isTsd = problem.goal === "tsd";
  ui.goal.textContent = isTsd ? "TSDの形作り" : "パーフェクトクリア";
  ui["problem-title"].textContent = problem.title;
  let goalInstruction = `指定の${problem.queue.length}ミノで、盤面のブロックをすべて消そう。`;
  if (isTsd) {
    goalInstruction = "指定のミノを置いてTSD待ちを作ろう。最後のミノを置くと自動で判定します。";
  } else if (problem.hold) {
    goalInstruction = "TSD後の盤面からパフェを狙おう。ホールドを含む6ミノのうち5つを置きます。";
  }
  ui.instruction.textContent = goalInstruction;
  ui.solution.open = false;
  renderSolution();
  renderAttempt();
  renderList(true);
}

function setFilter(value) {
  filter = value;
  available = filter === "all" && !onlyMarked ? puzzles : puzzles.filter(problem =>
    (filter === "all" || problem.goal === filter) && (!onlyMarked || marked.has(problem.id))
  );
}

function goTo(problem, updateAddress = true) {
  if (!problem) return;
  selectProblem(problem);
  if (updateAddress && location.hash !== `#${problem.id}`) location.hash = problem.id;
}

function adjacentProblem(direction) {
  const current = available.indexOf(attempt.problem);
  if (current >= 0) return available[current + direction];

  // The current board stays open when its problem is removed from the filtered list.
  const position = puzzles.indexOf(attempt.problem);
  return direction < 0
    ? available.findLast(problem => puzzles.indexOf(problem) < position)
    : available.find(problem => puzzles.indexOf(problem) > position);
}

function goToPreviousProblem() {
  goTo(adjacentProblem(-1));
}

function goToNextProblem() {
  goTo(adjacentProblem(1));
}

function readAddress() {
  const hash = location.hash.slice(1);
  const id = currentProblemId(hash);
  if (id === "tsd" || id === "pc") {
    setFilter(id);
    goTo(available[0] ?? puzzles.find(problem => problem.goal === id), false);
    return;
  }
  const problem = puzzles.find(item => item.id === id) ?? puzzles[0];
  if (id !== hash) location.replace(`#${id}`);
  if (filter !== "all" && problem.goal !== filter) setFilter("all");
  if (attempt?.problem !== problem) goTo(problem, false);
}

function toggleMark() {
  const id = attempt.problem.id;
  if (marked.has(id)) marked.delete(id);
  else marked.add(id);
  saveProblemIds(marksKey, marked);
  if (onlyMarked) setFilter(filter);
  renderList();
}

function perform(action) {
  if (action === "mark") {
    toggleMark();
    return;
  }
  if (action === "previous") {
    goToPreviousProblem();
    return;
  }
  if (action === "next") {
    goToNextProblem();
    return;
  }
  if (action === "reset") {
    attempt = Tetris.start(attempt.problem);
    renderAttempt();
    return;
  }
  const next = Tetris.play(attempt, action);
  if (next === attempt) return;
  attempt = next;
  if (attempt.status === "won") {
    solved.add(attempt.problem.id);
    saveProblemIds(progressKey, solved);
    renderList();
  }
  renderAttempt(action === "H" || action === "U");
}

for (const button of filterButtons) {
  button.addEventListener("click", () => {
    setFilter(button.dataset.filter);
    if (available.length && !available.includes(attempt.problem)) goTo(available[0]);
    else renderList();
  });
}
ui["marked-only"].addEventListener("change", event => {
  onlyMarked = event.target.checked;
  setFilter(filter);
  renderList();
});
ui["mark-problem"].addEventListener("click", toggleMark);
ui["problem-list"].addEventListener("click", event => {
  const button = event.target.closest("[data-problem]");
  if (!button) return;
  const problem = available.find(item => item.id === button.dataset.problem);
  if (problem !== attempt.problem) goTo(problem);
  ui.board.focus({ preventScroll: true });
});
ui["problem-list"].addEventListener("keydown", event => {
  const buttons = [...ui["problem-list"].querySelectorAll("[data-problem]")];
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  const destination = {
    ArrowUp: Math.max(0, index - 1), ArrowDown: Math.min(buttons.length - 1, index + 1),
    Home: 0, End: buttons.length - 1
  }[event.key];
  if (destination === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  buttons[destination].focus({ preventScroll: true });
  revealProblem(buttons[destination]);
});
ui.previous.addEventListener("click", goToPreviousProblem);
ui.next.addEventListener("click", goToNextProblem);
ui["clear-history"].addEventListener("click", () => {
  if (!window.confirm("TSDとパフェの全問題のクリア履歴をリセットしますか？")) return;
  solved.clear();
  try {
    localStorage.removeItem(progressKey);
  } catch {
    // The current session's progress is cleared even if storage is unavailable.
  }
  renderList();
});
ui.reset.addEventListener("click", event => {
  if (event.detail) ui.board.focus({ preventScroll: true });
  perform("reset");
});
for (const button of [...moveButtons, ui["hold-button"]]) {
  const action = button.dataset.action;
  button.addEventListener("click", event => {
    if (event.detail) ui.board.focus({ preventScroll: true });
    if (!press?.repeated || press.button !== button || !event.detail) perform(action);
  });

  if (!repeatable.has(action)) continue;
  button.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    press = {
      button,
      repeated: false,
      timer: setTimeout(() => {
        press.repeated = true;
        perform(action);
        press.interval = setInterval(() => perform(action), 55);
      }, 240)
    };
    button.setPointerCapture(event.pointerId);
  });
  const stopRepeating = () => {
    if (press?.button !== button) return;
    clearTimeout(press.timer);
    clearInterval(press.interval);
    const previousPress = press;
    setTimeout(() => { if (press === previousPress) press = null; }, 0);
  };
  button.addEventListener("pointerup", stopRepeating);
  button.addEventListener("pointercancel", stopRepeating);
  button.addEventListener("lostpointercapture", stopRepeating);
}
document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const action = event.key?.toLowerCase() === "c" ? "mark" : actionForKey[event.code];
  if (!action) return;
  const formControl = event.target.closest?.("select, input, textarea, [contenteditable]");
  if (formControl && !(action === "mark" && formControl === ui["marked-only"])) return;
  if (event.isComposing && action !== "mark") return;
  if (event.code === "Space" && event.target.closest?.("button, summary")) return;
  event.preventDefault();
  if (!event.repeat || repeatable.has(action)) perform(action);
});
window.addEventListener("hashchange", readAddress);
readAddress();
