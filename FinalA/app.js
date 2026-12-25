(() => {
  'use strict';

  const ROWS = 24;
  const COLUMNS = 80;
  const CELL_COUNT = ROWS * COLUMNS;
  const STARVATION_LIMIT = 4;
  const PRODUCER_CYCLE = 4;
  const DIRECTIONS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],            [0, 1],
    [1, -1],  [1, 0],   [1, 1],
  ];

  const canvas = document.querySelector('#board');
  const ctx = canvas.getContext('2d');
  const form = document.querySelector('#setup-form');
  const producerInput = document.querySelector('#producer-input');
  const consumerInput = document.querySelector('#consumer-input');
  const formError = document.querySelector('#form-error');
  const liveIndicator = document.querySelector('#live-indicator');
  const liveLabel = document.querySelector('#live-label');
  const boardTime = document.querySelector('#board-time');
  const timeChip = document.querySelector('#time-chip');
  const producerCount = document.querySelector('#producer-count');
  const consumerCount = document.querySelector('#consumer-count');
  const producerBar = document.querySelector('#producer-bar');
  const consumerBar = document.querySelector('#consumer-bar');
  const startButton = document.querySelector('#start-button');
  const pauseButton = document.querySelector('#pause-button');
  const pauseLabel = document.querySelector('#pause-label');
  const pauseIcon = document.querySelector('#pause-icon');
  const stepButton = document.querySelector('#step-button');
  const resetButton = document.querySelector('#reset-button');
  const speedInput = document.querySelector('#speed-input');
  const speedLabel = document.querySelector('#speed-label');

  const colors = {
    background: '#122820',
    empty: '#1b382e',
    emptyEdge: '#254237',
    producer: '#a5d8b0',
    producerTile: '#315b42',
    consumer: '#f0a18a',
    consumerTile: '#6a4138',
  };

  class Ecosystem {
    constructor(producers, consumers) {
      this.grid = new Array(CELL_COUNT).fill(null);
      this.creatures = [];
      this.turn = 0;
      this.random = Math.random;

      const positions = Array.from({ length: CELL_COUNT }, (_, index) => index);
      for (let i = positions.length - 1; i > 0; i -= 1) {
        const j = Math.floor(this.random() * (i + 1));
        [positions[i], positions[j]] = [positions[j], positions[i]];
      }

      let next = 0;
      for (let i = 0; i < producers; i += 1) {
        this.addCreature('P', positions[next]);
        next += 1;
      }
      for (let i = 0; i < consumers; i += 1) {
        this.addCreature('C', positions[next]);
        next += 1;
      }
    }

    get producerCount() {
      return this.creatures.reduce((count, creature) => count + Number(creature.species === 'P'), 0);
    }

    get consumerCount() {
      return this.creatures.reduce((count, creature) => count + Number(creature.species === 'C'), 0);
    }

    addCreature(species, position) {
      const creature = { species, position, timer: 0 };
      this.creatures.push(creature);
      this.grid[position] = creature;
      return creature;
    }

    neighbors(position) {
      const row = Math.floor(position / COLUMNS);
      const column = position % COLUMNS;
      const positions = [];

      for (const [rowOffset, columnOffset] of DIRECTIONS) {
        const nextRow = row + rowOffset;
        const nextColumn = column + columnOffset;
        if (nextRow >= 0 && nextRow < ROWS && nextColumn >= 0 && nextColumn < COLUMNS) {
          positions.push(nextRow * COLUMNS + nextColumn);
        }
      }
      return positions;
    }

    emptyNeighbors(creature) {
      return this.neighbors(creature.position).filter((position) => this.grid[position] === null);
    }

    choose(positions) {
      return positions[Math.floor(this.random() * positions.length)];
    }

    move(creature, destination) {
      this.grid[creature.position] = null;
      creature.position = destination;
      this.grid[destination] = creature;
    }

    actAsProducer(creature) {
      creature.timer = (creature.timer + 1) % PRODUCER_CYCLE;
      const openPositions = this.emptyNeighbors(creature);

      if (creature.timer === 0) {
        if (openPositions.length > 0) {
          this.addCreature('P', this.choose(openPositions));
        }
        return;
      }

      if (openPositions.length > 0) {
        this.move(creature, this.choose(openPositions));
      }
    }

    actAsConsumer(creature) {
      const emptyPositions = [];
      const producerPositions = [];

      for (const position of this.neighbors(creature.position)) {
        const neighbor = this.grid[position];
        if (neighbor === null) {
          emptyPositions.push(position);
        } else if (neighbor.species === 'P') {
          producerPositions.push(position);
        }
      }

      const options = emptyPositions.concat(producerPositions);
      if (options.length > 0) {
        const destination = this.choose(options);
        const prey = this.grid[destination];

        if (prey !== null) {
          this.creatures.splice(this.creatures.indexOf(prey), 1);
          creature.timer = 0;
          this.move(creature, destination);

          const openPositions = this.emptyNeighbors(creature);
          if (openPositions.length > 0) {
            this.addCreature('C', this.choose(openPositions));
          }
          return;
        }

        this.move(creature, destination);
      }

      creature.timer += 1;
      if (creature.timer >= STARVATION_LIMIT) {
        this.grid[creature.position] = null;
        this.creatures.splice(this.creatures.indexOf(creature), 1);
      }
    }

    step() {
      // Copy the turn order first so newborns wait until the next time unit.
      const producerTurn = this.creatures.filter((creature) => creature.species === 'P');
      const consumerTurn = this.creatures.filter((creature) => creature.species === 'C');

      for (const creature of producerTurn) {
        if (this.grid[creature.position] === creature) {
          this.actAsProducer(creature);
        }
      }
      for (const creature of consumerTurn) {
        if (this.grid[creature.position] === creature) {
          this.actAsConsumer(creature);
        }
      }

      this.turn += 1;
    }
  }

  let ecosystem = null;
  let playing = false;
  let timerId = null;
  let pixelRatio = 1;
  let canvasWidth = 1040;
  let canvasHeight = 312;

  function roundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width === 0) return;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvasWidth = Math.max(1, Math.round(bounds.width * pixelRatio));
    canvasHeight = Math.max(1, Math.round((bounds.width * 3 / 10) * pixelRatio));
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    ctx.setTransform(pixelRatio * bounds.width / COLUMNS, 0, 0,
      pixelRatio * (bounds.width * 3 / 10) / ROWS, 0, 0);
    drawBoard();
  }

  function drawBoard() {
    const cellWidth = canvasWidth / pixelRatio / COLUMNS;
    const cellHeight = (canvasHeight / pixelRatio) / ROWS;
    ctx.clearRect(0, 0, COLUMNS, ROWS);
    ctx.font = `600 ${cellWidth > 10 ? .62 : .55}px ${getComputedStyle(document.body).fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        const creature = ecosystem?.grid[row * COLUMNS + column] ?? null;
        const x = column + .1;
        const y = row + .1;
        const width = 1 - .2;
        const height = 1 - .2;
        const radius = Math.min(.2, cellWidth > 10 ? .17 : .14);

        if (creature === null) {
          roundedRect(ctx, x, y, width, height, radius);
          ctx.fillStyle = colors.empty;
          ctx.fill();
          ctx.strokeStyle = colors.emptyEdge;
          ctx.lineWidth = .035;
          ctx.stroke();
          continue;
        }

        const isProducer = creature.species === 'P';
        roundedRect(ctx, x, y, width, height, radius);
        ctx.fillStyle = isProducer ? colors.producerTile : colors.consumerTile;
        ctx.fill();
        ctx.fillStyle = isProducer ? colors.producer : colors.consumer;
        ctx.fillText(creature.species, column + .5, row + .5 + .012);
      }
    }
  }

  function updateStats() {
    const producers = ecosystem?.producerCount ?? 0;
    const consumers = ecosystem?.consumerCount ?? 0;
    const total = producers + consumers;
    const producerShare = total === 0 ? 0 : (producers / total) * 100;

    producerCount.textContent = producers.toLocaleString('zh-TW');
    consumerCount.textContent = consumers.toLocaleString('zh-TW');
    producerBar.style.width = `${producerShare}%`;
    consumerBar.style.width = `${total === 0 ? 0 : 100 - producerShare}%`;

    const turn = ecosystem?.turn ?? 0;
    timeChip.textContent = `第 ${turn.toLocaleString('zh-TW')} 回合`;
    boardTime.innerHTML = `TIME&nbsp;&nbsp;${String(turn).padStart(3, '0')}`;
  }

  function setStatus(status) {
    liveIndicator.classList.toggle('is-running', status === 'running');
    liveIndicator.classList.toggle('is-paused', status === 'paused');
    liveLabel.textContent = status === 'running' ? '模擬中' : status === 'paused' ? '已暫停' : '等待建立';
    pauseLabel.textContent = playing ? '暫停' : '繼續';
    pauseButton.setAttribute('aria-label', playing ? '暫停模擬' : '繼續模擬');
    pauseIcon.innerHTML = playing
      ? '<path d="M6 4.5h3v11H6zm5 0h3v11h-3z" fill="currentColor"/>'
      : '<path d="m7 4 9 6-9 6V4Z" fill="currentColor"/>';
  }

  function render() {
    drawBoard();
    updateStats();
    setStatus(ecosystem === null ? 'idle' : playing ? 'running' : 'paused');
  }

  function stopTimer() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleTurn() {
    stopTimer();
    if (!playing || ecosystem === null) return;
    timerId = window.setTimeout(() => {
      if (!playing || ecosystem === null) return;
      ecosystem.step();
      render();
      scheduleTurn();
    }, Number(speedInput.value));
  }

  function updateSpeedLabel() {
    const milliseconds = Number(speedInput.value);
    const speed = milliseconds <= 300 ? '快速' : milliseconds >= 750 ? '慢速' : '一般';
    speedLabel.textContent = `${speed}・${(milliseconds / 1000).toFixed(2).replace(/0$/, '')} 秒／回合`;
  }

  function validateCounts() {
    const producers = producerInput.valueAsNumber;
    const consumers = consumerInput.valueAsNumber;

    if (producerInput.value === '' || consumerInput.value === '' || !Number.isInteger(producers) || !Number.isInteger(consumers)) {
      return { error: '請輸入兩種生物的非負整數數量。' };
    }
    if (producers < 0 || consumers < 0 || producers > CELL_COUNT || consumers > CELL_COUNT) {
      return { error: '每種生物的數量需介於 0 到 1,920 之間。' };
    }
    if (producers + consumers > CELL_COUNT) {
      return { error: '兩種生物總數不可超過 1,920。' };
    }
    return { producers, consumers };
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = validateCounts();
    if (result.error) {
      formError.textContent = result.error;
      (producerInput.value === '' || !Number.isInteger(producerInput.valueAsNumber)
        ? producerInput
        : consumerInput).focus();
      return;
    }

    formError.textContent = '';
    stopTimer();
    ecosystem = new Ecosystem(result.producers, result.consumers);
    playing = true;
    pauseButton.disabled = false;
    stepButton.disabled = false;
    resetButton.disabled = false;
    render();
    scheduleTurn();
  });

  pauseButton.addEventListener('click', () => {
    if (ecosystem === null) return;
    playing = !playing;
    if (playing) scheduleTurn();
    else stopTimer();
    render();
  });

  stepButton.addEventListener('click', () => {
    if (ecosystem === null) return;
    ecosystem.step();
    render();
    if (playing) scheduleTurn();
  });

  resetButton.addEventListener('click', () => {
    stopTimer();
    ecosystem = null;
    playing = false;
    pauseButton.disabled = true;
    stepButton.disabled = true;
    resetButton.disabled = true;
    producerInput.value = '';
    consumerInput.value = '';
    formError.textContent = '';
    render();
    producerInput.focus();
  });

  speedInput.addEventListener('input', () => {
    updateSpeedLabel();
    if (playing) scheduleTurn();
  });

  for (const input of [producerInput, consumerInput]) {
    input.addEventListener('input', () => {
      formError.textContent = '';
    });
  }

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const editing = target instanceof HTMLElement
      && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName));
    if (editing || event.repeat || ecosystem === null) return;

    if (event.code === 'Space' || event.key.toLowerCase() === 'p') {
      event.preventDefault();
      pauseButton.click();
    }
  });

  if ('ResizeObserver' in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  } else {
    window.addEventListener('resize', resizeCanvas);
  }

  updateSpeedLabel();
  render();
  requestAnimationFrame(resizeCanvas);
})();
