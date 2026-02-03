// ============================================
// AGENT SYSTEM FOR ELEMENTAL
// ============================================

// Base Agent class
class Agent {
    constructor(x, y, type) {
        this.x = x
        this.y = y
        this.vx = 0
        this.vy = 0
        this.type = type
        this.state = 'wander'
        this.health = 100
        this.dead = false

        // Configuration (override in subclasses)
        this.speed = 0.5
        this.senseRadius = 10
        this.gravity = 0.2
        this.canSwim = false
        this.canDig = false
        this.canClimb = false
        this.fleeFrom = [TYPES.FIRE, TYPES.LAVA]
        this.seekOut = []
        this.wanderDir = 0
        this.target = null
    }

    update(getCell, setCell, inBounds, agents) {
        if (this.dead) return

        // Apply environment effects
        this.applyEnvironment(getCell)
        if (this.dead) return

        // Sense surroundings
        const sensed = this.sense(getCell, inBounds, agents)

        // Decide behavior
        this.decide(sensed)

        // Execute movement
        this.move(getCell, setCell, inBounds)
    }

    sense(getCell, inBounds, agents) {
        const r = this.senseRadius
        const result = {
            particles: [],
            agents: [],
            ground: null,
            inLiquid: false
        }

        // Sample nearby grid cells
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                if (dx * dx + dy * dy > r * r) continue

                const px = Math.floor(this.x + dx)
                const py = Math.floor(this.y + dy)

                if (!inBounds(px, py)) continue

                const particle = getCell(px, py)

                if (particle !== TYPES.EMPTY) {
                    result.particles.push({
                        type: particle,
                        x: px,
                        y: py,
                        dx,
                        dy,
                        dist: Math.sqrt(dx * dx + dy * dy)
                    })
                }
            }
        }

        // Check what we're standing on / in
        const below = getCell(Math.floor(this.x), Math.floor(this.y + 1))
        const at = getCell(Math.floor(this.x), Math.floor(this.y))

        result.ground = below
        result.inLiquid = at === TYPES.WATER || at === TYPES.OIL

        // Nearby agents
        for (const agent of agents) {
            if (agent === this || agent.dead) continue
            const dx = agent.x - this.x
            const dy = agent.y - this.y
            const dist = Math.sqrt(dx * dx + dy * dy)
            if (dist < r) {
                result.agents.push({ agent, dx, dy, dist })
            }
        }

        return result
    }

    decide(sensed) {
        // Check for threats
        const threat = this.findNearest(sensed.particles, this.fleeFrom)
        if (threat && threat.dist < this.senseRadius * 0.7) {
            this.state = 'flee'
            this.target = threat
            return
        }

        // Check for goals
        const goal = this.findNearest(sensed.particles, this.seekOut)
        if (goal) {
            this.state = 'seek'
            this.target = goal
            return
        }

        // Handle liquid
        if (sensed.inLiquid && !this.canSwim) {
            this.state = 'struggle'
            return
        }

        // Default
        this.state = 'wander'
        this.target = null
    }

    findNearest(particles, types) {
        let nearest = null
        let minDist = Infinity

        for (const p of particles) {
            if (types.includes(p.type) && p.dist < minDist) {
                minDist = p.dist
                nearest = p
            }
        }
        return nearest
    }

    move(getCell, setCell, inBounds) {
        let ax = 0, ay = 0

        // Check if on ground (solid below)
        const onGround = this.isSolid(getCell, setCell, this.x, this.y + 1)

        switch (this.state) {
            case 'seek':
                ax = Math.sign(this.target.dx) * this.speed
                // Jump if target is above and we're on ground
                if (this.target.dy < -2 && onGround && Math.random() < 0.1) {
                    this.vy = -this.speed * 2
                }
                break

            case 'flee':
                ax = -Math.sign(this.target.dx) * this.speed
                // Jump while fleeing if on ground
                if (onGround && Math.random() < 0.05) {
                    this.vy = -this.speed * 2
                }
                break

            case 'struggle':
                ay = -this.speed * 0.5 // try to swim up
                ax = (Math.random() - 0.5) * this.speed
                break

            case 'wander':
                // Random walk with momentum
                if (Math.random() < 0.05) {
                    this.wanderDir = (Math.random() - 0.5) * 2
                }
                ax = (this.wanderDir || 0) * this.speed * 0.5
                // Occasional random jump while wandering
                if (onGround && Math.random() < 0.01) {
                    this.vy = -this.speed * 1.5
                }
                break
        }

        // Apply acceleration
        this.vx += ax
        this.vy += this.gravity

        // Damping
        this.vx *= 0.9
        this.vy *= 0.95

        // Clamp velocity
        const maxV = this.speed * 3
        this.vx = Math.max(-maxV, Math.min(maxV, this.vx))
        this.vy = Math.max(-maxV, Math.min(maxV, this.vy))

        // Attempt movement with collision
        this.moveWithCollision(getCell, setCell, inBounds)
    }

    moveWithCollision(getCell, setCell, inBounds) {
        const newX = this.x + this.vx
        const newY = this.y + this.vy

        // Check horizontal movement
        if (!this.isSolid(getCell, setCell, newX, this.y)) {
            this.x = newX
        } else {
            // Try to step up slopes (all agents can walk up 1-block slopes)
            // Check 1 cell up
            if (!this.isSolid(getCell, setCell, newX, this.y - 1) &&
                !this.isSolid(getCell, setCell, this.x, this.y - 1)) {
                this.y -= 1
                this.x = newX
                this.vy = 0
            }
            // Climbers can go up 2 cells
            else if (this.canClimb &&
                     !this.isSolid(getCell, setCell, newX, this.y - 2) &&
                     !this.isSolid(getCell, setCell, this.x, this.y - 1)) {
                this.y -= 2
                this.x = newX
                this.vy = 0
            } else {
                this.vx = 0
            }
        }

        // Check vertical movement (falling)
        if (!this.isSolid(getCell, setCell, this.x, newY)) {
            this.y = newY
        } else {
            // Landed on ground
            this.vy = 0
            // Snap to top of ground
            this.y = Math.floor(this.y)
        }

        // Keep in bounds (use WIDTH and HEIGHT from game.js)
        this.x = Math.max(1, Math.min(WIDTH - 2, this.x))
        this.y = Math.max(1, Math.min(HEIGHT - 2, this.y))
    }

    isSolid(getCell, setCell, x, y) {
        const p = getCell(Math.floor(x), Math.floor(y))

        const solidTypes = [TYPES.STONE, TYPES.SAND, TYPES.WOOD, TYPES.ICE, TYPES.PLANT, TYPES.ANT_WALL]
        const liquidTypes = [TYPES.WATER, TYPES.OIL, TYPES.LAVA]

        if (solidTypes.includes(p)) {
            // Can we dig through it?
            if (this.canDig && (p === TYPES.SAND)) {
                setCell(Math.floor(x), Math.floor(y), TYPES.EMPTY)
                return false
            }
            return true
        }

        return false
    }

    applyEnvironment(getCell) {
        const at = getCell(Math.floor(this.x), Math.floor(this.y))

        switch (at) {
            case TYPES.FIRE:
            case TYPES.LAVA:
                this.health -= 10
                break
            case TYPES.WATER:
                if (!this.canSwim) this.health -= 0.5
                break
            case TYPES.EXPLOSION:
                this.health -= 50
                break
        }

        if (this.health <= 0) {
            this.die()
        }
    }

    die() {
        this.dead = true
    }

    draw(ctx) {
        // Override in subclasses for custom appearance
        ctx.fillStyle = this.dead ? '#666' : '#fff'
        ctx.fillRect(this.x - 1, this.y - 1, 2, 2)
    }
}


