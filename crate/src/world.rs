use crate::buffers::RenderBuffers;
use crate::spatial::UniformGrid;

/// Expanded 130m multi-sector main floor radius.
pub const ARENA_RADIUS_LARGE: f32 = 130.0;
/// Radius of a Secret Relic Chamber sub-zone.
pub const SECRET_CHAMBER_RADIUS: f32 = 28.0;

/// Circular obstacle collider (pillars, ruins, statues).
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct CircleObstacle {
    pub x: f32,
    pub z: f32,
    pub radius: f32,
}

/// Clamps `(x, z)` inside a circular arena of `max_radius`.
#[inline]
#[must_use]
pub fn clamp_to_arena(x: f32, z: f32, max_radius: f32) -> (f32, f32) {
    let r_sq = x * x + z * z;
    let limit = max_radius.max(1.0);
    if r_sq <= limit * limit {
        return (x, z);
    }
    let dist = r_sq.sqrt();
    let scale = limit / dist;
    (x * scale, z * scale)
}

/// Pushes an entity circle `(x, z, entity_radius)` out of any overlapping static obstacles.
#[inline]
#[must_use]
pub fn resolve_circle_obstacles(
    mut x: f32,
    mut z: f32,
    entity_radius: f32,
    obstacles: &[CircleObstacle],
) -> (f32, f32) {
    for obs in obstacles {
        let dx = x - obs.x;
        let dz = z - obs.z;
        let min_dist = entity_radius + obs.radius;
        let dist_sq = dx * dx + dz * dz;
        if dist_sq < min_dist * min_dist {
            if dist_sq > 1e-6 {
                let dist = dist_sq.sqrt();
                let push = (min_dist - dist) / dist;
                x += dx * push;
                z += dz * push;
            } else {
                x += min_dist;
            }
        }
    }
    (x, z)
}

/// Core spatial & render buffer container used by the simulation world.
#[derive(Debug)]
pub struct SpatialArena {
    pub radius: f32,
    pub grid: UniformGrid,
    pub buffers: RenderBuffers,
    pub obstacles: Vec<CircleObstacle>,
}

impl Default for SpatialArena {
    fn default() -> Self {
        Self {
            radius: ARENA_RADIUS_LARGE,
            grid: UniformGrid::with_capacity(6.0, 256),
            buffers: RenderBuffers::with_capacity(256, 512, 256),
            obstacles: Vec::with_capacity(64),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arena_clamp_keeps_entities_within_130m_boundary() {
        let (x, z) = clamp_to_arena(200.0, 0.0, ARENA_RADIUS_LARGE);
        assert!((x - ARENA_RADIUS_LARGE).abs() < 1e-4);
        assert!(z.abs() < 1e-4);
    }

    #[test]
    fn circle_obstacle_pushes_entity_cleanly_outside() {
        let obs = [CircleObstacle {
            x: 10.0,
            z: 0.0,
            radius: 2.0,
        }];
        let (x, z) = resolve_circle_obstacles(11.0, 0.0, 1.0, &obs);
        assert!((x - 13.0).abs() < 1e-4);
        assert!(z.abs() < 1e-4);
    }
}
