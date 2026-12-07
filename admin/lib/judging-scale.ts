const pointsPerMark = 10;
const markFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3, useGrouping: false });

export function displayJudgingPoints(points: number) {
  return markFormat.format(points / pointsPerMark);
}

export function formatJudgingScore(points: number) {
  return `${displayJudgingPoints(points)}/10`;
}

export function storedJudgingMark(value: string, maximum: number) {
  if (!value.trim()) return undefined;
  const points = Number(value) * pointsPerMark;
  return Number.isInteger(points) && points >= 0 && points <= maximum ? points : undefined;
}
