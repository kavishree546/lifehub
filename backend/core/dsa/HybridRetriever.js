/**
 * Hybrid Document Retriever using:
 *  1. BM25 (Okapi Best Matching 25) lexical ranking
 *  2. TF-IDF Cosine Similarity semantic-like bag-of-words ranking
 *  3. Reciprocal Rank Fusion (RRF) to merge both ranked lists cleanly
 *
 * Replaces the dead retrieveRelevantDocuments() function in services/chat.js
 * so the assistant only sends relevant, PII-redacted context to Gemini.
 */

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'about',
  'my', 'me', 'i', 'you', 'your', 'what', 'when', 'where', 'which', 'who',
  'how', 'much', 'many', 'do', 'does', 'did', 'have', 'has', 'had', 'any',
  'all', 'show', 'tell', 'give', 'please', 'this', 'that', 'these', 'those',
  'and', 'or', 'not', 'can', 'will', 'would', 'should'
]);

const tokenize = (text = '') =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));

const docToSearchText = (doc) => {
  const fieldsText = doc.extractedData
    ? Object.entries(doc.extractedData)
        .map(([k, v]) => `${k} ${v ?? ''}`)
        .join(' ')
    : '';
  return [
    doc.name || '',
    doc.category || '',
    (doc.tags || []).join(' '),
    doc.notes || '',
    doc.summary || '',
    fieldsText,
    (doc.ocrText || '').slice(0, 2000)
  ].join(' ');
};

/**
 * Compute BM25 scores for queryTokens across tokenized corpus.
 */
const scoreBM25 = (queryTokens, docsTokens, k1 = 1.5, b = 0.75) => {
  const N = docsTokens.length;
  if (N === 0 || queryTokens.length === 0) return docsTokens.map(() => 0);

  const avgdl = docsTokens.reduce((sum, tokens) => sum + tokens.length, 0) / N || 1;
  const df = new Map();

  for (const tokens of docsTokens) {
    const unique = new Set(tokens);
    for (const token of unique) {
      df.set(token, (df.get(token) || 0) + 1);
    }
  }

  return docsTokens.map((tokens) => {
    const tf = new Map();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) || 0) + 1);
    }
    const dl = tokens.length;
    let score = 0;

    for (const term of queryTokens) {
      const termFreq = tf.get(term) || 0;
      if (termFreq === 0) continue;
      const docFreq = df.get(term) || 0;
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
      const denom = termFreq + k1 * (1 - b + b * (dl / avgdl));
      score += idf * ((termFreq * (k1 + 1)) / denom);
    }
    return score;
  });
};

/**
 * Compute TF-IDF Cosine Similarity scores.
 */
const scoreCosineTfIdf = (queryTokens, docsTokens) => {
  const N = docsTokens.length;
  if (N === 0 || queryTokens.length === 0) return docsTokens.map(() => 0);

  const df = new Map();
  for (const tokens of docsTokens) {
    for (const t of new Set(tokens)) {
      df.set(t, (df.get(t) || 0) + 1);
    }
  }

  const makeVec = (tokens) => {
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    const vec = new Map();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((N + 1) / ((df.get(term) || 0) + 1)) + 1;
      const weight = (1 + Math.log(count)) * idf;
      vec.set(term, weight);
      normSq += weight * weight;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  };

  const qVec = makeVec(queryTokens);

  return docsTokens.map((tokens) => {
    const dVec = makeVec(tokens);
    let dot = 0;
    for (const [term, qWeight] of qVec.vec.entries()) {
      const dWeight = dVec.vec.get(term);
      if (dWeight) dot += qWeight * dWeight;
    }
    return dot / (qVec.norm * dVec.norm);
  });
};

/**
 * Merge two ranked index lists via Reciprocal Rank Fusion:
 *   RRF(d) = sum(1 / (k + rank(d)))
 */
const hybridRetrieve = (documents = [], query = '', topK = 5, rrfK = 60) => {
  if (!documents.length) return [];

  const queryLower = String(query).toLowerCase();
  const queryTokens = tokenize(query);

  // Broad overview queries benefit from seeing all documents (up to topK * 2)
  const isOverviewQuery = /all|everything|summary|overview|due|expire|deadline|pay|total|emi|missing|conflict/.test(queryLower);
  if (isOverviewQuery && documents.length <= Math.max(topK, 10)) {
    return documents.map((doc) => ({ doc, score: 1, method: 'overview' }));
  }

  const docsTokens = documents.map((doc) => tokenize(docToSearchText(doc)));
  const bm25Scores = scoreBM25(queryTokens, docsTokens);
  const cosineScores = scoreCosineTfIdf(queryTokens, docsTokens);

  const bm25Rank = documents
    .map((_, idx) => ({ idx, score: bm25Scores[idx] }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const cosineRank = documents
    .map((_, idx) => ({ idx, score: cosineScores[idx] }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const rrfScores = new Map();
  bm25Rank.forEach((item, rank) => {
    rrfScores.set(item.idx, (rrfScores.get(item.idx) || 0) + 1 / (rrfK + rank + 1));
  });
  cosineRank.forEach((item, rank) => {
    rrfScores.set(item.idx, (rrfScores.get(item.idx) || 0) + 1 / (rrfK + rank + 1));
  });

  if (rrfScores.size === 0) {
    // Fallback to most recent documents when query has zero lexical overlap
    return documents.slice(0, topK).map((doc) => ({ doc, score: 0, method: 'recent_fallback' }));
  }

  return Array.from(rrfScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([idx, score]) => ({
      doc: documents[idx],
      score: Number(score.toFixed(4)),
      bm25: Number(bm25Scores[idx].toFixed(3)),
      cosine: Number(cosineScores[idx].toFixed(3)),
      method: 'hybrid_rrf'
    }));
};

module.exports = { hybridRetrieve, tokenize, scoreBM25, scoreCosineTfIdf };
