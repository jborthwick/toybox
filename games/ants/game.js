// Constants
const CELL_SIZE = 4;

// Calculate grid size based on available screen space
function calculateGridSize() {
    const style = getComputedStyle(document.documentElement);
    const safeTop = parseInt(style.getPropertyValue('--sat') || '0') || 0;
    const safeBottom = parseInt(style.getPropertyValue('--sab') || '0') || 0;
    const safeLeft = parseInt(style.getPropertyValue('--sal') || '0') || 0;
    const safeRight = parseInt(style.getPropertyValue('--sar') || '0') || 0;

    const maxWidth = window.innerWidth - 56 - safeLeft - safeRight;
    const maxHeight = window.innerHeight - 128 - safeTop - safeBottom;

    let width = Math.floor(maxWidth / CELL_SIZE);
    let height = Math.floor(maxHeight / CELL_SIZE);

    width = Math.min(width, 320);
    height = Math.min(height, 200);
    width = Math.max(width, 80);
    height = Math.max(height, 60);

    return { width, height };
}

const gridSize = calculateGridSize();
let WIDTH = gridSize.width;
let HEIGHT = gridSize.height;

// Element types
const TYPES = {
    EMPTY: 0,
    SAND: 1,
    WATER: 2,
    STONE: 3,
};

// Element colors (matching elemental)
const COLORS = {
    [TYPES.EMPTY]: 'transparent',
    [TYPES.SAND]: '#e6c86e',
    [TYPES.WATER]: '#4a90d9',
    [TYPES.STONE]: '#6b6b6b',
};

// Game state
let grid = null;
let selectedType = TYPES.SAND;
let brushSize = 3;
let isDrawing = false;

// DOM elements
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const brushSlider = document.getElementById('brush-size');
const clearBtn = document.getElementById('clear-btn');
const elementBtns = document.querySelectorAll('.element-btn');

// Set canvas size
canvas.width = WIDTH;
canvas.height = HEIGHT;
canvas.style.width = WIDTH * CELL_SIZE + 'px';
canvas.style.height = HEIGHT * CELL_SIZE + 'px';

// Helper functions
function getIndex(x, y) {
    return y * WIDTH + x;
}

function inBounds(x, y) {
    return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
}

function getCell(x, y) {
    return inBounds(x, y) ? grid[getIndex(x, y)] : TYPES.STONE;
}

function setCell(x, y, type) {
    if (inBounds(x, y)) {
        grid[getIndex(x, y)] = type;
    }
}

function isEmpty(x, y) {
    return getCell(x, y) === TYPES.EMPTY;
}

function isLiquid(type) {
    return type === TYPES.WATER;
}

function swap(x1, y1, x2, y2) {
    const i1 = getIndex(x1, y1);
    const i2 = getIndex(x2, y2);
    const temp = grid[i1];
    grid[i1] = grid[i2];
    grid[i2] = temp;
}

// Initialize grid with pre-filled sand
function initGrid() {
    grid = new Uint8Array(WIDTH * HEIGHT);

    // Fill bottom 60% with sand, leaving top 40% as sky/air
    const sandStartY = Math.floor(HEIGHT * 0.4);
    for (let y = sandStartY; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            setCell(x, y, TYPES.SAND);
        }
    }
}