// ============================================
// SPECIFIC AGENT TYPES
// ============================================

class Ant extends Agent {
    constructor(x, y) {
        super(x, y, 'ant')
        this.speed = 0.8
        this.senseRadius = 20
        this.canClimb = true
        this.canDig = false // We handle tunneling specially
        this.gravity = 0.15
        this.fleeFrom = [TYPES.FIRE, TYPES.LAVA, TYPES.WATER]
        this.seekOut = [] // Ants seek other ants, not particles
        this.moveDir = Math.random() < 0.5 ? -1 : 1 // Direction of movement
        this.hilled = false // Has this ant found/created a tunnel system?
    }

    // Simple decision: flee threats, seek other ants, or wander and dig
    decide(sensed) {
        // Check for threats first (always flee)
        const threat = this.findNearest(sensed.particles, this.fleeFrom)
        if (threat && threat.dist < this.senseRadius * 0.7) {
            this.state = 'flee'
            this.target = threat
            return
        }

        // Handle liquid
        if (sensed.inLiquid && !this.canSwim) {
            this.state = 'struggle'
            return
        }

        // Look for other ants to follow (social behavior)
        const nearbyAnts = sensed.agents.filter(a => a.agent.type === 'ant' && !a.agent.dead)
        if (nearbyAnts.length > 0) {
            // If near an ant that's "hilled", become hilled too
            for (const { agent } of nearbyAnts) {
                if (agent.hilled) {
                    this.hilled = true
                    break
                }
            }
            // Follow the nearest ant loosely
            const nearest = nearbyAnts.reduce((a, b) => a.dist < b.dist ? a : b)
            if (nearest.dist > 5) { // Only follow if not too close
                this.state = 'follow'
                this.target = nearest
                return
            }
        }

        // Default: wander and dig
        this.state = 'wander'
        this.target = null
    }

