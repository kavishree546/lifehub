const { GeminiClientFactory } = require('../core/patterns/ProviderStrategies');
const { normalizeDate } = require('../core/dsa/IdentityGraph');

const normalizeFieldNames = (obj = {}) => {
  const normalized = {};
  Object.entries(obj).forEach(([key, value]) => {
    normalized[String(key).replace(/\s+/g, ' ').trim()] = value;
  });
  return normalized;
};

const parseDate = (dateStr) => {
  const iso = normalizeDate(dateStr);
  if (!iso) return null;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

function getSchemaGuidelines(category) {
  switch (category) {
    case 'Passport':
      return `{ "Passport Number": "string|null", "Name": "string|null", "Nationality": "string|null", "Date of Birth": "YYYY-MM-DD|null", "Expiry Date": "YYYY-MM-DD|null" }`;
    case 'Aadhaar':
      return `{ "Aadhaar Number": "string|null", "Name": "string|null", "DOB": "YYYY-MM-DD|null", "Gender": "string|null" }`;
    case 'PAN':
      return `{ "PAN Number": "string|null", "Name": "string|null", "Fathers Name": "string|null", "DOB": "YYYY-MM-DD|null" }`;
    case 'Driving Licence':
      return `{ "Licence Number": "string|null", "Name": "string|null", "Expiry Date": "YYYY-MM-DD|null", "DOB": "YYYY-MM-DD|null" }`;
    case 'Insurance Policy':
      return `{ "Policy Number": "string|null", "Policy Holder": "string|null", "Annual Premium": "string|null", "Coverage Amount": "string|null", "Start Date": "YYYY-MM-DD|null", "Renewal Date": "YYYY-MM-DD|null", "Nominee": "string|null", "Provider": "string|null" }`;
    case 'Loan Documents':
      return `{ "Loan Number": "string|null", "EMI Amount": "string|null", "Interest Rate": "string|null", "Due Date": "YYYY-MM-DD|null", "Maturity Date": "YYYY-MM-DD|null" }`;
    default:
      return `{ "Document ID": "string|null", "Name": "string|null", "Date": "YYYY-MM-DD|null", "Organization": "string|null" }`;
  }
}

const EXPIRY_KEYS = [
  'Expiry Date', 'ExpiryDate', 'expiryDate',
  'Renewal Date', 'RenewalDate', 'renewalDate',
  'Maturity Date', 'MaturityDate', 'maturityDate',
  'Due Date', 'DueDate', 'dueDate'
];

/**
 * Honest rule-based fallback extractor.
 * NEVER fabricates fake personal data like "Hanishka Sharma" or "ABCDE1234F".
 * Missing fields return `null` with status: 'needs_review' for Human-in-the-Loop verification.
 */
function runRuleBasedExtraction(text = '', category) {
  const data = {};
  const fieldMeta = {};
  let expiryDate = null;

  const capture = (field, patterns, baseConfidence = 0.72) => {
    for (const pattern of patterns) {
      const match = String(text).match(pattern);
      if (match && match[1]) {
        const val = match[1].trim();
        data[field] = val;
        fieldMeta[field] = {
          confidence: baseConfidence,
          status: 'auto',
          sourceSnippet: match[0].slice(0, 120)
        };
        return val;
      }
    }
    data[field] = null;
    fieldMeta[field] = {
      confidence: 0,
      status: 'needs_review',
      sourceSnippet: ''
    };
    return null;
  };

  switch (category) {
    case 'Passport': {
      capture('Passport Number', [/(?:Passport\s*(?:No|Number)[:\s]*)?([A-Z]\d{7})/i], 0.85);
      capture('Name', [/(?:Full\s*Name|Name|Given\s*Name)[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('Nationality', [/Nationality[:\s]+([A-Za-z\s]{2,30})/i]);
      capture('Date of Birth', [/(?:Date of Birth|DOB)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      const exp = capture('Expiry Date', [/(?:Date of Expiry|Expiry Date|Valid Until)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      expiryDate = parseDate(exp);
      break;
    }
    case 'Aadhaar': {
      capture('Aadhaar Number', [/(\d{4}\s?\d{4}\s?\d{4})/], 0.85);
      capture('Name', [/Name[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('DOB', [/(?:DOB|Date of Birth|Year of Birth)[:\s]+([0-9]{1,4}[\/-][0-9]{1,2}[\/-][0-9]{2,4}|\d{4})/i]);
      capture('Gender', [/\b(Male|Female|Other|Transgender)\b/i], 0.8);
      break;
    }
    case 'PAN': {
      capture('PAN Number', [/([A-Z]{5}\d{4}[A-Z])/], 0.9);
      capture('Name', [/Name[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('Fathers Name', [/Father(?:'s)?\s*Name[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('DOB', [/(?:DOB|Date of Birth)[:\s]+([0-9]{1,4}[\/-][0-9]{1,2}[\/-][0-9]{2,4})/i]);
      break;
    }
    case 'Driving Licence': {
      capture('Licence Number', [/([A-Z]{2}[- ]?\d{2}[- ]?\d{4}[- ]?\d{7}|DL-\d{13})/i], 0.85);
      capture('Name', [/Name[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('DOB', [/(?:DOB|Date of Birth)[:\s]+([0-9]{1,4}[\/-][0-9]{1,2}[\/-][0-9]{2,4})/i]);
      const exp = capture('Expiry Date', [/(?:Valid Till|Expiry Date|Valid Until)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      expiryDate = parseDate(exp);
      break;
    }
    case 'Insurance Policy': {
      capture('Policy Number', [/Policy\s*(?:No|Number)[:\s#]+([A-Za-z0-9-\/]+)/i], 0.82);
      capture('Policy Holder', [/(?:Policy Holder|Insured Name|Proposer)[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('Coverage Amount', [/(?:Coverage Amount|Sum Insured|Sum Assured)[:\s]+(?:Rs\.?|₹|INR)?\s*([0-9,]+(?:\.\d{1,2})?)/i]);
      capture('Annual Premium', [/(?:Annual Premium|Premium Amount|Premium)[:\s]+(?:Rs\.?|₹|INR)?\s*([0-9,]+(?:\.\d{1,2})?)/i]);
      capture('Nominee', [/Nominee(?:\s*Name)?[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('Provider', [/(?:Provider|Insurer|Insurance Company)[:\s]+([A-Za-z][A-Za-z\s.&]{1,50})/i]);
      capture('Start Date', [/(?:Start Date|Policy Start|Issue Date)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      const renewal = capture('Renewal Date', [/(?:Renewal Date|Expiry Date|Maturity Date)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      expiryDate = parseDate(renewal);
      break;
    }
    case 'Loan Documents': {
      capture('Loan Number', [/Loan\s*(?:No|Number|Account)[:\s#]+([A-Za-z0-9-\/]+)/i], 0.82);
      capture('EMI Amount', [/(?:EMI Amount|EMI)[:\s]+(?:Rs\.?|₹|INR)?\s*([0-9,]+(?:\.\d{1,2})?)/i]);
      capture('Interest Rate', [/(?:Interest Rate|Rate)[:\s]+([\d.]+\s*%)/i]);
      const due = capture('Due Date', [/(?:Due Date|Next Payment)[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      capture('Maturity Date', [/Maturity Date[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      expiryDate = parseDate(due);
      break;
    }
    default: {
      capture('Document ID', [/(?:Document\s*ID|ID|Ref\s*No)[:\s#]+([A-Za-z0-9-\/]+)/i]);
      capture('Name', [/Name[:\s]+([A-Za-z][A-Za-z\s.]{1,50})/i]);
      capture('Date', [/Date[:\s]+([0-9]{1,4}[\/-][0-9A-Za-z]{1,9}[\/-][0-9]{2,4})/i]);
      capture('Organization', [/(?:Organization|Issued By|University|Hospital)[:\s]+([A-Za-z][A-Za-z\s.&]{1,60})/i]);
      break;
    }
  }

  return { extractedData: data, fieldMeta, expiryDate };
}

const extractFields = async (textContent = '', category = 'Tax Documents') => {
  try {
    const prompt = `
You are an AI information extractor for LifeHub AI.
Extract structured fields for category "${category}".
Expected JSON shape:
${getSchemaGuidelines(category)}

Rules:
1. Return ONLY valid JSON.
2. NEVER invent, guess, or insert placeholder names/numbers. If missing, return null.
3. Use ISO dates (YYYY-MM-DD) when present.

Document text:
"""
${String(textContent).slice(0, 4000)}
"""
`;

    const responseText = await GeminiClientFactory.generateText(prompt, {
      generationConfig: { responseMimeType: 'application/json' }
    });

    if (!responseText) {
      return runRuleBasedExtraction(textContent, category);
    }

    const extractedData = normalizeFieldNames(JSON.parse(responseText));
    const fieldMeta = {};

    for (const [k, v] of Object.entries(extractedData)) {
      const missing = v === null || v === undefined || String(v).trim() === '';
      fieldMeta[k] = {
        confidence: missing ? 0 : 0.88,
        status: missing ? 'needs_review' : 'auto',
        sourceSnippet: missing ? '' : String(v).slice(0, 120)
      };
    }

    let expiryDate = null;
    for (const key of EXPIRY_KEYS) {
      if (extractedData[key]) {
        expiryDate = parseDate(extractedData[key]);
        if (expiryDate) break;
      }
    }

    return { extractedData, fieldMeta, expiryDate };
  } catch (error) {
    console.error('[Extraction] Falling back to rule-based parser:', error.message);
    return runRuleBasedExtraction(textContent, category);
  }
};

module.exports = { extractFields, runRuleBasedExtraction, parseDate };
