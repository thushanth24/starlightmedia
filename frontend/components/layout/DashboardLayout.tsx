import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import Sidebar from '../ui/Sidebar';
import { useAuth } from '../../hooks/useAuth';

const DashboardLayout: React.FC = () => {
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen bg-gray-100 overflow-hidden">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="bg-white shadow-sm px-4 py-3 sm:p-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            className="md:hidden p-2 -ml-1 rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          >
            <Menu size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold text-gray-800 truncate">Dashboard</h1>
            <p className="text-xs sm:text-sm text-gray-500 truncate">Welcome, {user?.name} ({user?.role})</p>
          </div>
        </header>
        <main className="flex-1 overflow-x-hidden overflow-y-auto bg-gray-100 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;