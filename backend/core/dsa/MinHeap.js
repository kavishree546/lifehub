/**
 * Generic Binary Min-Heap (Priority Queue).
 *
 * Time Complexity:
 *  - push(): O(log n)
 *  - pop():  O(log n)
 *  - peek(): O(1)
 * Space Complexity: O(n)
 *
 * Used by LifeHub AI's Reminder Scheduler & Dashboard Alert Ranker so the
 * most urgent deadlines are always served first without sorting on every step.
 */
class MinHeap {
  constructor(compareFn = (a, b) => a - b) {
    this.heap = [];
    this.compare = compareFn;
  }

  get size() {
    return this.heap.length;
  }

  isEmpty() {
    return this.heap.length === 0;
  }

  peek() {
    return this.heap.length > 0 ? this.heap[0] : null;
  }

  push(item) {
    this.heap.push(item);
    this._siftUp(this.heap.length - 1);
  }

  pop() {
    if (this.heap.length === 0) return null;
    if (this.heap.length === 1) return this.heap.pop();

    const min = this.heap[0];
    this.heap[0] = this.heap.pop();
    this._siftDown(0);
    return min;
  }

  /**
   * Extract the top-k highest-priority elements in O(n + k log n).
   */
  static topK(items, k, compareFn) {
    const heap = new MinHeap(compareFn);
    for (const item of items) {
      heap.push(item);
    }
    const result = [];
    while (result.length < k && !heap.isEmpty()) {
      result.push(heap.pop());
    }
    return result;
  }

  _siftUp(index) {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this.compare(this.heap[current], this.heap[parent]) < 0) {
        [this.heap[current], this.heap[parent]] = [this.heap[parent], this.heap[current]];
        current = parent;
      } else {
        break;
      }
    }
  }

  _siftDown(index) {
    let current = index;
    const len = this.heap.length;
    while (true) {
      const left = 2 * current + 1;
      const right = 2 * current + 2;
      let smallest = current;

      if (left < len && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < len && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest !== current) {
        [this.heap[current], this.heap[smallest]] = [this.heap[smallest], this.heap[current]];
        current = smallest;
      } else {
        break;
      }
    }
  }
}

/**
 * Computes a deterministic urgency score for a reminder (LOWER = MORE URGENT).
 * Combines days until due date, priority weight, and financial amount.
 */
const computeReminderUrgencyScore = (reminder, now = new Date()) => {
  const dueMs = new Date(reminder.dueDate).getTime();
  const daysRemaining = (dueMs - now.getTime()) / (1000 * 60 * 60 * 24);
  const priorityBonus = reminder.priority === 'High' ? -10 : reminder.priority === 'Medium' ? -4 : 0;
  const amountBonus = Number(reminder.amount) > 0 ? -Math.min(5, Math.log10(Number(reminder.amount) + 1)) : 0;
  return daysRemaining + priorityBonus + amountBonus;
};

module.exports = { MinHeap, computeReminderUrgencyScore };
