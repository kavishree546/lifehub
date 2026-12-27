class InsightsService {
  /**
   * Analyzes user documents and generates dynamic dashboard recommendations.
   * @param {Array} documents - User's uploaded documents.
   * @returns {Array<string>} List of insights strings.
   */
  static generate(documents) {
    const insights = [];
    const uploadedCategories = new Set(documents.map(d => d.category));

    // 1. Check for missing core identity documents
    if (!uploadedCategories.has('Aadhaar')) {
      insights.push('Upload your Aadhaar Card to secure your digital identity profile.');
    }
    if (!uploadedCategories.has('PAN')) {
      insights.push('Add your PAN Card to link income tax records.');
    }
    if (!uploadedCategories.has('Passport')) {
      insights.push('Upload your Passport for convenient travel expiry tracking.');
    }
    if (!uploadedCategories.has('Driving Licence')) {
      insights.push('Upload your driving licence for a complete digital profile.');
    }

    // 2. Check for upcoming expirations
    documents.forEach(doc => {
      if (doc.status === 'Expiring') {
        insights.push(`Renew your ${doc.category} (${doc.name}) within the next month.`);
      }
      if (doc.status === 'Expired') {
        insights.push(`Your ${doc.category} (${doc.name}) has expired. Please update it immediately.`);
      }
    });

    // 3. Document-specific detail checks (e.g. missing Nominee in Insurance)
    documents.forEach(doc => {
      if (doc.category === 'Insurance Policy') {
        const data = doc.extractedData || {};
        const nominee = data['Nominee'] || data['nominee'];
        if (!nominee || nominee.toLowerCase() === 'n/a' || nominee === '') {
          insights.push(`Add a nominee to your ${doc.name} insurance policy for secure inheritance.`);
        }
      }
    });

    // 4. Fallback default recommendations if profile is already complete
    if (insights.length === 0) {
      insights.push('All core documents are in order! Add property deeds or academic certificates to organize more files.');
      insights.push('Audit logs look clean. Keep documents secure with encrypted credentials.');
    }

    // Limit to top 3 insights
    return insights.slice(0, 3);
  }
}

module.exports = InsightsService;
