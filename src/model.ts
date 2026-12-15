export interface Entry {
  at: number;
  title: string;
  url: string;
  synced?: boolean;
}

export interface Result {
  source: "chrome";
  entries: Entry[];
  more: boolean;
  cursor?: string;
  append?: boolean;
}

export type Request =
  | { type: "unpin" }
  | { type: "list"; query: string; limit: number; cursor?: string }
  | { type: "open"; url: string; mode: "reuse" | "new" | "background" }
  | { type: "history"; url?: string };

export function webPage(url?: string): url is string {
  return !!url && /^https?:\/\//i.test(url);
}

function videoPrefix(url: string) {
  return /^https?:\/\/(?:www\.|m\.)?bilibili\.com\/video\/(?:BV[0-9a-zA-Z]+|av\d+)(?=\/?(?:[?#]|$))/.exec(url)?.[0];
}

// Tracking-parameter normalization is only for reusing an open tab.
export function tabKey(url: string) {
  const prefix = videoPrefix(url);
  if (!prefix && !/[?&](utm_[^=&]*|gclid|fbclid|msclkid)=/i.test(url)) return url;
  const parsed = URL.parse(url);
  if (!parsed) return url;
  const drop: string[] = [];
  parsed.searchParams.forEach((_, key) => {
    if (/^(utm_.*|gclid|fbclid|msclkid)$/i.test(key)) drop.push(key);
  });
  if (prefix) drop.push("trackid", "spm_id_from", "vd_source");
  for (const key of drop) parsed.searchParams.delete(key);
  return prefix ? prefix + parsed.search + parsed.hash : parsed.href;
}

// Chromium's By date view compares hostnames and full titles within a day.
// Untitled entries use their URL as display text.
export function contentKey(row: Entry) {
  const host = URL.parse(row.url)?.hostname;
  return host ? host + "\n" + (row.title === row.url ? "" : row.title) : row.url;
}

export function dateKey(at: number) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

export function dayNumber(at: number, now = Date.now()) {
  return (dateKey(now) - dateKey(at)) / 86400000;
}

export function cutoff(days: number, now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
}

export function dayLabel(day: number, now = new Date()) {
  if (day === 0) return "今天";
  if (day === 1) return "昨天";
  const date = new Date(now);
  date.setDate(now.getDate() - day);
  const year = date.getFullYear() === now.getFullYear() ? "" : date.getFullYear() + "年";
  return year + (date.getMonth() + 1) + "月" + date.getDate() + "日";
}

export function dateHeading(at: number, now = new Date()) {
  const day = dayNumber(at, now.getTime());
  const date = new Date(at);
  const weekday = "星期" + "日一二三四五六"[date.getDay()];
  const short = date.getMonth() + 1 + "月" + date.getDate() + "日";
  const title = dayLabel(day, now);
  return { title, detail: day === 0 || day === 1 ? short + " " + weekday : weekday };
}

export function clock(at: number) {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
}
