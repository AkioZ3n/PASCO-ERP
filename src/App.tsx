import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Target,
  FileBadge2,
  FileText,
  ClipboardList,
  Truck,
  Receipt,
  Users,
  Scale,
  ShoppingBag,
  Package,
  HardHat,
  Wrench,
  Palette,
  BatteryCharging,
  Ship,
  IdCard,
  Wallet,
  BarChart3,
  Shield,
  Menu,
  X,
  LogOut,
  ChevronDown,
} from 'lucide-react';
import { AppSessionProvider, useSession } from './context/AppSessionContext';
import { useList } from './services/dataService';
import {
  DIVISION_CODE_TO_NAME,
  DIVISION_CODES,
  type DivisionCode,
  type NavSectionId,
} from './types/erpnext';
import { PascoGradientBar, PascoLogo } from './components/brand/PascoLogo';
import { SignInSplash } from './components/auth/SignInSplash';
import { PrintStudioModal } from './components/print/PrintStudioModal';
import { ToastViewport } from './components/ui/Primitives';

import { OverviewView } from './views/OverviewView';
import { CrmView } from './views/CrmView';
import { TendersView } from './views/TendersView';
import {
  DeliveryNotesPage,
  InvoicesPaymentsPage,
  QuotationsPage,
  SalesOrdersPage,
} from './views/SalesPagesView';
import { CustomersView } from './views/CustomersView';
import { LposPage, PurchaseRequestsQuotesPage } from './views/BuyingPagesView';
import { InventoryView } from './views/InventoryView';
import {
  ConstructionProjectsPage,
  FmContractsTicketsPage,
  PowerSolutionsPage,
  PrintJobCardsPage,
  TradingShipmentsPage,
} from './views/OperationsPagesView';
import { HrPayrollView } from './views/HrPayrollView';
import { ExpensesView } from './views/ExpensesView';
import { ReportsTallyView } from './views/ReportsTallyView';
import { AdminView } from './views/AdminView';

interface NavItem {
  id: NavSectionId;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

function ErpShell() {
  const {
    backend,
    authReady,
    signedIn,
    activeUser,
    users,
    roles,
    activeSection,
    setActiveSection,
    selectedDivision,
    setSelectedDivision,
    allowedDivisions,
    matchesDivision,
    signIn,
    signOut,
    switchDemoUser,
    toasts,
    dismissToast,
  } = useSession();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

  const { data: purchaseOrders } = useList('Purchase Order', { limit: 200 }, signedIn);

  const pendingLpoCount = useMemo(
    () =>
      purchaseOrders.filter(
        (p) => matchesDivision(p.division) && p.workflow_state === 'Pending' && p.docstatus !== 2
      ).length,
    [purchaseOrders, matchesDivision]
  );

  const navGroups = useMemo<NavGroup[]>(
    () => [
      {
        title: 'SALES',
        items: [
          { id: 'crm', label: 'Leads & CRM', icon: Target },
          { id: 'tenders', label: 'Tenders', icon: FileBadge2 },
          { id: 'quotations', label: 'Quotations', icon: FileText },
          { id: 'sales_orders', label: 'Sales Orders', icon: ClipboardList },
          { id: 'delivery_notes', label: 'Delivery Notes', icon: Truck },
          { id: 'invoices', label: 'Invoices & Payments', icon: Receipt },
          { id: 'customers', label: 'Customers & Credit', icon: Users },
        ],
      },
      {
        title: 'BUYING & STOCK',
        items: [
          {
            id: 'pr_rfq',
            label: 'Purchase Requests & Quotes',
            icon: Scale,
          },
          {
            id: 'lpos',
            label: 'LPOs',
            icon: ShoppingBag,
            badge: pendingLpoCount || undefined,
          },
          { id: 'stock', label: 'Stock & Items', icon: Package },
        ],
      },
      {
        title: 'OPERATIONS',
        items: [
          { id: 'op_con', label: 'Construction Projects & BOQ', icon: HardHat },
          { id: 'op_fm', label: 'FM Contracts & Job Tickets', icon: Wrench },
          { id: 'op_adv', label: 'Print Job Cards', icon: Palette },
          { id: 'op_pwr', label: 'Power Solutions Serials', icon: BatteryCharging },
          { id: 'op_trd', label: 'Trading Shipments & Cost', icon: Ship },
        ],
      },
      {
        title: 'PEOPLE & ADMIN',
        items: [
          { id: 'hr', label: 'HR & Payroll', icon: IdCard },
          { id: 'expenses', label: 'Expenses', icon: Wallet },
          { id: 'reports', label: 'Reports & Tally Export', icon: BarChart3 },
          { id: 'admin', label: 'Admin & Audit', icon: Shield },
        ],
      },
    ],
    [pendingLpoCount]
  );

  const activeLabel = useMemo(() => {
    if (activeSection === 'overview') return 'Overview';
    for (const g of navGroups) {
      const hit = g.items.find((i) => i.id === activeSection);
      if (hit) return hit.label;
    }
    return 'PASCO ERP';
  }, [activeSection, navGroups]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#1C1C1F] flex items-center justify-center text-[#E4E4E7] text-[13px]">
        Loading PASCO ERP…
      </div>
    );
  }

