import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellRing,
  Boxes,
  CalendarClock,
  Check,
  ChevronDown,
  ClipboardList,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Type,
  Users,
  X,
} from 'lucide-react';
import { Assets } from './components/Assets';
import { formatRelativeDate, OrgLogo } from './components/AssetIcons';
import { AuthScreen } from './components/AuthScreen';
import { BookingModal } from './components/BookingModal';
import { Bookings } from './components/Bookings';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Overview } from './components/Overview';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Reports } from './components/Reports';
import { AuditLogPage, UsersPage } from './components/UsersAndAudit';
import { HelpPage, SettingsPage } from './components/WorkspacePanels';
import {
  dispatchNewDeviceNotifications,
  enableDeviceAlerts,
  getNotificationPermissionState,
  isDeviceAlertsEnabled,
  seedSeenNotificationIds,
  setDeviceAlertsPreference,
  showDeviceNotification,
  type DevicePermissionState,
} from './services/deviceNotifications';
import { api, ApiError } from './services/mockApi';
import { useAppearance } from './services/preferences';
import type {
  AppNotification,
  Asset,
  AssetStatus,
  AuditEvent,
  AuthSession,
  Booking,
  BookingStatus,
  CreateAssetPayload,
  CreateBookingPayload,
  CreateDepartmentPayload,
  Department,
  InviteUserPayload,
  InviteUserResponse,
  UpdateUserPayload,
  User,
} from './types';

type NavTab =
  | 'overview'
  | 'bookings'
  | 'assets'
  | 'reports'
  | 'users'
  | 'audit'
  | 'settings'
  | 'help';

interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error';
}

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Overview',
  bookings: 'Bookings',
  assets: 'Asset Library',
  reports: 'Operational Insights',
  users: 'People, departments & access',
  audit: 'Audit log',
  settings: 'Settings',
  help: 'Help centre',
};

