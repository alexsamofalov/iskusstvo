/**
 * Puts items into `columns` columns, each into the one that is shortest so far, by each item's
 * height for a column one unit wide. Adding items at the end never moves the ones before, so an
 * endless list can grow without what's shown jumping about.
 */
export function masonry<T>(items: T[], columns: number, height: (item: T) => number): T[][] {
  const cols: T[][] = Array.from({ length: columns }, () => []);
  const heights = new Array<number>(columns).fill(0);
  for (const item of items) {
    let shortest = 0;
    for (let c = 1; c < columns; c++) if (heights[c]! < heights[shortest]!) shortest = c;
    cols[shortest]!.push(item);
    heights[shortest]! += height(item);
  }
  return cols;
}
