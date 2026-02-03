TODO: Integrate this example of simpel autonomous agents claude wrote up, into Elemental.

// ============================================
// AGENT SYSTEM FOR POWDER GAME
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
    this.fleeFrom = ['fire', 'lava']
    this.seekOut = ['food']
  }

  update(grid, agents) {
    if (this.dead) return

    // Apply environment effects
    this.applyEnvironment(grid)
    if (this.dead) return

    // Sense surroundings
    const sensed = this.sense(grid, agents)

    // Decide behavior
    this.decide(sensed)

    // Execute movement
    this.move(grid)
  }

  sense(grid, agents) {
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
        const particle = grid.get(px, py)
        
        if (particle && particle.type !== 'empty') {
          result.particles.push({
            type: particle.type,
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
    const below = grid.get(Math.floor(this.x), Math.floor(this.y + 1))
    const at = grid.get(Math.floor(this.x), Math.floor(this.y))
    
    result.ground = below?.type
    result.inLiquid = at?.type === 'water' || at?.type === 'oil'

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

  move(grid) {
    let ax = 0, ay = 0

    switch (this.state) {
      case 'seek':
        ax = Math.sign(this.target.dx) * this.speed
        break
        
      case 'flee':
        ax = -Math.sign(this.target.dx) * this.speed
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
    this.moveWithCollision(grid)
  }

  moveWithCollision(grid) {
    const newX = this.x + this.vx
    const newY = this.y + this.vy

    // Check horizontal movement
    if (!this.isSolid(grid, newX, this.y)) {
      this.x = newX
    } else {
      this.vx = 0
      // Try to climb?
      if (this.canClimb && !this.isSolid(grid, newX, this.y - 1)) {
        this.y -= 1
        this.x = newX
      }
    }

    // Check vertical movement
    if (!this.isSolid(grid, this.x, newY)) {
      this.y = newY
    } else {
      this.vy = 0
    }

    // Keep in bounds
    this.x = Math.max(0, Math.min(grid.width - 1, this.x))
    this.y = Math.max(0, Math.min(grid.height - 1, this.y))
  }

  isSolid(grid, x, y) {
    const p = grid.get(Math.floor(x), Math.floor(y))
    if (!p) return true // out of bounds = solid
    
    const solidTypes = ['wall', 'stone', 'sand', 'dirt', 'wood']
    const liquidTypes = ['water', 'oil', 'lava']
    
    if (solidTypes.includes(p.type)) {
      // Can we dig through it?
      if (this.canDig && ['sand', 'dirt'].includes(p.type)) {
        grid.set(Math.floor(x), Math.floor(y), { type: 'empty' })
        return false
      }
      return true
    }
    
    return false
  }

  applyEnvironment(grid) {
    const at = grid.get(Math.floor(this.x), Math.floor(this.y))
    
    if (!at) return

    switch (at.type) {
      case 'fire':
      case 'lava':
        this.health -= 10
        break
      case 'water':
        if (!this.canSwim) this.health -= 0.5
        break
      case 'acid':
        this.health -= 20
        break
    }

    if (this.health <= 0) {
      this.die(grid)
    }
  }

  die(grid) {
    this.dead = true
    // Optionally leave remains
    // grid.set(Math.floor(this.x), Math.floor(this.y), { type: 'meat' })
  }

  draw(ctx) {
    // Override in subclasses for custom appearance
    ctx.fillStyle = this.dead ? '#666' : '#fff'
    ctx.fillRect(this.x - 2, this.y - 2, 4, 4)
  }
}


// ============================================
// SPECIFIC AGENT TYPES
// ============================================

class Ant extends Agent {
  constructor(x, y) {
    super(x, y, 'ant')
    this.speed = 0.8
    this.senseRadius = 15
    this.canClimb = true
    this.canDig = true
    this.gravity = 0.1
    this.fleeFrom = ['fire', 'lava', 'water']
    this.seekOut = ['food', 'sugar', 'plant']
    this.carrying = null
  }

  draw(ctx) {
    if (this.dead) {
      ctx.fillStyle = '#321'
      ctx.fillRect(this.x - 1, this.y - 1, 2, 2)
      return
    }
    
    // Body
    ctx.fillStyle = '#4a2c0a'
    ctx.beginPath()
    ctx.ellipse(this.x, this.y, 2, 1.5, 0, 0, Math.PI * 2)
    ctx.fill()
    
    // Head
    ctx.beginPath()
    ctx.arc(this.x + (this.vx > 0 ? 2 : -2), this.y, 1, 0, Math.PI * 2)
    ctx.fill()
  }
}


class Person extends Agent {
  constructor(x, y) {
    super(x, y, 'person')
    this.speed = 0.4
    this.senseRadius = 25
    this.canSwim = true // can swim, just not forever
    this.fleeFrom = ['fire', 'lava', 'acid', 'explosion']
    this.seekOut = ['food']
    this.swimStamina = 100
  }

  applyEnvironment(grid) {
    super.applyEnvironment(grid)
    
    const at = grid.get(Math.floor(this.x), Math.floor(this.y))
    if (at?.type === 'water') {
      this.swimStamina -= 0.5
      if (this.swimStamina <= 0) {
        this.health -= 2
      }
    } else {
      this.swimStamina = Math.min(100, this.swimStamina + 1)
    }
  }

  draw(ctx) {
    if (this.dead) {
      ctx.fillStyle = '#633'
      ctx.fillRect(this.x - 2, this.y - 1, 4, 6)
      return
    }

    // Simple stick figure
    const dir = this.vx >= 0 ? 1 : -1
    
    // Body
    ctx.strokeStyle = '#e8c4a0'
    ctx.fillStyle = '#e8c4a0'
    ctx.lineWidth = 1
    
    // Head
    ctx.beginPath()
    ctx.arc(this.x, this.y - 4, 2, 0, Math.PI * 2)
    ctx.fill()
    
    // Torso
    ctx.beginPath()
    ctx.moveTo(this.x, this.y - 2)
    ctx.lineTo(this.x, this.y + 2)
    ctx.stroke()
    
    // Legs (animated based on movement)
    const legPhase = (Date.now() / 100) % (Math.PI * 2)
    const legSwing = Math.abs(this.vx) > 0.1 ? Math.sin(legPhase) * 2 : 0
    
    ctx.beginPath()
    ctx.moveTo(this.x, this.y + 2)
    ctx.lineTo(this.x - 1 + legSwing, this.y + 5)
    ctx.moveTo(this.x, this.y + 2)
    ctx.lineTo(this.x + 1 - legSwing, this.y + 5)
    ctx.stroke()
    
    // Arms
    ctx.beginPath()
    ctx.moveTo(this.x, this.y)
    ctx.lineTo(this.x - 2, this.y + 1)
    ctx.moveTo(this.x, this.y)
    ctx.lineTo(this.x + 2, this.y + 1)
    ctx.stroke()
  }
}


class Robot extends Agent {
  constructor(x, y) {
    super(x, y, 'robot')
    this.speed = 0.3
    this.senseRadius = 30
    this.canSwim = false
    this.gravity = 0.3 // heavier
    this.fleeFrom = ['water', 'acid'] // electronics!
    this.seekOut = ['battery', 'metal']
    this.charge = 100
  }

  update(grid, agents) {
    this.charge -= 0.02
    if (this.charge <= 0) {
      this.speed = 0
      this.state = 'shutdown'
    }
    super.update(grid, agents)
  }

  applyEnvironment(grid) {
    const at = grid.get(Math.floor(this.x), Math.floor(this.y))
    
    if (at?.type === 'water' || at?.type === 'acid') {
      this.health -= 15 // short circuit!
      // Maybe spawn sparks?
    }
    
    if (at?.type === 'battery') {
      this.charge = Math.min(100, this.charge + 50)
      grid.set(Math.floor(this.x), Math.floor(this.y), { type: 'empty' })
    }

    if (this.health <= 0) this.die(grid)
  }

  draw(ctx) {
    if (this.dead || this.state === 'shutdown') {
      ctx.fillStyle = '#444'
      ctx.fillRect(this.x - 3, this.y - 4, 6, 8)
      return
    }

    // Boxy robot
    ctx.fillStyle = '#888'
    ctx.fillRect(this.x - 3, this.y - 4, 6, 8)
    
    // Eyes
    ctx.fillStyle = this.charge > 20 ? '#0f0' : '#f00'
    ctx.fillRect(this.x - 2, this.y - 3, 2, 2)
    ctx.fillRect(this.x + 1, this.y - 3, 2, 2)
    
    // Antenna
    ctx.strokeStyle = '#666'
    ctx.beginPath()
    ctx.moveTo(this.x, this.y - 4)
    ctx.lineTo(this.x, this.y - 7)
    ctx.stroke()
    ctx.fillStyle = '#f00'
    ctx.beginPath()
    ctx.arc(this.x, this.y - 7, 1, 0, Math.PI * 2)
    ctx.fill()
  }
}


// ============================================
// AGENT MANAGER
// ============================================

class AgentManager {
  constructor(grid) {
    this.grid = grid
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

  update() {
    for (const agent of this.agents) {
      agent.update(this.grid, this.agents)
    }
    
    // Remove dead agents after a while
    this.agents = this.agents.filter(a => !a.dead || Math.random() > 0.001)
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
}


// ============================================
// INTEGRATION WITH YOUR GAME LOOP
// ============================================

// Example usage:
// 
// const grid = new ParticleGrid(width, height)
// const agentManager = new AgentManager(grid)
//
// // Spawn some creatures
// agentManager.spawnGroup('ant', 100, 50, 20)
// agentManager.spawn('person', 200, 100)
// agentManager.spawn('robot', 300, 100)
//
// function gameLoop() {
//   grid.update()           // your existing particle sim
//   agentManager.update()   // agents react to particles
//   
//   // Draw
//   grid.draw(ctx)
//   agentManager.draw(ctx)  // draw agents on top
//   
//   requestAnimationFrame(gameLoop)
// }