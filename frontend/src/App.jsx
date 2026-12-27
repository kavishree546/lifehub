import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';

import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';

import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import Dashboard from './pages/Dashboard';
import Vault from './pages/Vault';
import DocumentDetails from './pages/DocumentDetails';
import Chat from './pages/Chat';
import Reminders from './pages/Reminders';
import AuditLogs from './pages/AuditLogs';
import SharePortal from './pages/SharePortal';
import IdentityGraph from './pages/IdentityGraph';
import EmergencyAccess from './pages/EmergencyAccess';

class AppErrorBoundary extends React.Component {
  state = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('LifeHub render error:', error, errorInfo);
    this.setState({ errorMessage: error.message || 'Unknown render error' });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f4f1e9] text-[var(--ink)] flex items-center justify-center p-6">
          <div className="max-w-md border border-[var(--line)] bg-white rounded-lg p-6 text-center shadow-xl">
            <h1 className="font-display text-xl font-bold">This view could not load</h1>
            <p className="text-sm text-[#aab5ae] mt-2">{this.state.errorMessage}</p>
            <button className="mt-5 bg-[var(--coral)] text-white rounded-md px-4 py-2 text-sm font-semibold" onClick={() => window.location.reload()}>
              Reload LifeHub
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppLayout = ({ children }) => (
  <div className="min-h-screen bg-[#f4f1e9] text-[var(--ink)] flex flex-col">
    <Navbar />
    <div className="flex flex-1">
      <Sidebar />
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto max-h-[calc(100vh-4rem)]">
        <div className="max-w-6xl mx-auto animate-fade-in">
          {children}
        </div>
      </main>
    </div>
  </div>
);

function App() {
  return (
    <AppErrorBoundary>
      <Router>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/share/:token" element={<SharePortal />} />
            <Route path="/emergency-portal" element={<EmergencyAccess publicMode />} />

            <Route path="/" element={<ProtectedRoute><AppLayout><Dashboard /></AppLayout></ProtectedRoute>} />
            <Route path="/vault" element={<ProtectedRoute><AppLayout><Vault /></AppLayout></ProtectedRoute>} />
            <Route path="/documents/:id" element={<ProtectedRoute><AppLayout><DocumentDetails /></AppLayout></ProtectedRoute>} />
            <Route path="/identity" element={<ProtectedRoute><AppLayout><IdentityGraph /></AppLayout></ProtectedRoute>} />
            <Route path="/chat" element={<ProtectedRoute><AppLayout><Chat /></AppLayout></ProtectedRoute>} />
            <Route path="/reminders" element={<ProtectedRoute><AppLayout><Reminders /></AppLayout></ProtectedRoute>} />
            <Route path="/emergency" element={<ProtectedRoute><AppLayout><EmergencyAccess /></AppLayout></ProtectedRoute>} />
            <Route path="/audit-logs" element={<ProtectedRoute><AppLayout><AuditLogs /></AppLayout></ProtectedRoute>} />
          </Routes>
        </AuthProvider>
      </Router>
    </AppErrorBoundary>
  );
}

export default App;
