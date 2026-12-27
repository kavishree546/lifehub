/**
 * Interval Merge & Sweep-Line Analyzer.
 *
 * Time Complexity: O(n log n) due to sorting intervals by start timestamp.
 *
 * Solves two real personal-vault problems:
 *  1. Detect Insurance / Policy coverage gaps between validity windows.
 *  2. Detect Cashflow Collision Windows (multiple EMIs/payments clustering in a 7-day window).
 */

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Finds uncovered gaps between overlapping/adjacent [start, end] intervals.
 */
const findCoverageGaps = (intervals = []) => {
  const valid = intervals
    .map((iv) => ({
      ...iv,
      startMs: new Date(iv.start).getTime(),
      endMs: new Date(iv.end).getTime()
    }))
    .filter((iv) => !Number.isNaN(iv.startMs) && !Number.isNaN(iv.endMs) && iv.endMs >= iv.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length < 2) return [];

  const merged = [{ startMs: valid[0].startMs, endMs: valid[0].endMs, labels: [valid[0].label] }];
  const gaps = [];

  for (let i = 1; i < valid.length; i += 1) {
    const curr = valid[i];
    const last = merged[merged.length - 1];

    if (curr.startMs <= last.endMs + MS_PER_DAY) {
      // Overlapping or contiguous within 1 day: merge interval
      if (curr.endMs > last.endMs) last.endMs = curr.endMs;
      last.labels.push(curr.label);
    } else {
      const gapDays = Math.floor((curr.startMs - last.endMs) / MS_PER_DAY);
      gaps.push({
        from: new Date(last.endMs).toISOString().split('T')[0],
        to: new Date(curr.startMs).toISOString().split('T')[0],
        gapDays,
        between: [last.labels[last.labels.length - 1], curr.label]
      });
      merged.push({ startMs: curr.startMs, endMs: curr.endMs, labels: [curr.label] });
    }
  }

  return gaps;
};

/**
 * Sliding-window sweep line over reminder due dates to spot peak payment clusters.
 */
const findCashflowCollisions = (reminders = [], windowDays = 7, minCount = 2) => {
  const payable = reminders
    .filter((r) => Number(r.amount) > 0 && r.dueDate)
    .map((r) => ({
      id: r._id ? String(r._id) : undefined,
      title: r.title,
      amount: Number(r.amount),
      dueDate: new Date(r.dueDate),
      dueMs: new Date(r.dueDate).getTime()
    }))
    .filter((r) => !Number.isNaN(r.dueMs))
    .sort((a, b) => a.dueMs - b.dueMs);

  const collisions = [];
  let left = 0;

  for (let right = 0; right < payable.length; right += 1) {
    while (payable[right].dueMs - payable[left].dueMs > windowDays * MS_PER_DAY) {
      left += 1;
    }
    const count = right - left + 1;
    if (count >= minCount) {
      const slice = payable.slice(left, right + 1);
      const totalAmount = slice.reduce((sum, item) => sum + item.amount, 0);
      const startDate = slice[0].dueDate.toISOString().split('T')[0];
      const endDate = slice[slice.length - 1].dueDate.toISOString().split('T')[0];

      // Avoid emitting duplicate sub-windows with the same end date
      const prev = collisions[collisions.length - 1];
      if (prev && prev.startDate === startDate) {
        prev.endDate = endDate;
        prev.count = count;
        prev.totalAmount = totalAmount;
        prev.items = slice.map((s) => ({ title: s.title, amount: s.amount, dueDate: s.dueDate.toISOString().split('T')[0] }));
      } else {
        collisions.push({
          startDate,
          endDate,
          count,
          totalAmount,
          items: slice.map((s) => ({ title: s.title, amount: s.amount, dueDate: s.dueDate.toISOString().split('T')[0] }))
        });
      }
    }
  }

  return collisions;
};

/**
 * Convenience helper to derive insurance policy validity intervals from vault documents.
 */
const analyzeVaultIntervals = (documents = [], reminders = []) => {
  const insuranceIntervals = [];
  for (const doc of documents) {
    if (doc.category === 'Insurance Policy' && doc.expiryDate) {
      const ext = doc.extractedData || {};
      const startStr = ext['Start Date'] || ext['Issue Date'] || ext['Policy Start Date'];
      const start = startStr ? new Date(startStr) : new Date(new Date(doc.expiryDate).getTime() - 365 * MS_PER_DAY);
      insuranceIntervals.push({
        label: doc.name,
        start,
        end: new Date(doc.expiryDate)
      });
    }
  }

  return {
    coverageGaps: findCoverageGaps(insuranceIntervals),
    cashflowCollisions: findCashflowCollisions(reminders, 7, 2)
  };
};

module.exports = {
  findCoverageGaps,
  findCashflowCollisions,
  analyzeVaultIntervals
};
