export function periodBounds(p) {
    if (p === "all")
        return null;
    const [a, b] = p.split("~");
    return { from: a, to: b ?? a };
}
export function makePeriod(a, b) {
    const [from, to] = a <= b ? [a, b] : [b, a];
    return from === to ? from : `${from}~${to}`;
}
export const yearPeriod = (y) => `${y}-01~${y}-12`;
export const isSingleMonth = (p) => p !== "all" && !p.includes("~");
export function inPeriod(date, p) {
    const r = periodBounds(p);
    if (!r)
        return true;
    const m = date.slice(0, 7);
    return m >= r.from && m <= r.to;
}
// 範囲を広げる: 1 か月を選んでいればそこから、範囲なら近いほうの端を動かす。
export function extendPeriod(p, m) {
    const r = periodBounds(p);
    if (!r)
        return m;
    if (r.from === r.to)
        return makePeriod(r.from, m);
    return m < r.from ? makePeriod(m, r.to) : makePeriod(r.from, m);
}
function lastDay(month) {
    const [y, mo] = month.split("-").map(Number);
    return new Date(y, mo, 0).getDate();
}
// 期間の初日と末日（"YYYY-MM-DD"）。全期間は null。
export function periodDates(p) {
    const r = periodBounds(p);
    if (!r)
        return null;
    return { start: `${r.from}-01`, end: `${r.to}-${String(lastDay(r.to)).padStart(2, "0")}` };
}
export function periodLabel(p) {
    const r = periodBounds(p);
    if (!r)
        return "全期間";
    const [fy, fm] = r.from.split("-");
    const [ty, tm] = r.to.split("-");
    if (r.from === r.to)
        return `${fy}年${Number(fm)}月`;
    if (fy === ty && fm === "01" && tm === "12")
        return `${fy}年`;
    if (fy === ty)
        return `${fy}年${Number(fm)}〜${Number(tm)}月`;
    return `${fy}年${Number(fm)}月〜${ty}年${Number(tm)}月`;
}
// 期間に含まれる月の数
export function periodMonths(p) {
    const r = periodBounds(p);
    if (!r)
        return 0;
    const [fy, fm] = r.from.split("-").map(Number);
    const [ty, tm] = r.to.split("-").map(Number);
    return (ty - fy) * 12 + (tm - fm) + 1;
}
