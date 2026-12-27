class HealthScoreService {
  /**
   * Calculates the digital health scores for a user.
   * @param {object} user - The user document.
   * @param {Array} documents - List of user's uploaded documents.
   * @returns {object} { overall, security, documentation, financial }
   */
  static calculate(user, documents) {
    // 1. Security Score (Max 100)
    // Base is 70, verification adds 20, having a strong password (mocked or assume true) adds 10
    let security = 70;
    if (user.isVerified) {
      security += 22; // 92
    } else {
      security += 8;  // 78
    }

    // 2. Documentation Score (Max 100)
    // Base is 40. Core documents add 15 points each (Aadhaar, PAN, Passport, Driving Licence)
    let documentation = 40;
    const coreCategories = ['Aadhaar', 'PAN', 'Passport', 'Driving Licence'];
    const uploadedCategories = new Set(documents.map(d => d.category));

    coreCategories.forEach(cat => {
      if (uploadedCategories.has(cat)) {
        documentation += 15;
      }
    });
    // Cap at 100
    if (documentation > 100) documentation = 100;

    // 3. Financial Score (Max 100)
    // Base is 100. Deduct 15 for each expired loan/insurance, 5 for expiring soon
    let financial = 100;
    documents.forEach(doc => {
      const isFin = doc.category === 'Loan Documents' || doc.category === 'Insurance Policy';
      if (isFin) {
        if (doc.status === 'Expired') {
          financial -= 15;
        } else if (doc.status === 'Expiring') {
          financial -= 5;
        }
      }
    });
    // Floor at 50
    if (financial < 50) financial = 50;

    // 4. Overall Score (Weighted average)
    // 40% Security, 30% Documentation, 30% Financial
    const overall = Math.round((security * 0.4) + (documentation * 0.3) + (financial * 0.3));

    return {
      overall,
      security,
      documentation,
      financial
    };
  }
}

module.exports = HealthScoreService;
