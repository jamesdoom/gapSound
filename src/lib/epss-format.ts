export function epssPercent(value: number) {
  if (value > 0 && value * 100 < 0.000001) return "<0.000001%";
  if (value < 1 && value * 100 > 99.999999) return ">99.999999%";
  return (value * 100).toFixed(6).replace(/\.?0+$/, "") + "%";
}
