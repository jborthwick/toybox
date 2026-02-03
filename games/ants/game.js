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
    ANT: 4,
    ANT_WALL: 5,
    DIRT: 6,
    FOOD: 7,
    QUEEN_ANT: 8,
    ANT_EGG: 9,
    WORKER_ANT: 10,
    MALE_ANT: 11,
};

// Element colors (with variation arrays like sandboxels)
const COLORS = {
    [TYPES.EMPTY]: ['transparent'],
    [TYPES.SAND]: ['#e6c86e', '#d4b85c', '#c9ad51', '#dbc263'],
    [TYPES.WATER]: ['#4a90d9', '#5ba3ec', '#4287c7'],
    [TYPES.STONE]: ['#6b6b6b', '#808080', '#4f4f4f', '#949494'],
    [TYPES.ANT]: ['#5e0b04', '#4a0903', '#6b1008'],
    [TYPES.ANT_WALL]: ['#91643f', '#8a593b', '#7d5035'],
    [TYPES.DIRT]: ['#76552b', '#5c4221', '#573c1a', '#6b481e'],
    [TYPES.FOOD]: ['#a0522d', '#deb887', '#d2691e'],
    [TYPES.QUEEN_ANT]: ['#a0522d', '#8b4513', '#d2691e'],
    [TYPES.ANT_EGG]: ['#f5deb3', '#deb887', '#ffe4c4'],
    [TYPES.WORKER_ANT]: ['#000000', '#333333', '#1a1a1a'],
    [TYPES.MALE_ANT]: ['#8b4513', '#d2b48c', '#fff8dc'],
};

// Game state
let grid = null;
let selectedType = TYPES.SAND;
let brushSize = 3;
let isDrawing = false;

// Ant state tracking (parallel arrays indexed by grid position)
// Direction: 0=right, 1=down, 2=left, 3=up
let antDirection = null;
// Climb counter - how many steps ant has climbed
let antClimb = null;
// Whether ant has found/is in a hill (ant_wall territory)
let antHilled = null;
// Color variation index for each cell (for visual diversity)
let colorVariation = null;
// Whether worker ant is carrying food
let workerHasFood = null;
// Age counter for eggs (used for hatching)
let eggAge = null;
// Mating state for queens (counter that decreases over time, high value = recently mated)
let queenMated = null;
// Food state for queens (counter that decreases over time, high value = recently fed)
let queenFed = null;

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

    // Also swap color variation
    const tempColor = colorVariation[i1];
    colorVariation[i1] = colorVariation[i2];
    colorVariation[i2] = tempColor;

    // Also swap ant state if applicable
    const tempDir = antDirection[i1];
    const tempClimb = antClimb[i1];
    const tempHilled = antHilled[i1];
    antDirection[i1] = antDirection[i2];
    antClimb[i1] = antClimb[i2];
    antHilled[i1] = antHilled[i2];
    antDirection[i2] = tempDir;
    antClimb[i2] = tempClimb;
    antHilled[i2] = tempHilled;

    // Swap worker food state
    const tempFood = workerHasFood[i1];
    workerHasFood[i1] = workerHasFood[i2];
    workerHasFood[i2] = tempFood;

    // Swap egg age
    const tempAge = eggAge[i1];
    eggAge[i1] = eggAge[i2];
    eggAge[i2] = tempAge;

    // Swap queen mated state
    const tempMated = queenMated[i1];
    queenMated[i1] = queenMated[i2];
    queenMated[i2] = tempMated;

    // Swap queen fed state
    const tempFed = queenFed[i1];
    queenFed[i1] = queenFed[i2];
    queenFed[i2] = tempFed;
}

// Check if a cell is diggable (sand/dirt that ants can tunnel through)
function isDiggable(x, y) {
    const type = getCell(x, y);
    return type === TYPES.SAND || type === TYPES.DIRT;
}

// Try to move ant from (x,y) to (nx,ny), returns true if successful
function tryMoveAnt(x, y, nx, ny, updated) {
    if (!inBounds(nx, ny)) return false;
    const targetType = getCell(nx, ny);

    // Can move into empty space
    if (targetType === TYPES.EMPTY) {
        swap(x, y, nx, ny);
        updated[getIndex(nx, ny)] = 1;
        return true;
    }
    return false;
}

