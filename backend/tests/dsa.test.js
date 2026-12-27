const test = require('node:test');
const assert = require('node:assert/strict');
const { MinHeap, computeReminderUrgencyScore } = require('../core/dsa/MinHeap');
const { LRUCache } = require('../core/dsa/LRUCache');
const { Trie } = require('../core/dsa/Trie');
const { levenshteinDistance, nameSimilarity, analyzeIdentityGraph } = require('../core/dsa/IdentityGraph');
const { findCoverageGaps, findCashflowCollisions } = require('../core/dsa/IntervalAnalyzer');
const { hybridRetrieve } = require('../core/dsa/HybridRetriever');

test('MinHeap pops elements in ascending priority order', () => {
  const heap = new MinHeap();
  [42, 5, 19, 1, 30, 8].forEach((n) => heap.push(n));
  const out = [];
  while (!heap.isEmpty()) out.push(heap.pop());
  assert.deepEqual(out, [1, 5, 8, 19, 30, 42]);
});

test('MinHeap ranks urgent high-amount reminder before low-priority future reminder', () => {
  const now = new Date('2026-12-01');
  const soonHigh = { dueDate: '2026-12-03', priority: 'High', amount: 25000 };
  const laterLow = { dueDate: '2026-12-28', priority: 'Low', amount: 100 };
  assert.ok(computeReminderUrgencyScore(soonHigh, now) < computeReminderUrgencyScore(laterLow, now));
});

test('LRUCache evicts least-recently-used key when capacity exceeded', () => {
  const cache = new LRUCache(2, 10000);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1); // 'a' becomes MRU; 'b' is now LRU
  cache.set('c', 3); // evicts 'b'
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
});

test('Trie returns prefix matches in O(L + K)', () => {
  const trie = Trie.fromDocuments([
    { _id: '1', name: 'Passport India', category: 'Passport', tags: ['travel', 'primary'] },
    { _id: '2', name: 'PAN Card', category: 'PAN', tags: ['tax'] }
  ]);
  const res = trie.searchPrefix('pa');
  assert.ok(res.some((r) => r.label === 'Passport India'));
  assert.ok(res.some((r) => r.label === 'PAN Card'));
});

test('IdentityGraph clusters OCR typos via Levenshtein + Union-Find and flags real mismatches', () => {
  assert.equal(levenshteinDistance('hanishka sharma', 'hanlshka sharma'), 1);
  assert.ok(nameSimilarity('H. Sharma', 'Hanishka Sharma') >= 0.85);

  const graph = analyzeIdentityGraph([
    { _id: 'd1', name: 'Passport', category: 'Passport', processingStatus: 'completed', extractedData: { Name: 'Hanishka Sharma', DOB: '1998-05-12' } },
    { _id: 'd2', name: 'Aadhaar', category: 'Aadhaar', processingStatus: 'completed', extractedData: { Name: 'Hanlshka Sharma', DOB: '1998-05-12' } },
    { _id: 'd3', name: 'PAN', category: 'PAN', processingStatus: 'completed', extractedData: { Name: 'Rahul Verma', DOB: '1998-05-12' } }
  ]);

  assert.equal(graph.clusterCount, 2);
  assert.ok(graph.conflicts.some((c) => c.type === 'NAME_MISMATCH'));
});

test('IntervalAnalyzer detects insurance coverage gaps and cashflow collisions', () => {
  const gaps = findCoverageGaps([
    { label: 'Policy A', start: '2025-01-01', end: '2025-12-31' },
    { label: 'Policy B', start: '2026-01-15', end: '2026-12-31' }
  ]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].gapDays, 15);

  const collisions = findCashflowCollisions([
    { _id: 'r1', title: 'Home EMI', amount: 25000, dueDate: '2026-12-05' },
    { _id: 'r2', title: 'Car EMI', amount: 12000, dueDate: '2026-12-08' },
    { _id: 'r3', title: 'Internet', amount: 999, dueDate: '2026-12-28' }
  ], 7, 2);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].totalAmount, 37000);
});

test('HybridRetriever ranks matching document first via BM25 + TF-IDF RRF', () => {
  const docs = [
    { _id: '1', name: 'HDFC Home Loan', category: 'Loan Documents', notes: 'monthly EMI 25000', extractedData: {} },
    { _id: '2', name: 'Indian Passport', category: 'Passport', notes: 'international travel booklet', extractedData: {} },
    { _id: '3', name: 'Apollo Health Insurance', category: 'Insurance Policy', notes: 'hospital coverage 10 lakh', extractedData: {} }
  ];
  const results = hybridRetrieve(docs, 'hospital insurance coverage', 2);
  assert.equal(results[0].doc._id, '3');
});
