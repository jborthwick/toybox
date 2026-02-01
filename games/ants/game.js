// Constants
const CELL_SIZE = 4;

// Calculate grid size based on available screen space
function calculateGridSize() {
    // Get safe area insets (for notches, home indicators, etc.)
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

// Element types (simplified for ant farm)
const TYPES = {
    EMPTY: 0,
    SAND: 1,
    WATER: 2,
    STONE: 3,
    ANT: 4,
};

// Element colors - earthy tones for ant farm
const COLORS = {
    [TYPES.EMPTY]: 'transparent',
    [TYPES.SAND]: '#d4a574',
    [TYPES.WATER]: '#4a90d9',
    [TYPES.STONE]: '#6b6b6b',
    [TYPES.ANT]: '#1a0f05',
};

// Sand color variations (earthy browns)
const SAND_COLORS = ['#d4a574', '#c9986a', '#deb887', '#d2b48c', '#c4a06a'];

// Game state
let grid = null;
let antDirection = null; // Tracks ant walking direction (-1 = left, 1 = right)
let antCarrying = null; // Tracks if ant is carrying sand (1 = carrying, 0 = not)
let selectedType = TYPES.SAND;
let brushSize = 3;
let isDrawing = false;

// DOM elements
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const brushSlider = document.getElementById('brush-size');
const clearBtn = document.getElementById('clear-btn');
const elementBtns = document.querySelectorAll('.element-btn');
const antBtn = document.getElementById('ant-btn');

// Tool mode: 'brush' or 'ant'
let toolMode = 'brush';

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

// Initialize grid with pre-filled sand (like an ant farm)
function initGrid() {
    grid = new Uint8Array(WIDTH * HEIGHT);
    antDirection = new Int8Array(WIDTH * HEIGHT);
    antCarrying = new Uint8Array(WIDTH * HEIGHT);

    // Fill bottom 60% with sand, leaving top 40% as sky/air
    const sandStartY = Math.floor(HEIGHT * 0.4);
    for (let y = sandStartY; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            setCell(x, y, TYPES.SAND);
        }
    }

    // Create a starting tunnel entrance in the middle
    const tunnelX = Math.floor(WIDTH / 2);
    const tunnelWidth = 5;
    const tunnelDepth = Math.floor(HEIGHT * 0.15);

    for (let dy = 0; dy < tunnelDepth; dy++) {
        for (let dx = -tunnelWidth/2; dx <= tunnelWidth/2; dx++) {
            const tx = Math.floor(tunnelX + dx);
            const ty = sandStartY + dy;
            if (inBounds(tx, ty)) {
                setCell(tx, ty, TYPES.EMPTY);
            }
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
        // Sand is completely static like packed dirt - it never moves on its own
        // Ants dig through it and push it around
        // This keeps tunnels permanently open!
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
    } else if (type === TYPES.ANT) {
        // Ants dig tunnels by carrying sand out
        // Initialize direction if not set
        if (antDirection[idx] === 0) {
            antDirection[idx] = Math.random() < 0.5 ? -1 : 1;
        }
        let antDir = antDirection[idx];
        const carrying = antCarrying[idx];

        // Check for hazards - ants drown in water
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const neighbor = getCell(x + dx, y + dy);
                if (neighbor === TYPES.WATER) {
                    setCell(x, y, TYPES.EMPTY);
                    antDirection[idx] = 0;
                    antCarrying[idx] = 0;
                    return;
                }
            }
        }

        // Slow down ant movement
        if (Math.random() > 0.3) return;

        // Helper to move ant
        function moveAnt(newX, newY) {
            const newIdx = getIndex(newX, newY);
            antDirection[newIdx] = antDirection[idx];
            antCarrying[newIdx] = antCarrying[idx];
            antDirection[idx] = 0;
            antCarrying[idx] = 0;
            swap(x, y, newX, newY);
            updated[newIdx] = 1;
        }

        // Check if we're at the surface (in the sky area, above the sand)
        function isAtSurface() {
            const sandStartY = Math.floor(HEIGHT * 0.4);
            // Only drop sand if we're ABOVE the original sand line (in the sky)
            // This ensures ants carry sand all the way out before dropping
            return y < sandStartY;
        }

        // Gravity - fall if nothing below
        const belowCell = getCell(x, y + 1);
        if (belowCell === TYPES.EMPTY) {
            moveAnt(x, y + 1);
            return;
        }

        const forwardX = x + antDir;
        const forwardCell = getCell(forwardX, y);

        // CARRYING SAND - need to get to surface to drop it
        if (carrying) {
            // If at surface (at the top with clear sky above), drop the sand
            if (isAtSurface()) {
                // Drop sand to the side
                const dropSpots = [
                    {x: x + antDir, y: y},
                    {x: x - antDir, y: y},
                    {x: x + antDir, y: y + 1},
                    {x: x - antDir, y: y + 1}
                ];
                for (const spot of dropSpots) {
                    if (isEmpty(spot.x, spot.y)) {
                        setCell(spot.x, spot.y, TYPES.SAND);
                        antCarrying[idx] = 0;
                        // Turn around to go get more sand
                        antDirection[idx] = -antDir;
                        return;
                    }
                }
            }

            // Priority: Get UP to the surface by any means
            // 1. Go straight up if possible
            if (isEmpty(x, y - 1)) {
                moveAnt(x, y - 1);
                return;
            }

            // 2. Go diagonal up (either direction)
            if (isEmpty(x + 1, y - 1)) {
                antDirection[idx] = 1;
                moveAnt(x + 1, y - 1);
                return;
            }
            if (isEmpty(x - 1, y - 1)) {
                antDirection[idx] = -1;
                moveAnt(x - 1, y - 1);
                return;
            }

            // 3. Move sideways to find a way up
            if (isEmpty(forwardX, y)) {
                moveAnt(forwardX, y);
                return;
            }
            if (isEmpty(x - antDir, y)) {
                antDirection[idx] = -antDir;
                moveAnt(x - antDir, y);
                return;
            }

            // 4. If completely blocked, dig upward! (swap sand with ant)
            const aboveCell = getCell(x, y - 1);
            if (aboveCell === TYPES.SAND) {
                // Move sand down where ant was, ant goes up
                setCell(x, y, TYPES.SAND);
                setCell(x, y - 1, TYPES.ANT);
                const newIdx = getIndex(x, y - 1);
                antDirection[newIdx] = antDirection[idx];
                antCarrying[newIdx] = 1; // Still carrying!
                antDirection[idx] = 0;
                antCarrying[idx] = 0;
                updated[newIdx] = 1;
                return;
            }

            // 5. Try diagonal dig
            const diagCell = getCell(forwardX, y - 1);
            if (diagCell === TYPES.SAND) {
                setCell(x, y, TYPES.SAND);
                setCell(forwardX, y - 1, TYPES.ANT);
                const newIdx = getIndex(forwardX, y - 1);
                antDirection[newIdx] = antDirection[idx];
                antCarrying[newIdx] = 1;
                antDirection[idx] = 0;
                antCarrying[idx] = 0;
                updated[newIdx] = 1;
                return;
            }

            // 6. Last resort - switch directions randomly
            if (Math.random() < 0.3) {
                antDirection[idx] = -antDir;
            }
            return;
        }

        // NOT CARRYING - look for sand to dig
        // Try to dig forward
        if (forwardCell === TYPES.SAND) {
            // Pick up the sand
            setCell(forwardX, y, TYPES.EMPTY);
            antCarrying[idx] = 1;
            // Turn around to carry it out
            antDirection[idx] = -antDir;
            return;
        }

        // Try to dig down
        if (belowCell === TYPES.SAND && Math.random() < 0.3) {
            setCell(x, y + 1, TYPES.EMPTY);
            antCarrying[idx] = 1;
            antDirection[idx] = -antDir;
            return;
        }

        // Try to dig up (less common)
        const aboveCell = getCell(x, y - 1);
        if (aboveCell === TYPES.SAND && Math.random() < 0.1) {
            setCell(x, y - 1, TYPES.EMPTY);
            antCarrying[idx] = 1;
            return;
        }

        // Walk forward if space
        if (forwardCell === TYPES.EMPTY) {
            moveAnt(forwardX, y);
            return;
        }

        // Climb down if there's a drop
        if (isEmpty(forwardX, y + 1) && (forwardCell === TYPES.EMPTY || forwardCell === TYPES.ANT)) {
            if (forwardCell === TYPES.EMPTY) {
                moveAnt(forwardX, y);
            }
            return;
        }

        // Climb up if blocked
        if (isEmpty(x, y - 1)) {
            moveAnt(x, y - 1);
            return;
        }

        // Random direction change
        if (Math.random() < 0.1) {
            antDirection[idx] = -antDir;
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

            // Add visual variation
            if (type === TYPES.SAND) {
                // Use position-based variation for consistent look
                const colorIdx = (x * 7 + y * 13) % SAND_COLORS.length;
                color = SAND_COLORS[colorIdx];
            } else if (type === TYPES.WATER) {
                color = Math.random() < 0.1 ? '#5ba3ec' : '#4a90d9';
            } else if (type === TYPES.ANT) {
                // Ants are dark brown/black, lighter if carrying sand
                const idx = getIndex(x, y);
                if (antCarrying[idx]) {
                    // Carrying sand - show tan/brown color
                    color = Math.random() < 0.3 ? '#8b6914' : '#a07828';
                } else {
                    color = Math.random() < 0.3 ? '#0d0805' : '#1a0f05';
                }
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

// Drop an ant (3x3 cluster) at position
function dropAnt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX);
    const y = Math.floor((clientY - rect.top) * scaleY);

    // Create a 3x3 ant cluster
    const antSize = 1;
    for (let dx = -antSize; dx <= antSize; dx++) {
        for (let dy = -antSize; dy <= antSize; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if (inBounds(nx, ny) && isEmpty(nx, ny)) {
                setCell(nx, ny, TYPES.ANT);
                const idx = getIndex(nx, ny);
                // Give each ant a random direction
                antDirection[idx] = Math.random() < 0.5 ? -1 : 1;
                antCarrying[idx] = 0;
            }
        }
    }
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
    if (toolMode === 'ant') {
        dropAnt(clientX, clientY);
    } else {
        paint(clientX, clientY);
    }
    e.preventDefault();
}

function handlePointerMove(e) {
    if (!isDrawing) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    if (toolMode === 'brush') {
        paint(clientX, clientY);
    }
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
        toolMode = 'brush';
        antBtn.classList.remove('active');
    });
});

// Ant tool button
antBtn.addEventListener('click', () => {
    if (toolMode === 'ant') {
        toolMode = 'brush';
        antBtn.classList.remove('active');
    } else {
        toolMode = 'ant';
        antBtn.classList.add('active');
        elementBtns.forEach(b => b.classList.remove('selected'));
    }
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
