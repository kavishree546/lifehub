import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { 
  ShieldCheck, 
  FolderIcon, 
  Clock, 
  CreditCard, 
  Sparkles, 
  ArrowRight,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const Dashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const fetchDashboardData = async () => {
    try {
      const res = await axios.get('/api/dashboard');
      if (res.data.success) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching dashboard stats:', err.message);
      setError('Failed to aggregate dashboard records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="relative w-12 h-12">
          <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20"></div>
          <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-indigo-500 animate-spin"></div>
        </div>
        <p className="mt-4 text-slate-400 font-display text-sm">Aggregating life index metrics...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium">
        {error || 'No dashboard records could be parsed.'}
      </div>
    );
  }

  const { healthScore, insights, alerts = [], summary, recentUploads, upcomingDeadlines } = data;

  // Compute color for health score
  const getScoreColor = (score) => {
    if (score >= 80) return 'text-emerald-400 stroke-emerald-500';
    if (score >= 60) return 'text-amber-400 stroke-amber-500';
    return 'text-rose-400 stroke-rose-500';
  };

  // Radial math for the health gauge
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (healthScore.overall / 100) * circumference;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Workspace header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between space-y-5 md:space-y-0">
        <div>
          <p className="text-xs font-display font-bold uppercase tracking-[0.2em] text-[var(--forest)] mb-3">
            Personal records / overview
          </p>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-white tracking-tight">
            Everything important, in one place.
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Welcome back, {user?.email.split('@')[0]}. Here is the state of your vault today.
          </p>
        </div>
        <Link to="/vault">
          <Button variant="primary" icon={FolderIcon}>
            Open Vault
          </Button>
        </Link>
      </div>

      {/* Proactive AI Alert Center */}
      {alerts.length > 0 && (
        <Card className="border-rose-500/20 bg-rose-950/5 shadow-2xl p-6 transition-all duration-305">
          <div className="flex items-center space-x-2.5 text-rose-450 mb-4">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-450 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500"></span>
            </span>
            <h3 className="font-display font-extrabold text-sm uppercase tracking-wider text-rose-300">
              Needs attention
            </h3>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Attention List */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-3">Your LifeHub Needs Attention</p>
              <ul className="space-y-3">
                {alerts.map((alert) => (
                  <li key={alert.id} className="flex items-start text-xs text-slate-200">
                    <AlertCircle className={`h-4.5 w-4.5 mr-2.5 shrink-0 mt-0.5 ${alert.priority === 'High' ? 'text-rose-450' : 'text-amber-400'}`} />
                    <span>{alert.message}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Recommended Actions */}
            <div className="border-t md:border-t-0 md:border-l border-slate-850 pt-5 md:pt-0 md:pl-6">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-3">Recommended Actions</p>
              <div className="flex flex-col gap-2.5">
                {alerts.map((alert) => (
                  <Link 
                    key={alert.id} 
                    to={alert.link}
                    className="inline-flex items-center justify-between text-xs text-indigo-400 hover:text-indigo-300 font-semibold bg-slate-900/60 hover:bg-slate-900/90 border border-slate-850 px-4 py-2.5 rounded-xl transition-all"
                  >
                    <span>{alert.action}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Primary widgets layout: Health Score and Stats summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Digital Health Score Gauge */}
        <Card className="flex flex-col items-center text-center justify-center p-8 border-indigo-500/5 shadow-xl shadow-indigo-950/10">
          <h3 className="font-display font-bold text-sm text-slate-400 uppercase tracking-wider mb-6">
            Vault health
          </h3>
          
          <div className="relative flex items-center justify-center h-36 w-36 mb-6">
            {/* SVG circle meter */}
            <svg className="w-full h-full transform -rotate-90">
              <circle
                cx="72"
                cy="72"
                r={radius}
                className="stroke-slate-800 fill-transparent"
                strokeWidth="10"
              />
              <circle
                cx="72"
                cy="72"
                r={radius}
                className={`fill-transparent transition-all duration-1000 ease-out ${getScoreColor(healthScore.overall)}`}
                strokeWidth="10"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute text-center">
              <span className="text-4xl font-display font-extrabold text-white">
                {healthScore.overall}
              </span>
              <span className="text-slate-500 text-xs block mt-0.5">/ 100</span>
            </div>
          </div>

          {/* Core rating Breakdown */}
          <div className="w-full grid grid-cols-3 gap-2 border-t border-slate-850 pt-5 text-center">
            <div>
              <p className="text-[10px] uppercase font-semibold text-slate-500">Security</p>
              <p className="text-sm font-bold text-indigo-400 mt-1">{healthScore.security}</p>
            </div>
            <div className="border-x border-slate-850">
              <p className="text-[10px] uppercase font-semibold text-slate-500">Docs</p>
              <p className="text-sm font-bold text-violet-400 mt-1">{healthScore.documentation}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase font-semibold text-slate-500">Financial</p>
              <p className="text-sm font-bold text-amber-400 mt-1">{healthScore.financial}</p>
            </div>
          </div>
        </Card>

        {/* Stats grid widget */}
        <div className="lg:col-span-2 grid grid-cols-2 gap-4">
          <Card className="flex flex-col justify-between border-slate-800 hover:border-indigo-500/10 transition-colors">
            <div className="flex items-center justify-between text-indigo-400">
              <FolderIcon className="h-5 w-5" />
              <span className="text-[10px] font-semibold bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded-full">Total</span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-display font-extrabold text-white">{summary.documentsUploaded}</p>
              <p className="text-xs text-slate-500 mt-1">Documents Saved</p>
            </div>
          </Card>

          <Card className="flex flex-col justify-between border-slate-800 hover:border-indigo-500/10 transition-colors">
            <div className="flex items-center justify-between text-amber-400">
              <AlertCircle className="h-5 w-5" />
              {summary.documentsExpiringSoon > 0 && (
                <span className="text-[10px] font-semibold bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded-full">Alert</span>
              )}
            </div>
            <div className="mt-4">
              <p className="text-3xl font-display font-extrabold text-white">{summary.documentsExpiringSoon}</p>
              <p className="text-xs text-slate-500 mt-1">Expiring Soon</p>
            </div>
          </Card>

          <Card className="flex flex-col justify-between border-slate-800 hover:border-indigo-500/10 transition-colors">
            <div className="flex items-center justify-between text-emerald-400">
              <CreditCard className="h-5 w-5" />
            </div>
            <div className="mt-4">
              <p className="text-3xl font-display font-extrabold text-white">{summary.upcomingPayments}</p>
              <p className="text-xs text-slate-500 mt-1">Upcoming Payments</p>
            </div>
          </Card>

          <Card className="flex flex-col justify-between border-slate-800 hover:border-indigo-500/10 transition-colors">
            <div className="flex items-center justify-between text-violet-400">
              <Clock className="h-5 w-5" />
            </div>
            <div className="mt-4">
              <p className="text-3xl font-display font-extrabold text-white">{summary.activeReminders}</p>
              <p className="text-xs text-slate-500 mt-1">Active Reminders</p>
            </div>
          </Card>
        </div>
      </div>

      {/* AI Insights & Recommendations */}
      <Card className="p-6 border-indigo-500/10 glow-indigo">
        <div className="flex items-center space-x-2 text-indigo-400 mb-4">
          <Sparkles className="h-5 w-5" />
          <h3 className="font-display font-extrabold text-base text-slate-100">Notes from your vault</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {insights.map((insight, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-slate-900/60 border border-slate-850 flex items-start space-x-3 text-xs leading-relaxed text-slate-300">
              <div className="h-2 w-2 rounded-full bg-indigo-500 mt-1.5 shrink-0"></div>
              <p>{insight}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Bottom Layout: Recent Uploads & Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Recent Uploads list */}
        <Card className="border-slate-800">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-display font-extrabold text-lg text-slate-100">Recent Uploads</h3>
            <Link to="/vault" className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 inline-flex items-center transition-colors">
              View all <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </div>
          {recentUploads.length === 0 ? (
            <div className="text-center py-10 text-slate-500 text-sm font-display">
              No documents uploaded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-850">
              {recentUploads.map((doc) => (
                <div 
                  key={doc._id} 
                  className="py-3.5 flex items-center justify-between group hover:bg-slate-900/10 px-1 transition-colors cursor-pointer"
                  onClick={() => navigate(`/documents/${doc._id}`)}
                >
                  <div className="flex items-center space-x-3 truncate">
                    <div className="h-9 w-9 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center shrink-0">
                      <FolderIcon className="h-4 w-4" />
                    </div>
                    <div className="truncate">
                      <p className="text-sm font-semibold text-slate-200 truncate group-hover:text-indigo-400 transition-colors">
                        {doc.name}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {doc.category} • Uploaded {new Date(doc.uploadDate).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    {doc.processingStatus !== 'completed' ? (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize
                        ${doc.processingStatus === 'pending' || doc.processingStatus === 'processing' 
                          ? 'bg-amber-500/10 text-amber-400' 
                          : 'bg-red-500/10 text-red-400'
                        }
                      `}>
                        {doc.processingStatus}
                      </span>
                    ) : (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full
                        ${doc.status === 'Active' ? 'bg-emerald-500/10 text-emerald-400' : ''}
                        ${doc.status === 'Expiring' ? 'bg-amber-500/10 text-amber-400' : ''}
                        ${doc.status === 'Expired' ? 'bg-rose-500/10 text-rose-400' : ''}
                      `}>
                        {doc.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Upcoming Deadlines list */}
        <Card className="border-slate-800">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-display font-extrabold text-lg text-slate-100">Upcoming Deadlines</h3>
            <Link to="/reminders" className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 inline-flex items-center transition-colors">
              Alerts <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <div className="text-center py-10 text-slate-500 text-sm font-display">
              No upcoming deadlines in sight!
            </div>
          ) : (
            <div className="space-y-3.5">
              {upcomingDeadlines.map((rem) => {
                const isOverdue = new Date(rem.dueDate) < new Date();
                return (
                  <div 
                    key={rem._id} 
                    className="p-3.5 rounded-xl bg-slate-900/40 border border-slate-850 flex items-center justify-between"
                  >
                    <div>
                      <h4 className="text-sm font-semibold text-slate-200">{rem.title}</h4>
                      <p className="text-[10px] text-slate-500 mt-1 capitalize">
                        Type: {rem.type.replace('Renewal', 'Renewal Alert').replace('Expiry', 'Expiry Alert')}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className={`text-xs font-bold ${isOverdue ? 'text-red-400' : 'text-slate-300'}`}>
                        {new Date(rem.dueDate).toLocaleDateString()}
                      </p>
                      <p className="text-[9px] text-slate-500 mt-0.5">
                        {isOverdue ? 'Overdue!' : 'Due Date'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

      </div>
    </div>
  );
};

export default Dashboard;
