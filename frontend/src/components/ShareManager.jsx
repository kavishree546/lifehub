import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Share2, 
  Link, 
  Lock, 
  Calendar, 
  X, 
  Copy, 
  Check, 
  AlertTriangle,
  RotateCcw,
  RefreshCw,
  Eye,
  Settings
} from 'lucide-react';
import Card from './UI/Card';
import Button from './UI/Button';

const ShareManager = ({ documentId }) => {
  const [shares, setShares] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [copiedToken, setCopiedToken] = useState('');

  // Form states
  const [expiresIn, setExpiresIn] = useState('60'); // default 1 hour
  const [password, setPassword] = useState('');
  const [maxDownloads, setMaxDownloads] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const fetchShares = async () => {
    try {
      const res = await axios.get(`/api/shares/document/${documentId}`);
      if (res.data.success) {
        setShares(res.data.shares);
      }
    } catch (err) {
      console.error('Error fetching share links:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShares();
  }, [documentId]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const res = await axios.post('/api/shares', {
        documentId,
        expiresInMinutes: parseInt(expiresIn),
        password: password || undefined,
        maxDownloads: maxDownloads ? parseInt(maxDownloads) : undefined
      });

      if (res.data.success) {
        setSuccessMsg('Secure share link created!');
        setPassword('');
        setMaxDownloads('');
        fetchShares();
      }
    } catch (err) {
      console.error('Error creating share link:', err.message);
      setError(err.response?.data?.message || 'Failed to create share link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id) => {
    if (!window.confirm('Are you sure you want to deactivate this secure link? External users will lose access.')) {
      return;
    }

    try {
      const res = await axios.delete(`/api/shares/${id}`);
      if (res.data.success) {
        fetchShares();
      }
    } catch (err) {
      console.error('Error revoking link:', err.message);
    }
  };

  const copyToClipboard = (token) => {
    const fullUrl = `${window.location.origin}/share/${token}`;
    navigator.clipboard.writeText(fullUrl)
      .then(() => {
        setCopiedToken(token);
        setTimeout(() => setCopiedToken(''), 2000);
      })
      .catch(err => console.error('Failed to copy link:', err));
  };

  return (
    <Card className="border-slate-800 bg-[#0c101d]/60">
      <div className="flex items-center space-x-2 text-indigo-400 mb-5">
        <Share2 className="h-5 w-5" />
        <h3 className="font-display font-extrabold text-base text-slate-100">Secure Access Sharing</h3>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* CREATE LINK FORM */}
        <form onSubmit={handleGenerate} className="space-y-4">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Generate Temporary Link</h4>
          
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-medium">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-450 text-xs font-medium">
              {successMsg}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Expiration Duration
            </label>
            <select
              value={expiresIn}
              onChange={(e) => setExpiresIn(e.target.value)}
              className="block w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-205 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="15" className="bg-white">15 Minutes</option>
              <option value="60" className="bg-white">1 Hour</option>
              <option value="720" className="bg-white">12 Hours</option>
              <option value="1440" className="bg-white">24 Hours</option>
              <option value="10080" className="bg-white">7 Days</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Passcode (Optional)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="block w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Max Downloads (Optional)
              </label>
              <input
                type="number"
                value={maxDownloads}
                onChange={(e) => setMaxDownloads(e.target.value)}
                placeholder="Unlimited"
                min="1"
                className="block w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-655 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <Button 
            type="submit" 
            variant="primary" 
            loading={submitting} 
            icon={Link}
            className="w-full text-xs font-semibold py-2 bg-[var(--coral)] hover:bg-[#d96543] text-white"
          >
            Create Secure Link
          </Button>
        </form>

        {/* ACTIVE LINKS VIEW */}
        <div className="space-y-4">
          <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Active Secure Links</h4>

          {loading ? (
            <div className="text-slate-500 text-xs italic py-4">Checking active portal keys...</div>
          ) : shares.filter(s => s.isActive).length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-850 text-center text-slate-500 text-xs py-8">
              No active share links. Generate one to share files.
            </div>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {shares
                .filter(s => s.isActive)
                .map((share) => {
                  const isExpired = new Date() > new Date(share.expiresAt);
                  const shareUrl = `${window.location.origin}/share/${share.token}`;
                  return (
                    <div 
                      key={share._id} 
                      className={`p-3 bg-slate-900/70 border rounded-xl flex items-center justify-between gap-3 text-xs 
                        ${isExpired ? 'border-red-950/20 opacity-60' : 'border-slate-850'}`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center space-x-1.5">
                          <Link className="h-3 w-3 text-indigo-400 shrink-0" />
                          <span className="font-semibold text-slate-300 truncate max-w-[130px]">
                            {share.token.substring(0, 13)}...
                          </span>
                          {share.password && (
                            <Lock className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-2 text-[9px] text-slate-500">
                          <span className="flex items-center">
                            <Calendar className="h-2.5 w-2.5 mr-0.5" />
                            Expires: {new Date(share.expiresAt).toLocaleTimeString()}
                          </span>
                          <span>
                            Downloads: {share.downloadCount} / {share.maxDownloads || '∞'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        <Button 
                          variant="secondary"
                          size="xs"
                          onClick={() => copyToClipboard(share.token)}
                          icon={copiedToken === share.token ? Check : Copy}
                          className={`p-1.5 rounded-lg border-slate-800 ${copiedToken === share.token ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/15' : 'text-slate-400'}`}
                        />
                        <Button 
                          variant="secondary"
                          size="xs"
                          onClick={() => handleRevoke(share._id)}
                          icon={X}
                          className="p-1.5 rounded-lg border-slate-800 text-rose-400 hover:bg-rose-500/10"
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

      </div>
    </Card>
  );
};

export default ShareManager;
