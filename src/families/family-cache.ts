export function familyCacheKey(familyId: string): string {
  return `family:${familyId}:snapshot`;
}
