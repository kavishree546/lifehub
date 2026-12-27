const { ReminderStateMachine } = require('../core/patterns/ReminderStateMachine');
const { analyzeIdentityGraph } = require('../core/dsa/IdentityGraph');
const { analyzeVaultIntervals } = require('../core/dsa/IntervalAnalyzer');
const { MinHeap } = require('../core/dsa/MinHeap');

const PRIORITY_WEIGHT = { High: 1, Medium: 2, Low: 3 };

class AlertsService {
  /**
   * Scans documents and reminders using:
   *  - ReminderStateMachine (fixes PENDING vs Pending bug!)
   *  - IdentityGraph (Levenshtein + Union-Find for OCR-tolerant conflicts)
   *  - IntervalAnalyzer (Sweep-Line coverage gaps & cashflow collisions)
   *  - MinHeap Priority Queue for ranking top alerts
   */
  static generate(documents = [], reminders = []) {
    const alerts = [];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // 1. Expiring / expired documents
    documents.forEach((doc) => {
      if (doc.expiryDate) {
        const expiry = new Date(doc.expiryDate);
        const diffDays = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));

        if (diffDays >= 0 && diffDays <= 30 && doc.status !== 'Expired') {
          alerts.push({
            id: `expiry-${doc._id}`,
            message: `${doc.category} (${doc.name}) expires in ${diffDays} days`,
            action: `Renew ${doc.category}`,
            link: `/documents/${doc._id}`,
            priority: diffDays <= 10 ? 'High' : 'Medium',
            score: diffDays
          });
        } else if (diffDays < 0 || doc.status === 'Expired') {
          alerts.push({
            id: `expired-${doc._id}`,
            message: `${doc.category} (${doc.name}) has expired!`,
            action: `Update & Re-upload ${doc.category}`,
            link: `/documents/${doc._id}`,
            priority: 'High',
            score: diffDays
          });
        }
      }
    });

    // 2. Approaching OR overdue payments (uses canonical ReminderStateMachine.isActive!)
    reminders.forEach((rem) => {
      if (!ReminderStateMachine.isActive(rem.status)) return;
      const due = new Date(rem.dueDate);
      const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
      const typeLabel = String(rem.type || '').replace(' Due Date', '').replace(' Renewal', '');
      const amountStr = Number(rem.amount) > 0 ? ` ₹${Number(rem.amount).toLocaleString()}` : '';

      if (diffDays < 0) {
        alerts.push({
          id: `overdue-${rem._id}`,
          message: `OVERDUE: ${typeLabel}${amountStr} was due ${Math.abs(diffDays)} days ago`,
          action: `Resolve ${typeLabel}`,
          link: '/reminders',
          priority: 'High',
          score: diffDays
        });
      } else if (diffDays <= 7) {
        alerts.push({
          id: `payment-${rem._id}`,
          message: `${typeLabel}${amountStr} due in ${diffDays} days`,
          action: `Pay ${typeLabel}`,
          link: '/reminders',
          priority: diffDays <= 3 || rem.priority === 'High' ? 'High' : 'Medium',
          score: diffDays
        });
      }
    });

    // 3. Missing core identity documents
    const uploadedCategories = new Set(documents.map((d) => d.category));
    const coreCategories = ['Aadhaar', 'PAN', 'Passport', 'Driving Licence'];
    coreCategories.forEach((cat) => {
      if (!uploadedCategories.has(cat)) {
        alerts.push({
          id: `missing-${cat.replace(/\s+/g, '-').toLowerCase()}`,
          message: `Missing core identity document: ${cat}`,
          action: `Upload your ${cat}`,
          link: '/vault',
          priority: 'Medium',
          score: 20
        });
      }
    });

    // 4. Insurance missing nominee
    documents.forEach((doc) => {
      if (doc.category === 'Insurance Policy' && doc.processingStatus === 'completed') {
        const ext = doc.extractedData || {};
        const nominee = ext['Nominee'] || ext['Nominee Name'] || ext['nominee'];
        if (!nominee || String(nominee).trim().toLowerCase() === 'n/a' || String(nominee).trim() === '') {
          alerts.push({
            id: `nominee-${doc._id}`,
            message: `Insurance nominee information is missing for "${doc.name}"`,
            action: 'Add Insurance Nominee',
            link: `/documents/${doc._id}`,
            priority: 'High',
            score: 5
          });
        }
      }
    });

    // 5. Cross-document identity conflicts via IdentityGraph (Levenshtein + Union-Find)
    const completedDocs = documents.filter((d) => d.processingStatus === 'completed');
    const graph = analyzeIdentityGraph(completedDocs);
    graph.conflicts.forEach((conflict, idx) => {
      alerts.push({
        id: conflict.type === 'DOB_MISMATCH'
          ? `conflict-dob-${conflict.docs.join('-')}`
          : `conflict-name-${conflict.docs.join('-')}-${idx}`,
        message: conflict.type === 'DOB_MISMATCH'
          ? `Conflicting Date of Birth found: ${conflict.message.replace('DOB mismatch: ', '')}`
          : conflict.message,
        action: 'Verify Identity Graph',
        link: '/identity',
        priority: conflict.severity,
        score: conflict.severity === 'High' ? 2 : 12
      });
    });

    // 6. Sweep-line Interval coverage gaps & cashflow collisions
    const intervals = analyzeVaultIntervals(documents, reminders.filter((r) => ReminderStateMachine.isActive(r.status)));
    intervals.coverageGaps.forEach((gap, idx) => {
      alerts.push({
        id: `coverage-gap-${idx}`,
        message: `Insurance coverage gap of ${gap.gapDays} days between ${gap.between[0]} and ${gap.between[1]}`,
        action: 'Review Policies',
        link: '/vault',
        priority: 'High',
        score: 4
      });
    });
    intervals.cashflowCollisions.forEach((col, idx) => {
      alerts.push({
        id: `cashflow-collision-${idx}`,
        message: `${col.count} payments totaling ₹${col.totalAmount.toLocaleString()} cluster between ${col.startDate} and ${col.endDate}`,
        action: 'Plan Cashflow',
        link: '/reminders',
        priority: 'Medium',
        score: 14
      });
    });

    // 7. Rank alerts using Min-Heap Priority Queue (lowest priority weight, then lowest score)
    return MinHeap.topK(alerts, alerts.length, (a, b) => {
      const pw = (PRIORITY_WEIGHT[a.priority] || 3) - (PRIORITY_WEIGHT[b.priority] || 3);
      if (pw !== 0) return pw;
      return (a.score ?? 50) - (b.score ?? 50);
    });
  }
}

module.exports = AlertsService;
