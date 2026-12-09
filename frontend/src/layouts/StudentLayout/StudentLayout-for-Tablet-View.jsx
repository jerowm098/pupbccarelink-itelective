import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';

import { studentPageTitle } from '../../utils/studentPortalNavigation';
import { useStudentBreadcrumbTabLabel } from '../../utils/studentBreadcrumb';

import StudentSidebar from './student-shell/StudentSidebar';
import StudentAccountMenu from './student-shell/StudentAccountMenu';
import StudentNotificationsMenu from './student-shell/StudentNotificationsMenu';
import './StudentLayout-for-Tablet-View.css';

/*
 * Tablet / desktop outer shell for the Student portal (viewport >= 768px).
 *
 * StudentLayout-for-Desktop-View picks between this shell and the mobile shell with a JS media
 * query, so only one shell is ever mounted. This component owns the
 * tablet-only chrome:
 *   - fixed sidebar (rendered via the shared StudentSidebar)
 *   - header with clinic status, alerts / theme / account (no page title —
 *     pages show their own headings)
 * The page content is injected through `children`; shared data and handlers
 * are passed down from StudentLayout-for-Desktop-View so logic is never duplicated.
 *
 * The tablet icon-rail (768-1099px) is handled purely in CSS.
 */
const StudentLayoutForTabletView = ({
  children,
  navItems,
  isActive,
  unreadCount,
  darkMode,
  toggleDarkMode,
}) => {
  const { pathname } = useLocation();
  const tabLabel = useStudentBreadcrumbTabLabel();

  /*
   * Collapsible sidebar state.
   *
   * DEFAULT depends on the active breakpoint (the "responsive trigger"):
   *   - Tablet widths (768-1099px) -> MINIMIZE: folded 76px icon rail
   *   - Desktop widths (>= 1100px) -> MAXIMIZE: full 198px sidebar with
   *     its contents visible
   * Crossing the 1099px breakpoint re-applies that breakpoint's default.
   * Within one breakpoint, the toggle button is the only thing that
   * changes the state.
   */
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 1099px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const tabletQuery = window.matchMedia('(max-width: 1099px)');
    const handleBreakpointChange = (event) => setSidebarCollapsed(event.matches);
    tabletQuery.addEventListener('change', handleBreakpointChange);
    return () => tabletQuery.removeEventListener('change', handleBreakpointChange);
  }, []);

  return (
    <>
      <StudentSidebar
        navItems={navItems}
        isActive={isActive}
        collapsed={sidebarCollapsed}
      />

      <div className="student-shell-body" data-route-scroll>
      {/* Header */}
      <header className="student-header">
        <div className="student-header-inner">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((value) => !value)}
              aria-controls="student-sidebar"
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
              title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              className="student-header-icon shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            {/* Breadcrumb, sitting on the header's bottom edge. */}
            <nav className="student-header-page student-breadcrumb" aria-label="Breadcrumb">
              <ol>
                <li><Link to="/student">Portal</Link></li>
                {tabLabel ? (
                  <>
                    <li>{studentPageTitle(pathname)}</li>
                    <li aria-current="page">{tabLabel}</li>
                  </>
                ) : (
                  <li aria-current="page">{studentPageTitle(pathname)}</li>
                )}
              </ol>
            </nav>
          </div>

          {/* Header actions */}
          <div className="student-header-actions">
            {/* Combined Notifications + Announcements drop-down */}
            <StudentNotificationsMenu unreadCount={unreadCount} />

            {/* User account: avatar button + dropdown */}
            <StudentAccountMenu variant="header" />
          </div>
        </div>
      </header>

      {children}
    </div>
    </>
  );
};

export default StudentLayoutForTabletView;
