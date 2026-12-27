/**
 * Prefix Trie (Digital Search Tree) for instant O(L + K) vault autocomplete,
 * where L = query prefix length and K = total characters of returned matches.
 *
 * Indexes document names, categories, and tags per user without scanning
 * MongoDB with unescaped regexes on every keystroke.
 */
class TrieNode {
  constructor() {
    this.children = new Map();
    this.entries = []; // Store lightweight suggestion objects at terminal nodes
    this.isEnd = false;
  }
}

class Trie {
  constructor() {
    this.root = new TrieNode();
  }

  insert(term, meta = {}) {
    if (!term || typeof term !== 'string') return;
    const normalized = term.trim().toLowerCase();
    if (!normalized) return;

    let node = this.root;
    for (const ch of normalized) {
      if (!node.children.has(ch)) {
        node.children.set(ch, new TrieNode());
      }
      node = node.children.get(ch);
    }
    node.isEnd = true;
    // Deduplicate identical suggestion labels
    if (!node.entries.some((e) => e.label === term && e.docId === meta.docId)) {
      node.entries.push({ label: term.trim(), ...meta });
    }
  }

  searchPrefix(prefix, limit = 8) {
    if (!prefix || typeof prefix !== 'string') return [];
    const normalized = prefix.trim().toLowerCase();
    if (!normalized) return [];

    let node = this.root;
    for (const ch of normalized) {
      if (!node.children.has(ch)) return [];
      node = node.children.get(ch);
    }

    const results = [];
    const seen = new Set();

    const dfs = (current) => {
      if (results.length >= limit) return;
      if (current.isEnd) {
        for (const entry of current.entries) {
          const key = `${entry.type || 'term'}:${entry.label.toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push(entry);
            if (results.length >= limit) return;
          }
        }
      }
      for (const child of current.children.values()) {
        dfs(child);
        if (results.length >= limit) return;
      }
    };

    dfs(node);
    return results;
  }

  /**
   * Build a Trie from a user's documents.
   */
  static fromDocuments(documents = []) {
    const trie = new Trie();
    for (const doc of documents) {
      const docId = doc._id ? String(doc._id) : undefined;
      if (doc.name) {
        trie.insert(doc.name, { type: 'document', docId, category: doc.category });
        // Also index individual words in the document name
        for (const word of doc.name.split(/\s+/)) {
          if (word.length >= 2) {
            trie.insert(word, { type: 'keyword', docId, category: doc.category });
          }
        }
      }
      if (doc.category) {
        trie.insert(doc.category, { type: 'category', category: doc.category });
      }
      if (Array.isArray(doc.tags)) {
        for (const tag of doc.tags) {
          trie.insert(tag, { type: 'tag', docId, category: doc.category });
        }
      }
    }
    return trie;
  }
}

module.exports = { Trie };