    move(getCell, setCell, inBounds) {
        let ax = 0, ay = 0
        const onGround = this.isSolid(getCell, setCell, this.x, this.y + 1)
        const gx = Math.floor(this.x)
        const gy = Math.floor(this.y)

        switch (this.state) {
            case 'follow':
                // Move toward another ant
                ax = Math.sign(this.target.dx) * this.speed * 0.7
                // Update move direction based on following
                if (this.target.dx !== 0) {
                    this.moveDir = Math.sign(this.target.dx)
                }
                break

            case 'flee':
                ax = -Math.sign(this.target.dx) * this.speed
                if (onGround && Math.random() < 0.1) {
                    this.vy = -this.speed * 2
                }
                break

            case 'struggle':
                ay = -this.speed * 0.5
                ax = (Math.random() - 0.5) * this.speed
                break

            case 'wander':
            default:
                // Random direction changes
                if (Math.random() < 0.02) {
                    this.moveDir = -this.moveDir
                }
                ax = this.moveDir * this.speed * 0.6
                break
        }

        // Tunnel digging behavior (Sandboxels-style) - happens during any ground movement
        if (onGround && this.state !== 'flee' && this.state !== 'struggle') {
            // Check if we're near ant_wall (indicates existing tunnel)
            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    if (getCell(gx + dx, gy + dy) === TYPES.ANT_WALL) {
                        this.hilled = true
                    }
                }
            }

            // Dig downward - higher chance if already in tunnel system
            const digDownChance = this.hilled ? 0.02 : 0.008
            if (Math.random() < digDownChance) {
                if (this.tryDigTunnel(getCell, setCell, inBounds)) {
                    // Successfully dug down - apply physics and return
                    this.vx += ax
                    this.vy += this.gravity
                    this.vx *= 0.9
                    this.vy *= 0.95
                    return
                }
            }