// Initialize ant state when placing a new ant
function initAnt(x, y) {
    const idx = getIndex(x, y);
    antDirection[idx] = Math.floor(Math.random() * 4);
    antClimb[idx] = 0;
    antHilled[idx] = 0;
}

// Initialize grid with pre-filled sand
function initGrid() {
    grid = new Uint8Array(WIDTH * HEIGHT);
    antDirection = new Uint8Array(WIDTH * HEIGHT);
    antClimb = new Uint8Array(WIDTH * HEIGHT);
    antHilled = new Uint8Array(WIDTH * HEIGHT);
    colorVariation = new Uint8Array(WIDTH * HEIGHT);
    workerHasFood = new Uint8Array(WIDTH * HEIGHT);
    eggAge = new Uint16Array(WIDTH * HEIGHT); // 16-bit for larger age values
    queenMated = new Uint16Array(WIDTH * HEIGHT); // Mating timer for queens
    queenFed = new Uint16Array(WIDTH * HEIGHT); // Food timer for queens

    // Fill bottom with dirt, with varied surface height
    const baseY = Math.floor(HEIGHT * 0.4);
    const surfaceHeight = [];

    // Generate varied surface using simple noise
    let height = 0;
    for (let x = 0; x < WIDTH; x++) {
        // Random walk for surface variation
        height += (Math.random() - 0.5) * 2;
        // Clamp to reasonable range
        height = Math.max(-15, Math.min(15, height));
        // Add some small random bumps
        const bump = Math.floor(Math.random() * 3) - 1;
        surfaceHeight[x] = Math.floor(baseY + height + bump);
    }

    // Fill dirt below surface
    for (let x = 0; x < WIDTH; x++) {
        for (let y = surfaceHeight[x]; y < HEIGHT; y++) {
            setCell(x, y, TYPES.DIRT);
            // Assign random color variation
            colorVariation[getIndex(x, y)] = Math.floor(Math.random() * 4);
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

    if (type === TYPES.SAND || type === TYPES.DIRT) {
        // Sand/dirt falls down, can displace liquids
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
    } else if (type === TYPES.ANT) {
        updateAnt(x, y, updated);
    } else if (type === TYPES.FOOD) {
        updateFood(x, y, updated);
    } else if (type === TYPES.QUEEN_ANT) {
        updateQueenAnt(x, y, updated);
    } else if (type === TYPES.ANT_EGG) {
        updateAntEgg(x, y, updated);
    } else if (type === TYPES.WORKER_ANT) {
        updateWorkerAnt(x, y, updated);
    } else if (type === TYPES.MALE_ANT) {
        updateMaleAnt(x, y, updated);
    }
    // ANT_WALL is static, no behavior needed
}

// Update ant using crawler behavior (adapted from sandboxels CRAWLER2)
function updateAnt(x, y, updated) {
    // Slow down ants - only update 50% of the time
    if (Math.random() > 0.5) return;

    const idx = getIndex(x, y);
    let r = antDirection[idx];
    let climb = antClimb[idx];
    let hilled = antHilled[idx];

    // Calculate movement direction based on rotation
    // r: 0=right, 1=down, 2=left, 3=up
    let newX = 0, newY = 0;
    let floorX = 0, floorY = 0;

    if (r === 0) { newX = 1; floorY = 1; }
    else if (r === 1) { newY = 1; floorX = 1; }
    else if (r === 2) { newX = -1; floorY = 1; }
    else if (r === 3) { newY = -1; floorX = 1; }

    // Determine which side has floor (for crawling along surfaces)
    if (isEmpty(x - floorX, y - floorY)) {
        if (!isEmpty(x + floorX, y + floorY) && Math.random() < 0.5) {
            // Keep current floor side
        } else {
            floorX = -floorX;
            floorY = -floorY;
        }
    }

    // Check if ant found an ant_wall (entering established territory)
    if (!hilled && !isEmpty(x + newX, y) && getCell(x + newX, y) === TYPES.ANT_WALL) {
        antHilled[idx] = 1;
        hilled = 1;
    }

    // Try to fall first (gravity)
    if (isEmpty(x + floorX, y + floorY) && tryMoveAnt(x, y, x, y + 1, updated)) {
        // Ant fell, reset direction to horizontal
        const newIdx = getIndex(x, y + 1);
        antDirection[newIdx] = Math.random() < 0.5 ? 0 : 2;
        antClimb[newIdx] = 0;
        return;
    }

    // Increment climb counter
    climb++;
    antClimb[idx] = climb;

    // Try to move in current direction
    const moveTargetX = x + newX;
    const moveTargetY = y + newY;
    const altY = y + newY + (Math.random() < 0.5 ? 1 : -1);

    if (tryMoveAnt(x, y, moveTargetX, moveTargetY, updated)) {
        // Successfully moved forward
        const newIdx = getIndex(moveTargetX, moveTargetY);

        // Try to follow floor (turn when reaching corners)
        if (r % 2 === 1) {
            if (tryMoveAnt(moveTargetX, moveTargetY, moveTargetX + floorX, moveTargetY, updated)) {
                const finalIdx = getIndex(moveTargetX + floorX, moveTargetY);
                antDirection[finalIdx] = floorX < 0 ? 2 : 0;
                antClimb[finalIdx] = 0;
                // Clear intermediate position
                setCell(moveTargetX, moveTargetY, TYPES.EMPTY);
                return;
            }
        } else if (tryMoveAnt(moveTargetX, moveTargetY, moveTargetX, moveTargetY + floorY, updated)) {
            const finalIdx = getIndex(moveTargetX, moveTargetY + floorY);
            antDirection[finalIdx] = floorY < 0 ? 3 : 1;
            antClimb[finalIdx] = 0;
            // Clear intermediate position
            setCell(moveTargetX, moveTargetY, TYPES.EMPTY);
            return;
        }

        // After moving, try to dig tunnel
        tryDigTunnel(moveTargetX, moveTargetY, newX, hilled, updated);
    } else if (tryMoveAnt(x, y, moveTargetX, altY, updated)) {
        // Moved with slight vertical offset
        tryDigTunnel(moveTargetX, altY, newX, hilled, updated);
    } else {
        // Hit a wall, need to turn
        antClimb[idx] = 0;

        // If hitting another ant, sync directions
        if (!isEmpty(x + newX, y + newY) && getCell(x + newX, y + newY) === TYPES.ANT) {
            const otherIdx = getIndex(x + newX, y + newY);
            antDirection[otherIdx] = r;
        } else {
            // Turn randomly
            antDirection[idx] = Math.floor(Math.random() * 4);
        }

        // After hitting wall, try to dig
        tryDigTunnel(x, y, newX, hilled, updated);
    }
}

// Try to dig a tunnel (convert sand to ant_wall)
function tryDigTunnel(x, y, newX, hilled, updated) {
    // 5% chance to dig when in diggable terrain below
    if (Math.random() < 0.05 && isDiggable(x + newX, y + 1)) {
        // Only dig if not in established territory, or if adjacent to ant_wall
        const adjacentToWall = getCell(x + newX, y) === TYPES.ANT_WALL;
        if (!hilled || adjacentToWall) {
            // Create ant_wall around the tunnel
            const wallCoords = [
                [-1, -1], [1, -1],
                [-1, 0], [1, 0],
                [0, 1]
            ];

            // Add top wall if something above
            if (!isEmpty(x, y - 2)) {
                wallCoords.push([0, -1]);
            }
            // Randomly add diagonal walls
            if (Math.random() < 0.15) { wallCoords.push([-1, 1]); }
            if (Math.random() < 0.15) { wallCoords.push([1, 1]); }

            // Convert diggable cells to ant_wall
            for (let i = 0; i < wallCoords.length; i++) {
                const wx = x + newX + wallCoords[i][0];
                const wy = y + 1 + wallCoords[i][1];
                if (inBounds(wx, wy) && isDiggable(wx, wy)) {
                    setCell(wx, wy, TYPES.ANT_WALL);
                }
            }

            // Clear the tunnel space and move ant into it
            setCell(x + newX, y + 1, TYPES.EMPTY);

            // Move ant down into tunnel
            if (isEmpty(x + newX, y + 1)) {
                swap(x, y, x + newX, y + 1);
                updated[getIndex(x + newX, y + 1)] = 1;
            }
        }
    }
    // 15% chance to dig upward
    else if (Math.random() < 0.15 && isDiggable(x + newX, y - 1)) {
        // Swap with sand above (ant moves up, sand falls)
        swap(x, y, x + newX, y - 1);
        updated[getIndex(x + newX, y - 1)] = 1;
    }
}

// Simple tunnel digging for queen/worker ants (creates ant_wall around tunnel)
function digTunnelSimple(x, y, newX, updated) {
    // Create ant_wall around the tunnel (similar to original tryDigTunnel)
    const wallCoords = [
        [-1, -1], [1, -1],
        [-1, 0], [1, 0],
        [0, 1]
    ];

    // Add top wall if something above
    if (!isEmpty(x, y - 2)) {
        wallCoords.push([0, -1]);
    }
    // Randomly add diagonal walls
    if (Math.random() < 0.15) { wallCoords.push([-1, 1]); }
    if (Math.random() < 0.15) { wallCoords.push([1, 1]); }

    // Convert diggable cells to ant_wall
    for (let i = 0; i < wallCoords.length; i++) {
        const wx = x + newX + wallCoords[i][0];
        const wy = y + 1 + wallCoords[i][1];
        if (inBounds(wx, wy) && isDiggable(wx, wy)) {
            setCell(wx, wy, TYPES.ANT_WALL);
            colorVariation[getIndex(wx, wy)] = Math.floor(Math.random() * 3);
        }
    }

    // Clear the tunnel space and move ant into it
    const targetX = x + newX;
    const targetY = y + 1;
    if (inBounds(targetX, targetY) && isDiggable(targetX, targetY)) {
        setCell(targetX, targetY, TYPES.EMPTY);
    }
    if (inBounds(targetX, targetY) && isEmpty(targetX, targetY)) {
        swap(x, y, targetX, targetY);
        updated[getIndex(targetX, targetY)] = 1;
    }
}

// Food falls down (simple gravity)
function updateFood(x, y, updated) {
    if (isEmpty(x, y + 1)) {
        swap(x, y, x, y + 1);
        updated[getIndex(x, y + 1)] = 1;
    } else {
        // Try to slide diagonally
        const dir = Math.random() < 0.5 ? -1 : 1;
        if (isEmpty(x + dir, y + 1)) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
        }
    }
}

// Queen ant wanders, digs, and lays eggs (crawler behavior)
function updateQueenAnt(x, y, updated) {
    // Slow down queen - only update 40% of the time
    if (Math.random() > 0.4) return;

    const idx = getIndex(x, y);
    let r = antDirection[idx];
    if (r === undefined || r === 0 && antClimb[idx] === 0) {
        r = Math.floor(Math.random() * 4);
        antDirection[idx] = r;
    }

    // Calculate movement direction based on rotation (like CRAWLER2)
    let newX = 0, newY = 0;
    let floorX = 0, floorY = 0;

    if (r === 0) { newX = 1; floorY = 1; }
    else if (r === 1) { newY = 1; floorX = 1; }
    else if (r === 2) { newX = -1; floorY = 1; }
    else if (r === 3) { newY = -1; floorX = 1; }

    // Determine floor side
    if (isEmpty(x - floorX, y - floorY)) {
        if (!isEmpty(x + floorX, y + floorY) && Math.random() < 0.5) {
            // Keep current
        } else {
            floorX = -floorX;
            floorY = -floorY;
        }
    }

    // Check if near ant_wall (in tunnel system)
    const inTunnel = getCell(x + 1, y) === TYPES.ANT_WALL ||
                     getCell(x - 1, y) === TYPES.ANT_WALL ||
                     getCell(x, y + 1) === TYPES.ANT_WALL ||
                     getCell(x, y - 1) === TYPES.ANT_WALL;

    // Queen strongly prefers entering tunnels
    if (!inTunnel && Math.random() < 0.5) {
        // Look for tunnel entrances (empty space adjacent to ant_wall)
        const dirs = [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]];
        for (const [dx, dy] of dirs) {
            if (isEmpty(x + dx, y + dy)) {
                if (getCell(x + dx + 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx - 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx, y + dy + 1) === TYPES.ANT_WALL) {
                    swap(x, y, x + dx, y + dy);
                    updated[getIndex(x + dx, y + dy)] = 1;
                    return;
                }
            }
        }
    }

    // When in tunnel, prefer moving down to find deeper chambers
    if (inTunnel) {
        if (isEmpty(x, y + 1) && Math.random() < 0.5) {
            swap(x, y, x, y + 1);
            updated[getIndex(x, y + 1)] = 1;
            return;
        }
        const dir = Math.random() < 0.5 ? 1 : -1;
        if (isEmpty(x + dir, y + 1) && Math.random() < 0.3) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
            return;
        }
    }

    // Try to fall (gravity) only if no floor beneath
    if (isEmpty(x + floorX, y + floorY) && isEmpty(x, y + 1)) {
        swap(x, y, x, y + 1);
        updated[getIndex(x, y + 1)] = 1;
        antDirection[getIndex(x, y + 1)] = Math.random() < 0.5 ? 0 : 2;
        antClimb[getIndex(x, y + 1)] = 0;
        return;
    }

    // Try to dig downward (3% chance) - creates tunnel with walls
    if (Math.random() < 0.03 && isDiggable(x + newX, y + 1)) {
        digTunnelSimple(x, y, newX, updated);
        return;
    }

    // Try to dig upward (5% chance)
    if (Math.random() < 0.05 && isDiggable(x + newX, y - 1)) {
        swap(x, y, x + newX, y - 1);
        updated[getIndex(x + newX, y - 1)] = 1;
        return;
    }

    // Try to move forward
    if (isEmpty(x + newX, y + newY)) {
        swap(x, y, x + newX, y + newY);
        updated[getIndex(x + newX, y + newY)] = 1;
        antClimb[getIndex(x + newX, y + newY)]++;
    } else {
        // Hit wall, turn
        antClimb[idx] = 0;
        antDirection[idx] = Math.floor(Math.random() * 4);
    }

    // Check for food nearby and eat it
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            const checkX = x + dx;
            const checkY = y + dy;
            if (inBounds(checkX, checkY) && getCell(checkX, checkY) === TYPES.FOOD) {
                setCell(checkX, checkY, TYPES.EMPTY);
                queenFed[idx] = 300; // Fed timer lasts ~300 ticks
                break;
            }
        }
    }

    // Check for male ants nearby to mate
    let maleNearby = false;
    let maleX = -1, maleY = -1;
    for (let dx = -2; dx <= 2 && !maleNearby; dx++) {
        for (let dy = -2; dy <= 2 && !maleNearby; dy++) {
            const checkX = x + dx;
            const checkY = y + dy;
            if (inBounds(checkX, checkY) && getCell(checkX, checkY) === TYPES.MALE_ANT) {
                maleNearby = true;
                maleX = checkX;
                maleY = checkY;
            }
        }
    }

    // Mating: if male is adjacent (within 1 cell), mate and boost egg production
    if (maleNearby && Math.abs(x - maleX) <= 1 && Math.abs(y - maleY) <= 1) {
        // 30% chance to mate when adjacent
        if (Math.random() < 0.3) {
            queenMated[idx] = 200; // Set mating timer (lasts ~200 ticks)
            // Male dies after mating (like real ants)
            setCell(maleX, maleY, TYPES.EMPTY);
        }
    }

    // Decrease timers
    if (queenMated[idx] > 0) {
        queenMated[idx]--;
    }
    if (queenFed[idx] > 0) {
        queenFed[idx]--;
    }

    // Lay eggs - requires both mating AND food
    const isMated = queenMated[idx] > 0;
    const isFed = queenFed[idx] > 0;
    let eggChance = 0;

    if (isMated && isFed) {
        // Recently mated AND fed: high egg production
        eggChance = inTunnel ? 0.15 : 0.08;
    } else if (isFed) {
        // Fed but not mated: very low egg production
        eggChance = inTunnel ? 0.005 : 0.001;
    }
    // No eggs if not fed (even if mated)

    if (Math.random() < eggChance) {
        const eggX = x + (Math.random() < 0.5 ? -1 : 1);
        const eggY = y + 1;
        if (inBounds(eggX, eggY) && isEmpty(eggX, eggY)) {
            setCell(eggX, eggY, TYPES.ANT_EGG);
            colorVariation[getIndex(eggX, eggY)] = Math.floor(Math.random() * 3);
            eggAge[getIndex(eggX, eggY)] = 0;
        }
    }
}