export default function App() {
  const { theme, setTheme, toggleTheme, fontId, setFontId, fontFeed } = useAppearance();
  const [session, setSession] = useState<AuthSession | null>(() => api.auth.getSession());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [assets, setAssets] = useState<Asset[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  // Mobile/OS device notification state
  const [deviceAlertPermission, setDeviceAlertPermission] = useState<DevicePermissionState>(() =>
    getNotificationPermissionState(),
  );
  const [deviceAlertsEnabled, setDeviceAlertsEnabled] = useState<boolean>(() =>
    isDeviceAlertsEnabled(),
  );

  // Filters passed via dashboard quick links
  const [bookingStatusPreset, setBookingStatusPreset] = useState<string>('all');
  const [bookingDatePreset, setBookingDatePreset] = useState<'all' | 'month' | 'overdue'>('all');
  const [bookingFilterVersion, setBookingFilterVersion] = useState(0);

  // Modals & Popovers
  const [bookingModalAssetId, setBookingModalAssetId] = useState<string | undefined>(undefined);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadWorkspaceData = useCallback(
    async (activeUser: User) => {
      setLoadingWorkspace(true);
      try {
        const isAdmin = activeUser.role === 'admin';
        const [assetsList, bookingsList, usersList, deptsList, notifList, auditList] =
          await Promise.all([
            api.assets.list(),
            api.bookings.list(),
            isAdmin ? api.users.list() : Promise.resolve([]),
            api.departments.list(),
            api.notifications.list(),
            isAdmin ? api.auditEvents.list() : Promise.resolve([]),
          ]);
        setAssets(assetsList);
        setBookings(bookingsList);
        setUsers(usersList);
        setDepartments(deptsList);
        setNotifications(notifList);
        setAuditEvents(auditList);
        await dispatchNewDeviceNotifications(activeUser.id, notifList);
      } catch (err) {
        pushToast(
          err instanceof ApiError ? err.message : 'Unable to refresh workspace data.',
          'error',
        );
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    if (session) {
      void loadWorkspaceData(session.user);
    }
  }, [session, loadWorkspaceData]);

  // Poll notifications periodically so User/Admin phones get live OS notification pop-ups
  useEffect(() => {
    if (!session) return;
    const activeUserId = session.user.id;
    const timer = window.setInterval(async () => {
      try {
        const freshList = await api.notifications.list();
        setNotifications(freshList);
        const arrived = await dispatchNewDeviceNotifications(activeUserId, freshList);
        if (arrived.length > 0) {
          pushToast(`${arrived[0].title}: ${arrived[0].message}`);
        }
      } catch {
        // Ignore transient offline poll failures
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [session, pushToast]);

  useEffect(() => {
    if (!showNotifPopover && !showProfileMenu && !mobileNavOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest('[data-header-popover]')) {
        setShowNotifPopover(false);
        setShowProfileMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifPopover(false);
        setShowProfileMenu(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifPopover, showProfileMenu, mobileNavOpen]);

  const handleSignOut = async () => {
    setShowProfileMenu(false);
    setShowNotifPopover(false);
    setMobileNavOpen(false);
    await api.auth.logout();
    setSession(null);
    setAssets([]);
    setBookings([]);
    setUsers([]);
    setDepartments([]);
    setNotifications([]);
    setAuditEvents([]);
    setActiveTab('overview');
  };

  const navigateTo = (
    tab: NavTab,
    filterPreset?: 'pending' | 'overdue',
  ) => {
    if (tab === 'bookings') {
      if (filterPreset === 'pending') {
        setBookingStatusPreset('Pending approval');
        setBookingDatePreset('all');
      } else if (filterPreset === 'overdue') {
        setBookingStatusPreset('all');
        setBookingDatePreset('overdue');
      } else {
        setBookingStatusPreset('all');
        setBookingDatePreset('all');
      }
      setBookingFilterVersion((v) => v + 1);
    }
    setActiveTab(tab);
    setMobileNavOpen(false);
    setShowNotifPopover(false);
    setShowProfileMenu(false);
  };

  const handleCreateBooking = async (payload: CreateBookingPayload) => {
    const created = await api.bookings.create(payload);
    pushToast(`Booking ${created.id} submitted for approval.`);
    if (session) await loadWorkspaceData(session.user);
  };

  const handleUpdateBookingStatus = async (
    id: string,
    status: BookingStatus,
    remarks?: string,
  ): Promise<boolean> => {
    try {
      await api.bookings.updateStatus(id, status, remarks);
      pushToast(`Booking ${id} marked ${status}.`);
      if (session) await loadWorkspaceData(session.user);
      return true;
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Action failed.', 'error');
      return false;
    }
  };

  const handleCreateAsset = async (payload: CreateAssetPayload) => {
    const created = await api.assets.create(payload);
    pushToast(`Added ${created.name} (${created.tag}) to inventory.`);
    if (session) await loadWorkspaceData(session.user);
  };

  const handleUpdateAsset = async (id: string, patch: { status: AssetStatus }) => {
    try {
      const updated = await api.assets.update(id, patch);
      pushToast(`${updated.name} status updated to ${updated.status}.`);
      if (session) await loadWorkspaceData(session.user);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to update asset.', 'error');
    }
  };

  const handleDeleteAsset = async (id: string): Promise<boolean> => {
    try {
      await api.assets.delete(id);
      pushToast('Removed asset from hospital inventory.');
      if (session) await loadWorkspaceData(session.user);
      return true;
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to delete asset.', 'error');
      return false;
    }
  };

  const handleInviteUser = async (payload: InviteUserPayload): Promise<InviteUserResponse> => {
    const res = await api.users.invite(payload);
    pushToast(res.message);
    if (session) await loadWorkspaceData(session.user);
    return res;
  };

  const handleResendVerification = async (id: string): Promise<InviteUserResponse> => {
    const res = await api.users.resendVerification(id);
    pushToast(res.message);
    if (session) await loadWorkspaceData(session.user);
    return res;
  };

  const handleUpdateUser = async (id: string, patch: UpdateUserPayload): Promise<boolean> => {
    try {
      const updated = await api.users.update(id, patch);
      pushToast(`Updated account for ${updated.name}.`);
      if (session) {
        if (updated.id === session.user.id) {
          setSession((prev) => (prev ? { ...prev, user: updated } : prev));
        }
        await loadWorkspaceData(updated.id === session.user.id ? updated : session.user);
      }
      return true;
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to update member.', 'error');
      return false;
    }
  };

  const handleDeleteUser = async (id: string): Promise<boolean> => {
    try {
      await api.users.delete(id);
      pushToast('Deleted user account.');
      if (session) await loadWorkspaceData(session.user);
      return true;
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to delete user.', 'error');
      return false;
    }
  };

  const handleCreateDepartment = async (payload: CreateDepartmentPayload) => {
    const created = await api.departments.create(payload);
    pushToast(`Added department "${created.name}".`);
    if (session) await loadWorkspaceData(session.user);
  };

  const handleDeleteDepartment = async (id: string) => {
    await api.departments.delete(id);
    pushToast('Deleted department.');
    if (session) await loadWorkspaceData(session.user);
  };

  const handleEnableDeviceAlerts = async () => {
    if (!session) return;
    const perm = await enableDeviceAlerts(session.user.id, notifications);
    setDeviceAlertPermission(perm);
    if (perm === 'granted') {
      setDeviceAlertsEnabled(true);
      pushToast('Phone & desktop notification pop-ups enabled.');
    } else if (perm === 'denied') {
      setDeviceAlertsEnabled(false);
      pushToast('Notification permission blocked in browser settings.', 'error');
    } else if (perm === 'unsupported') {
      pushToast('This browser does not support OS notification pop-ups.', 'error');
    }
  };

  const handleDisableDeviceAlerts = () => {
    setDeviceAlertsPreference(false);
    setDeviceAlertsEnabled(false);
    pushToast('Mobile notification pop-ups paused.');
  };

  const handleTestDeviceAlert = async () => {
    const sent = await showDeviceNotification('Uganda Martyrs Lubaga Hospital', {
      body: 'Test notification pop-up — your phone alerts are working properly.',
      tag: 'lubaga-test-alert',
    });
    if (sent) {
      pushToast('Test notification pop-up dispatched.');
    } else {
      pushToast('Unable to dispatch pop-up. Check browser notification permissions.', 'error');
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await api.notifications.markRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Failed to update notification.', 'error');
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await api.notifications.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      pushToast('All notifications marked read.');
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Failed to mark notifications.', 'error');
    }
  };

  if (!session) {
    return (
      <>
        <OfflineIndicator />
        <AuthScreen
          onAuthenticated={(newSession) => {
            seedSeenNotificationIds(newSession.user.id, []);
            setSession(newSession);
            pushToast(`Signed in as ${newSession.user.name}.`);
          }}
        />
      </>
    );
  }

  const currentUser = session.user;
  const activePortal = session.portal;
  const isAdminPortal = activePortal === 'admin' && currentUser.role === 'admin';
  const pendingCount = (
    isAdminPortal ? bookings : bookings.filter((b) => b.requesterId === currentUser.id)
  ).filter((b) => b.status === 'Pending approval').length;
  const pendingRegistrationsCount = isAdminPortal
    ? users.filter((u) => u.status === 'Pending' || u.approvalStatus === 'Pending').length
    : 0;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="af-shell">
      <div
        className={`af-drawer-backdrop ${mobileNavOpen ? 'open' : ''}`}
        onClick={() => setMobileNavOpen(false)}
      />

      <aside className={`af-sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div>
          <div className="af-brand">
            <OrgLogo size={40} />
            <div>
              <div className="af-brand-name">Uganda Martyrs</div>
              <div className="af-brand-sub">Lubaga Hospital</div>
            </div>
          </div>

          <div className="af-nav-group">
            <div className="af-nav-label">
              {isAdminPortal ? 'Admin Portal' : 'User Portal'}
            </div>
            <nav className="af-nav-list">
              <button
                type="button"
                className={`af-nav-item ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => navigateTo('overview')}
              >
                <span className="af-nav-item-left">
                  <LayoutDashboard size={17} />
                  <span>{isAdminPortal ? 'Overview' : 'My Dashboard'}</span>
                </span>
              </button>

              <button
                type="button"
                className={`af-nav-item ${activeTab === 'bookings' ? 'active' : ''}`}
                onClick={() => navigateTo('bookings')}
              >
                <span className="af-nav-item-left">
                  <CalendarClock size={17} />
                  <span>{isAdminPortal ? 'All Bookings' : 'My Bookings'}</span>
                </span>
                {pendingCount > 0 && <span className="af-nav-badge">{pendingCount}</span>}
              </button>

              <button
                type="button"
                className={`af-nav-item ${activeTab === 'assets' ? 'active' : ''}`}
                onClick={() => navigateTo('assets')}
              >
                <span className="af-nav-item-left">
                  <Boxes size={17} />
                  <span>{isAdminPortal ? 'Asset Library' : 'Asset Catalog'}</span>
                </span>
              </button>

              {isAdminPortal && (
                <button
                  type="button"
                  className={`af-nav-item ${activeTab === 'reports' ? 'active' : ''}`}
                  onClick={() => navigateTo('reports')}
                >
                  <span className="af-nav-item-left">
                    <BarChart3 size={17} />
                    <span>Operational Insights</span>
                  </span>
                </button>
              )}
            </nav>
          </div>

          {isAdminPortal && (
            <div className="af-nav-group">
              <div className="af-nav-label">Manage</div>
              <nav className="af-nav-list">
                <button
                  type="button"
                  className={`af-nav-item ${activeTab === 'users' ? 'active' : ''}`}
                  onClick={() => navigateTo('users')}
                >
                  <span className="af-nav-item-left">
                    <Users size={17} />
                    <span>People & access</span>
                  </span>
                  {pendingRegistrationsCount > 0 && (
                    <span className="af-nav-badge">{pendingRegistrationsCount}</span>
                  )}
                </button>

                <button
                  type="button"
                  className={`af-nav-item ${activeTab === 'audit' ? 'active' : ''}`}
                  onClick={() => navigateTo('audit')}
                >
                  <span className="af-nav-item-left">
                    <ClipboardList size={17} />
                    <span>Audit log</span>
                  </span>
                </button>
              </nav>
            </div>
          )}
        </div>

        <div className="af-sidebar-footer">
          <button
            type="button"
            className={`af-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => navigateTo('settings')}
          >
            <span className="af-nav-item-left">
              <Settings size={17} />
              <span>Settings</span>
            </span>
          </button>

          <button
            type="button"
            className={`af-nav-item ${activeTab === 'help' ? 'active' : ''}`}
            onClick={() => navigateTo('help')}
          >
            <span className="af-nav-item-left">
              <HelpCircle size={17} />
              <span>Help centre</span>
            </span>
          </button>
        </div>
      </aside>

      <div className="af-main">
        <OfflineIndicator />
        <header className="af-topbar">
          <div className="af-topbar-left">
            <button
              type="button"
              className="af-mobile-menu-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>

            <div className="af-breadcrumb">
              <span>{isAdminPortal ? 'Admin Portal' : 'User Portal'}</span>
              <span aria-hidden="true">/</span>
              <strong>{TAB_LABELS[activeTab]}</strong>
            </div>
          </div>

          <div className="af-topbar-right">
            <PWAInstallButton compact />

            <button
              type="button"
              className="af-icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              className="af-btn af-btn-teal af-btn-sm af-new-booking-btn"
              onClick={() => {
                setBookingModalAssetId(undefined);
                setShowBookingModal(true);
              }}
            >
              <Plus size={15} />
              <span className="af-new-booking-label">New booking</span>
            </button>

            <div className="af-popover-anchor" data-header-popover="true">
              <button
                type="button"
                className="af-icon-btn"
                aria-label="Notifications"
                onClick={() => {
                  setShowNotifPopover((prev) => !prev);
                  setShowProfileMenu(false);
                }}
              >
                <Bell size={17} />
                {unreadNotifCount > 0 && (
                  <span className="af-notif-count">{unreadNotifCount}</span>
                )}
              </button>

              {showNotifPopover && (
                <div className="af-popover" role="region" aria-label="Notifications">
                  <div className="af-popover-header">
                    <span className="af-popover-title">Notifications</span>
                    <div className="af-actions-row">
                      {!deviceAlertsEnabled &&
                        deviceAlertPermission !== 'unsupported' &&
                        deviceAlertPermission !== 'denied' && (
                          <button
                            type="button"
                            className="af-btn af-btn-teal af-btn-sm"
                            onClick={() => {
                              void handleEnableDeviceAlerts();
                            }}
                          >
                            <BellRing size={13} />
                            <span>Phone alerts</span>
                          </button>
                        )}
                      {unreadNotifCount > 0 && (
                        <button
                          type="button"
                          className="af-btn af-btn-ghost af-btn-sm"
                          onClick={handleMarkAllNotificationsRead}
                        >
                          <Check size={14} />
                          <span>Mark all read</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="af-popover-body">
                    {notifications.length === 0 ? (
                      <div className="af-empty" style={{ padding: 24 }}>
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className={`af-notif-item ${item.read ? '' : 'unread'}`}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <strong style={{ fontSize: '0.84rem' }}>{item.title}</strong>
                            <span className="af-cell-sub tabular-nums" style={{ marginTop: 0 }}>
                              {formatRelativeDate(item.createdAt)}
                            </span>
                          </div>
                          <div className="af-cell-sub" style={{ marginTop: 0 }}>
                            {item.message}
                          </div>
                          {!item.read && (
                            <div>
                              <button
                                type="button"
                                className="af-btn af-btn-secondary af-btn-sm"
                                style={{ height: 26, fontSize: '0.75rem' }}
                                onClick={() => handleMarkNotificationRead(item.id)}
                              >
                                Mark as read
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="af-popover-anchor" data-header-popover="true">
              <button
                type="button"
                className="af-profile-btn"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifPopover(false);
                }}
              >
                <span className="af-avatar">{currentUser.avatarInitials}</span>
                <span className="af-profile-meta">
                  <span className="af-profile-name">{currentUser.name}</span>
                  <span className="af-profile-role" style={{ textTransform: 'capitalize' }}>
                    {currentUser.role}
                  </span>
                </span>
                <ChevronDown size={15} />
              </button>

              {showProfileMenu && (
                <div className="af-popover af-popover-sm">
                  <div className="af-popover-header">
                    <div>
                      <div className="af-popover-title">{currentUser.name}</div>
                      <div className="af-cell-sub">{currentUser.email}</div>
                    </div>
                  </div>
                  <div className="af-popover-pref-section">
                    <span className="af-popover-pref-label">Theme Mode</span>
                    <div className="af-theme-pill" style={{ width: '100%' }}>
                      <button
                        type="button"
                        className={`af-theme-pill-btn ${theme === 'dark' ? 'active' : ''}`}
                        style={{ flex: 1, minHeight: 32, padding: '0 8px' }}
                        onClick={() => setTheme('dark')}
                      >
                        <Moon size={13} />
                        <span>Dark</span>
                      </button>
                      <button
                        type="button"
                        className={`af-theme-pill-btn ${theme === 'light' ? 'active' : ''}`}
                        style={{ flex: 1, minHeight: 32, padding: '0 8px' }}
                        onClick={() => setTheme('light')}
                      >
                        <Sun size={13} />
                        <span>Light</span>
                      </button>
                    </div>

                    <label className="af-popover-pref-label" htmlFor="popover-font-select">
                      Font Feed
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Type size={14} />
                      <select
                        id="popover-font-select"
                        className="af-select"
                        style={{ height: 34, fontSize: '0.78rem' }}
                        value={fontId}
                        onChange={(e) => setFontId(e.target.value)}
                      >
                        {fontFeed.map((font) => (
                          <option key={font.id} value={font.id}>
                            {font.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="af-menu-list">
                    <button
                      type="button"
                      className="af-menu-item"
                      onClick={() => navigateTo('settings')}
                    >
                      <Settings size={15} />
                      <span>Account settings</span>
                    </button>
                    <button
                      type="button"
                      className="af-menu-item"
                      onClick={() => navigateTo('help')}
                    >
                      <HelpCircle size={15} />
                      <span>Help centre</span>
                    </button>
                    <button
                      type="button"
                      className="af-menu-item danger"
                      onClick={handleSignOut}
                    >
                      <LogOut size={15} />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="af-content">
          {loadingWorkspace && assets.length === 0 ? (
            <div className="af-card af-card-body">Loading Uganda Martyrs Lubaga Hospital workspace...</div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <Overview
                  currentUser={currentUser}
                  portal={activePortal}
                  assets={assets}
                  bookings={bookings}
                  notifications={notifications}
                  deviceAlertPermission={deviceAlertPermission}
                  deviceAlertsEnabled={deviceAlertsEnabled}
                  onEnableDeviceAlerts={handleEnableDeviceAlerts}
                  onNavigate={(tab, preset) => navigateTo(tab, preset)}
                  onNewBooking={() => {
                    setBookingModalAssetId(undefined);
                    setShowBookingModal(true);
                  }}
                  onMarkNotificationRead={handleMarkNotificationRead}
                />
              )}

              {activeTab === 'bookings' && (
                <Bookings
                  bookings={bookings}
                  currentUser={currentUser}
                  portal={activePortal}
                  initialStatusFilter={bookingStatusPreset}
                  initialDateFilter={bookingDatePreset}
                  filterVersion={bookingFilterVersion}
                  onOpenNewBooking={() => {
                    setBookingModalAssetId(undefined);
                    setShowBookingModal(true);
                  }}
                  onUpdateStatus={handleUpdateBookingStatus}
                />
              )}

              {activeTab === 'assets' && (
                <Assets
                  assets={assets}
                  bookings={bookings}
                  currentUser={currentUser}
                  onCreateAsset={handleCreateAsset}
                  onUpdateAsset={handleUpdateAsset}
                  onDeleteAsset={handleDeleteAsset}
                  onBookAsset={(assetId) => {
                    setBookingModalAssetId(assetId);
                    setShowBookingModal(true);
                  }}
                />
              )}

              {activeTab === 'reports' && isAdminPortal && <Reports bookings={bookings} />}

              {activeTab === 'users' && isAdminPortal && (
                <UsersPage
                  users={users}
                  departments={departments}
                  currentUser={currentUser}
                  onInviteUser={handleInviteUser}
                  onResendVerification={handleResendVerification}
                  onUpdateUser={handleUpdateUser}
                  onDeleteUser={handleDeleteUser}
                  onCreateDepartment={handleCreateDepartment}
                  onDeleteDepartment={handleDeleteDepartment}
                />
              )}

              {activeTab === 'audit' && isAdminPortal && (
                <AuditLogPage events={auditEvents} />
              )}

              {activeTab === 'settings' && (
                <SettingsPage
                  currentUser={currentUser}
                  mode={session.mode}
                  portal={activePortal}
                  deviceAlertPermission={deviceAlertPermission}
                  deviceAlertsEnabled={deviceAlertsEnabled}
                  onEnableDeviceAlerts={handleEnableDeviceAlerts}
                  onDisableDeviceAlerts={handleDisableDeviceAlerts}
                  onTestDeviceAlert={handleTestDeviceAlert}
                />
              )}

              {activeTab === 'help' && <HelpPage onNavigate={(tab) => navigateTo(tab)} />}
            </>
          )}
        </main>
      </div>

      <nav className="af-mobile-bottom-nav" aria-label="Mobile quick navigation">
        <button
          type="button"
          className={`af-bottom-tab ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => navigateTo('overview')}
        >
          <LayoutDashboard size={19} />
          <span>Home</span>
        </button>

        <button
          type="button"
          className={`af-bottom-tab ${activeTab === 'bookings' ? 'active' : ''}`}
          onClick={() => navigateTo('bookings')}
        >
          <span className="af-bottom-tab-icon-wrap">
            <CalendarClock size={19} />
            {pendingCount > 0 && <span className="af-bottom-tab-badge">{pendingCount}</span>}
          </span>
          <span>Bookings</span>
        </button>

        <button
          type="button"
          className={`af-bottom-tab ${activeTab === 'assets' ? 'active' : ''}`}
          onClick={() => navigateTo('assets')}
        >
          <Boxes size={19} />
          <span>{isAdminPortal ? 'Assets' : 'Catalog'}</span>
        </button>

        {isAdminPortal ? (
          <>
            <button
              type="button"
              className={`af-bottom-tab ${activeTab === 'reports' ? 'active' : ''}`}
              onClick={() => navigateTo('reports')}
            >
              <BarChart3 size={19} />
              <span>Insights</span>
            </button>

            <button
              type="button"
              className={`af-bottom-tab ${
                activeTab === 'users' ||
                activeTab === 'audit' ||
                activeTab === 'settings' ||
                activeTab === 'help'
                  ? 'active'
                  : ''
              }`}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={19} />
              <span>More</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`af-bottom-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => navigateTo('settings')}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>
        )}
      </nav>

      {showBookingModal && (
        <BookingModal
          assets={assets}
          bookings={bookings}
          departments={departments}
          currentUser={currentUser}
          initialAssetId={bookingModalAssetId}
          onClose={() => setShowBookingModal(false)}
          onCreate={handleCreateBooking}
        />
      )}

      {toasts.length > 0 && (
        <div className="af-toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`af-toast ${toast.tone}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'inline-flex',
                }}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
