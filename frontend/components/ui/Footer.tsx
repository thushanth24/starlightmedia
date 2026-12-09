import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { subscribeToNewsletter, fetchCategories } from '../../services/api';
import { Category } from '../../types';
import logoUrl from '@/assets/logo.jpg';


const CRIMSON    = '#D50920';
const CRIMSON_DK = '#AD071A';
const DARK       = '#000000';


const QUICK: [string, string][] = [
  ['About Us',          '/about'],
  ['Contact',           '/contact'],
  ['Advertise with Us', '/advertise'],
  ['Editorial Policy',  '/editorial-policy'],
  ['Privacy Policy',    '/privacy'],
  ['Terms of Service',  '/terms'],
];

const Footer: React.FC = () => {
  const [email, setEmail]           = useState('');
  const [isSubmitting, setSubmit]   = useState(false);
  const [message, setMessage]       = useState('');
  const [cats, setCats]             = useState<Category[]>([]);

  useEffect(() => {
    let alive = true;
    fetchCategories()
      .then(r => {
        const list = Array.isArray(r) ? r as Category[] : ((r as any)?.categories ?? []);
        // Prefer top-level, header-visible categories; fall back to any.
        const topLevel = list.filter(c => !c.parentCategoryId);
        const preferred = topLevel.filter(c => c.showInHeader ?? true);
        const pick = (preferred.length ? preferred : topLevel.length ? topLevel : list).slice(0, 6);
        if (alive) setCats(pick);
      })
      .catch(() => alive && setCats([]));
    return () => { alive = false; };
  }, []);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmit(true); setMessage('');
    try {
      await subscribeToNewsletter(email);
      setMessage("You're subscribed. Welcome aboard.");
      setEmail('');
    } catch {
      setMessage('Subscription failed. Please try again.');
    } finally { setSubmit(false); }
  };

  return (
    <footer className="broadcast-footer mt-10 sm:mt-16" style={{ backgroundColor: DARK, color: '#9ca3af', borderTop: '4px solid #00AEE8' }}>
      <div className="broadcast-footer-strip">
        <div className="container mx-auto px-4"><strong>STAR LIGHT LANKA MEDIA</strong><span>NEWS <i /> REPORTS <i /> UPDATES</span></div>
      </div>
      <div className="container mx-auto px-4 pt-10 pb-8 sm:pt-14 sm:pb-10">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 md:grid-cols-4">

          {/* Brand */}
          <div className="sm:col-span-2 md:col-span-1">
            <Link to="/" className="brand-logo brand-logo-footer mb-6 inline-flex items-center gap-3">
              <img src={logoUrl} alt="Star Light Lanka Media"
                className="brand-logo-image" width={1600} height={533} />
            </Link>
            <p className="mt-4 mb-6 text-sm leading-relaxed" style={{ color: '#9ca3af' }}>
              Independent Tamil journalism. Unbiased reporting on politics,
              business, sports, and culture from Sri Lanka and the world.
            </p>

          </div>

          {/* Company */}
          <div>
            <h4 className="mb-5 text-white font-black uppercase" style={{ fontSize: '10px', letterSpacing: '0.15em' }}>
              Company
            </h4>
            <ul className="space-y-3">
              {QUICK.map(([lbl, href]) => (
                <li key={href}>
                  <Link to={href} className="text-sm transition-colors hover:text-white" style={{ color: '#9ca3af' }}>
                    {lbl}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Categories */}
          <div>
            <h4 className="mb-5 text-white font-black uppercase" style={{ fontSize: '10px', letterSpacing: '0.15em' }}>
              Categories
            </h4>
            <ul className="space-y-3">
              {cats.map(cat => (
                <li key={cat.id}>
                  <Link to={`/category/${cat.slug}`} className="text-sm transition-colors hover:text-white" style={{ color: '#9ca3af' }}>
                    {cat.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Newsletter */}
          <div>
            <h4 className="mb-5 text-white font-black uppercase" style={{ fontSize: '10px', letterSpacing: '0.15em' }}>
              Newsletter
            </h4>
            <p className="mb-5 text-sm leading-relaxed" style={{ color: '#9ca3af' }}>
              Get the latest stories delivered to your inbox every morning.
            </p>
            <form onSubmit={handleSubscribe} className="space-y-2.5">
              <input
                type="email"
                placeholder="Your email address"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                disabled={isSubmitting}
                className="w-full px-4 py-2.5 text-sm text-white placeholder-gray-600 outline-none transition-colors disabled:opacity-50"
                style={{ backgroundColor: '#1a1a1a', border: '1px solid #374151' }}
                onFocus={e => (e.target.style.borderColor = CRIMSON)}
                onBlur={e => (e.target.style.borderColor = '#374151')}
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 brand-subscribe"
              >
                {isSubmitting ? 'Subscribing…' : <><span>Subscribe</span></>}
              </button>
            </form>
            {message && (
              <p className={`mt-2 text-xs ${message.includes('failed') ? 'text-red-400' : 'text-green-400'}`}>
                {message}
              </p>
            )}
            <Link to="/subscribe" className="mt-3 inline-block text-xs underline underline-offset-2 transition-colors hover:text-white"
              style={{ color: '#9ca3af' }}>
              More subscription options
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div style={{ borderTop: '1px solid #1f2937' }}>
        <div className="container mx-auto flex flex-col items-center justify-between gap-1.5 px-4 py-4 text-xs sm:flex-row"
          style={{ color: '#9ca3af' }}>
          <p>&copy; {new Date().getFullYear()} Star Light Lanka Media. All rights reserved.</p>
          <p>
            Developed by{' '}
            <a href="https://axzellin.com" target="_blank" rel="noopener noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-white"
              style={{ color: '#9ca3af' }}>
              axzell innovations
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