// Ant egg hatches after some time
function updateAntEgg(x, y, updated) {
    const idx = getIndex(x, y);

    // Increment age
    eggAge[idx]++;

    // Hatch after age > 100, with 10% chance per tick
    if (eggAge[idx] > 100 && Math.random() < 0.1) {
        // 80% chance worker, 20% chance male
        if (Math.random() < 0.8) {
            setCell(x, y, TYPES.WORKER_ANT);
        } else {
            setCell(x, y, TYPES.MALE_ANT);
        }
        colorVariation[idx] = Math.floor(Math.random() * 3);
        eggAge[idx] = 0;
    }
}

// Worker ant finds queen, carries food, digs tunnels (crawler behavior)
function updateWorkerAnt(x, y, updated) {
    // Slow down workers - only update 50% of the time
    if (Math.random() > 0.5) return;

    const idx = getIndex(x, y);
    let r = antDirection[idx];
    if (r === undefined || r === 0 && antClimb[idx] === 0) {
        r = Math.floor(Math.random() * 4);
        antDirection[idx] = r;
    }

    // Calculate movement direction based on rotation (like CRAWLER2)
    let newX = 0, newY = 0;
    let floorX = 0, floorY = 0;

    if (r === 0) { newX = 1; floorY = 1; }
    else if (r === 1) { newY = 1; floorX = 1; }
    else if (r === 2) { newX = -1; floorY = 1; }
    else if (r === 3) { newY = -1; floorX = 1; }

    // Determine floor side
    if (isEmpty(x - floorX, y - floorY)) {
        if (!isEmpty(x + floorX, y + floorY) && Math.random() < 0.5) {
            // Keep current
        } else {
            floorX = -floorX;
            floorY = -floorY;
        }
    }

    // Check if near ant_wall (in tunnel system)
    const inTunnel = getCell(x + 1, y) === TYPES.ANT_WALL ||
                     getCell(x - 1, y) === TYPES.ANT_WALL ||
                     getCell(x, y + 1) === TYPES.ANT_WALL ||
                     getCell(x, y - 1) === TYPES.ANT_WALL;

    // Search for queen nearby (within 5 blocks)
    let queenFound = false;
    let queenX = -1, queenY = -1;
    for (let dx = -5; dx <= 5 && !queenFound; dx++) {
        for (let dy = -5; dy <= 5 && !queenFound; dy++) {
            const checkX = x + dx;
            const checkY = y + dy;
            if (inBounds(checkX, checkY) && getCell(checkX, checkY) === TYPES.QUEEN_ANT) {
                queenFound = true;
                queenX = checkX;
                queenY = checkY;
                // If carrying food and adjacent to queen, drop food near her
                if (workerHasFood[idx] && Math.abs(dx) <= 2 && Math.abs(dy) <= 2) {
                    // Find empty spot near queen to drop food
                    for (let fdx = -1; fdx <= 1; fdx++) {
                        for (let fdy = -1; fdy <= 1; fdy++) {
                            const foodX = queenX + fdx;
                            const foodY = queenY + fdy;
                            if (inBounds(foodX, foodY) && isEmpty(foodX, foodY)) {
                                setCell(foodX, foodY, TYPES.FOOD);
                                colorVariation[getIndex(foodX, foodY)] = Math.floor(Math.random() * 3);
                                workerHasFood[idx] = 0;
                                break;
                            }
                        }
                        if (!workerHasFood[idx]) break;
                    }
                }
            }
        }
    }

    // If carrying food and queen nearby, move towards her
    if (workerHasFood[idx] && queenFound) {
        const moveX = Math.sign(queenX - x);
        const moveY = Math.sign(queenY - y);
        if (moveX !== 0 && isEmpty(x + moveX, y)) {
            swap(x, y, x + moveX, y);
            updated[getIndex(x + moveX, y)] = 1;
            return;
        }
        if (moveY !== 0 && isEmpty(x, y + moveY)) {
            swap(x, y, x, y + moveY);
            updated[getIndex(x, y + moveY)] = 1;
            return;
        }
    }

    // Prefer entering tunnels - if there's an empty space next to ant_wall, go there
    if (!inTunnel && Math.random() < 0.3) {
        // Look for tunnel entrances (empty space adjacent to ant_wall)
        const dirs = [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]];
        for (const [dx, dy] of dirs) {
            if (isEmpty(x + dx, y + dy)) {
                // Check if this leads to a tunnel
                if (getCell(x + dx + 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx - 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx, y + dy + 1) === TYPES.ANT_WALL) {
                    swap(x, y, x + dx, y + dy);
                    updated[getIndex(x + dx, y + dy)] = 1;
                    return;
                }
            }
        }
    }

    // When in tunnel, prefer moving down or along tunnel walls
    if (inTunnel) {
        // Prioritize downward movement in tunnels
        if (isEmpty(x, y + 1) && Math.random() < 0.4) {
            swap(x, y, x, y + 1);
            updated[getIndex(x, y + 1)] = 1;
            return;
        }
        // Try diagonal down
        const dir = Math.random() < 0.5 ? 1 : -1;
        if (isEmpty(x + dir, y + 1) && Math.random() < 0.3) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
            return;
        }
    }

    // Try to fall (gravity) only if no floor beneath
    if (isEmpty(x + floorX, y + floorY) && isEmpty(x, y + 1)) {
        swap(x, y, x, y + 1);
        updated[getIndex(x, y + 1)] = 1;
        antDirection[getIndex(x, y + 1)] = Math.random() < 0.5 ? 0 : 2;
        antClimb[getIndex(x, y + 1)] = 0;
        return;
    }

    // Try to dig downward (5% chance) - creates tunnel with walls
    if (Math.random() < 0.05 && isDiggable(x + newX, y + 1)) {
        digTunnelSimple(x, y, newX, updated);
        return;
    }

    // Try to dig upward (8% chance)
    if (Math.random() < 0.08 && isDiggable(x + newX, y - 1)) {
        swap(x, y, x + newX, y - 1);
        updated[getIndex(x + newX, y - 1)] = 1;
        return;
    }

    // Try to move forward
    if (isEmpty(x + newX, y + newY)) {
        swap(x, y, x + newX, y + newY);
        updated[getIndex(x + newX, y + newY)] = 1;
        antClimb[getIndex(x + newX, y + newY)]++;
    } else {
        // Hit wall, turn
        antClimb[idx] = 0;
        if (getCell(x + newX, y + newY) === TYPES.WORKER_ANT ||
            getCell(x + newX, y + newY) === TYPES.QUEEN_ANT) {
            // Sync with other ant
            antDirection[getIndex(x + newX, y + newY)] = r;
        } else {
            antDirection[idx] = Math.floor(Math.random() * 4);
        }
    }

    // If not carrying food, try to pick up food nearby
    if (!workerHasFood[idx]) {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const checkX = x + dx;
                const checkY = y + dy;
                if (inBounds(checkX, checkY) && getCell(checkX, checkY) === TYPES.FOOD) {
                    setCell(checkX, checkY, TYPES.EMPTY);
                    workerHasFood[idx] = 1;
                    return;
                }
            }
        }
    }
}

