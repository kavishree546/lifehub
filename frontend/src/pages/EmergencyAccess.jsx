import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { HeartHandshake, ShieldCheck, Clock, Ban, Check, Unlock, Download } from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';
import { apiUrl } from '../config/api';

const ALL_CATEGORIES = [
  'Aadhaar', 'PAN', 'Passport', 'Driving Licence', 'Insurance Policy',
  'Loan Documents', 'Property Documents', 'Academic Certificates', 'Medical Records', 'Tax Documents'
];

const EmergencyAccess = ({ publicMode = false }) => {
  const [enabled, setEnabled] = useState(false);
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeEmail, setNomineeEmail] = useState('');
  const [cooldownHours, setCooldownHours] = useState(72);
  const [allowedCategories, setAllowedCategories] = useState(['Insurance Policy', 'Loan Documents', 'Medical Records', 'Property Documents']);
  const [requests, setRequests] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Nominee request & unlock state
  const [ownerEmail, setOwnerEmail] = useState('');
  const [reqNomineeEmail, setReqNomineeEmail] = useState('');
  const [reason, setReason] = useState('');
  const [unlockToken, setUnlockToken] = useState('');
  const [unlockedDocs, setUnlockedDocs] = useState([]);

  const fetchStatus = async () => {
    if (publicMode) return;
    try {
      const res = await axios.get('/api/emergency/status');
      if (res.data.success) {
        const s = res.data.settings || {};
        setEnabled(Boolean(s.enabled));
        setNomineeName(s.nomineeName || '');
        setNomineeEmail(s.nomineeEmail || '');
        setCooldownHours(s.cooldownHours || 72);
        if (Array.isArray(s.allowedCategories) && s.allowedCategories.length) {
          setAllowedCategories(s.allowedCategories);
        }
        setRequests(res.data.requests || []);
      }
    } catch (err) {
      console.error('Emergency status error:', err.message);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [publicMode]);

  const toggleCategory = (cat) => {
    setAllowedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await axios.put('/api/emergency/config', {
        enabled, nomineeName, nomineeEmail, cooldownHours, allowedCategories
      });
      if (res.data.success) {
        setStatusMsg('Emergency continuity protocol updated.');
      }
    } catch (err) {
      setStatusMsg(err.response?.data?.message || 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (id) => {
    await axios.post(`/api/emergency/${id}/cancel`);
    fetchStatus();
  };

  const handleApprove = async (id) => {
    const res = await axios.post(`/api/emergency/${id}/approve`);
    if (res.data.unlockToken) {
      setStatusMsg(`Approved! One-time nominee unlock token: ${res.data.unlockToken}`);
    }
    fetchStatus();
  };

  const submitNomineeRequest = async (e) => {
    e.preventDefault();
    setStatusMsg('');
    const res = await axios.post('/api/emergency/request', {
      ownerEmail, nomineeEmail: reqNomineeEmail, reason
    });
    setStatusMsg(res.data.message);
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await axios.get(`/api/emergency/unlock/${unlockToken.trim()}`);
      if (res.data.success) {
        setUnlockedDocs(res.data.documents || []);
        setStatusMsg(`Unlocked ${res.data.documents.length} permitted documents (read-only).`);
      }
    } catch (err) {
      setUnlockedDocs([]);
      setStatusMsg(err.response?.data?.message || 'Invalid or expired emergency token.');
    }
  };

  const content = (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-display font-extrabold text-[var(--ink)] flex items-center gap-2">
          <HeartHandshake className="h-7 w-7 text-[var(--forest)]" />
          <span>Emergency Family Access</span>
        </h1>
        <p className="text-sm text-[var(--muted)] mt-1">
          Dead-Man's Switch continuity protocol: trusted nominees can request read-only access to selected categories. If you don't cancel within the cooldown window, access unlocks automatically with full audit trail.
        </p>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-xl bg-[#eef5f1] border border-[var(--forest)]/30 text-sm text-[var(--forest)] font-medium break-all">
          {statusMsg}
        </div>
      )}

      {!publicMode && (
        <>
          <Card className="p-6">
            <form onSubmit={handleSave} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[var(--forest)]" />
                  <h2 className="font-display font-bold text-lg">Owner Switch Configuration</h2>
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                  <span>Enabled</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[var(--muted)] mb-1">Nominee Name</label>
                  <input value={nomineeName} onChange={(e) => setNomineeName(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="Trusted family member" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[var(--muted)] mb-1">Nominee Email</label>
                  <input type="email" value={nomineeEmail} onChange={(e) => setNomineeEmail(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" placeholder="nominee@example.com" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[var(--muted)] mb-1">Cooldown (Hours)</label>
                  <input type="number" min="1" max="720" value={cooldownHours} onChange={(e) => setCooldownHours(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" />
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase text-[var(--muted)] mb-2">Permitted Categories</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_CATEGORIES.map((cat) => (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      className={`px-3 py-1.5 rounded-full text-xs border transition ${
                        allowedCategories.includes(cat)
                          ? 'bg-[var(--forest)] text-white border-[var(--forest)]'
                          : 'bg-white text-[var(--muted)] border-[var(--line)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <Button type="submit" variant="primary" loading={saving}>Save Emergency Protocol</Button>
            </form>
          </Card>

          <Card className="p-6">
            <h2 className="font-display font-bold text-lg mb-3 flex items-center gap-2">
              <Clock className="h-5 w-5 text-[var(--forest)]" /> Incoming Requests
            </h2>
            {requests.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No emergency access requests recorded.</p>
            ) : (
              <div className="space-y-3">
                {requests.map((r) => (
                  <div key={r._id} className="p-4 rounded-xl border border-[var(--line)] bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold">{r.nomineeEmail} <span className="ml-2 text-[10px] px-2 py-0.5 rounded bg-[#eef1eb]">{r.status}</span></p>
                      <p className="text-xs text-[var(--muted)] mt-1">{r.reason} • Unlocks: {new Date(r.unlockAt).toLocaleString()}</p>
                    </div>
                    {r.status === 'PENDING_COOLDOWN' && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="secondary" icon={Ban} onClick={() => handleCancel(r._id)}>I'm Safe (Cancel)</Button>
                        <Button size="sm" variant="primary" icon={Check} onClick={() => handleApprove(r._id)}>Approve Now</Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Nominee Request & Unlock Portal */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="p-6">
          <h3 className="font-display font-bold text-base mb-3">Nominee: Initiate Emergency Request</h3>
          <form onSubmit={submitNomineeRequest} className="space-y-3">
            <input required type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} placeholder="Vault owner email" className="w-full px-3 py-2 border rounded-lg text-sm" />
            <input required type="email" value={reqNomineeEmail} onChange={(e) => setReqNomineeEmail(e.target.value)} placeholder="Your registered nominee email" className="w-full px-3 py-2 border rounded-lg text-sm" />
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (e.g., hospitalization)" className="w-full px-3 py-2 border rounded-lg text-sm" />
            <Button type="submit" variant="secondary" className="w-full">Start Cooldown Timer</Button>
          </form>
        </Card>

        <Card className="p-6">
          <h3 className="font-display font-bold text-base mb-3 flex items-center gap-2">
            <Unlock className="h-4 w-4 text-[var(--forest)]" /> Nominee: Unlock With Token
          </h3>
          <form onSubmit={handleUnlock} className="space-y-3">
            <input required value={unlockToken} onChange={(e) => setUnlockToken(e.target.value)} placeholder="Paste emergency unlock token..." className="w-full px-3 py-2 border rounded-lg text-sm font-mono" />
            <Button type="submit" variant="primary" className="w-full">Access Permitted Records</Button>
          </form>
          {unlockedDocs.length > 0 && (
            <div className="mt-4 space-y-2">
              {unlockedDocs.map((d) => (
                <div key={d.id} className="p-3 border rounded-lg flex items-center justify-between text-xs bg-white">
                  <div>
                    <p className="font-bold">{d.name}</p>
                    <p className="text-[var(--muted)]">{d.category}</p>
                  </div>
                  <a href={apiUrl(d.fileUrl)} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" variant="secondary" icon={Download}>Open</Button>
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );

  return publicMode ? <div className="min-h-screen bg-[#f4f1e9] p-6 max-w-4xl mx-auto">{content}</div> : content;
};

export default EmergencyAccess;
