# Ant Farm - Documentation

## Overview
A particle-based ant colony simulation inspired by Sandboxels. Features multiple ant types with distinct behaviors, a colony lifecycle with mating and egg-laying mechanics, and terrain manipulation through tunnel digging.

## Ant Types

### Queen Ant (crown emoji)
- Brownish coloring
- Wanders and digs tunnels (prefers going underground)
- Lays eggs when conditions are met:
  - **Must be fed**: Eats food dropped nearby by workers
  - **Mating boosts production**: Higher egg rate when recently mated with a male
- Egg laying rates:
  - Mated + Fed: 15% (tunnel) / 8% (surface)
  - Fed only: 0.5% (tunnel) / 0.1% (surface)
  - Not fed: No eggs

### Worker Ant (ant emoji)
- Black coloring
- Uses CRAWLER2-style movement (direction-based crawling along surfaces)
- Behaviors:
  - Digs tunnels with ant_wall lining (5% chance)
  - Picks up food and carries it to the queen
  - Seeks tunnel entrances when on surface
  - Explores tunnels, prefers moving downward

### Male Ant (wing emoji)
- Light brown/tan coloring (represents wings)
- Seeks out queens for mating (20-block detection range)
- Can fly briefly when searching (25% chance, 1-3 cells up)
- Light digging ability (2% chance) to reach underground queens
- Dies after mating (like real ants)

### Ant Egg (placed via queen)
- Cream/beige coloring
- Hatches after ~100 ticks
- Produces: 80% workers, 20% males

## Other Elements

- **Food**: Brownish, falls with gravity. Workers pick it up and deliver to queen.
- **Dirt**: Brown terrain that fills the bottom. Ants can dig through it.
- **Sand**: Yellow granular material. Also diggable.
- **Ant Wall**: Created when ants dig tunnels. Lines tunnel walls.
- **Water**: Blue liquid that flows.
- **Stone**: Gray, immovable, blocks ants.

## Colony Lifecycle

1. Place a queen ant
2. Place food near the queen (or let workers find and deliver it)
3. Place male ants to mate with the queen
4. Queen lays eggs when fed (more eggs if also mated)
5. Eggs hatch into workers (mostly) and males
6. Workers dig tunnels and forage food
7. Males seek queen for mating
8. Colony grows as cycle repeats

## Technical Details

### State Arrays
- `grid`: Main particle type storage
- `antDirection`: Movement direction (0-3 for right/down/left/up)
- `antClimb`: Climb counter for crawler behavior
- `antHilled`: Whether ant has found ant_wall territory
- `colorVariation`: Visual color variation index
- `workerHasFood`: Whether worker is carrying food
- `eggAge`: Tick counter for egg hatching
- `queenMated`: Timer for mating status (~200 ticks)
- `queenFed`: Timer for fed status (~300 ticks)

### Brush Behavior
- Queens and eggs: Placed one at a time (sparse placement)
- Other elements: Use brush size for bulk placement

## Future Ideas
- Pheromone trails for ant communication
- Different food types with varying nutrition
- Predators or environmental hazards
- Colony health/population display
- Multiple competing colonies
