import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { fetchCategories } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import {
  LogIn, LogOut, LayoutDashboard, Menu, X,
  TrendingUp, Home, Search, ChevronDown, Rss,
} from 'lucide-react';
import { Category } from '../../types';
import logoUrl from '@/assets/logo.jpg';


const C = {
  crimson:   '#D50920',
  crimsonDk: '#AD071A',
  dark:      '#030B18',
  nav:       '#061326',
  navBorder: '#2C2C2C',
};

type CategoryNode = Category & { children: CategoryNode[] };

const buildCategoryTree = (items: Category[]): CategoryNode[] => {
  if (!items?.length) return [];
  const map = new Map<string, CategoryNode>();
  items.forEach(i => map.set(i.id, { ...i, children: [] }));
  const roots: CategoryNode[] = [];
  items.forEach(i => {
    const node = map.get(i.id)!;
    const pid = i.parentCategoryId ?? null;
    if (pid && map.has(pid)) map.get(pid)!.children.push(node);
    else roots.push(node);
  });
  const compareHeaderOrder = (a: Category, b: Category) =>
    (a.headerOrder ?? Number.MAX_VALUE) - (b.headerOrder ?? Number.MAX_VALUE);

  map.forEach(node => node.children.sort(compareHeaderOrder));
  return roots.sort(compareHeaderOrder);
};

