import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { dataService, useList } from '../services/dataService';
import {
  DIVISION_CODE_TO_NAME,
  DIVISION_NAMES,
  type CompanyDoc,
  type DivisionCode,
  type DivisionName,
  type NavSectionId,
  type PermissionAction,
  type PrintDocPayload,
  type UserDoc,
} from '../types/erpnext';
import { rolesAllow } from '../utils/erpHelpers';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface AppSessionValue {
  backend: 'local' | 'frappe';
  authReady: boolean;
  signedIn: boolean;
  loggedUser: string | null;
  roles: string[];
  activeUser: UserDoc | null;
  users: UserDoc[];
  company: CompanyDoc | null;
  referenceDate: string;
  // Navigation & Global Division Switcher
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  selectedDivision: DivisionCode | 'ALL';
  setSelectedDivision: (div: DivisionCode | 'ALL') => void;
  selectedDivisionName: DivisionName | null;
  allowedDivisions: DivisionName[];
  matchesDivision: (div?: DivisionName | 'All' | string) => boolean;
  can: (action: PermissionAction) => boolean;
  // Auth & Role Switcher (backed by dataService.getRoles())
  signIn: (usr: string, pwd: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchDemoUser: (userEmail: string) => Promise<void>;
  // Print Studio & Toasts
  printDoc: PrintDocPayload | null;
  openPrint: (doc: PrintDocPayload) => void;
  closePrint: () => void;
  toasts: ToastMessage[];
  notify: (message: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;
}

const AppSessionContext = createContext<AppSessionValue | null>(null);

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [loggedUser, setLoggedUser] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [selectedDivision, setSelectedDivision] = useState<DivisionCode | 'ALL'>('ALL');
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const { data: users } = useList('User', { limit: 50 });
  const { data: companies } = useList('Company', { limit: 5 });

  const refreshAuth = useCallback(async () => {
    const user = await dataService.getLoggedUser();
    setLoggedUser(user);
    if (user) {
      const r = await dataService.getRoles();
      setRoles(r);
    } else {
      setRoles([]);
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const notify = useCallback((message: string, kind: ToastMessage['kind'] = 'success') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const signIn = useCallback(
    async (usr: string, pwd: string) => {
      const res = await dataService.login(usr, pwd);
      setLoggedUser(res.user);
      const latestRoles = await dataService.getRoles();
      setRoles(latestRoles.length ? latestRoles : res.roles);
      setSelectedDivision('ALL');
    },
    []
  );

  const signOut = useCallback(async () => {
    await dataService.logout();
    setLoggedUser(null);
    setRoles([]);
    setPrintDoc(null);
  }, []);

  const switchDemoUser = useCallback(
    async (userEmail: string) => {
      if (dataService.backend !== 'local') {
        notify('In Frappe mode, sign out and log in with another ERPNext user account.', 'info');
        return;
      }
      const res = await dataService.callMethod<{ user: string; full_name: string; roles: string[] }>(
        'pasco.api.switch_demo_user',
        { user: userEmail }
      );
      setLoggedUser(res.user);
      const fetchedRoles = await dataService.getRoles();
      setRoles(fetchedRoles);
      setSelectedDivision('ALL');
      notify(`Switched active user to ${res.full_name}`, 'info');
    },
    [notify]
  );

  const activeUser = useMemo(() => {
    if (!loggedUser) return null;
    return (
      users.find((u) => u.name === loggedUser || u.email === loggedUser) ||
      users[0] || {
        name: loggedUser,
        docstatus: 0,
        full_name: loggedUser.split('@')[0],
        role_title: roles[0] || 'ERP User',
        email: loggedUser,
        mobile_no: '',
        roles,
        allowed_divisions: DIVISION_NAMES,
        remote_access_approved: true,
        enabled: true,
      }
    );
  }, [loggedUser, users, roles]);

  const company = companies[0] || null;
  const referenceDate = company?.reference_date || '2026-12-08';

  const allowedDivisions = useMemo<DivisionName[]>(() => {
    if (roles.includes('System Manager') || roles.includes('Managing Director')) {
      return DIVISION_NAMES;
    }
    return activeUser?.allowed_divisions?.length ? activeUser.allowed_divisions : DIVISION_NAMES;
  }, [roles, activeUser]);

  const selectedDivisionName = useMemo<DivisionName | null>(
    () => (selectedDivision === 'ALL' ? null : DIVISION_CODE_TO_NAME[selectedDivision]),
    [selectedDivision]
  );

  const matchesDivision = useCallback(
    (div?: DivisionName | 'All' | string) => {
      if (!div || div === 'All' || div === 'ALL') return true;
      const isAllowed = allowedDivisions.includes(div as DivisionName);
      if (!isAllowed) return false;
      if (selectedDivisionName && div !== selectedDivisionName) return false;
      return true;
    },
    [allowedDivisions, selectedDivisionName]
  );

  const can = useCallback((action: PermissionAction) => rolesAllow(roles, action), [roles]);

  const openPrint = useCallback((doc: PrintDocPayload) => setPrintDoc(doc), []);
  const closePrint = useCallback(() => setPrintDoc(null), []);

  const value = useMemo<AppSessionValue>(
    () => ({
      backend: dataService.backend,
      authReady,
      signedIn: Boolean(loggedUser),
      loggedUser,
      roles,
      activeUser,
      users,
      company,
      referenceDate,
      activeSection,
      setActiveSection,
      selectedDivision,
      setSelectedDivision,
      selectedDivisionName,
      allowedDivisions,
      matchesDivision,
      can,
      signIn,
      signOut,
      switchDemoUser,
      printDoc,
      openPrint,
      closePrint,
      toasts,
      notify,
      dismissToast,
    }),
    [
      authReady,
      loggedUser,
      roles,
      activeUser,
      users,
      company,
      referenceDate,
      activeSection,
      selectedDivision,
      selectedDivisionName,
      allowedDivisions,
      matchesDivision,
      can,
      signIn,
      signOut,
      switchDemoUser,
      printDoc,
      openPrint,
      closePrint,
      toasts,
      notify,
      dismissToast,
    ]
  );

  return <AppSessionContext.Provider value={value}>{children}</AppSessionContext.Provider>;
}

export function useSession(): AppSessionValue {
  const ctx = useContext(AppSessionContext);
  if (!ctx) throw new Error('useSession must be used within AppSessionProvider');
  return ctx;
}
