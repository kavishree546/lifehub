const { GeminiClientFactory } = require('../core/patterns/ProviderStrategies');

const CATEGORIES = [
  'Aadhaar',
  'PAN',
  'Passport',
  'Driving Licence',
  'Insurance Policy',
  'Loan Documents',
  'Property Documents',
  'Academic Certificates',
  'Medical Records',
  'Tax Documents'
];

const classifyTextLocally = (textContent = '', fileName = '') => {
  const textLower = `${textContent} ${fileName}`.toLowerCase();

  if (textLower.includes('passport') || textLower.includes('republic of india')) return 'Passport';
  if (textLower.includes('aadhaar') || textLower.includes('unique identification') || textLower.includes('uidai') || textLower.includes('mera aadhaar')) return 'Aadhaar';
  if (textLower.includes('pan card') || textLower.includes('permanent account number') || textLower.includes('income tax department')) return 'PAN';
  if (textLower.includes('driving licence') || textLower.includes('driving license') || textLower.includes('transport department')) return 'Driving Licence';
  if (textLower.includes('insurance') || textLower.includes('policy') || textLower.includes('premium') || textLower.includes('insurer') || textLower.includes('sum insured')) return 'Insurance Policy';
  if (textLower.includes('loan') || textLower.includes('emi') || textLower.includes('lender') || textLower.includes('borrower')) return 'Loan Documents';
  if (textLower.includes('property') || textLower.includes('deed') || textLower.includes('sale agreement') || textLower.includes('land registration')) return 'Property Documents';
  if (textLower.includes('certificate') || textLower.includes('degree') || textLower.includes('diploma') || textLower.includes('university') || textLower.includes('board of secondary')) return 'Academic Certificates';
  if (textLower.includes('medical') || textLower.includes('health') || textLower.includes('hospital') || textLower.includes('doctor') || textLower.includes('prescription') || textLower.includes('diagnosis')) return 'Medical Records';
  if (textLower.includes('tax') || textLower.includes('itr') || textLower.includes('income tax return') || textLower.includes('form 16')) return 'Tax Documents';

  return 'Tax Documents';
};

const classifyDocument = async (textContent = '', fileName = '') => {
  try {
    const prompt = `
You are an expert document classifier for LifeHub AI. Classify the document into exactly ONE category:
${CATEGORIES.map((c) => `- ${c}`).join('\n')}

Rules:
1. Reply with ONLY the category name.
2. No markdown, quotes, or extra explanation.

Document name hint: ${fileName}
Document text (PII redacted):
"""
${String(textContent).slice(0, 4000)}
"""
`;

    const response = await GeminiClientFactory.generateText(prompt);
    if (!response) {
      return classifyTextLocally(textContent, fileName);
    }

    const cleanCategory = CATEGORIES.find((c) => c.toLowerCase() === response.trim().toLowerCase());
    return cleanCategory || classifyTextLocally(textContent, fileName);
  } catch (error) {
    console.error('[Classification] Gemini fallback:', error.message);
    return classifyTextLocally(textContent, fileName);
  }
};

module.exports = { classifyDocument, classifyTextLocally, CATEGORIES };
