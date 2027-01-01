use std::collections::HashMap;

type CellKey = (i32, i32);
type CellEntry = (u32, f32, f32);

/// Fixed-cell 2D spatial hash grid for O(1) neighbor queries across 130m+ arenas.
#[derive(Debug)]
pub struct UniformGrid {
    inv_cell_size: f32,
    cells: HashMap<CellKey, Vec<CellEntry>>,
    active_keys: Vec<CellKey>,
}

impl UniformGrid {
    /// Creates a grid with a given cell size and preallocated bucket capacity.
    #[must_use]
    pub fn with_capacity(cell_size: f32, expected_cells: usize) -> Self {
        let safe_size = cell_size.max(0.5);
        Self {
            inv_cell_size: 1.0 / safe_size,
            cells: HashMap::with_capacity(expected_cells),
            active_keys: Vec::with_capacity(expected_cells),
        }
    }

    #[inline]
    fn cell_coords(&self, x: f32, z: f32) -> CellKey {
        (
            (x * self.inv_cell_size).floor() as i32,
            (z * self.inv_cell_size).floor() as i32,
        )
    }

    /// Clears active buckets without freeing their underlying `Vec` buffers.
    pub fn clear(&mut self) {
        for key in self.active_keys.drain(..) {
            if let Some(bucket) = self.cells.get_mut(&key) {
                bucket.clear();
            }
        }
    }

    /// Rebuilds the spatial grid from `(id, x, z)` entries.
    pub fn rebuild(&mut self, positions: &[CellEntry]) {
        self.clear();
        for &(id, x, z) in positions {
            let key = self.cell_coords(x, z);
            let bucket = self
                .cells
                .entry(key)
                .or_insert_with(|| Vec::with_capacity(8));
            if bucket.is_empty() {
                self.active_keys.push(key);
            }
            bucket.push((id, x, z));
        }
    }

    /// Appends all entity IDs within `radius` of `(x, z)` into `out`.
    pub fn query_radius(&self, x: f32, z: f32, radius: f32, out: &mut Vec<u32>) {
        out.clear();
        if radius <= 0.0 {
            return;
        }
        let r_sq = radius * radius;
        let (min_cx, min_cz) = self.cell_coords(x - radius, z - radius);
        let (max_cx, max_cz) = self.cell_coords(x + radius, z + radius);

        for cx in min_cx..=max_cx {
            for cz in min_cz..=max_cz {
                if let Some(bucket) = self.cells.get(&(cx, cz)) {
                    for &(id, ex, ez) in bucket {
                        let dx = ex - x;
                        let dz = ez - z;
                        if dx * dx + dz * dz <= r_sq {
                            out.push(id);
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spatial_grid_finds_neighbors_within_radius_on_130m_map() {
        let mut grid = UniformGrid::with_capacity(6.0, 256);
        grid.rebuild(&[(1, 0.0, 0.0), (2, 4.0, 0.0), (3, 120.0, -90.0)]);
        let mut hits = Vec::new();
        grid.query_radius(0.0, 0.0, 5.0, &mut hits);
        hits.sort_unstable();
        assert_eq!(hits, vec![1, 2]);

        grid.query_radius(120.0, -90.0, 2.0, &mut hits);
        assert_eq!(hits, vec![3]);
    }
}
