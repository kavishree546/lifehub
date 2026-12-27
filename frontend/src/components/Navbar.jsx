import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Shield, LogOut } from 'lucide-react';
import Button from './UI/Button';

const Navbar = ({ onLogoutClick }) => {
  const { user, logout } = useAuth();

  return (
    <header className="h-[4.5rem] border-b border-[var(--line)] bg-[#f4f1e9]/95 backdrop-blur-md sticky top-0 z-30 px-5 sm:px-8 flex items-center justify-between">
      {/* Brand logo */}
      <div className="flex items-center space-x-3">
        <div className="h-9 w-9 rounded-md bg-[var(--forest)] flex items-center justify-center">
          <Shield className="h-4 w-4 text-[#f4f1e9]" />
        </div>
        <span className="font-display font-bold text-xl tracking-tight text-[var(--ink)]">
          LifeHub <span className="text-[var(--coral)]">AI</span>
        </span>
      </div>

      {/* Profile actions */}
      {user && (
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-3 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="h-7 w-7 rounded-md bg-[var(--coral)]/15 text-[var(--coral)] flex items-center justify-center font-display font-semibold text-xs uppercase">
              {user.email.charAt(0)}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-slate-200 truncate max-w-[120px]">{user.email}</p>
              <p className="text-[10px] text-slate-500 capitalize">{user.role}</p>
            </div>
          </div>
          
          <Button
            variant="ghost"
            size="sm"
            onClick={logout}
            icon={LogOut}
            className="hover:text-red-400 hover:bg-red-500/10 rounded-xl"
          >
            <span className="hidden md:inline">Sign Out</span>
          </Button>
        </div>
      )}
    </header>
  );
};

export default Navbar;
