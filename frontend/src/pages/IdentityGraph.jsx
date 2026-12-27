import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { GitBranch, AlertTriangle, CheckCircle2, Package, RefreshCw, Link2 } from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const IdentityGraph = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bundleUrl, setBundleUrl] = useState('');
  const [creatingBundle, setCreatingBundle] = useState('');

  const fetchGraph = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/documents/identity-graph');
      if (res.data.success) setData(res.data);
    } catch (err) {
      console.error('Failed to load identity graph:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGraph();
  }, []);

  const createBundle = async (checklist) => {
    if (!checklist.documentIds?.length) return;
    setCreatingBundle(checklist.title);
    setBundleUrl('');
    try {
      const res = await axios.post('/api/shares/bundle', {
        bundleTitle: checklist.title,
        documentIds: checklist.documentIds,
        expiresInMinutes: 120,
        maxDownloads: 5
      });
      if (res.data.success) {
        setBundleUrl(`${window.location.origin}/share/${res.data.share.token}`);
      }
    } catch (err) {
      console.error('Bundle share error:', err.message);
    } finally {
      setCreatingBundle('');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--muted)] font-display">
        Running Union-Find & Levenshtein consistency check...
      </div>
    );
  }

  const graph = data?.graph || { clusters: [], conflicts: [], checklists: [], edges: [] };
  const intervals = data?.intervals || { coverageGaps: [], cashflowCollisions: [] };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-extrabold text-[var(--ink)] flex items-center gap-2">
            <GitBranch className="h-7 w-7 text-[var(--forest)]" />
            <span>Identity Graph & KYC Readiness</span>
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Clusters matching documents with Disjoint Set Union (Union-Find) + Levenshtein Edit Distance and detects interval coverage gaps.
          </p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={fetchGraph}>Re-analyze</Button>
      </div>

      {bundleUrl && (
        <Card className="p-4 border-[var(--forest)]/30 bg-[#eef5f1]">
          <p className="text-xs font-bold text-[var(--forest)] uppercase tracking-wider flex items-center gap-1.5">
            <Link2 className="h-4 w-4" /> Expiring Bundle Link Ready (2h, max 5 views)
          </p>
          <a href={bundleUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-mono underline text-[var(--ink)] break-all mt-1 inline-block">
            {bundleUrl}
          </a>
        </Card>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-[11px] uppercase font-bold text-[var(--muted)]">Documents Analyzed</p>
          <p className="text-3xl font-display font-bold mt-1">{graph.nodeCount || 0}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[11px] uppercase font-bold text-[var(--muted)]">Identity Clusters (DSU)</p>
          <p className="text-3xl font-display font-bold mt-1 text-[var(--forest)]">{graph.clusterCount || 0}</p>
        </Card>
        <Card className="p-5">
          <p className="text-[11px] uppercase font-bold text-[var(--muted)]">Detected Conflicts</p>
          <p className={`text-3xl font-display font-bold mt-1 ${graph.conflicts.length ? 'text-red-600' : 'text-emerald-700'}`}>
            {graph.conflicts.length}
          </p>
        </Card>
      </div>

      {/* Conflicts */}
      {graph.conflicts.length > 0 && (
        <Card className="p-6 border-red-200 bg-red-50/60">
          <h3 className="font-display font-bold text-base text-red-800 mb-3 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" /> Cross-Document Discrepancies
          </h3>
          <ul className="space-y-2 text-sm text-red-900">
            {graph.conflicts.map((c, idx) => (
              <li key={idx} className="p-3 bg-white rounded-lg border border-red-200">
                <span className="font-bold mr-2">[{c.severity}]</span>
                {c.message}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* KYC Readiness Checklists + One-Click Bundles */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {graph.checklists.map((cl) => (
          <Card key={cl.title} className="p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display font-bold text-base text-[var(--ink)]">{cl.title}</h3>
                <span className={`text-sm font-extrabold ${cl.score >= 80 ? 'text-emerald-700' : cl.score >= 50 ? 'text-amber-700' : 'text-red-600'}`}>
                  {cl.score}%
                </span>
              </div>
              <p className="text-xs text-[var(--muted)] mb-4">{cl.description}</p>
              <div className="space-y-1.5 text-xs">
                {cl.present.map((cat) => (
                  <p key={cat} className="flex items-center text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 shrink-0" /> {cat}
                  </p>
                ))}
                {cl.missing.map((cat) => (
                  <p key={cat} className="flex items-center text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5 mr-1.5 shrink-0" /> Missing: {cat}
                  </p>
                ))}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={Package}
              loading={creatingBundle === cl.title}
              disabled={!cl.documentIds?.length}
              onClick={() => createBundle(cl)}
              className="mt-5 w-full"
            >
              Create Share Bundle
            </Button>
          </Card>
        ))}
      </div>

      {/* Interval Sweep-Line Findings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="p-5">
          <h3 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--muted)] mb-3">
            Insurance Coverage Gaps (Sweep-Line)
          </h3>
          {intervals.coverageGaps.length === 0 ? (
            <p className="text-xs text-emerald-700">No uncovered insurance policy gaps detected.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {intervals.coverageGaps.map((g, i) => (
                <li key={i} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <strong>{g.gapDays} days gap</strong> ({g.from} → {g.to}) between {g.between.join(' and ')}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--muted)] mb-3">
            Peak Cashflow Collisions (7-day Window)
          </h3>
          {intervals.cashflowCollisions.length === 0 ? (
            <p className="text-xs text-emerald-700">No clustered EMI/payment collisions in the next windows.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {intervals.cashflowCollisions.map((c, i) => (
                <li key={i} className="p-2.5 rounded-lg bg-[#eef1eb] border border-[var(--line)]">
                  <strong>{c.count} payments • ₹{c.totalAmount.toLocaleString()}</strong> ({c.startDate} → {c.endDate})
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};

export default IdentityGraph;