const Header: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen]     = useState(false);
  const [categories, setCategories]     = useState<Category[]>([]);
  const [searchTerm, setSearchTerm]     = useState('');
  const [searchOpen, setSearchOpen]     = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [expandedMobile, setExpandedMobile] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  const tree    = useMemo(() => buildCategoryTree(categories), [categories]);
  const visible = useMemo(() => tree.filter(c => c.showInHeader ?? true), [tree]);

  useEffect(() => {
    let alive = true;
    fetchCategories({ view: 'header' })
      .then(r => {
        const cats = Array.isArray(r) ? r as Category[] : ((r as any)?.categories ?? []);
        if (alive) setCategories(cats);
      })
      .catch(() => alive && setCategories([]));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (!(e.target as Element)?.closest('.nav-dropdown')) setOpenDropdown(null);
    };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);

  useEffect(() => {
    setSearchTerm(new URLSearchParams(location.search).get('q') ?? '');
    setIsMenuOpen(false);
    setOpenDropdown(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (searchOpen) setTimeout(() => searchRef.current?.focus(), 50);
  }, [searchOpen]);

  const handleLogout = () => { logout(); navigate('/'); };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (q) { navigate(`/search?q=${encodeURIComponent(q)}`); setSearchOpen(false); setIsMenuOpen(false); }
  };


  const toggleDD = (e: React.MouseEvent | React.KeyboardEvent, id: string) => {
    e.preventDefault(); e.stopPropagation();
    setOpenDropdown(p => p === id ? null : id);
  };

  const isHome     = location.pathname === '/';
  const isTrending = location.pathname.startsWith('/trending');

  /* ── Desktop dropdown ── */
  const renderDD = (nodes: CategoryNode[], depth = 0): React.ReactNode =>
    nodes.map(c => {
      const active = location.pathname.startsWith(`/category/${c.slug}`);
      const pl = 16 + depth * 14;
      const open = openDropdown === c.id;
      if (c.children.length > 0) {
        return (
          <React.Fragment key={c.id}>
            <button
              type="button"
              onClick={e => toggleDD(e, c.id)}
              className={`flex w-full items-center justify-between py-2 pr-4 text-sm transition-colors ${
                open ? 'font-semibold' : 'text-gray-600 hover:text-gray-900'
              }`}
              style={{ paddingLeft: pl, color: open ? C.crimson : undefined }}
            >
              {c.name}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && renderDD(c.children, depth + 1)}
          </React.Fragment>
        );
      }
      return (
        <Link
          key={c.id}
          to={`/category/${c.slug}`}
          className={`block py-2 pr-4 text-sm transition-colors ${
            active ? 'font-semibold' : 'text-gray-600 hover:text-gray-900'
          }`}
          style={{ paddingLeft: pl, color: active ? C.crimson : undefined }}
          onClick={() => setOpenDropdown(null)}
        >
          {c.name}
        </Link>
      );
    });

  /* ── Mobile category tree ── */
  const renderMobile = (nodes: CategoryNode[], depth = 0): React.ReactNode =>
    nodes.map(n => {
      const active = location.pathname.startsWith(`/category/${n.slug}`);
      const ml = depth * 16;
      const exp = expandedMobile.includes(n.id);
      if (n.children.length > 0) {
        return (
          <div key={n.id} style={{ marginLeft: ml }}>
            <button
              type="button"
              onClick={() => setExpandedMobile(p => p.includes(n.id) ? p.filter(x => x !== n.id) : [...p, n.id])}
              className="flex w-full items-center justify-between px-5 py-3 text-sm font-medium transition-colors"
              style={{ color: '#9ca3af', borderBottom: `1px solid ${C.navBorder}` }}
            >
              {n.name}
              <ChevronDown className={`h-4 w-4 transition-transform ${exp ? 'rotate-180' : ''}`} />
            </button>
            {exp && renderMobile(n.children, depth + 1)}
          </div>
        );
      }
      return (
        <Link
          key={n.id}
          to={`/category/${n.slug}`}
          onClick={() => setIsMenuOpen(false)}
          className="block px-5 py-3 text-sm font-medium transition-colors"
          style={{
            marginLeft: ml,
            color: active ? C.crimson : '#9ca3af',
            borderBottom: `1px solid ${C.navBorder}`,
          }}
        >
          {n.name}
        </Link>
      );
    });

  return (
    <header className="site-header sticky top-0 z-50">

      {/* ── BRAND BAR ── */}
      <div className="brand-masthead" style={{ borderBottom: '1px solid #f0ede8' }}>
        <div className="container mx-auto px-4" style={{ height: '72px', display: 'flex', alignItems: 'center', gap: '1.5rem' }}>

          {/* Wordmark */}
          <Link to="/" className="brand-logo flex shrink-0 items-center">
            <img src={logoUrl} alt="Star Light Lanka Media" className="brand-logo-image" width={1600} height={533} />
          </Link>

          {/* Vertical rule */}
          <span className="hidden md:block shrink-0"
            style={{ width: '1px', height: '36px', backgroundColor: '#e5e7eb' }} />

          {/* Tagline — fills space between logo and actions */}
          <div className="broadcast-title" aria-label="Independent journalism in Tamil, for the world">
            <span className="broadcast-title-tagline">Independent journalism in Tamil, for the world.</span>
          </div>

          {/* Actions — pushed right */}
          <div className="ml-auto flex items-center gap-2">

            {/* Subscribe CTA */}
            <Link to="/subscribe"
              className="hidden items-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase text-gray-600 transition-colors hover:text-gray-900 lg:flex"
              style={{ border: '1px solid #e5e7eb', letterSpacing: '0.08em' }}>
              <Rss size={12} /> Subscribe
            </Link>

            {/* Vertical rule */}
            <span className="hidden shrink-0 lg:block" style={{ width: '1px', height: '24px', backgroundColor: '#e5e7eb' }} />

            {/* Search toggle */}
            <button
              type="button"
              onClick={() => setSearchOpen(p => !p)}
              aria-label="Search"
              aria-expanded={searchOpen}
              className="flex h-10 w-10 md:h-9 md:w-9 items-center justify-center text-gray-400 transition-colors hover:text-gray-900"
              style={{ border: '1px solid #e5e7eb' }}>
              <Search size={16} />
            </button>

            {user ? (
              <>
                <Link to="/dashboard/admin"
                  className="hidden md:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-600 transition-colors hover:text-gray-900"
                  style={{ border: '1px solid #e5e7eb' }}>
                  <LayoutDashboard size={13} /> Dashboard
                </Link>
                <button onClick={handleLogout}
                  className="hidden md:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white transition-colors"
                  style={{ backgroundColor: C.crimson }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = C.crimsonDk)}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = C.crimson)}>
                  <LogOut size={13} /> Sign out
                </button>
              </>
            ) : (
              <Link to="/login"
                className="hidden md:flex items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors"
                style={{ border: `1px solid ${C.crimson}`, color: C.crimson }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = C.crimson;
                  (e.currentTarget as HTMLElement).style.color = '#fff';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent';
                  (e.currentTarget as HTMLElement).style.color = C.crimson;
                }}>
                <LogIn size={13} /> Sign In
              </Link>
            )}

            {/* Mobile hamburger */}
            <button
              type="button"
              onClick={() => setIsMenuOpen(p => !p)}
              aria-label="Toggle menu" aria-expanded={isMenuOpen}
              className="flex h-10 w-10 items-center justify-center text-gray-600 transition-colors hover:text-gray-900 md:hidden"
              style={{ border: '1px solid #e5e7eb' }}>
              {isMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Expanding search row */}
        {searchOpen && (
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.12)' }}>
            <form onSubmit={onSearch} className="container mx-auto px-4 py-2.5 flex items-center gap-3">
              <Search size={15} className="shrink-0 text-gray-400" />
              <input
                ref={searchRef}
                type="search"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search articles, categories, topics…"
                className="flex-1 py-1.5 text-sm text-white placeholder-gray-400 outline-none bg-transparent"
              />
              <button type="button" onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="shrink-0 p-1 text-gray-400 transition-colors hover:text-white">
                <X size={15} />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* ── NAV BAR ── */}
      <nav
        style={{ backgroundColor: C.nav, borderTop: '3px solid #00AEE8' }}
        aria-label="Main navigation"
      >
        <div className="container mx-auto px-4">
          <div className="hidden items-center flex-wrap md:flex">

            {/* Trending */}
            <Link to="/trending"
              className="flex shrink-0 items-center gap-2 text-white font-black uppercase"
              style={{
                fontSize: '10px',
                letterSpacing: '0.15em',
                padding: '13px 18px',
                backgroundColor: isTrending ? '#00AEE8' : '#D50920',
                color: '#ffffff',
                marginRight: '4px',
              }}
              onMouseEnter={e => { if (!isTrending) (e.currentTarget as HTMLElement).style.backgroundColor = '#00AEE8'; }}
              onMouseLeave={e => { if (!isTrending) (e.currentTarget as HTMLElement).style.backgroundColor = '#D50920'; }}
            >
              <TrendingUp size={12} className="shrink-0" /> Trending
            </Link>

            {/* Divider */}
            <span style={{ width: '1px', height: '18px', backgroundColor: C.navBorder, margin: '0 2px' }} />

            {/* Home */}
            <NavItem to="/" active={isHome} crimson={C.crimson}>
              <Home size={12} className="shrink-0" /> Home
            </NavItem>

            {/* Divider */}
            <span style={{ width: '1px', height: '18px', backgroundColor: C.navBorder, margin: '0 2px' }} />

            {/* Categories */}
            {visible.map(cat => {
              const active = location.pathname.startsWith(`/category/${cat.slug}`);
              const open   = openDropdown === cat.id;

              if (!cat.children.length) {
                return (
                  <NavItem key={cat.id} to={`/category/${cat.slug}`} active={active} crimson={C.crimson}>
                    {cat.name}
                  </NavItem>
                );
              }

              return (
                <div key={cat.id} className="relative nav-dropdown">
                  <button
                    type="button"
                    onClick={e => toggleDD(e, cat.id)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggleDD(e, cat.id); }}
                    aria-haspopup="true" aria-expanded={open}
                    className="flex items-center gap-1.5"
                    style={{
                      padding: '13px 16px',
                      fontSize: '13px',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: active || open ? 'white' : '#d1d5db',
                      borderBottom: `2px solid ${active || open ? C.crimson : 'transparent'}`,
                      background: 'none',
                      border: 'none',
                      borderBottomWidth: '2px',
                      borderBottomStyle: 'solid',
                      borderBottomColor: active || open ? C.crimson : 'transparent',
                      cursor: 'pointer',
                      transition: 'color 0.15s',
                    }}
                    onMouseEnter={e => { if (!active && !open) (e.currentTarget as HTMLElement).style.color = 'white'; }}
                    onMouseLeave={e => { if (!active && !open) (e.currentTarget as HTMLElement).style.color = '#d1d5db'; }}
                  >
                    {cat.name}
                    <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>

                  {open && (
                    <div className="absolute left-0 top-full z-30 w-52 bg-white shadow-2xl"
                         style={{ border: '1px solid #e5e7eb', borderTop: `2px solid ${C.crimson}` }}>
                      <div className="py-1">{renderDD(cat.children)}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </nav>

      {/* ── MOBILE MENU ── */}
      {isMenuOpen && (
        <div className="md:hidden" style={{ backgroundColor: C.nav, maxHeight: 'calc(100vh - 68px)', overflowY: 'auto' }}>

          {/* Search */}
          <form onSubmit={onSearch} className="flex items-center gap-3 px-4 py-3"
            style={{ borderBottom: `1px solid ${C.navBorder}` }}>
            <Search size={15} className="shrink-0 text-gray-500" />
            <input
              type="search" value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search…"
              className="flex-1 py-1.5 text-sm text-white placeholder-gray-600 outline-none bg-transparent"
            />
          </form>

          {/* Trending */}
          <Link to="/trending" onClick={() => setIsMenuOpen(false)}
            className="flex items-center gap-2.5 px-5 py-3.5 font-semibold uppercase"
            style={{
              fontSize: '11px', letterSpacing: '0.12em',
              color: C.crimson, borderBottom: `1px solid ${C.navBorder}`,
              backgroundColor: 'rgba(0,174,232,0.07)',
            }}>
            <TrendingUp size={13} /> Trending
          </Link>

          {/* Home */}
          <Link to="/" onClick={() => setIsMenuOpen(false)}
            className="flex items-center gap-2.5 px-5 py-3.5 text-sm font-medium transition-colors"
            style={{
              color: isHome ? C.crimson : '#9ca3af',
              borderBottom: `1px solid ${C.navBorder}`,
            }}>
            <Home size={14} /> Home
          </Link>

          {renderMobile(visible)}

          {/* Auth & Subscribe */}
          <div className="p-4 flex flex-col gap-2" style={{ borderTop: `1px solid ${C.navBorder}` }}>
            <Link to="/subscribe" onClick={() => setIsMenuOpen(false)}
              className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold uppercase text-white transition-colors"
              style={{ border: '1px solid #374151', letterSpacing: '0.08em' }}>
              <Rss size={14} /> Subscribe
            </Link>
            {user ? (
              <>
                <Link to="/dashboard/admin" onClick={() => setIsMenuOpen(false)}
                  className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-gray-300 transition-colors hover:text-white"
                  style={{ border: `1px solid ${C.navBorder}` }}>
                  <LayoutDashboard size={14} /> Dashboard
                </Link>
                <button onClick={() => { handleLogout(); setIsMenuOpen(false); }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                  style={{ backgroundColor: C.crimson }}>
                  <LogOut size={14} /> Sign out
                </button>
              </>
            ) : (
              <Link to="/login" onClick={() => setIsMenuOpen(false)}
                className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition-colors"
                style={{ border: `1px solid ${C.crimson}`, color: C.crimson }}>
                <LogIn size={14} /> Sign In
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

/* ── Reusable nav link atom ── */
const NavItem: React.FC<{
  to: string; active: boolean; crimson: string; children: React.ReactNode;
}> = ({ to, active, crimson, children }) => (
  <Link
    to={to}
    className="flex items-center gap-1.5 transition-colors"
    style={{
      padding: '13px 16px',
      fontSize: '13px',
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      color: active ? 'white' : '#d1d5db',
      borderBottom: `2px solid ${active ? crimson : 'transparent'}`,
    }}
    onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.color = 'white'; }}
    onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.color = '#d1d5db'; }}
  >
    {children}
  </Link>
);

export default Header;