// Male ant seeks queen for mating, walks on ground mostly
function updateMaleAnt(x, y, updated) {
    // Slow down males - only update 50% of the time
    if (Math.random() > 0.5) return;

    const idx = getIndex(x, y);

    // Check if near ant_wall (in tunnel system)
    const inTunnel = getCell(x + 1, y) === TYPES.ANT_WALL ||
                     getCell(x - 1, y) === TYPES.ANT_WALL ||
                     getCell(x, y + 1) === TYPES.ANT_WALL ||
                     getCell(x, y - 1) === TYPES.ANT_WALL;

    // Search for queen nearby (within 20 blocks) to pursue for mating
    let queenX = -1, queenY = -1;
    for (let dx = -20; dx <= 20 && queenX < 0; dx++) {
        for (let dy = -20; dy <= 20 && queenX < 0; dy++) {
            const checkX = x + dx;
            const checkY = y + dy;
            if (inBounds(checkX, checkY) && getCell(checkX, checkY) === TYPES.QUEEN_ANT) {
                queenX = checkX;
                queenY = checkY;
            }
        }
    }

    // If queen found, move towards her (high priority)
    if (queenX >= 0) {
        const moveX = Math.sign(queenX - x);
        const moveY = Math.sign(queenY - y);

        // Try to move towards queen
        if (moveX !== 0 && moveY !== 0 && isEmpty(x + moveX, y + moveY)) {
            swap(x, y, x + moveX, y + moveY);
            updated[getIndex(x + moveX, y + moveY)] = 1;
            return;
        }
        if (moveX !== 0 && isEmpty(x + moveX, y)) {
            swap(x, y, x + moveX, y);
            updated[getIndex(x + moveX, y)] = 1;
            return;
        }
        if (moveY !== 0 && isEmpty(x, y + moveY)) {
            swap(x, y, x, y + moveY);
            updated[getIndex(x, y + moveY)] = 1;
            return;
        }
    }

    // Gravity - fall if nothing below
    if (isEmpty(x, y + 1)) {
        swap(x, y, x, y + 1);
        updated[getIndex(x, y + 1)] = 1;
        return;
    }

    // If no queen found and not in tunnel, seek tunnel entrances
    if (queenX < 0 && !inTunnel && Math.random() < 0.4) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]];
        for (const [dx, dy] of dirs) {
            if (isEmpty(x + dx, y + dy)) {
                if (getCell(x + dx + 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx - 1, y + dy) === TYPES.ANT_WALL ||
                    getCell(x + dx, y + dy + 1) === TYPES.ANT_WALL) {
                    swap(x, y, x + dx, y + dy);
                    updated[getIndex(x + dx, y + dy)] = 1;
                    return;
                }
            }
        }
    }

    // When in tunnel, prefer moving down to find queen
    if (inTunnel) {
        if (isEmpty(x, y + 1) && Math.random() < 0.5) {
            swap(x, y, x, y + 1);
            updated[getIndex(x, y + 1)] = 1;
            return;
        }
        const dir = Math.random() < 0.5 ? 1 : -1;
        if (isEmpty(x + dir, y + 1) && Math.random() < 0.3) {
            swap(x, y, x + dir, y + 1);
            updated[getIndex(x + dir, y + 1)] = 1;
            return;
        }
    }

    // Light digging ability (2% chance, lower than workers) - helps reach underground queen
    const digDir = Math.random() < 0.5 ? 1 : -1;
    if (Math.random() < 0.02 && isDiggable(x + digDir, y + 1)) {
        digTunnelSimple(x, y, digDir, updated);
        return;
    }

    // Flight to search for queen (only when no queen found)
    if (queenX < 0 && Math.random() < 0.25) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        // Try to fly up 1-3 cells
        const flyHeight = Math.floor(Math.random() * 3) + 1;
        for (let i = flyHeight; i >= 1; i--) {
            if (isEmpty(x + dir, y - i)) {
                swap(x, y, x + dir, y - i);
                updated[getIndex(x + dir, y - i)] = 1;
                return;
            }
            if (isEmpty(x, y - i)) {
                swap(x, y, x, y - i);
                updated[getIndex(x, y - i)] = 1;
                return;
            }
        }
    }

    // Wander sideways on ground
    if (Math.random() < 0.5) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        if (isEmpty(x + dir, y)) {
            swap(x, y, x + dir, y);
            updated[getIndex(x + dir, y)] = 1;
            return;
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

            // Get color with variation
            const colorArray = COLORS[type];
            const varIdx = colorVariation[getIndex(x, y)] % colorArray.length;
            const color = colorArray[varIdx];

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

// Check if a type should be placed sparingly (one at a time)
function isSparseType(type) {
    return type === TYPES.QUEEN_ANT || type === TYPES.ANT_EGG;
}

// Paint with brush
function paint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = WIDTH / rect.width;
    const scaleY = HEIGHT / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX);
    const y = Math.floor((clientY - rect.top) * scaleY);

    // For sparse types (queen, eggs), only place one at a time at cursor position
    if (isSparseType(selectedType)) {
        if (inBounds(x, y) && isEmpty(x, y)) {
            setCell(x, y, selectedType);
            colorVariation[getIndex(x, y)] = Math.floor(Math.random() * 4);
            if (selectedType === TYPES.QUEEN_ANT) {
                initAnt(x, y);
                queenMated[getIndex(x, y)] = 0;
                queenFed[getIndex(x, y)] = 0;
            }
        }
        return;
    }

    for (let dx = -brushSize; dx <= brushSize; dx++) {
        for (let dy = -brushSize; dy <= brushSize; dy++) {
            if (dx * dx + dy * dy <= brushSize * brushSize) {
                const nx = x + dx;
                const ny = y + dy;
                if (inBounds(nx, ny)) {
                    // Eraser and stone can overwrite, others only fill empty
                    if (selectedType === TYPES.EMPTY || selectedType === TYPES.STONE || isEmpty(nx, ny)) {
                        setCell(nx, ny, selectedType);
                        // Assign random color variation
                        colorVariation[getIndex(nx, ny)] = Math.floor(Math.random() * 4);
                        // Initialize ant state when placing an ant
                        if (selectedType === TYPES.ANT) {
                            initAnt(nx, ny);
                        }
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
