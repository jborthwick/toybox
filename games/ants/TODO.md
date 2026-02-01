# Ant Farm - Outstanding Features

## Current Issues
- **Ants getting stuck in tunnels**: Ants pick up sand, move a few pixels, drop it, pick it up again in a loop
- **isAtSurface() logic**: The function to determine when ants should drop sand needs work. Ants should only drop sand when they've fully exited the sand area (in the sky region)

## Intended Behavior
1. Ants dig into sand and pick up grains
2. Ants turn tan/brown when carrying sand
3. Ants navigate upward through tunnels to the surface
4. Ants drop sand ONLY when in the sky area (above the sand line)
5. Ants turn around and go back down to dig more
6. Over time, tunnels form and a pile of sand accumulates at the surface

## Technical Notes
- Sand is static (doesn't fall) to preserve tunnel structure
- `antCarrying` array tracks if each ant is holding sand
- `antDirection` array tracks which way each ant is facing
- `isAtSurface()` should return true only when ant is in sky region (y < sandStartY)
- When carrying and blocked by sand above, ants can "swap" positions (dig upward)

## Ideas to Try
- Track how long an ant has been carrying sand - if too long, force drop?
- Add "memory" so ants remember where the tunnel exit is
- Prevent ants from picking up sand they just dropped (cooldown)
- Make ants follow pheromone trails (more complex)