// Update a single particle
function updateParticle(x, y, updated) {
    const type = getCell(x, y);
    const idx = getIndex(x, y);

    if (type === TYPES.EMPTY || type === TYPES.STONE || updated[idx]) {
        return;
    }

    const below = getCell(x, y + 1);
    const rand = Math.random();
    const dir = rand < 0.5 ? -1 : 1;

    if (type === TYPES.SAND) {
        // Sand falls down, can displace liquids
        if (isEmpty(x, y + 1) || isLiquid(below)) {
            swap(x, y, x, y + 1);
            updated[getIndex(x, y + 1)] = 1;
        } else if (isEmpty(x + dir, y + 1) || isLiquid(getCell(x + dir, y + 1))) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
        }
    } else if (type === TYPES.WATER) {
        // Water flows down and sideways
        if (isEmpty(x, y + 1)) {
            swap(x, y, x, y + 1);
            updated[getIndex(x, y + 1)] = 1;
        } else if (isEmpty(x + dir, y + 1)) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
        } else if (isEmpty(x + dir, y)) {
            swap(x, y, x + dir, y);
            updated[getIndex(x + dir, y)] = 1;
        } else if (isEmpty(x - dir, y)) {
            swap(x, y, x - dir, y);
            updated[getIndex(x - dir, y)] = 1;
        }
    }
}

// Run simulation step
function simulate() {
    const updated = new Uint8Array(WIDTH * HEIGHT);

    // Process from bottom to top for gravity
    for (let y = HEIGHT - 1; y >= 0; y--) {
        const leftToRight = Math.random() < 0.5;
        for (let i = 0; i < WIDTH; i++) {
            const x = leftToRight ? i : WIDTH - 1 - i;
            updateParticle(x, y, updated);
        }
    }
}

// Render the grid
function render() {
    // Clear with transparency to show background
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    const imageData = ctx.createImageData(WIDTH, HEIGHT);
    const data = imageData.data;

    for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            const type = grid[getIndex(x, y)];

            // Skip empty cells (transparent)
            if (type === TYPES.EMPTY) {
                const idx = (y * WIDTH + x) * 4;
                data[idx + 3] = 0; // Fully transparent
                continue;
            }

            let color = COLORS[type];

            // Add visual variation for water
            if (type === TYPES.WATER) {
                color = Math.random() < 0.1 ? '#5ba3ec' : '#4a90d9';
            }

            // Parse hex color
            const hex = color.slice(1);
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);

            const idx = (y * WIDTH + x) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = 255;
        }
    }

    ctx.putImageData(imageData, 0, 0);
}

// Paint with brush
function paint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX);
    const y = Math.floor((clientY - rect.top) * scaleY);

    for (let dx = -brushSize; dx <= brushSize; dx++) {
        for (let dy = -brushSize; dy <= brushSize; dy++) {
            if (dx * dx + dy * dy <= brushSize * brushSize) {
                const nx = x + dx;
                const ny = y + dy;
                if (inBounds(nx, ny)) {
                    // Eraser and stone can overwrite, others only fill empty
                    if (selectedType === TYPES.EMPTY || selectedType === TYPES.STONE || isEmpty(nx, ny)) {
                        setCell(nx, ny, selectedType);
                    }
                }
            }
        }
    }
}

// Event handlers
function handlePointerDown(e) {
    isDrawing = true;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    paint(clientX, clientY);
    e.preventDefault();
}

function handlePointerMove(e) {
    if (!isDrawing) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    paint(clientX, clientY);
    e.preventDefault();
}

function handlePointerUp() {
    isDrawing = false;
}

// Set up event listeners
canvas.addEventListener('mousedown', handlePointerDown);
canvas.addEventListener('mousemove', handlePointerMove);
canvas.addEventListener('mouseup', handlePointerUp);
canvas.addEventListener('mouseleave', handlePointerUp);

canvas.addEventListener('touchstart', handlePointerDown, { passive: false });
canvas.addEventListener('touchmove', handlePointerMove, { passive: false });
canvas.addEventListener('touchend', handlePointerUp);

// Element selection
elementBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        elementBtns.forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedType = parseInt(btn.dataset.type);
    });
});

// Brush size
brushSlider.addEventListener('input', () => {
    brushSize = parseInt(brushSlider.value);
});

// Clear button
clearBtn.addEventListener('click', initGrid);

// Main game loop
function gameLoop() {
    simulate();
    render();
    requestAnimationFrame(gameLoop);
}

// Start the game
initGrid();
gameLoop();
