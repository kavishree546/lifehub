/**
 * Cross-Document Identity Graph built with:
 *  1. Levenshtein Edit Distance (Dynamic Programming, O(m * n)) for OCR-tolerant name matching
 *  2. Disjoint Set Union (Union-Find with Path Compression + Union by Rank, ~O(alpha(n)))
 *     to cluster documents that share a consistent identity and instantly detect outliers.
 */

const normalizeName = (raw = '') =>
  String(raw)
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeDate = (raw) => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s || s.toLowerCase() === 'n/a') return null;

  // Prefer explicit ISO YYYY-MM-DD
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  // Handle DD/MM/YYYY (Indian document standard!)
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return null;
};

/**
 * Levenshtein Edit Distance using O(min(m, n)) space DP.
 */
const levenshteinDistance = (a, b) => {
  const s1 = normalizeName(a);
  const s2 = normalizeName(b);
  if (s1 === s2) return 0;
  if (!s1.length) return s2.length;
  if (!s2.length) return s1.length;

  let prev = Array.from({ length: s2.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s1.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= s2.length; j += 1) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost // substitution
      );
    }
    prev = curr;
  }
  return prev[s2.length];
};

const nameSimilarity = (a, b) => {
  const s1 = normalizeName(a);
  const s2 = normalizeName(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;

  // Handle abbreviated middle/first names like "H. Sharma" vs "Hanishka Sharma"
  const tokens1 = s1.split(' ');
  const tokens2 = s2.split(' ');
  if (tokens1.length === tokens2.length && tokens1.length >= 2) {
    const lastMatch = tokens1[tokens1.length - 1] === tokens2[tokens2.length - 1];
    const firstInitialMatch = tokens1[0][0] === tokens2[0][0] && (tokens1[0].length === 1 || tokens2[0].length === 1);
    if (lastMatch && firstInitialMatch) return 0.9;
  }

  const dist = levenshteinDistance(s1, s2);
  return Number((1 - dist / Math.max(s1.length, s2.length)).toFixed(3));
};

class DisjointSet {
  constructor(size) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Array(size).fill(0);
  }

  find(x) {
    if (this.parent[x] !== x) {
      this.parent[x] = this.find(this.parent[x]); // Path compression
    }
    return this.parent[x];
  }

  union(a, b) {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;

    // Union by rank
    if (this.rank[rootA] < this.rank[rootB]) {
      this.parent[rootA] = rootB;
    } else if (this.rank[rootA] > this.rank[rootB]) {
      this.parent[rootB] = rootA;
    } else {
      this.parent[rootB] = rootA;
      this.rank[rootA] += 1;
    }
    return true;
  }
}

const CHECKLIST_TEMPLATES = {
  'Passport Renewal': {
    description: 'Essential identity records needed for smooth passport renewal.',
    requiredCategories: ['Passport', 'Aadhaar', 'PAN'],
    requireConsistentIdentity: true
  },
  'Home Loan Pack': {
    description: 'Identity, income, tax, and property records for loan underwriting.',
    requiredCategories: ['Aadhaar', 'PAN', 'Tax Documents', 'Property Documents'],
    requireConsistentIdentity: true
  },
  'Family Emergency Kit': {
    description: 'Critical documents your trusted nominee may need immediately.',
    requiredCategories: ['Aadhaar', 'Insurance Policy', 'Medical Records', 'Loan Documents'],
    requireConsistentIdentity: false
  }
};

/**
 * Analyzes all documents in a user's vault as an Identity Graph.
 * Returns clusters, edges, discrepancies (name/DOB conflicts), and KYC readiness checklists.
 */
const analyzeIdentityGraph = (documents = []) => {
  const nodes = documents.map((doc, index) => {
    const ext = doc.extractedData || {};
    const rawName = ext['Full Name'] || ext['Name'] || ext['Holder Name'] || ext['Policy Holder'] || '';
    const rawDob = ext['Date of Birth'] || ext['DOB'] || ext['birthDate'] || '';
    const rawNominee = ext['Nominee'] || ext['Nominee Name'] || ext['nominee'] || '';

    return {
      index,
      docId: doc._id ? String(doc._id) : String(index),
      name: doc.name,
      category: doc.category,
      status: doc.status,
      holderName: String(rawName).trim() || null,
      dob: normalizeDate(rawDob),
      nominee: String(rawNominee).trim() || null
    };
  });

  const dsu = new DisjointSet(nodes.length);
  const edges = [];
  const conflicts = [];

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];

      // Compare DOBs
      if (a.dob && b.dob && a.dob !== b.dob) {
        conflicts.push({
          type: 'DOB_MISMATCH',
          severity: 'High',
          docs: [a.docId, b.docId],
          message: `DOB mismatch: "${a.name}" (${a.dob}) vs "${b.name}" (${b.dob})`
        });
      }

      // Compare Names via Levenshtein similarity
      if (a.holderName && b.holderName) {
        const sim = nameSimilarity(a.holderName, b.holderName);
        if (sim >= 0.78) {
          dsu.union(i, j);
          edges.push({
            from: a.docId,
            to: b.docId,
            type: sim === 1 ? 'EXACT_NAME_MATCH' : 'FUZZY_NAME_MATCH',
            similarity: sim
          });
        } else {
          conflicts.push({
            type: 'NAME_MISMATCH',
            severity: sim < 0.5 ? 'High' : 'Medium',
            similarity: sim,
            docs: [a.docId, b.docId],
            message: `Name discrepancy (${Math.round(sim * 100)}% match): "${a.name}" (${a.holderName}) vs "${b.name}" (${b.holderName})`
          });
        }
      } else if (a.dob && b.dob && a.dob === b.dob) {
        dsu.union(i, j);
        edges.push({ from: a.docId, to: b.docId, type: 'DOB_MATCH', similarity: 1 });
      }
    }
  }

  // Group nodes into connected components (identity clusters)
  const clusterMap = new Map();
  for (const node of nodes) {
    if (!node.holderName && !node.dob) continue;
    const root = dsu.find(node.index);
    if (!clusterMap.has(root)) clusterMap.set(root, []);
    clusterMap.get(root).push({
      docId: node.docId,
      name: node.name,
      category: node.category,
      holderName: node.holderName,
      dob: node.dob
    });
  }

  const clusters = Array.from(clusterMap.values());
  const presentCategories = new Set(documents.map((d) => d.category));

  // Build real-world KYC / Readiness Checklists
  const checklists = Object.entries(CHECKLIST_TEMPLATES).map(([title, tpl]) => {
    const present = tpl.requiredCategories.filter((cat) => presentCategories.has(cat));
    const missing = tpl.requiredCategories.filter((cat) => !presentCategories.has(cat));
    const baseScore = Math.round((present.length / tpl.requiredCategories.length) * 100);
    const hasIdentityIssue = tpl.requireConsistentIdentity && conflicts.some((c) => c.severity === 'High');
    const score = hasIdentityIssue ? Math.max(0, baseScore - 15) : baseScore;

    return {
      title,
      description: tpl.description,
      score,
      present,
      missing,
      identityBlocked: hasIdentityIssue,
      documentIds: documents
        .filter((d) => tpl.requiredCategories.includes(d.category))
        .map((d) => String(d._id))
    };
  });

  return {
    nodeCount: nodes.length,
    clusterCount: clusters.length,
    clusters,
    edges,
    conflicts,
    checklists,
    nodes
  };
};

module.exports = {
  DisjointSet,
  levenshteinDistance,
  nameSimilarity,
  normalizeName,
  normalizeDate,
  analyzeIdentityGraph
};