  if (!signedIn) {
    return (
      <>
        <SignInSplash users={users} backend={backend} onSignIn={signIn} />
        <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const navigate = (id: NavSectionId) => {
    setActiveSection(id);
    setMobileNavOpen(false);
  };

  const renderPage = () => {
    switch (activeSection) {
      case 'overview':
        return <OverviewView />;
      case 'crm':
        return <CrmView />;
      case 'tenders':
        return <TendersView />;
      case 'quotations':
        return <QuotationsPage />;
      case 'sales_orders':
        return <SalesOrdersPage />;
      case 'delivery_notes':
        return <DeliveryNotesPage />;
      case 'invoices':
        return <InvoicesPaymentsPage />;
      case 'customers':
        return <CustomersView />;
      case 'pr_rfq':
        return <PurchaseRequestsQuotesPage />;
      case 'lpos':
        return <LposPage />;
      case 'stock':
        return <InventoryView />;
      case 'op_con':
        return <ConstructionProjectsPage />;
      case 'op_fm':
        return <FmContractsTicketsPage />;
      case 'op_adv':
        return <PrintJobCardsPage />;
      case 'op_pwr':
        return <PowerSolutionsPage />;
      case 'op_trd':
        return <TradingShipmentsPage />;
      case 'hr':
        return <HrPayrollView />;
      case 'expenses':
        return <ExpensesView />;
      case 'reports':
        return <ReportsTallyView />;
      case 'admin':
        return <AdminView />;
      default:
        return <OverviewView />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1C1C1F] text-[#E4E4E7] select-none">
      {/* White rounded block containing PASCO logo */}
      <div className="p-3.5 shrink-0">
        <button
          type="button"
          onClick={() => navigate('overview')}
          className="w-full bg-white rounded-xl px-3 py-2.5 flex items-center justify-center shadow-xs hover:bg-zinc-50 transition-colors cursor-pointer"
        >
          <PascoLogo size="sm" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
              activeSection === 'overview'
                ? 'bg-[#B3121F] text-white shadow-xs'
                : 'text-[#E4E4E7] hover:bg-white/8'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="truncate">Overview</span>
          </button>
        </div>

        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-3 mb-1 text-[10px] font-bold tracking-[0.09em] uppercase text-zinc-500">
              {group.title}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#B3121F] text-white shadow-xs'
                          : 'text-[#E4E4E7] hover:bg-white/8'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full amount-num shrink-0 ${
                            isActive ? 'bg-white text-[#B3121F]' : 'bg-[#B3121F] text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sidebar footer */}
      <div className="px-4 py-3 border-t border-white/10 text-[11px] text-zinc-400 shrink-0 flex items-center justify-between">
        <span>CR 194097 · Doha, Qatar</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F4F5] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 fixed inset-y-0 left-0 z-30 border-r border-zinc-800 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile slide-in sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/55" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="absolute top-3.5 right-3.5 z-20 p-1.5 rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-[248px] min-w-0 flex flex-col min-h-screen">
        {/* Charcoal Top Header + 4px PASCO letterhead red gradient bar */}
        <header className="sticky top-0 z-20 bg-[#1C1C1F] text-[#E4E4E7] no-print">
          <div className="h-14 px-3 sm:px-5 flex items-center justify-between gap-3">
            {/* Left: Mobile trigger + current page title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-1.5 rounded-lg text-zinc-300 hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="text-[14px] font-semibold text-white truncate whitespace-nowrap">
                {activeLabel}
              </span>
            </div>

            {/* Center: Global DIVISION SWITCHER (All / CON / FM / ADV / TRD / PWR) */}
            <div className="hidden md:flex items-center bg-[#27272A] border border-white/10 rounded-full p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedDivision('ALL')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDivision === 'ALL'
                    ? 'bg-[#B3121F] text-white'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                All
              </button>
              {DIVISION_CODES.map((code: DivisionCode) => {
                const fullName = DIVISION_CODE_TO_NAME[code];
                const allowed = allowedDivisions.includes(fullName);
                const isActive = selectedDivision === code;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={!allowed}
                    title={allowed ? fullName : `Restricted: ${fullName}`}
                    onClick={() => setSelectedDivision(code)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wider transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#B3121F] text-white cursor-pointer'
                        : allowed
                          ? 'text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer'
                          : 'text-zinc-600 cursor-not-allowed'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>

            {/* Mobile compact division selector */}
            <select
              aria-label="Filter division"
              value={selectedDivision}
              onChange={(e) => setSelectedDivision(e.target.value as DivisionCode | 'ALL')}
              className="md:hidden bg-[#27272A] border border-white/15 text-white text-[11.5px] font-semibold rounded-lg px-2 py-1 shrink-0"
            >
              <option value="ALL">All Div</option>
              {DIVISION_CODES.map((code) => (
                <option key={code} value={code} disabled={!allowedDivisions.includes(DIVISION_CODE_TO_NAME[code])}>
                  {code}
                </option>
              ))}
            </select>

            {/* Right: Staff Role Switcher (backed by dataService.getRoles()) */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setRoleMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#27272A] hover:bg-zinc-700/90 border border-white/10 text-left transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="w-6 h-6 rounded-full bg-[#B3121F] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {(activeUser?.full_name || 'A').charAt(0).toUpperCase()}
                </span>
                <span className="hidden sm:flex flex-col leading-none">
                  <span className="text-[12px] font-semibold text-white">{activeUser?.full_name}</span>
                  <span className="text-[10px] text-zinc-400 mt-0.5">{roles[0] || activeUser?.role_title}</span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </button>

              {roleMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setRoleMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-72 bg-white text-zinc-900 rounded-xl border border-[#E4E4E7] shadow-2xl z-40 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-zinc-50 border-b border-[#E4E4E7]">
                      <div className="text-[12.5px] font-bold text-zinc-900">{activeUser?.full_name}</div>
                      <div className="text-[11px] text-zinc-500 truncate">{activeUser?.email}</div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {roles.slice(0, 4).map((r) => (
                          <span
                            key={r}
                            className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-red-50 text-[#B3121F] border border-red-200"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>

                    {backend === 'local' && users.length > 0 && (
                      <div className="py-1.5 max-h-64 overflow-y-auto">
                        <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Switch Demo Role (getRoles)
                        </div>
                        {users.map((u) => {
                          const isCurrent = u.name === activeUser?.name || u.email === activeUser?.email;
                          return (
                            <button
                              key={u.name}
                              type="button"
                              onClick={async () => {
                                setRoleMenuOpen(false);
                                if (!isCurrent) await switchDemoUser(u.email);
                              }}
                              className={`w-full px-3.5 py-2 text-left text-[12px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                isCurrent ? 'bg-red-50 text-[#B3121F] font-semibold' : 'hover:bg-zinc-50 text-zinc-800'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate">{u.full_name}</div>
                                <div className="text-[10.5px] text-zinc-500 truncate">{u.role_title}</div>
                              </div>
                              {isCurrent && <span className="w-1.5 h-1.5 rounded-full bg-[#B3121F] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="border-t border-[#E4E4E7] p-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRoleMenuOpen(false);
                          signOut();
                        }}
                        className="w-full px-3 py-1.5 rounded-lg text-[12px] font-medium text-zinc-700 hover:bg-zinc-100 flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5 text-[#B3121F]" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 4px letterhead red gradient bar directly under the top header */}
          <PascoGradientBar />
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1480px] w-full mx-auto no-print">
          {renderPage()}
        </main>
      </div>

      {/* Global A4 Letterhead Print Studio */}
      <PrintStudioModal />

      {/* Notifications */}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <AppSessionProvider>
      <ErpShell />
    </AppSessionProvider>
  );
}
