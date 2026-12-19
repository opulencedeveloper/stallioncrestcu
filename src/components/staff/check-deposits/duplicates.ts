// The duplicate warning's links (D66): one per other deposit, also when its
// front and back both match.
export function otherDeposits<T extends { id: string; sameMember: boolean }>(duplicates: T[]) {
  const seen = new Set<string>();
  return duplicates.flatMap(({ id, sameMember }) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, sameMember }];
  });
}
