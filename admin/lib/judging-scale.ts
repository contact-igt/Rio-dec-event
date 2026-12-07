export const judgingScale = "weighted-tenths-v1";
const markFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 5, useGrouping: false });

export function displayJudgingPoints(mark: number) {
  return markFormat.format(mark);
}

export function formatJudgingScore(mark: number) {
  return `${displayJudgingPoints(mark)}/10`;
}

export function judgingTenths(value: string) {
  if (value === "") return null;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return undefined;
  const tenths = Number(value) * 10;
  return Number.isInteger(tenths) && tenths >= 0 && tenths <= 100 ? tenths : undefined;
}
