// frontend/src/components/layout/Navbar.tsx — الشريط العلويّ للوحة
//
// عنوان الشاشة، ورابط «واجهتي» ليرى التاجر ما يراه زبونه بنقرة، والإشعارات
// والحساب. زجاجيٌّ لاصق فيبقى العنوان ظاهراً مع التمرير.

import React from 'react';
import { Link } from 'react-router-dom';
import { IoMenu, IoMoonOutline, IoOpenOutline, IoSunnyOutline } from 'react-icons/io5';
import NotificationBell from '@/components/NotificationBell';
import { useAuth } from '../../hooks/useAuth';
import { useBusinessSummary } from '../../hooks/useBusinessSummary';
import { setDashTheme, useDashTheme } from '../../hooks/useDashTheme';

interface NavbarProps {
  onMenuOpen?: () => void;
  title?: string;
}

const BELL_COLORS = {
  card: 'rgb(var(--c-card))',
  surf: 'rgb(var(--c-surf))',
  accent: 'rgb(var(--c-accent))',
  bg: 'rgb(var(--c-bg))',
  text: 'rgb(var(--c-text))',
  muted: 'rgb(var(--c-muted))',
  border: 'rgba(var(--c-text), 0.10)'
};

const Navbar: React.FC<NavbarProps> = ({ onMenuOpen, title }) => {
  const { user } = useAuth();
  const { data: business } = useBusinessSummary();
  const { mode } = useDashTheme();
  const isDark = mode === 'dark';

  return (
    <header className="ss-top">
      <button type="button" className="ss-icon-btn ss-top-menu" onClick={onMenuOpen} aria-label="فتح القائمة">
        <IoMenu size={21} />
      </button>

      <h1 className="ss-top-title">{title}</h1>

      {business?.publicUrl && (
        <a href={business.publicUrl} target="_blank" rel="noreferrer" className="ss-top-store" aria-label="فتح واجهتي في نافذة جديدة">
          <IoOpenOutline size={18} aria-hidden="true" />
          <span>{business.type === 'restaurant' ? 'قائمتي' : 'متجري'}</span>
        </a>
      )}

      <button
        type="button"
        className="ss-icon-btn"
        onClick={() => setDashTheme(isDark ? 'light' : 'dark')}
        aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
        title={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
      >
        {isDark ? <IoSunnyOutline size={19} aria-hidden="true" /> : <IoMoonOutline size={18} aria-hidden="true" />}
      </button>

      <NotificationBell colors={BELL_COLORS} />

      <Link to="/profile" className="ss-top-user" aria-label="حسابي" title={user?.name || ''}>
        {(user?.name || 'U').charAt(0).toUpperCase()}
      </Link>
    </header>
  );
};

export default Navbar;
