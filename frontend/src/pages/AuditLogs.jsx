import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { ShieldAlert, RefreshCw, Terminal, Eye, Users } from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const AuditLogs = () => {
  const { user } = useAuth();
  
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chainReport, setChainReport] = useState(null);
  const [verifying, setVerifying] = useState(false);

  const verifyChain = async () => {
    setVerifying(true);
    try {
      const res = await axios.get('/api/auth/audit-logs/verify');
      if (res.data.success) setChainReport(res.data.report);
    } catch (err) {
      setChainReport({ valid: false, reason: err.response?.data?.message || 'Verification failed' });
    } finally {
      setVerifying(false);
    }
  };

  const fetchLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get('/api/auth/audit-logs');
      if (res.data.success) {
        setLogs(res.data.logs);
      }
    } catch (err) {
      console.error('Error fetching audit logs:', err.message);
      setError(err.response?.data?.message || 'Access Denied: Only administrators can query system security logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.role === 'admin') {
      fetchLogs();
    } else {
      setLoading(false);
      setError('Access Denied: Administrative permissions required.');
    }
  }, [user]);

  if (user && user.role !== 'admin') {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
        Access Denied: Administrative permissions required.
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-3xl font-display font-extrabold text-white tracking-tight flex items-center space-x-2">
            <ShieldAlert className="h-7 w-7 text-indigo-400" />
            <span>Audit & Security Logs</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Track logins, document updates, deletions, and administrative actions.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={verifyChain} loading={verifying}>
            Verify Hash Chain
          </Button>
          <Button variant="secondary" icon={RefreshCw} onClick={fetchLogs} loading={loading}>
            Refresh Logs
          </Button>
        </div>
      </div>

      {chainReport && (
        <div className={`p-4 rounded-xl border text-xs font-medium ${chainReport.valid ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          {chainReport.valid ? `VERIFIED: ${chainReport.message}` : `TAMPER ALERT: ${chainReport.reason}`}
        </div>
      )}

      {error && (
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
          {error}
        </div>
      )}

      {!error && (
        <Card className="border-slate-800 p-0 overflow-hidden shadow-xl">
          {loading ? (
            <div className="text-center py-20">
              <div className="relative w-12 h-12 mx-auto">
                <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20"></div>
                <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-indigo-500 animate-spin"></div>
              </div>
              <p className="mt-4 text-slate-400 font-display text-sm">Querying system audits...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="text-center py-16 text-slate-500 font-display text-sm">
              No audit logs recorded in system.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-850 text-left text-xs text-slate-350">
                <thead className="bg-slate-900/60 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-4">Timestamp</th>
                    <th className="px-6 py-4">User</th>
                    <th className="px-6 py-4">Action Event</th>
                    <th className="px-6 py-4">IP Address</th>
                    <th className="px-6 py-4 hidden md:table-cell">Client Agent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850 bg-transparent font-sans">
                  {logs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-900/10 transition-colors">
                      <td className="px-6 py-3.5 whitespace-nowrap text-slate-400 font-mono text-[10px]">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap font-medium text-slate-300">
                        {log.user ? (
                          <span className="flex items-center space-x-1.5">
                            <Users className="h-3.5 w-3.5 text-indigo-400" />
                            <span>{log.user.email}</span>
                          </span>
                        ) : (
                          <span className="text-slate-500 italic">System / Anon</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold border
                          ${log.action.includes('SUCCESS') || log.action.includes('VERIFIED')
                            ? 'bg-emerald-500/5 text-emerald-400 border-emerald-500/10'
                            : log.action.includes('FAILED')
                            ? 'bg-rose-500/5 text-rose-400 border-rose-500/10'
                            : 'bg-indigo-500/5 text-indigo-400 border-indigo-500/10'
                          }
                        `}>
                          <Terminal className="h-3 w-3 mr-1" />
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-slate-400 font-mono">
                        {log.ipAddress || '127.0.0.1'}
                      </td>
                      <td className="px-6 py-3.5 max-w-xs truncate hidden md:table-cell text-slate-500 font-display">
                        {log.userAgent || 'Unknown'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

    </div>
  );
};

export default AuditLogs;