            // Dig sideways occasionally
            const digSideChance = this.hilled ? 0.015 : 0.005
            if (Math.random() < digSideChance) {
                this.tryDigSideways(getCell, setCell, inBounds)
            }
        }

        // Apply acceleration
        this.vx += ax
        this.vy += this.gravity

        // Damping
        this.vx *= 0.9
        this.vy *= 0.95

        // Clamp velocity
        const maxV = this.speed * 3
        this.vx = Math.max(-maxV, Math.min(maxV, this.vx))
        this.vy = Math.max(-maxV, Math.min(maxV, this.vy))

        // Movement with collision
        this.moveWithCollision(getCell, setCell, inBounds)
    }

    // Check if a cell contains diggable material (sand only)
    isDiggable(getCell, x, y) {
        const cell = getCell(Math.floor(x), Math.floor(y))
        return cell === TYPES.SAND
    }

    // Dig a tunnel downward with proper wall lining
    tryDigTunnel(getCell, setCell, inBounds) {
        const gx = Math.floor(this.x)
        const gy = Math.floor(this.y)

        // Check if there's diggable sand below us
        if (!this.isDiggable(getCell, gx, gy + 1)) {
            return false
        }

        // Wall pattern for tunnel lining - ALWAYS create full ceiling to prevent sand falling in
        const wallCoords = [
            [0, -1],            // ceiling directly above where we'll be
            [-1, -1], [1, -1],  // ceiling corners
            [-1, 0], [1, 0],    // sides of the new tunnel space
        ]

        // Sometimes add floor reinforcement
        if (Math.random() < 0.2) wallCoords.push([-1, 1])
        if (Math.random() < 0.2) wallCoords.push([1, 1])

        // Convert adjacent sand cells to ant_wall
        for (const [dx, dy] of wallCoords) {
            const wx = gx + dx
            const wy = gy + 1 + dy  // +1 because we're digging into the cell below
            if (inBounds(wx, wy) && getCell(wx, wy) === TYPES.SAND) {
                setCell(wx, wy, TYPES.ANT_WALL)
            }
        }

        // Also seal the cell we're leaving (ceiling of the tunnel)
        if (getCell(gx, gy) === TYPES.EMPTY) {
            // Check if sand above would fall in - if so, make ceiling
            const above = getCell(gx, gy - 1)
            if (above === TYPES.SAND) {
                setCell(gx, gy - 1, TYPES.ANT_WALL)
            }
        }

        // Dig out the cell below and move into it
        setCell(gx, gy + 1, TYPES.EMPTY)
        this.y += 1
        this.vy = 0
        this.hilled = true

        return true
    }

    // Dig sideways into sand
    tryDigSideways(getCell, setCell, inBounds) {
        const gx = Math.floor(this.x)
        const gy = Math.floor(this.y)
        const sideX = gx + this.moveDir

        if (!this.isDiggable(getCell, sideX, gy)) {
            return false
        }

        // Create ant_wall above and below the tunnel
        if (inBounds(sideX, gy - 1) && getCell(sideX, gy - 1) === TYPES.SAND) {
            setCell(sideX, gy - 1, TYPES.ANT_WALL)
        }
        if (inBounds(sideX, gy + 1) && getCell(sideX, gy + 1) === TYPES.SAND) {
            setCell(sideX, gy + 1, TYPES.ANT_WALL)
        }

        // Dig out the side cell
        setCell(sideX, gy, TYPES.EMPTY)
        this.hilled = true

        return true
    }

    draw(ctx) {
        const px = this.x
        const py = this.y

        if (this.dead) {
            ctx.fillStyle = '#321'
            ctx.fillRect(px - 1, py - 1, 2, 2)
            return
        }

        // Body - small ant at grid scale
        ctx.fillStyle = '#4a2c0a'
        ctx.fillRect(px - 1, py, 3, 2)

        // Head (facing direction of movement)
        ctx.fillRect(px + (this.moveDir > 0 ? 2 : -1), py, 1, 1)
    }
}


class Person extends Agent {
    constructor(x, y) {
        super(x, y, 'person')
        this.speed = 0.5
        this.senseRadius = 25
        this.canSwim = true // can swim, just not forever
        this.canClimb = false // can still walk up 1-block slopes via base logic
        this.fleeFrom = [TYPES.FIRE, TYPES.LAVA, TYPES.EXPLOSION]
        this.seekOut = []
        this.swimStamina = 100
    }

    applyEnvironment(getCell) {
        super.applyEnvironment(getCell)

        const at = getCell(Math.floor(this.x), Math.floor(this.y))
        if (at === TYPES.WATER) {
            this.swimStamina -= 0.5
            if (this.swimStamina <= 0) {
                this.health -= 2
            }
        } else {
            this.swimStamina = Math.min(100, this.swimStamina + 1)
        }
    }

