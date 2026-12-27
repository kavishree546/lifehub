const { GeminiClientFactory } = require('../core/patterns/ProviderStrategies');

/**
 * Honest summary fallback: ONLY describes fields that were actually extracted.
 * NEVER fabricates placeholder names, policy numbers, or expiry dates.
 */
function generateHonestFallbackSummary(category, fields = {}) {
  const populated = Object.entries(fields).filter(
    ([, val]) => val !== null && val !== undefined && String(val).trim() !== ''
  );

  if (populated.length === 0) {
    return `${category} record uploaded. No structured fields could be verified automatically — please review and confirm the details manually.`;
  }

  const highlights = populated
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  return `${category} record indexed (${highlights}).`;
}

const generateSummary = async (textContent = '', category = 'Document', extractedData = {}) => {
  try {
    const prompt = `
Write a concise 1-2 sentence summary (under 45 words) for this personal vault document.
ONLY mention facts present in the text or extracted fields. Do NOT invent missing names or dates.

Category: ${category}
Extracted Fields: ${JSON.stringify(extractedData)}
Text Snippet:
"""
${String(textContent).slice(0, 2000)}
"""
`;

    const reply = await GeminiClientFactory.generateText(prompt);
    if (!reply) {
      return generateHonestFallbackSummary(category, extractedData);
    }
    return reply;
  } catch (error) {
    console.error('[Summary] Gemini fallback:', error.message);
    return generateHonestFallbackSummary(category, extractedData);
  }
};

module.exports = { generateSummary, generateHonestFallbackSummary };
