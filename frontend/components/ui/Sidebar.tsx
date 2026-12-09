import React from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { UserRole } from '../../types';
import {
  LayoutDashboard, Users, Tag, Newspaper, PenSquare, Home, LogOut, Bell, User as UserIcon, Star, UserRoundPen,
  BadgeDollarSign, Mails, Clock, X,
} from 'lucide-react';

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ isOpen = false, onClose }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const commonLinks = [
    { to: '/', icon: Home, text: 'Go to Site' },
  ];

  const adminLinks = [
    { to: '/dashboard/admin', icon: LayoutDashboard, text: 'Overview' },
    { to: '/dashboard/admin/users', icon: Users, text: 'User Management' },
    { to: '/dashboard/admin/authors', icon: UserRoundPen, text: 'Authors' },
    { to: '/dashboard/admin/articles', icon: Newspaper, text: 'All Articles' },
    { to: '/dashboard/editor/pending', icon: Clock, text: 'Pending Articles' },
    { to: '/dashboard/editor/create', icon: PenSquare, text: 'New Article' },
    { to: '/dashboard/admin/categories', icon: Tag, text: 'Categories' },
    { to: '/dashboard/admin/newsletter', icon: Mails, text: 'Newsletter' },
    { to: '/dashboard/admin/ads', icon: BadgeDollarSign, text: 'Advertisements' },
  ];

  const editorLinks = [
    { to: '/dashboard/editor', icon: LayoutDashboard, text: 'Overview' },
    { to: '/dashboard/editor/articles', icon: Newspaper, text: 'Manage Articles' },
    { to: '/dashboard/editor/pending', icon: Clock, text: 'Pending Articles' },
    { to: '/dashboard/editor/create', icon: PenSquare, text: 'New Article' },
    { to: '/dashboard/editor/featured', icon: Star, text: 'Featured Manager' },
  ];

  const authorLinks = [
    { to: '/dashboard/author', icon: Newspaper, text: 'My Articles' },
    { to: '/dashboard/author/create', icon: PenSquare, text: 'New Article' },
    { to: '/dashboard/author/notifications', icon: Bell, text: 'Notifications' },
    { to: '/dashboard/author/profile', icon: UserIcon, text: 'Profile Settings' },
  ];

  const getRoleLinks = () => {
    switch (user?.role) {
      case UserRole.ADMIN: return adminLinks;
      case UserRole.EDITOR: return editorLinks;
      case UserRole.AUTHOR: return authorLinks;
      default: return [];
    }
  };

  const roleLinks = getRoleLinks();

  const linkClass = 'flex items-center px-4 py-2 text-gray-300 rounded-lg hover:bg-gray-700 hover:text-white transition-colors';
  const activeLinkClass = 'bg-gray-700 text-white';

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-gray-800 text-white flex flex-col transform transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-gray-700 flex items-center justify-between gap-2">
          <Link to="/" onClick={onClose} className="text-xl sm:text-2xl font-bold text-white leading-tight">
            Star Light Lanka Media <span className="text-blue-400">Panel</span>
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className="md:hidden p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-gray-700"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <nav className="flex-1 px-2 py-4 space-y-2 overflow-y-auto">
          {roleLinks.map(link => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to.split('/').length <= 3}
              onClick={onClose}
              className={({ isActive }) => `${linkClass} ${isActive ? activeLinkClass : ''}`}
            >
              <link.icon className="h-5 w-5 mr-3 shrink-0" />
              {link.text}
            </NavLink>
          ))}
        </nav>
        <div className="px-2 py-4 border-t border-gray-700">
          {commonLinks.map(link => (
            <Link key={link.to} to={link.to} onClick={onClose} className={linkClass}>
              <link.icon className="h-5 w-5 mr-3 shrink-0" />
              {link.text}
            </Link>
          ))}
          <button
            onClick={() => { onClose?.(); handleLogout(); }}
            className={`${linkClass} w-full`}
          >
            <LogOut className="h-5 w-5 mr-3 shrink-0" />
            Logout
          </button>
        </div>
      </div>
    </>
  );
};

export default Sidebar;
