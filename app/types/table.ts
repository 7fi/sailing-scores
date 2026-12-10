export interface Column<T> {
  key: string
  label: string
  /** Shown instead of `label` on narrow screens. */
  shortLabel?: string
  /** Makes the column sortable by this value. */
  sort?: (row: T) => string | number | null
  align?: 'left' | 'right' | 'center'
  /** Extra classes for both header and cells (e.g. responsive hiding). */
  class?: string
}
