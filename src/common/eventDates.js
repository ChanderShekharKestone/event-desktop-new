// Event dates in the event's own time zone (falls back to this PC's zone)
export const formatEventDates = (start, end, timeZone) => {
  const fmt = (d) => {
    const opts = { day: "numeric", month: "short", year: "numeric" };
    try {
      return new Date(d).toLocaleDateString("en-IN", timeZone ? { ...opts, timeZone } : opts);
    } catch {
      return new Date(d).toLocaleDateString("en-IN", opts);
    }
  };
  if (!start) return "";
  const a = fmt(start);
  const b = end ? fmt(end) : "";
  return b && b !== a ? `${a} – ${b}` : a;
};

// One date and time in the event's time zone, e.g. "12 Dec 2026, 10:00 am"
export const formatEventDateTime = (d, timeZone) => {
  if (!d) return "";
  const opts = { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" };
  try {
    return new Date(d).toLocaleString("en-IN", timeZone ? { ...opts, timeZone } : opts);
  } catch {
    return new Date(d).toLocaleString("en-IN", opts);
  }
};