    draw(ctx) {
        const px = this.x
        const py = this.y

        if (this.dead) {
            ctx.fillStyle = '#633'
            ctx.fillRect(px - 1, py - 1, 2, 3)
            return
        }

        // Simple person at grid scale - skin tone
        ctx.fillStyle = '#e8c4a0'

        // Head
        ctx.fillRect(px, py - 3, 1, 1)

        // Torso
        ctx.fillRect(px, py - 2, 1, 2)

        // Legs
        ctx.fillRect(px - 1, py, 1, 2)
        ctx.fillRect(px + 1, py, 1, 2)

        // Arms
        ctx.fillRect(px - 1, py - 1, 1, 1)
        ctx.fillRect(px + 1, py - 1, 1, 1)
    }
}


class Robot extends Agent {
    constructor(x, y) {
        super(x, y, 'robot')
        this.speed = 0.4
        this.senseRadius = 30
        this.canSwim = false
        this.canClimb = true // robots have good traction
        this.gravity = 0.25 // heavier but not too much
        this.fleeFrom = [TYPES.WATER, TYPES.LAVA] // electronics!
        this.seekOut = []
        this.charge = 100
    }

    update(getCell, setCell, inBounds, agents) {
        this.charge -= 0.02
        if (this.charge <= 0) {
            this.speed = 0
            this.state = 'shutdown'
        }
        super.update(getCell, setCell, inBounds, agents)
    }

    applyEnvironment(getCell) {
        const at = getCell(Math.floor(this.x), Math.floor(this.y))

        if (at === TYPES.WATER) {
            this.health -= 15 // short circuit!
        }
        if (at === TYPES.LAVA || at === TYPES.FIRE) {
            this.health -= 5
        }
        if (at === TYPES.EXPLOSION) {
            this.health -= 30
        }

        if (this.health <= 0) this.die()
    }

    draw(ctx) {
        const px = this.x
        const py = this.y

        if (this.dead || this.state === 'shutdown') {
            ctx.fillStyle = '#444'
            ctx.fillRect(px - 1, py - 2, 3, 4)
            return
        }

        // Boxy robot at grid scale
        ctx.fillStyle = '#888'
        ctx.fillRect(px - 1, py - 2, 3, 4)

        // Eyes
        ctx.fillStyle = this.charge > 20 ? '#0f0' : '#f00'
        ctx.fillRect(px - 1, py - 2, 1, 1)
        ctx.fillRect(px + 1, py - 2, 1, 1)

        // Antenna
        ctx.fillStyle = '#f00'
        ctx.fillRect(px, py - 3, 1, 1)
    }
}


// ============================================
// AGENT MANAGER
// ============================================

class AgentManager {
    constructor() {
        this.agents = []
    }

    spawn(type, x, y) {
        let agent
        switch (type) {
            case 'ant':
                agent = new Ant(x, y)
                break
            case 'person':
                agent = new Person(x, y)
                break
            case 'robot':
                agent = new Robot(x, y)
                break
            default:
                agent = new Agent(x, y, type)
        }
        this.agents.push(agent)
        return agent
    }

    update(getCell, setCell, inBounds) {
        for (const agent of this.agents) {
            agent.update(getCell, setCell, inBounds, this.agents)
        }

        // Remove dead agents after a while (1% chance per frame when dead)
        this.agents = this.agents.filter(a => !a.dead || Math.random() > 0.01)
    }

    draw(ctx) {
        for (const agent of this.agents) {
            agent.draw(ctx)
        }
    }

    // Spawn multiple at once
    spawnGroup(type, x, y, count, spread = 10) {
        for (let i = 0; i < count; i++) {
            const ox = (Math.random() - 0.5) * spread
            const oy = (Math.random() - 0.5) * spread
            this.spawn(type, x + ox, y + oy)
        }
    }

    clear() {
        this.agents = []
    }

    getCount() {
        return this.agents.filter(a => !a.dead).length
    }
}
