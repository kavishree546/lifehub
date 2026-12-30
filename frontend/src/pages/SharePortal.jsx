import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import {
  Lock,
  Download,
  Calendar,
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  FileText,
  Package
} from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';
import { apiUrl } from '../config/api';

const SharePortal = () => {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bundleTitle, setBundleTitle] = useState(null);
  const [docs, setDocs] = useState([]);

  const [requiresPassword, setRequiresPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);

  const verifyAndFetch = async (enteredPassword = '') => {
    setError('');
    setVerifying(true);
    try {
      const res = await axios.post(`/api/shares/verify/${token}`, {
        password: enteredPassword || undefined
      });
      if (res.data.success) {
        const list = Array.isArray(res.data.documents)
          ? res.data.documents
          : res.data.document
            ? [res.data.document]
            : [];
        setDocs(list);
        setBundleTitle(res.data.bundleTitle || null);
        setRequiresPassword(false);
      }
    } catch (err) {
      if (err.response?.status === 401 && err.response?.data?.requiresPassword) {
        setRequiresPassword(true);
      } else {
        setError(err.response?.data?.message || 'Access denied or invalid share link.');
      }
    } finally {
      setLoading(false);
      setVerifying(false);
    }
  };

  useEffect(() => {
    verifyAndFetch();
  }, [token]);

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (!password) return setError('Please enter the password.');
    verifyAndFetch(password);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f4f1e9] text-[var(--ink)] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-full border-4 border-[var(--line)] border-t-[var(--forest)] animate-spin mb-4" />
        <p className="text-[var(--muted)] font-display text-sm">Validating signed share credentials...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f1e9] text-[var(--ink)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center space-x-2 bg-white px-4 py-2 rounded-full border border-[var(--line)] shadow-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--forest)]" />
            <span className="text-xs uppercase font-extrabold tracking-widest text-[var(--forest)] font-display">
              LifeHub AI Secure Share
            </span>
          </div>
        </div>

        {requiresPassword && docs.length === 0 && (
          <Card className="p-6 max-w-md mx-auto">
            <div className="text-center mb-6">
              <div className="h-12 w-12 rounded-2xl bg-[var(--forest)]/10 text-[var(--forest)] flex items-center justify-center mx-auto mb-3">
                <Lock className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold font-display text-[var(--ink)]">Password Protected Portal</h3>
              <p className="text-xs text-[var(--muted)] mt-1">Enter the passcode shared by the vault owner to unlock signed downloads.</p>
            </div>
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium text-center">
                  {error}
                </div>
              )}
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter access code..."
                className="block w-full px-4 py-3 rounded-lg border text-sm text-center"
              />
              <Button type="submit" variant="primary" loading={verifying} className="w-full py-3">
                Unlock & Generate Signed Links
              </Button>
            </form>
          </Card>
        )}

        {error && !requiresPassword && docs.length === 0 && (
          <Card className="p-8 max-w-md mx-auto text-center">
            <div className="h-14 w-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold font-display text-[var(--ink)]">Secure Access Denied</h3>
            <p className="text-xs text-[var(--muted)] mt-2 leading-relaxed">{error}</p>
          </Card>
        )}

        {docs.length > 0 && (
          <div className="space-y-5 animate-fade-in">
            <Card className="p-5 border-[var(--forest)]/25">
              <div className="flex items-center space-x-3">
                <div className="h-10 w-10 rounded-xl bg-[var(--forest)]/10 text-[var(--forest)] flex items-center justify-center shrink-0">
                  {bundleTitle ? <Package className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)]">
                    {bundleTitle || 'Verified Encrypted Share'}
                  </h3>
                  <p className="text-[11px] text-[var(--muted)]">
                    HMAC-SHA256 signed download links expire in 5 minutes and respect instant revocation.
                  </p>
                </div>
              </div>
            </Card>

            {docs.map((doc) => (
              <Card key={doc.id || doc.name} className="p-6">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-[var(--line)]">
                  <div className="flex items-start space-x-3 min-w-0">
                    <div className="h-11 w-11 rounded-xl bg-[var(--forest)]/10 text-[var(--forest)] flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-display font-bold text-[var(--ink)] truncate">{doc.name}</h2>
                      <p className="text-xs text-[var(--muted)] mt-1 flex items-center">
                        <span>{doc.category}</span>
                        {doc.expiryDate && (
                          <>
                            <span className="mx-2">•</span>
                            <Calendar className="h-3 w-3 mr-1" />
                            <span>Expires {new Date(doc.expiryDate).toLocaleDateString()}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <a href={apiUrl(doc.fileUrl)} target="_blank" rel="noopener noreferrer" className="shrink-0">
                    <Button variant="primary" icon={Download}>Download</Button>
                  </a>
                </div>
                {doc.summary && (
                  <div className="mt-4">
                    <div className="flex items-center space-x-1.5 text-[var(--forest)] mb-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span className="text-[10px] uppercase font-bold tracking-wider">Summary</span>
                    </div>
                    <p className="text-sm text-[#3f4d4b] leading-relaxed">{doc.summary}</p>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SharePortal;
