import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  FolderLock,
  MessageSquareCode,
  Clock,
  ShieldAlert,
  GitBranch,
  HeartHandshake
} from 'lucide-react';

const Sidebar = () => {
  const { user } = useAuth();

  const links = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Digital Vault', path: '/vault', icon: FolderLock },
    { name: 'Identity Graph', path: '/identity', icon: GitBranch },
    { name: 'Assistant', path: '/chat', icon: MessageSquareCode },
    { name: 'Reminders', path: '/reminders', icon: Clock },
    { name: 'Emergency Switch', path: '/emergency', icon: HeartHandshake }
  ];

  if (user && user.role === 'admin') {
    links.push({ name: 'Audit Logs', path: '/audit-logs', icon: ShieldAlert });
  }

  return (
    <aside className="w-64 border-r border-[var(--line)] bg-[#eef1eb]/90 flex flex-col h-[calc(100vh-4.5rem)] sticky top-[4.5rem] shrink-0">
      <div className="flex-1 py-6 px-4 space-y-1.5 overflow-y-auto">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <NavLink
              key={link.path}
              to={link.path}
              className={({ isActive }) => `
                flex items-center space-x-3 px-4 py-3 rounded-md font-display font-medium text-sm transition-all duration-200
                ${isActive
                  ? 'bg-[var(--forest)] text-[#f4f1e9] border border-[var(--forest)]'
                  : 'text-[#61706b] hover:text-[var(--ink)] hover:bg-white/70 border border-transparent'
                }
              `}
            >
              <Icon className="h-4 w-4" />
              <span>{link.name}</span>
            </NavLink>
          );
        })}
      </div>

      <div className="p-4 border-t border-[var(--line)]">
        <p className="text-[10px] text-[var(--muted)] font-display uppercase tracking-[0.16em]">Encrypted Vault</p>
        <p className="text-[11px] text-slate-500 mt-1">AES-256-GCM • Privacy Firewall</p>
      </div>
    </aside>
  );
};

export default Sidebar;
