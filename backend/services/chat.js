const Document = require('../models/Document');
const Reminder = require('../models/Reminder');
const { hybridRetrieve } = require('../core/dsa/HybridRetriever');
const { PiiFirewall } = require('../core/security/PiiFirewall');
const { GeminiClientFactory } = require('../core/patterns/ProviderStrategies');
const { ACTIVE_STATES } = require('../core/patterns/ReminderStateMachine');

/**
 * Privacy-First Hybrid RAG Pipeline:
 *  1. Retrieve ONLY the top-K relevant documents using BM25 + TF-IDF Cosine + RRF.
 *  2. Pass all context through the local `PiiFirewall` BEFORE contacting Gemini.
 *  3. Re-hydrate placeholder tokens (<PAN_1>, <AADHAAR_1>) ONLY on the server
 *     for the authenticated owner.
 */
const runChatPipeline = async (userId, userMessage, chatHistory = []) => {
  const allDocs = await Document.find({ user: userId }).sort({ uploadDate: -1 }).lean();
  const allReminders = await Reminder.find({
    user: userId,
    status: { $in: [...ACTIVE_STATES, 'Pending', 'Sent'] }
  }).lean();

  // 1. Real Hybrid Retrieval (BM25 + Cosine + RRF)
  const retrieved = hybridRetrieve(allDocs, userMessage, 5);
  const selectedDocs = retrieved.map((r) => r.doc);

  const sources = retrieved.map((r) => ({
    id: r.doc._id,
    name: r.doc.name,
    category: r.doc.category,
    status: r.doc.status,
    expiryDate: r.doc.expiryDate,
    retrievalMethod: r.method,
    score: r.score
  }));

  // 2. Local PII Redaction Firewall before anything leaves our server
  const firewall = new PiiFirewall();

  const sanitizedDocs = selectedDocs.map((doc) => ({
    name: doc.name,
    category: doc.category,
    status: doc.status,
    expiryDate: doc.expiryDate ? new Date(doc.expiryDate).toISOString().split('T')[0] : 'N/A',
    extractedFields: firewall.redactObject(doc.extractedData || {}),
    summary: firewall.redactText(doc.summary || ''),
    tags: doc.tags || []
  }));

  const sanitizedReminders = allReminders.map((rem) => ({
    title: firewall.redactText(rem.title),
    type: rem.type,
    dueDate: rem.dueDate ? new Date(rem.dueDate).toISOString().split('T')[0] : 'N/A',
    amount: rem.amount || 0,
    priority: rem.priority,
    status: rem.status
  }));

  const redactionSummary = firewall.getSummary();
  const localTodayStr = new Date().toLocaleDateString('en-CA');
  const historyBlock = chatHistory
    .slice(-8)
    .map((msg) => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${firewall.redactText(msg.content)}`)
    .join('\n');

  const sanitizedQuestion = firewall.redactText(userMessage);

  try {
    const prompt = `
You are the "Ask My Life" Copilot for LifeHub AI.
Sensitive identifiers have been masked into placeholders like <PAN_1>, <AADHAAR_1>, <PHONE_1>.
Preserve those placeholders verbatim whenever referencing them. Do NOT invent missing data.

System Current Date: ${localTodayStr}

Retrieved Relevant Vault Documents (Hybrid BM25 + TF-IDF RRF):
${JSON.stringify(sanitizedDocs, null, 2)}

Active Reminders & Payments:
${JSON.stringify(sanitizedReminders, null, 2)}

Recent Conversation:
${historyBlock}

User Question: ${sanitizedQuestion}

Instructions:
1. Answer strictly from the provided records in clear Markdown (under 320 words).
2. If asked about a specific period (today / tomorrow / next week / next month), show ONLY that period.
3. For financial totals, break items down in a Markdown table and sum clearly.
`;

    const rawReply = await GeminiClientFactory.generateText(prompt);
    if (!rawReply) {
      return {
        reply: generateLocalRagReply(userMessage, selectedDocs, allReminders),
        sources,
        redactionSummary
      };
    }

    // 3. Re-hydrate tokens strictly server-side for the authenticated owner
    return {
      reply: firewall.rehydrate(rawReply),
      sources,
      redactionSummary
    };
  } catch (error) {
    console.error('[Chat] Gemini fallback:', error.message);
    return {
      reply: generateLocalRagReply(userMessage, selectedDocs, allReminders),
      sources,
      redactionSummary
    };
  }
};

function generateLocalRagReply(message, docs, reminders) {
  const queryLower = String(message).toLowerCase();

  if (docs.length === 0) {
    return "I couldn't find any documents in your vault yet. Upload your Passport, PAN, Aadhaar, or Insurance policies to query them here.";
  }

  if (/how much|money|pay|total|emi|amount/.test(queryLower)) {
    const rows = reminders.map((r) => `| ${r.title} | ${r.type} | ₹${(Number(r.amount) || 0).toLocaleString()} |`).join('\n');
    const total = reminders.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    return `### Payment Breakdown\n\n| Item | Type | Amount |\n| :--- | :--- | :--- |\n${rows || '| No active payments | - | ₹0 |'}\n| **Total** | | **₹${total.toLocaleString()}** |`;
  }

  if (/expire|renew|deadline|30 days/.test(queryLower)) {
    const expiring = docs.filter((d) => d.expiryDate);
    if (expiring.length === 0) {
      return 'None of your retrieved documents have an expiry date registered.';
    }
    const list = expiring
      .map((d) => `- **${d.name}** (${d.category}) — ${new Date(d.expiryDate).toISOString().split('T')[0]} (${d.status})`)
      .join('\n');
    return `### Upcoming Document Expiries\n\n${list}`;
  }

  if (/nominee|missing/.test(queryLower)) {
    const missing = docs.filter((d) => {
      if (d.category !== 'Insurance Policy') return false;
      const ext = d.extractedData || {};
      const nominee = ext['Nominee'] || ext['Nominee Name'] || ext['nominee'];
      return !nominee || String(nominee).trim() === '' || String(nominee).trim().toLowerCase() === 'n/a';
    });
    if (missing.length === 0) {
      return 'All retrieved insurance policies have nominee details populated.';
    }
    return `### Missing Nominee Alert\n\n${missing.map((d) => `- **${d.name}**`).join('\n')}`;
  }

  const lines = docs.slice(0, 4).map((d) => {
    const fields = d.extractedData
      ? Object.entries(d.extractedData)
          .filter(([, v]) => v !== null && v !== '')
          .slice(0, 3)
          .map(([k, v]) => `${k}: ${v}`)
          .join(', ')
      : '';
    return `- **${d.name}** (${d.category})${fields ? ` — ${fields}` : ''}`;
  }).join('\n');

  return `I retrieved the most relevant records using Hybrid Search (BM25 + TF-IDF RRF):\n\n${lines}\n\nTry asking about expiring documents, total upcoming payments, or missing nominees.`;
}

module.exports = { runChatPipeline };
