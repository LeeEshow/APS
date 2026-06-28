import React from 'react';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import './AppLayout.css';

interface NavigationItem {
  id: string;
  label: string;
  icon: string;
}

interface AppLayoutProps {
  children: React.ReactNode;
  activeTab: string;
  onTabChange: (tabId: string) => void;
  pageTitle?: string;
  pageSubtitle?: string;
}

const iconMap: Record<string, React.ReactNode> = {
  schedule: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  ),
  bom: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  ),
  inventory: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="21 8 21 21 3 21 3 8" />
      <rect x="1" y="3" width="22" height="5" />
      <line x1="10" y1="12" x2="14" y2="12" />
    </svg>
  ),
  so: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  ),
  lines: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
};

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  activeTab,
  onTabChange,
  pageTitle,
  pageSubtitle,
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useLocalStorage<boolean>('scheduling:sidebarCollapsed', false);

  const navigationItems: NavigationItem[] = [
    { id: 'schedule', label: '排程看板 Board', icon: '' },
    { id: 'bom', label: 'BOM 物料清單', icon: '' },
    { id: 'inventory', label: '即時與在途庫存', icon: '' },
    { id: 'so', label: '出貨需求單 SO', icon: '' },
    { id: 'lines', label: '排程基礎設定', icon: '' },
  ];

  return (
    <div className="app-layout">
      {/* Header */}
      <header className="app-header" style={{ viewTransitionName: 'site-header' }}>
        <div className="header-brand">
          {/* Collapse/Expand Sidebar Toggle Button */}
          <button
            type="button"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="sidebar-toggle-btn"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
              padding: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 'var(--radius-md)',
            }}
            title={isSidebarCollapsed ? "展開選單" : "收合選單"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18" />
              {isSidebarCollapsed ? (
                <path d="M14 9l3 3-3 3" />
              ) : (
                <path d="M15 15l-3-3 3-3" />
              )}
            </svg>
          </button>

          {pageTitle && (
            <>
              <div style={{ width: 1, height: 20, backgroundColor: 'var(--border-subtle)', flexShrink: 0 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                  {pageTitle}
                </span>
                {pageSubtitle && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.3 }}>
                    {pageSubtitle}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div id="header-portal" style={{ flex: 1, display: 'flex', justifyContent: 'flex-end', padding: '0 var(--spacing-4)', minWidth: 0, overflow: 'visible' }} />
      </header>

      {/* Workspace */}
      <div className="app-workspace">
        {/* Sidebar */}
        <aside className={`app-sidebar ${isSidebarCollapsed ? 'collapsed' : ''}`} style={{ viewTransitionName: 'site-sidebar' }}>
          <ul className="sidebar-nav">
            {navigationItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`nav-link ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => onTabChange(item.id)}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'none',
                    textAlign: 'left',
                  }}
                >
                  <span className="nav-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>{iconMap[item.id]}</span>
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Main Content Area */}
        <main className="app-main">
          <div className="app-content">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
