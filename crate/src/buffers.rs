/// Float32 stride per enemy: `[id, kind, x, y, z, yaw, hp_ratio, flags]`.
pub const ENEMY_STRIDE: usize = 8;
/// Float32 stride per projectile: `[kind, x, y, z, yaw, scale]`.
pub const PROJ_STRIDE: usize = 6;
/// Float32 stride per pickup: `[kind, x, y, z, value]`.
pub const PICKUP_STRIDE: usize = 5;

/// Contiguous f32 render buffers read directly from JS via zero-copy `Float32Array` views.
#[derive(Debug)]
pub struct RenderBuffers {
    enemies: Vec<f32>,
    projectiles: Vec<f32>,
    pickups: Vec<f32>,
}

impl RenderBuffers {
    /// Preallocates contiguous buffers to avoid per-frame reallocations and buffer detachment.
    #[must_use]
    pub fn with_capacity(max_enemies: usize, max_projectiles: usize, max_pickups: usize) -> Self {
        Self {
            enemies: Vec::with_capacity(max_enemies * ENEMY_STRIDE),
            projectiles: Vec::with_capacity(max_projectiles * PROJ_STRIDE),
            pickups: Vec::with_capacity(max_pickups * PICKUP_STRIDE),
        }
    }

    /// Clears all buffers while preserving allocated capacity.
    pub fn clear(&mut self) {
        self.enemies.clear();
        self.projectiles.clear();
        self.pickups.clear();
    }

    /// Appends one packed enemy record.
    #[allow(clippy::too_many_arguments)]
    pub fn push_enemy(
        &mut self,
        id: u32,
        kind: u8,
        x: f32,
        y: f32,
        z: f32,
        yaw: f32,
        hp_ratio: f32,
        flags: u32,
    ) {
        self.enemies.extend_from_slice(&[
            id as f32,
            f32::from(kind),
            x,
            y,
            z,
            yaw,
            hp_ratio.clamp(0.0, 1.0),
            flags as f32,
        ]);
    }

    /// Appends one packed projectile record.
    pub fn push_proj(&mut self, kind: u8, x: f32, y: f32, z: f32, yaw: f32, scale: f32) {
        self.projectiles
            .extend_from_slice(&[f32::from(kind), x, y, z, yaw, scale]);
    }

    /// Appends one packed pickup record.
    pub fn push_pickup(&mut self, kind: u8, x: f32, y: f32, z: f32, value: f32) {
        self.pickups
            .extend_from_slice(&[f32::from(kind), x, y, z, value]);
    }

    #[must_use]
    pub fn enemy_ptr(&self) -> *const f32 {
        self.enemies.as_ptr()
    }

    #[must_use]
    pub fn enemy_len(&self) -> usize {
        self.enemies.len()
    }

    #[must_use]
    pub fn proj_ptr(&self) -> *const f32 {
        self.projectiles.as_ptr()
    }

    #[must_use]
    pub fn proj_len(&self) -> usize {
        self.projectiles.len()
    }

    #[must_use]
    pub fn pickup_ptr(&self) -> *const f32 {
        self.pickups.as_ptr()
    }

    #[must_use]
    pub fn pickup_len(&self) -> usize {
        self.pickups.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn render_buffers_pack_exact_stride_without_reallocation() {
        let mut bufs = RenderBuffers::with_capacity(256, 512, 256);
        let initial_cap = bufs.enemies.capacity();
        bufs.clear();
        bufs.push_enemy(1, 0, 10.0, 0.0, -5.0, 1.5, 0.75, 0);
        assert_eq!(bufs.enemy_len(), ENEMY_STRIDE);
        assert_eq!(bufs.enemies.capacity(), initial_cap);
        bufs.push_proj(2, 1.0, 1.2, 3.0, 0.5, 1.0);
        assert_eq!(bufs.proj_len(), PROJ_STRIDE);
        bufs.push_pickup(0, 2.0, 0.4, -1.0, 15.0);
        assert_eq!(bufs.pickup_len(), PICKUP_STRIDE);
    }
}
