import { useEffect, useRef, useState } from 'react';
import { Bell, CircleHelp, Globe2, LogOut, Search } from 'lucide-react';
import { timeZoneLabel } from '../lib/format';
import type { User } from '../types';
import { Avatar } from './Avatar';

interface TopBarProps {
  user: User;
  filter: string;
  onFilterChange: (value: string) => void;
  onSignOut: () => void;
}

export function TopBar({
  user,
  filter,
  onFilterChange,
  onSignOut,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [menuOpen]);

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="brand-mark" aria-hidden="true">
          G
        </span>
        <span className="brand-name">Gradual Community</span>
      </div>

      <div className="topbar__actions">
        <label className="topbar__search">
          <Search size={15} aria-hidden="true" />
          <input
            value={filter}
            onChange={(event) => onFilterChange(event.target.value)}
            placeholder="Search"
            aria-label="Search conversations"
          />
        </label>

        <span className="topbar__timezone">
          <Globe2 size={15} aria-hidden="true" />
          {timeZoneLabel()}
        </span>

        <button
          type="button"
          className="icon-button topbar__icon"
          aria-label="Notifications"
        >
          <Bell size={18} />
          <span className="topbar__dot" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="icon-button topbar__icon"
          aria-label="Help"
        >
          <CircleHelp size={18} />
        </button>

        <div className="account" ref={accountRef}>
          <button
            type="button"
            className="account__trigger"
            aria-label="Account menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Avatar user={user} size={34} />
            <span className="account__status" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div className="account__menu" role="menu">
              <div className="account__identity">
                <Avatar user={user} size={36} />
                <span>
                  <strong>{user.name}</strong>
                  <small>{user.title}</small>
                </span>
              </div>
              <button
                type="button"
                className="account__action"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
              >
                <LogOut size={15} />
                Switch account
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
