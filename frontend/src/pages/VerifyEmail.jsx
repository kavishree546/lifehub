import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { Shield, CheckCircle, AlertTriangle, ArrowRight } from 'lucide-react';
import Card from '../components/UI/Card';
import Button from '../components/UI/Button';

const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { checkAuthStatus } = useAuth();

  const [status, setStatus] = useState('verifying'); // verifying, success, error
  const [message, setMessage] = useState('');

  useEffect(() => {
    const verifyToken = async () => {
      if (!token) {
        setStatus('error');
        setMessage('Verification token is missing from the URL.');
        return;
      }

      try {
        const res = await axios.get(`/api/auth/verify-email?token=${token}`);
        if (res.data.success) {
          setStatus('success');
          setMessage(res.data.message || 'Your email has been verified!');
          // Trigger a silent status recheck so the UI updates
          checkAuthStatus();
        }
      } catch (err) {
        setStatus('error');
        setMessage(err.response?.data?.message || 'Verification link is invalid or expired.');
      }
    };

    verifyToken();
  }, [token]);

  return (
    <div className="min-h-screen bg-[#f4f1e9] flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 text-center">
        <div className="mx-auto h-12 w-12 rounded-md bg-[var(--forest)] flex items-center justify-center">
          <Shield className="h-6 w-6 text-[#f4f1e9]" />
        </div>
        <h2 className="mt-6 text-center text-3xl font-display font-extrabold text-white tracking-tight">
          Email Verification
        </h2>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        <Card className="shadow-2xl border-white/[0.03] text-center py-6">
          {status === 'verifying' && (
            <div className="space-y-4 py-4">
              <div className="relative w-12 h-12 mx-auto">
                <div className="absolute inset-0 rounded-full border-4 border-indigo-500/20"></div>
                <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 border-r-indigo-500 animate-spin"></div>
              </div>
              <p className="text-sm text-slate-400 font-display">Securing your profile credentials...</p>
            </div>
          )}

          {status === 'success' && (
            <div className="space-y-4 py-2">
              <div className="mx-auto h-12 w-12 rounded-full bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                <CheckCircle className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-100 font-display">Profile Verified!</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                {message}
              </p>
              <div className="pt-4">
                <Link to="/">
                  <Button variant="primary" className="w-full">
                    Go to Dashboard <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4 py-2">
              <div className="mx-auto h-12 w-12 rounded-full bg-red-500/15 flex items-center justify-center text-red-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-100 font-display">Verification Failed</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                {message}
              </p>
              <div className="pt-4">
                <Link to="/login">
                  <Button variant="secondary" className="w-full">
                    Return to Sign In
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default VerifyEmail;
