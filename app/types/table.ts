export interface Column<T> {
  key: string
  label: string
  /** Shown instead of `label` on narrow screens. */
  shortLabel?: string
  /** Makes the column sortable by this value. */
  sort?: (row: T) => string | number | null
  /** The order of the first click (default 'asc'). 'desc' for counts, where the most matter. */
  firstDir?: 'asc' | 'desc'
  align?: 'left' | 'right' | 'center'
  /** Extra classes for both header and cells (e.g. responsive hiding). */
  class?: string
}
