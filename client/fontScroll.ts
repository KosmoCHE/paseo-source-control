/** Keep the same logical row, and the same fraction of a wrapped row, at the top after a font change. */
export function reflowOffset(before: Float64Array, after: Float64Array, offset: number) {
  if (before.length < 2) return 0;
  let low = 0,
    high = before.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (before[mid] <= offset) low = mid;
    else high = mid;
  }
  const fraction = Math.min(1, Math.max(0, (offset - before[low]) / (before[high] - before[low])));
  return after[low] + fraction * (after[high] - after[low]);
}
