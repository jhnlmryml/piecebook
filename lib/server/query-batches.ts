export async function mapInBatches<T>(
  itemCount: number,
  concurrency: number,
  mapItem: (index: number) => PromiseLike<T>,
): Promise<T[]> {
  const results: T[] = [];
  for (let start = 0; start < itemCount; start += concurrency) {
    const count = Math.min(concurrency, itemCount - start);
    const batch = await Promise.all(
      Array.from({ length: count }, (_, offset) => mapItem(start + offset)),
    );
    results.push(...batch);
  }
  return results;
}
