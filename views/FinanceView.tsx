import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { PageLayout } from '../components/layout/Layout';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Tabs,
  TabsList,
  TabsTrigger,
  Button,
  Badge,
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Input,
  Label,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/Shared';
import {
  Plus,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  CalendarDays,
  CalendarPlus,
  Printer,
  Loader2,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ExternalLink,
  Database,
  CheckCircle2,
  Receipt,
  Wrench,
  Edit3,
  X,
  Eye,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { TransactionFormDialog, AccountFormDialog, CategoryFormDialog } from '../components/features/Dialogs';
import { FinancialReportTemplate } from '../components/features/FinancialReportTemplate';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { formatCurrency } from '../lib/utils';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '../hooks/use-toast';
import { gasClient, isSafeGoogleSheetUrl } from '../lib/api/gasClient';
import type { FinanceDashboardResponse, FinanceQueryResponse } from '../lib/api/types';
import type { Account, Category, InvoicePayerType, InvoiceRecord, Transaction } from '../lib/types';

const MONTHS_ES = [
  { value: 1, label: 'Enero', short: 'Ene' },
  { value: 2, label: 'Febrero', short: 'Feb' },
  { value: 3, label: 'Marzo', short: 'Mar' },
  { value: 4, label: 'Abril', short: 'Abr' },
  { value: 5, label: 'Mayo', short: 'May' },
  { value: 6, label: 'Junio', short: 'Jun' },
  { value: 7, label: 'Julio', short: 'Jul' },
  { value: 8, label: 'Agosto', short: 'Ago' },
  { value: 9, label: 'Septiembre', short: 'Sep' },
  { value: 10, label: 'Octubre', short: 'Oct' },
  { value: 11, label: 'Noviembre', short: 'Nov' },
  { value: 12, label: 'Diciembre', short: 'Dic' },
];

const FALLBACK_COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#6366f1'];
const LEDGER_PAGE_SIZE = 25;

type DeleteTarget =
  | { kind: 'transaction'; item: Transaction }
  | { kind: 'account'; item: Account }
  | { kind: 'category'; item: Category }
  | null;

export const FinanceView = () => {
  const {
    accounts,
    categories,
    clientsLite,
    advisors,
    isAuthenticated,
    authSession,
    availableFinanceYears,
    selectedFinanceYear,
    setSelectedFinanceYear,
    autoCreateConfigured,
    refreshShards,
    loadClientsLite,
    addAccount,
    updateAccount,
    removeAccount,
    addCategory,
    updateCategory,
    removeCategory,
  } = useAppStore();
  const { toast } = useToast();

  const role = authSession?.role || 'VIEWER';
  const canWriteFinance = role === 'ADMIN' || role === 'OPERATOR';
  const canManageMasters = role === 'ADMIN';

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [activeTab, setActiveTab] = useState<'overview' | 'ledger' | 'invoices' | 'accounts' | 'categories'>('overview');
  const [selectedMonth, setSelectedMonth] = useState<'ALL' | number>(
    selectedFinanceYear === currentYear ? currentMonth : 'ALL'
  );

  // --- Server Dashboard State ---
  const [dashboard, setDashboard] = useState<FinanceDashboardResponse | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const dashSeqRef = useRef(0);

  // --- Server Ledger State ---
  const [ledgerResponse, setLedgerResponse] = useState<FinanceQueryResponse | null>(null);
  const [isLoadingLedger, setIsLoadingLedger] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ledgerType, setLedgerType] = useState<'ALL' | 'INCOME' | 'EXPENSE' | 'TRANSFER'>('ALL');
  const [ledgerAccountId, setLedgerAccountId] = useState<string>('ALL');
  const [ledgerCategoryId, setLedgerCategoryId] = useState<string>('ALL');
  const [ledgerPage, setLedgerPage] = useState(1);
  const ledgerSeqRef = useRef(0);

  // --- Server Invoices State ---
  const [invoicesList, setInvoicesList] = useState<InvoiceRecord[]>([]);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const invoicesSeqRef = useRef(0);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'ALL' | 'Pendiente' | 'Pagado' | 'Vencido'>('ALL');
  const [invoicePayerTypeFilter, setInvoicePayerTypeFilter] = useState<'ALL' | InvoicePayerType>('ALL');
  const [detailInvoiceTarget, setDetailInvoiceTarget] = useState<InvoiceRecord | null>(null);
  const [payInvoiceTarget, setPayInvoiceTarget] = useState<InvoiceRecord | null>(null);
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payCategoryId, setPayCategoryId] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [payNotes, setPayNotes] = useState<string>('');
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);

  // --- Modals & Actions ---
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [initialTransactionType, setInitialTransactionType] = useState<'INCOME' | 'EXPENSE'>('INCOME');

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isNewYearModalOpen, setIsNewYearModalOpen] = useState(false);
  const [newYearInput, setNewYearInput] = useState<string>(String(Math.max(...availableFinanceYears, currentYear) + 1));
  const [isCreatingYear, setIsCreatingYear] = useState(false);
  const [isRebuildingRollups, setIsRebuildingRollups] = useState(false);

  // Debounce ledger search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(ledgerSearch.trim());
      setLedgerPage(1);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [ledgerSearch]);

  // Load clientsLite once for linking transactions and resolving invoice client names
  useEffect(() => {
    if (isAuthenticated && clientsLite.length === 0) {
      loadClientsLite(false).catch(() => {});
    }
  }, [isAuthenticated, clientsLite.length, loadClientsLite]);

  const clientsById = useMemo(() => {
    const map = new Map<string, { fullName: string; documentId: string }>();
    clientsLite.forEach((c) => map.set(c.id, { fullName: c.fullName, documentId: c.documentId }));
    return map;
  }, [clientsLite]);

  const advisorsById = useMemo(() => {
    const map = new Map<string, { name: string; phone?: string }>();
    advisors.forEach((a) => map.set(a.id, { name: a.name, phone: a.phone }));
    return map;
  }, [advisors]);

  const resolveInvoicePayer = useCallback(
    (inv: InvoiceRecord): { name: string; payerType: InvoicePayerType; documentId?: string } => {
      const rawClientId = String(inv.clientId || '').trim();
      let payerType: InvoicePayerType;
      if (inv.payerType === 'CLIENT' || inv.payerType === 'ADVISOR' || inv.payerType === 'OCCASIONAL') {
        payerType = inv.payerType;
      } else if (rawClientId.startsWith('ADV:')) {
        payerType = 'ADVISOR';
      } else if (rawClientId.startsWith('OCC:') || rawClientId.startsWith('EXT:')) {
        payerType = 'OCCASIONAL';
      } else {
        payerType = 'CLIENT';
      }

      const explicitName = String(inv.payerName || '').trim();
      if (payerType === 'ADVISOR') {
        const advId = rawClientId.replace(/^ADV:/, '').trim();
        const advInfo = advisorsById.get(advId);
        return {
          name: explicitName || advInfo?.name || advId || 'Asesor',
          payerType: 'ADVISOR',
        };
      }

      if (payerType === 'OCCASIONAL') {
        const fallback = rawClientId.replace(/^(OCC|EXT):/, '').trim();
        return {
          name: explicitName || fallback || 'Deudor Ocasional',
          payerType: 'OCCASIONAL',
        };
      }

      const clientInfo = clientsById.get(rawClientId);
      return {
        name: explicitName || clientInfo?.fullName || rawClientId || 'Cliente',
        payerType: 'CLIENT',
        documentId: clientInfo?.documentId,
      };
    },
    [advisorsById, clientsById]
  );

  // --- Fetchers ---
  const fetchDashboard = useCallback(async () => {
    if (!isAuthenticated) return;
    const seq = ++dashSeqRef.current;
    setIsLoadingDashboard(true);
    setDashboardError(null);
    try {
      const res = await gasClient.financeDashboard({
        year: selectedFinanceYear,
        month: selectedMonth,
      });
      if (seq !== dashSeqRef.current) return;
      setDashboard(res);
    } catch (err: any) {
      if (seq !== dashSeqRef.current) return;
      setDashboardError(err?.message || 'No se pudo cargar el resumen financiero desde Google Sheets.');
    } finally {
      if (seq === dashSeqRef.current) {
        setIsLoadingDashboard(false);
      }
    }
  }, [isAuthenticated, selectedFinanceYear, selectedMonth]);

  const fetchLedger = useCallback(async () => {
    if (!isAuthenticated) return;
    const seq = ++ledgerSeqRef.current;
    setIsLoadingLedger(true);
    try {
      const res = await gasClient.financeQuery({
        year: selectedFinanceYear,
        month: selectedMonth,
        type: ledgerType,
        accountId: ledgerAccountId === 'ALL' ? undefined : ledgerAccountId,
        categoryId: ledgerCategoryId === 'ALL' ? undefined : ledgerCategoryId,
        q: debouncedSearch || undefined,
        page: ledgerPage,
        pageSize: LEDGER_PAGE_SIZE,
      });
      if (seq !== ledgerSeqRef.current) return;
      setLedgerResponse(res);
    } catch (err: any) {
      if (seq !== ledgerSeqRef.current) return;
      toast({
        variant: 'destructive',
        title: 'Error cargando Libro Mayor',
        description: err?.message || 'No se pudieron consultar las transacciones.',
      });
    } finally {
      if (seq === ledgerSeqRef.current) {
        setIsLoadingLedger(false);
      }
    }
  }, [
    isAuthenticated,
    selectedFinanceYear,
    selectedMonth,
    ledgerType,
    ledgerAccountId,
    ledgerCategoryId,
    debouncedSearch,
    ledgerPage,
    toast,
  ]);

  const fetchInvoices = useCallback(async () => {
    if (!isAuthenticated) return;
    const seq = ++invoicesSeqRef.current;
    setIsLoadingInvoices(true);
    setInvoicesError(null);
    try {
      const res = await gasClient.invoicesQuery({
        year: selectedFinanceYear,
        status: invoiceStatusFilter === 'ALL' ? undefined : invoiceStatusFilter,
      });
      if (seq !== invoicesSeqRef.current) return;
      setInvoicesList(res.items || []);
    } catch (err: any) {
      if (seq !== invoicesSeqRef.current) return;
      const msg = err?.message || 'No se pudieron consultar las facturas del ejercicio.';
      setInvoicesError(msg);
      toast({
        variant: 'destructive',
        title: 'Error cargando Facturas',
        description: msg,
      });
    } finally {
      if (seq === invoicesSeqRef.current) {
        setIsLoadingInvoices(false);
      }
    }
  }, [isAuthenticated, selectedFinanceYear, invoiceStatusFilter, toast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    if (activeTab === 'ledger') {
      fetchLedger();
    }
  }, [activeTab, fetchLedger]);

  useEffect(() => {
    if (activeTab === 'invoices') {
      fetchInvoices();
    }
  }, [activeTab, fetchInvoices]);

  const refreshAllFinance = useCallback(async () => {
    await Promise.all([
      fetchDashboard(),
      activeTab === 'ledger' ? fetchLedger() : Promise.resolve(),
      activeTab === 'invoices' ? fetchInvoices() : Promise.resolve(),
    ]);
  }, [fetchDashboard, fetchLedger, fetchInvoices, activeTab]);

  // --- Computed Display Values ---
  const periodLabel = useMemo(() => {
    if (selectedMonth === 'ALL') return `Año ${selectedFinanceYear} — Todo el Año`;
    const mName = MONTHS_ES.find((m) => m.value === selectedMonth)?.label || `Mes ${selectedMonth}`;
    return `${mName} ${selectedFinanceYear}`;
  }, [selectedFinanceYear, selectedMonth]);

  const effectiveAccounts = useMemo<Account[]>(() => {
    if (dashboard?.accountBalances && dashboard.accountBalances.length > 0) {
      const storeById = new Map(accounts.map((a) => [a.id, a]));
      return dashboard.accountBalances.map((ab) => ({
        ...storeById.get(ab.id),
        ...ab,
      }));
    }
    return accounts;
  }, [dashboard, accounts]);

  const summary = dashboard?.summary || {
    carryover: 0,
    totalIncome: 0,
    totalExpense: 0,
    netProfit: 0,
    liquidBalance: 0,
    totalBalance: 0,
    txCount: 0,
    pendingInvoicesCount: 0,
    pendingInvoicesTotal: 0,
  };

  const monthlyChartData = useMemo(() => {
    const series = dashboard?.monthlySeries || [];
    return MONTHS_ES.map((m) => {
      const entry = series.find((s) => s.month === m.value);
      return {
        monthNum: m.value,
        name: m.short,
        Ingresos: entry?.income || 0,
        Egresos: entry?.expense || 0,
        Neto: entry?.netProfit || 0,
      };
    });
  }, [dashboard]);

  const categoryBreakdownData = useMemo(() => {
    const raw = dashboard?.categoryBreakdown || {};
    const entries = Object.entries(raw)
      .filter(([, val]) => Number(val) > 0)
      .map(([catId, val], idx) => {
        const cat = categories.find((c) => c.id === catId);
        return {
          id: catId,
          name: cat ? `${cat.name} (${cat.type === 'INCOME' ? 'Ing.' : 'Egr.'})` : catId,
          value: Number(val),
          color: cat?.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
        };
      })
      .sort((a, b) => b.value - a.value);
    return entries;
  }, [dashboard, categories]);

  const recentTransactions = dashboard?.recentTransactions || [];
  const ledgerItems = ledgerResponse?.items || [];

  const filteredInvoices = useMemo(() => {
    if (invoicePayerTypeFilter === 'ALL') return invoicesList;
    return invoicesList.filter((inv) => resolveInvoicePayer(inv).payerType === invoicePayerTypeFilter);
  }, [invoicesList, invoicePayerTypeFilter, resolveInvoicePayer]);

  const invoiceStats = useMemo(() => {
    let pendingCount = 0;
    let pendingTotal = 0;
    let paidCount = 0;
    let paidTotal = 0;
    filteredInvoices.forEach((inv) => {
      if (inv.status === 'Pagado') {
        paidCount++;
        paidTotal += inv.totalAmount || 0;
      } else {
        pendingCount++;
        pendingTotal += inv.totalAmount || 0;
      }
    });
    return { pendingCount, pendingTotal, paidCount, paidTotal, total: pendingTotal + paidTotal };
  }, [filteredInvoices]);

  const activeShardMeta = dashboard?.shardMeta;
  const activeShardUrl =
    activeShardMeta?.spreadsheetUrl && isSafeGoogleSheetUrl(activeShardMeta.spreadsheetUrl)
      ? activeShardMeta.spreadsheetUrl
      : null;

  // --- Handlers ---
  const handleYearChange = (yearStr: string) => {
    const yr = parseInt(yearStr, 10);
    if (!Number.isFinite(yr)) return;
    setSelectedFinanceYear(yr);
    setSelectedMonth(yr === currentYear ? currentMonth : 'ALL');
    setLedgerPage(1);
  };

  const handleCreateTransaction = (type: 'INCOME' | 'EXPENSE') => {
    if (!canWriteFinance) return;
    setEditingTransaction(null);
    setInitialTransactionType(type);
    setIsTransactionModalOpen(true);
  };

  const handleEditTransaction = (tx: Transaction) => {
    if (!canWriteFinance) return;
    setEditingTransaction(tx);
    setIsTransactionModalOpen(true);
  };

  const handleSaveTransaction = async (transaction: any) => {
    if (transaction.type === 'TRANSFER' && (!transaction.sourceAccountId || !transaction.destinationAccountId)) {
      toast({
        variant: 'destructive',
        title: 'Campos requeridos',
        description: 'Debes elegir cuenta de origen y cuenta de destino para transferencias.',
      });
      throw new Error('Validation failed');
    }
    if (transaction.type !== 'TRANSFER' && !transaction.sourceAccountId) {
      toast({
        variant: 'destructive',
        title: 'Cuenta requerida',
        description: 'Selecciona la cuenta asociada a este movimiento.',
      });
      throw new Error('Validation failed');
    }

    const previousYear = editingTransaction
      ? new Date(editingTransaction.date).getFullYear()
      : undefined;

    try {
      const res = await gasClient.financeUpsertTx(transaction, previousYear);
      const isNewYear = !availableFinanceYears.includes(res.year);
      if (isNewYear) {
        await refreshShards().catch(() => {});
      }

      toast({
        title: editingTransaction ? 'Transacción actualizada' : 'Transacción registrada',
        description: `Guardada en el ejercicio ${res.year} y saldos recalculados.`,
      });

      if (res.year !== selectedFinanceYear) {
        setSelectedFinanceYear(res.year);
      } else {
        await refreshAllFinance();
      }

      if (transaction.clientId) {
        loadClientsLite(true).catch(() => {});
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar',
        description: err?.message || 'Error al registrar la transacción en Google Sheets.',
      });
      throw err;
    }
  };

  const handleSaveAccount = async (account: Account) => {
    try {
      const res = await gasClient.masterUpsert<Account>('accounts', account);
      const saved = res.item;
      if (editingAccount) {
        updateAccount(saved);
      } else {
        addAccount(saved);
      }
      toast({
        title: editingAccount ? 'Cuenta actualizada' : 'Cuenta creada',
        description: `"${saved.name}" sincronizada con Google Sheets.`,
      });
      await fetchDashboard();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando cuenta',
        description: err?.message || 'Solo los administradores pueden modificar cuentas.',
      });
      throw err;
    }
  };

  const handleSaveCategory = async (category: Category) => {
    try {
      const res = await gasClient.masterUpsert<Category>('categories', category);
      const saved = res.item;
      if (editingCategory) {
        updateCategory(saved);
      } else {
        addCategory(saved);
      }
      toast({
        title: editingCategory ? 'Categoría actualizada' : 'Categoría creada',
        description: `"${saved.name}" sincronizada con Google Sheets.`,
      });
      await fetchDashboard();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando categoría',
        description: err?.message || 'Solo los administradores pueden modificar categorías.',
      });
      throw err;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteTarget.kind === 'transaction') {
        const txYear = new Date(deleteTarget.item.date).getFullYear() || selectedFinanceYear;
        await gasClient.financeDeleteTx(deleteTarget.item.id, txYear);
        toast({
          title: 'Transacción eliminada',
          description: 'El movimiento fue anulado y los saldos mensuales fueron recalculados.',
        });
        await refreshAllFinance();
        if (deleteTarget.item.clientId) {
          loadClientsLite(true).catch(() => {});
        }
      } else if (deleteTarget.kind === 'account') {
        await gasClient.masterDelete('accounts', deleteTarget.item.id);
        removeAccount(deleteTarget.item.id);
        toast({ title: 'Cuenta eliminada', description: 'Se actualizó el maestro de cuentas.' });
        await fetchDashboard();
      } else if (deleteTarget.kind === 'category') {
        await gasClient.masterDelete('categories', deleteTarget.item.id);
        removeCategory(deleteTarget.item.id);
        toast({ title: 'Categoría eliminada', description: 'Se actualizó el maestro de categorías.' });
        await fetchDashboard();
      }
      setDeleteTarget(null);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al eliminar',
        description: err?.message || 'No se pudo completar la eliminación.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const openMarkPaidDialog = (inv: InvoiceRecord) => {
    const firstLiquid = effectiveAccounts.find((a) => a.isLiquidCash) || effectiveAccounts[0];
    const firstIncomeCat = categories.find((c) => c.type === 'INCOME');
    setPayInvoiceTarget(inv);
    setPayAccountId(firstLiquid?.id || '');
    setPayCategoryId(firstIncomeCat?.id || '');
    setPayDate(new Date().toISOString().split('T')[0]);
    const payer = resolveInvoicePayer(inv);
    setPayNotes(`Pago cuenta de cobro ${inv.id}${payer.name ? ` · ${payer.name}` : ''}`);
  };

  const handleMarkInvoicePaid = async () => {
    if (!payInvoiceTarget || !payAccountId) {
      toast({ variant: 'destructive', title: 'Cuenta requerida', description: 'Selecciona la cuenta donde ingresa el pago.' });
      return;
    }
    setIsMarkingPaid(true);
    try {
      const targetPayer = resolveInvoicePayer(payInvoiceTarget);
      const invYear = payInvoiceTarget.date
        ? parseInt(payInvoiceTarget.date.slice(0, 4), 10) || selectedFinanceYear
        : selectedFinanceYear;

      const res = await gasClient.invoiceMarkPaid({
        invoiceId: payInvoiceTarget.id,
        year: invYear,
        sourceAccountId: payAccountId,
        categoryId: payCategoryId || undefined,
        paymentDate: payDate,
        description: payNotes.trim() || undefined,
      });

      toast({
        title: res.alreadyPaid ? 'Factura ya estaba pagada' : 'Pago registrado',
        description: res.alreadyPaid
          ? 'No se duplicó el movimiento.'
          : `Factura ${payInvoiceTarget.id} marcada como pagada e ingreso asentado en el Libro Mayor.`,
      });
      setPayInvoiceTarget(null);
      await refreshAllFinance();
      if (targetPayer.payerType === 'CLIENT') {
        loadClientsLite(true).catch(() => {});
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error registrando pago',
        description: err?.message || 'No se pudo marcar la factura como pagada.',
      });
    } finally {
      setIsMarkingPaid(false);
    }
  };

  const handleCreateYearShard = async (targetYear?: number) => {
    const yr = targetYear ?? parseInt(newYearInput, 10);
    if (!Number.isFinite(yr) || yr < 2000 || yr > 2100) {
      toast({ variant: 'destructive', title: 'Año inválido', description: 'Ingresa un año entre 2000 y 2100.' });
      return;
    }
    setIsCreatingYear(true);
    try {
      await gasClient.shardsCreateYear(yr);
      await refreshShards();
      setSelectedFinanceYear(yr);
      setSelectedMonth('ALL');
      setIsNewYearModalOpen(false);
      toast({
        title: `Ejercicio ${yr} creado`,
        description: `Se creó CFBND_FINANCE_${yr} con arrastre de saldos y ya está activo.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo crear el año fiscal',
        description: err?.message || 'Verifica que TEMPLATE_FINANCE esté configurado en Apps Script.',
      });
    } finally {
      setIsCreatingYear(false);
    }
  };

  const handleRebuildRollups = async () => {
    if (!canManageMasters) return;
    setIsRebuildingRollups(true);
    try {
      const res = await gasClient.financeRebuildRollups(selectedFinanceYear);
      toast({
        title: 'Rollups recalculados',
        description: `Se procesaron ${res.txCount} movimientos del año ${res.year}.`,
      });
      await fetchDashboard();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error recalculando',
        description: err?.message || 'No se pudieron reconstruir los totales mensuales.',
      });
    } finally {
      setIsRebuildingRollups(false);
    }
  };

  // --- PDF Export ---
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  const reportTransactions = useMemo(() => {
    if (activeTab === 'ledger' && ledgerItems.length > 0) return ledgerItems;
    return recentTransactions;
  }, [activeTab, ledgerItems, recentTransactions]);

  const handlePrint = async () => {
    try {
      setIsGeneratingPDF(true);
      toast({ title: 'Generando Informe', description: 'Por favor, espere un momento...' });

      const element = reportRef.current;
      if (!element) return;

      await new Promise((resolve) => setTimeout(resolve, 400));

      const htmlToImage = await import('html-to-image');
      const jsPDF = (await import('jspdf')).default;
      const pages = element.querySelectorAll('.pdf-page');

      if (pages.length > 0) {
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [816, 1056] });
        for (let i = 0; i < pages.length; i++) {
          if (i > 0) pdf.addPage();
          const pageEl = pages[i] as HTMLElement;
          const dataUrl = await htmlToImage.toPng(pageEl, {
            quality: 0.95,
            backgroundColor: '#ffffff',
            pixelRatio: 2,
            filter: (node) => {
              if (node.tagName === 'LINK' && (node as HTMLLinkElement).href?.includes('font-awesome')) {
                return false;
              }
              return true;
            },
          });
          pdf.addImage(dataUrl, 'PNG', 0, 0, 816, 1056);
        }
        const monthSuffix = selectedMonth === 'ALL' ? 'ANUAL' : `M${String(selectedMonth).padStart(2, '0')}`;
        pdf.save(`Resumen-Financiero-${selectedFinanceYear}-${monthSuffix}.pdf`);
        toast({ title: 'PDF Generado', description: 'El resumen se ha descargado correctamente.' });
      } else {
        toast({ variant: 'destructive', title: 'Error', description: 'No se encontraron páginas para generar.' });
      }
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar el PDF: ' + error.message });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const getAccountName = (id?: string) => {
    if (!id) return '—';
    if (id === 'accounts-receivable-system-id') return 'Cuentas por Cobrar (Sistema)';
    return effectiveAccounts.find((a) => a.id === id)?.name || 'Cuenta eliminada';
  };

  const getCategoryName = (id?: string) => {
    if (!id) return null;
    return categories.find((c) => c.id === id) || null;
  };

  const hasActiveLedgerFilters =
    ledgerSearch.trim().length > 0 ||
    ledgerType !== 'ALL' ||
    ledgerAccountId !== 'ALL' ||
    ledgerCategoryId !== 'ALL';

  const resetLedgerFilters = () => {
    setLedgerSearch('');
    setDebouncedSearch('');
    setLedgerType('ALL');
    setLedgerAccountId('ALL');
    setLedgerCategoryId('ALL');
    setLedgerPage(1);
  };

  const yearOptions = useMemo(() => {
    const set = new Set<number>([...availableFinanceYears, selectedFinanceYear]);
    return Array.from(set).sort((a, b) => b - a);
  }, [availableFinanceYears, selectedFinanceYear]);

  return (
    <PageLayout title="Dashboard Financiero" subtitle="Partida Doble Multi-Año · Google Sheets" onBackRoute="/app/dashboard">
      {/* Top Controls Toolbar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-6 gap-4">
        <div className="flex gap-2 flex-wrap items-center">
          {canWriteFinance && (
            <>
              <Button onClick={() => handleCreateTransaction('INCOME')}>
                <Plus className="w-4 h-4 mr-2" /> Registrar Ingreso
              </Button>
              <Button variant="outline" onClick={() => handleCreateTransaction('EXPENSE')}>
                <Plus className="w-4 h-4 mr-2" /> Registrar Gasto
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={handlePrint} disabled={isGeneratingPDF || isLoadingDashboard}>
            {isGeneratingPDF ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Printer className="w-4 h-4 mr-2" />}
            Resumen PDF
          </Button>
        </div>

        {/* Multi-year & Month Filter Bar */}
        <div className="w-full lg:w-auto flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-muted-foreground shrink-0" />
            <Select value={String(selectedFinanceYear)} onValueChange={handleYearChange}>
              <SelectTrigger className="w-[125px] font-semibold">
                <SelectValue placeholder="Año" />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((yr) => (
                  <SelectItem key={yr} value={String(yr)}>
                    Año {yr}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Select
            value={String(selectedMonth)}
            onValueChange={(val: string) => {
              setSelectedMonth(val === 'ALL' ? 'ALL' : parseInt(val, 10));
              setLedgerPage(1);
            }}
          >
            <SelectTrigger className="w-[165px]">
              <SelectValue placeholder="Periodo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todo el Año (12m)</SelectItem>
              {MONTHS_ES.map((m) => (
                <SelectItem key={m.value} value={String(m.value)}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {canManageMasters && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setNewYearInput(String(Math.max(...yearOptions, currentYear) + 1));
                setIsNewYearModalOpen(true);
              }}
              title="Crear archivo anual nuevo (CFBND_FINANCE_YYYY)"
            >
              <CalendarPlus className="w-4 h-4 mr-1.5" /> Nuevo Año
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={refreshAllFinance}
            disabled={isLoadingDashboard || isLoadingLedger}
            title="Actualizar desde Google Sheets"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingDashboard || isLoadingLedger ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Active Shard Info Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5 px-3.5 py-2 rounded-lg border bg-muted/30 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <Database className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="font-medium">
            Archivo activo: <span className="font-mono font-semibold">CFBND_FINANCE_{selectedFinanceYear}</span>
          </span>
          {dashboard?.shardExists ? (
            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
              {activeShardMeta?.status || 'ACTIVE'} · {summary.txCount} mov. en periodo
            </Badge>
          ) : !isLoadingDashboard && dashboard ? (
            <Badge variant="destructive" className="text-[10px]">
              Sin archivo vinculado para {selectedFinanceYear}
            </Badge>
          ) : null}
          {activeShardUrl && (
            <a
              href={activeShardUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline ml-1"
            >
              Abrir Sheet <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2">
          {canManageMasters && dashboard?.shardExists && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs px-2"
              onClick={handleRebuildRollups}
              disabled={isRebuildingRollups}
              title="Reconstruir Monthly_Rollups del año seleccionado"
            >
              {isRebuildingRollups ? (
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
              ) : (
                <Wrench className="w-3.5 h-3.5 mr-1" />
              )}
              Recalcular Rollups
            </Button>
          )}
        </div>
      </div>

      {/* Missing Shard Callout */}
      {!isLoadingDashboard && dashboard && !dashboard.shardExists && (
        <Card className="mb-6 border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                No existe un archivo financiero registrado para el año {selectedFinanceYear}
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-1">
                {autoCreateConfigured
                  ? 'Puedes crearlo ahora automáticamente desde la plantilla o al registrar el primer movimiento de ese año.'
                  : 'Crea el archivo desde la plantilla o vincula un Google Sheet manualmente en Configuración → Base de Datos (Sheets).'}
              </p>
            </div>
            {canManageMasters && (
              <Button size="sm" onClick={() => handleCreateYearShard(selectedFinanceYear)} disabled={isCreatingYear}>
                {isCreatingYear ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarPlus className="w-4 h-4 mr-2" />}
                Crear CFBND_FINANCE_{selectedFinanceYear}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {dashboardError && (
        <Card className="mb-6 border-destructive/50 bg-destructive/5">
          <CardContent className="p-4 flex items-center justify-between gap-3 text-sm text-destructive">
            <span>{dashboardError}</span>
            <Button size="sm" variant="outline" onClick={fetchDashboard}>
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)} className="space-y-6">
        <TabsList className="bg-background border p-1 rounded-lg flex-wrap h-auto">
          <TabsTrigger value="overview">Visión Analítica</TabsTrigger>
          <TabsTrigger value="ledger">Libro Mayor</TabsTrigger>
          <TabsTrigger value="invoices">
            Facturas / Cartera
            {summary.pendingInvoicesCount > 0 && (
              <Badge variant="secondary" className="ml-1.5 text-[10px] px-1.5 py-0">
                {summary.pendingInvoicesCount}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="accounts">Cuentas</TabsTrigger>
          <TabsTrigger value="categories">Categorías</TabsTrigger>
        </TabsList>

        {/* ===================== TAB 1: OVERVIEW ===================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6 mt-4 animate-in fade-in slide-in-from-bottom-4">
            {isLoadingDashboard && !dashboard ? (
              <div className="py-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
                <p className="text-sm">Consultando métricas de {periodLabel} en Google Sheets...</p>
              </div>
            ) : (
              <>
                {/* 4 KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card className="bg-gradient-to-br from-emerald-500/10 via-background border-emerald-500/20">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-emerald-700 dark:text-emerald-400 font-medium text-xs">
                        Ingresos ({periodLabel})
                      </CardDescription>
                      <CardTitle className="text-2xl lg:text-3xl font-bold text-emerald-600 flex items-center justify-between">
                        {formatCurrency(summary.totalIncome)}
                        <ArrowUpRight className="h-5 w-5 opacity-50 shrink-0" />
                      </CardTitle>
                    </CardHeader>
                  </Card>

                  <Card className="bg-gradient-to-br from-rose-500/10 via-background border-rose-500/20">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-rose-700 dark:text-rose-400 font-medium text-xs">
                        Egresos ({periodLabel})
                      </CardDescription>
                      <CardTitle className="text-2xl lg:text-3xl font-bold text-rose-600 flex items-center justify-between">
                        {formatCurrency(summary.totalExpense)}
                        <ArrowDownRight className="h-5 w-5 opacity-50 shrink-0" />
                      </CardTitle>
                    </CardHeader>
                  </Card>

                  <Card className="bg-gradient-to-br from-blue-500/10 via-background border-blue-500/20">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-blue-700 dark:text-blue-400 font-medium text-xs">
                        Utilidad Neta ({periodLabel})
                      </CardDescription>
                      <CardTitle
                        className={`text-2xl lg:text-3xl font-bold flex items-center justify-between ${
                          summary.netProfit >= 0 ? 'text-blue-600' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(summary.netProfit)}
                        <Wallet className="h-5 w-5 opacity-50 shrink-0" />
                      </CardTitle>
                    </CardHeader>
                  </Card>

                  <Card
                    className="bg-gradient-to-br from-amber-500/10 via-background border-amber-500/20 cursor-pointer hover:border-amber-500/40 transition-colors"
                    onClick={() => setActiveTab('invoices')}
                  >
                    <CardHeader className="pb-2">
                      <CardDescription className="text-amber-700 dark:text-amber-400 font-medium text-xs flex items-center justify-between">
                        <span>Por Cobrar ({selectedFinanceYear})</span>
                        <span>{summary.pendingInvoicesCount} pend.</span>
                      </CardDescription>
                      <CardTitle className="text-2xl lg:text-3xl font-bold text-amber-600 flex items-center justify-between">
                        {formatCurrency(summary.pendingInvoicesTotal)}
                        <Activity className="h-5 w-5 opacity-50 shrink-0" />
                      </CardTitle>
                    </CardHeader>
                  </Card>
                </div>

                {/* Cash Flow Strip */}
                <Card className="border-2 border-primary/10 shadow-sm relative overflow-hidden">
                  <div
                    className={`absolute top-0 left-0 right-0 h-1 ${
                      summary.netProfit >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <Wallet className="h-5 w-5 text-primary" />
                      Flujo de Caja (Dinero Líquido Real · {periodLabel})
                    </CardTitle>
                    <CardDescription>
                      Calculado desde los rollups mensuales del ejercicio {selectedFinanceYear} con arrastre automático de saldos (carryover).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 divide-y md:divide-y-0 md:divide-x dark:divide-slate-800 bg-slate-50 dark:bg-slate-900/50 p-5 rounded-xl">
                      <div className="flex flex-col gap-1 md:px-4 py-2 text-center md:text-left">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Saldo Inicial (Carryover)
                        </span>
                        <span className="text-lg font-semibold font-mono">{formatCurrency(summary.carryover)}</span>
                      </div>
                      <div className="flex flex-col gap-1 md:px-4 py-2 text-center md:text-left">
                        <span className="text-xs font-medium text-emerald-600 uppercase tracking-wider">+ Ingresos</span>
                        <span className="text-lg font-semibold font-mono text-emerald-600">
                          {formatCurrency(summary.totalIncome)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 md:px-4 py-2 text-center md:text-left">
                        <span className="text-xs font-medium text-rose-600 uppercase tracking-wider">- Egresos</span>
                        <span className="text-lg font-semibold font-mono text-rose-600">
                          {formatCurrency(summary.totalExpense)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 md:px-4 py-2 text-center md:text-left">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">= Flujo Neto</span>
                        <span
                          className={`text-lg font-bold font-mono ${
                            summary.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(summary.netProfit)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 md:px-4 py-2 text-center md:text-left">
                        <span className="text-xs font-medium text-primary uppercase tracking-wider">= Saldo Líquido</span>
                        <span className="text-xl font-black text-primary font-mono">
                          {formatCurrency(summary.liquidBalance)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>* Incluye únicamente cuentas marcadas como dinero líquido real.</span>
                      <span>Saldo total consolidado (todas las cuentas): {formatCurrency(summary.totalBalance)}</span>
                    </div>
                  </CardContent>
                </Card>

                {/* Monthly Evolution BarChart */}
                <Card className="border shadow-sm">
                  <CardHeader>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <CardTitle>Evolución Mensual ({selectedFinanceYear})</CardTitle>
                        <CardDescription>
                          Ingresos vs. Egresos mes a mes. Haz clic en una barra para filtrar ese mes.
                        </CardDescription>
                      </div>
                      {selectedMonth !== 'ALL' && (
                        <Button size="sm" variant="outline" onClick={() => setSelectedMonth('ALL')}>
                          Ver año completo
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={monthlyChartData}
                          onClick={(state: any) => {
                            if (state?.activePayload?.[0]?.payload?.monthNum) {
                              setSelectedMonth(state.activePayload[0].payload.monthNum);
                            }
                          }}
                        >
                          <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                          <XAxis dataKey="name" fontSize={12} />
                          <YAxis
                            fontSize={11}
                            tickFormatter={(v) => (Math.abs(v) >= 1000000 ? `${(v / 1000000).toFixed(1)}M` : `${Math.round(v / 1000)}k`)}
                          />
                          <RechartsTooltip
                            formatter={(value: any) => formatCurrency(Number(value) || 0)}
                            contentStyle={{ borderRadius: '0.5rem', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                          />
                          <Legend />
                          <Bar dataKey="Ingresos" fill="#10b981" radius={[4, 4, 0, 0]} cursor="pointer" />
                          <Bar dataKey="Egresos" fill="#f43f5e" radius={[4, 4, 0, 0]} cursor="pointer" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                {/* Breakdown PieChart & Recent Activity */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <Card className="border shadow-sm">
                    <CardHeader>
                      <CardTitle>Distribución por Categoría</CardTitle>
                      <CardDescription>Acumulado de categorías en {periodLabel}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex justify-center items-center">
                      {categoryBreakdownData.length > 0 ? (
                        <div className="h-72 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={categoryBreakdownData}
                                innerRadius={58}
                                outerRadius={96}
                                paddingAngle={4}
                                dataKey="value"
                              >
                                {categoryBreakdownData.map((entry) => (
                                  <Cell key={entry.id} fill={entry.color} />
                                ))}
                              </Pie>
                              <RechartsTooltip
                                formatter={(value: any) => formatCurrency(Number(value) || 0)}
                                contentStyle={{ borderRadius: '0.5rem', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                              />
                              <Legend verticalAlign="bottom" height={36} />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="h-72 flex flex-col items-center justify-center text-muted-foreground border-2 border-dashed rounded-lg w-full">
                          <Activity className="h-8 w-8 mb-2 opacity-20" />
                          <p className="text-sm">Sin movimientos categorizados en este periodo.</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                      <div>
                        <CardTitle>Movimientos Recientes</CardTitle>
                        <CardDescription>Últimos registros en {periodLabel}</CardDescription>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setActiveTab('ledger')}>
                        Ver todos
                      </Button>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2.5">
                        {recentTransactions.slice(0, 6).map((tx) => (
                          <div
                            key={tx.id}
                            onClick={() => canWriteFinance && handleEditTransaction(tx)}
                            className={`flex justify-between items-center p-2.5 rounded-lg transition-colors border-b last:border-0 border-dashed ${
                              canWriteFinance ? 'cursor-pointer hover:bg-muted/40' : ''
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`p-2 rounded-full shrink-0 ${
                                  tx.type === 'INCOME'
                                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50'
                                    : tx.type === 'TRANSFER'
                                    ? 'bg-blue-100 text-blue-600 dark:bg-blue-950/50'
                                    : 'bg-rose-100 text-rose-600 dark:bg-rose-950/50'
                                }`}
                              >
                                {tx.type === 'INCOME' ? (
                                  <ArrowUpRight className="h-4 w-4" />
                                ) : tx.type === 'TRANSFER' ? (
                                  <ArrowDownRight className="h-4 w-4 transform rotate-90" />
                                ) : (
                                  <ArrowDownRight className="h-4 w-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate">{tx.description}</p>
                                <p className="text-xs text-muted-foreground">
                                  {format(new Date(tx.date), 'dd/MM/yyyy', { locale: es })} · {getAccountName(tx.sourceAccountId)}
                                </p>
                              </div>
                            </div>
                            <div
                              className={`font-semibold text-sm shrink-0 ml-2 ${
                                tx.type === 'INCOME'
                                  ? 'text-emerald-600'
                                  : tx.type === 'TRANSFER'
                                  ? 'text-blue-600'
                                  : 'text-rose-600'
                              }`}
                            >
                              {tx.type === 'EXPENSE' ? '-' : tx.type === 'INCOME' ? '+' : ''}
                              {formatCurrency(tx.amount)}
                            </div>
                          </div>
                        ))}
                        {recentTransactions.length === 0 && (
                          <p className="text-center text-muted-foreground text-sm py-8">Sin actividad registrada en este periodo.</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </>
            )}
          </div>
        )}

        {/* ===================== TAB 2: LEDGER ===================== */}
        {activeTab === 'ledger' && (
          <Card className="animate-in fade-in slide-in-from-bottom-4">
            <CardHeader>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <CardTitle>Libro Mayor ({periodLabel})</CardTitle>
                  <CardDescription>Búsqueda y filtrado en servidor sobre CFBND_FINANCE_{selectedFinanceYear}.</CardDescription>
                </div>
                {hasActiveLedgerFilters && (
                  <Button variant="ghost" size="sm" onClick={resetLedgerFilters}>
                    <X className="w-3.5 h-3.5 mr-1" /> Limpiar filtros
                  </Button>
                )}
              </div>

              {/* Filters Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={ledgerSearch}
                    onChange={(e) => setLedgerSearch(e.target.value)}
                    placeholder="Buscar descripción, factura..."
                    className="pl-9"
                  />
                </div>

                <Select
                  value={ledgerType}
                  onValueChange={(v: any) => {
                    setLedgerType(v);
                    setLedgerPage(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los tipos</SelectItem>
                    <SelectItem value="INCOME">Ingresos</SelectItem>
                    <SelectItem value="EXPENSE">Egresos</SelectItem>
                    <SelectItem value="TRANSFER">Transferencias</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={ledgerAccountId}
                  onValueChange={(v: string) => {
                    setLedgerAccountId(v);
                    setLedgerPage(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Cuenta" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las cuentas</SelectItem>
                    {effectiveAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={ledgerCategoryId}
                  onValueChange={(v: string) => {
                    setLedgerCategoryId(v);
                    setLedgerPage(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las categorías</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Filtered Totals Strip */}
              {ledgerResponse && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <span className="text-muted-foreground block">Ingresos filtrados</span>
                    <span className="font-bold text-emerald-600 font-mono">
                      {formatCurrency(ledgerResponse.totals.income)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20">
                    <span className="text-muted-foreground block">Egresos filtrados</span>
                    <span className="font-bold text-rose-600 font-mono">
                      {formatCurrency(ledgerResponse.totals.expense)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
                    <span className="text-muted-foreground block">Transferencias</span>
                    <span className="font-bold text-blue-600 font-mono">
                      {formatCurrency(ledgerResponse.totals.transfer)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/50 border">
                    <span className="text-muted-foreground block">Neto ({ledgerResponse.total} mov.)</span>
                    <span
                      className={`font-bold font-mono ${
                        ledgerResponse.totals.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(ledgerResponse.totals.net)}
                    </span>
                  </div>
                </div>
              )}
            </CardHeader>

            <CardContent>
              <div className="border rounded-md overflow-x-auto bg-background">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Cuenta(s)</TableHead>
                      <TableHead>Categoría</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      {canWriteFinance && <TableHead className="text-right w-[90px]">Acciones</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingLedger ? (
                      <TableRow>
                        <TableCell colSpan={canWriteFinance ? 7 : 6} className="text-center py-10 text-muted-foreground">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                          Consultando movimientos...
                        </TableCell>
                      </TableRow>
                    ) : ledgerItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={canWriteFinance ? 7 : 6} className="text-center py-10 text-muted-foreground">
                          No se encontraron movimientos para los filtros seleccionados.
                        </TableCell>
                      </TableRow>
                    ) : (
                      ledgerItems.map((t) => {
                        const cat = getCategoryName(t.categoryId);
                        const linkedClient = t.clientId ? clientsById.get(t.clientId) : null;
                        let badgeVariant = 'outline';
                        let badgeClass = '';
                        if (t.type === 'INCOME') badgeVariant = 'success';
                        else if (t.type === 'EXPENSE') badgeVariant = 'destructive';
                        else if (t.type === 'TRANSFER') {
                          badgeClass = 'bg-blue-100 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/40 dark:text-blue-300';
                        }

                        return (
                          <TableRow key={t.id} className="hover:bg-muted/30">
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {format(new Date(t.date), 'dd MMM yyyy', { locale: es })}
                            </TableCell>
                            <TableCell className="font-medium">
                              <div>{t.description}</div>
                              <div className="flex flex-wrap gap-1.5 mt-0.5">
                                {t.documentId && (
                                  <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                                    Fac: {t.documentId}
                                  </Badge>
                                )}
                                {linkedClient && (
                                  <span className="text-[11px] text-muted-foreground">
                                    Cliente: {linkedClient.fullName}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-muted-foreground text-xs">
                              {t.type === 'TRANSFER'
                                ? `${getAccountName(t.sourceAccountId)} → ${getAccountName(t.destinationAccountId)}`
                                : getAccountName(t.sourceAccountId)}
                            </TableCell>
                            <TableCell className="text-xs">
                              {cat ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: cat.color || '#94a3b8' }}
                                  />
                                  {cat.name}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge variant={badgeVariant as any} className={`text-[10px] uppercase ${badgeClass}`}>
                                {t.type === 'INCOME' ? 'Ingreso' : t.type === 'TRANSFER' ? 'Transf.' : 'Egreso'}
                              </Badge>
                            </TableCell>
                            <TableCell
                              className={`text-right font-bold whitespace-nowrap ${
                                t.type === 'INCOME'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : t.type === 'TRANSFER'
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatCurrency(t.amount)}
                            </TableCell>
                            {canWriteFinance && (
                              <TableCell className="text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => handleEditTransaction(t)}
                                    title="Editar"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-destructive hover:text-destructive"
                                    onClick={() => setDeleteTarget({ kind: 'transaction', item: t })}
                                    title="Eliminar"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {ledgerResponse && ledgerResponse.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4 text-xs text-muted-foreground">
                  <span>
                    Página {ledgerResponse.page} de {ledgerResponse.totalPages} · {ledgerResponse.total} registros
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={ledgerResponse.page <= 1 || isLoadingLedger}
                      onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-4 h-4 mr-1" /> Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={ledgerResponse.page >= ledgerResponse.totalPages || isLoadingLedger}
                      onClick={() => setLedgerPage((p) => p + 1)}
                    >
                      Siguiente <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ===================== TAB 3: INVOICES / CARTERA ===================== */}
        {activeTab === 'invoices' && (
          <Card className="animate-in fade-in slide-in-from-bottom-4">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Receipt className="w-5 h-5 text-primary" />
                    Facturas y Cuentas por Cobrar ({selectedFinanceYear})
                  </CardTitle>
                  <CardDescription>
                    Control de cuentas de cobro del ejercicio. Al registrar un pago, el ingreso se asienta automáticamente en el Libro Mayor.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={invoicePayerTypeFilter} onValueChange={(v: any) => setInvoicePayerTypeFilter(v)}>
                    <SelectTrigger className="w-[175px]">
                      <SelectValue placeholder="Tipo de deudor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todos los deudores</SelectItem>
                      <SelectItem value="CLIENT">Clientes</SelectItem>
                      <SelectItem value="ADVISOR">Asesores</SelectItem>
                      <SelectItem value="OCCASIONAL">Ocasionales</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={invoiceStatusFilter} onValueChange={(v: any) => setInvoiceStatusFilter(v)}>
                    <SelectTrigger className="w-[165px]">
                      <SelectValue placeholder="Estado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todos los estados</SelectItem>
                      <SelectItem value="Pendiente">Pendientes</SelectItem>
                      <SelectItem value="Pagado">Pagadas</SelectItem>
                      <SelectItem value="Vencido">Vencidas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 text-xs">
                <div className="p-3 rounded-lg border bg-amber-500/10 border-amber-500/20">
                  <span className="text-muted-foreground block">Pendientes ({invoiceStats.pendingCount})</span>
                  <span className="text-lg font-bold text-amber-600 font-mono">{formatCurrency(invoiceStats.pendingTotal)}</span>
                </div>
                <div className="p-3 rounded-lg border bg-emerald-500/10 border-emerald-500/20">
                  <span className="text-muted-foreground block">Pagadas ({invoiceStats.paidCount})</span>
                  <span className="text-lg font-bold text-emerald-600 font-mono">{formatCurrency(invoiceStats.paidTotal)}</span>
                </div>
                <div className="p-3 rounded-lg border bg-muted/40">
                  <span className="text-muted-foreground block">Total Listado ({filteredInvoices.length})</span>
                  <span className="text-lg font-bold font-mono">{formatCurrency(invoiceStats.total)}</span>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {invoicesError && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  <span>{invoicesError}</span>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={fetchInvoices}>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    Reintentar
                  </Button>
                </div>
              )}
              <div className="border rounded-md overflow-x-auto bg-background">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Factura</TableHead>
                      <TableHead>Deudor</TableHead>
                      <TableHead>Emisión</TableHead>
                      <TableHead>Vencimiento</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Monto</TableHead>
                      {canWriteFinance && <TableHead className="text-right">Acción</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingInvoices ? (
                      <TableRow>
                        <TableCell colSpan={canWriteFinance ? 7 : 6} className="text-center py-10 text-muted-foreground">
                          <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                          Cargando facturas de {selectedFinanceYear}...
                        </TableCell>
                      </TableRow>
                    ) : filteredInvoices.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={canWriteFinance ? 7 : 6} className="text-center py-10 text-muted-foreground">
                          No hay facturas registradas para este filtro en {selectedFinanceYear}.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredInvoices.map((inv) => {
                        const payer = resolveInvoicePayer(inv);
                        const isPaid = inv.status === 'Pagado';
                        const itemsCount = Array.isArray(inv.items) ? inv.items.length : 0;
                        return (
                          <TableRow key={inv.id}>
                            <TableCell className="font-mono text-xs font-semibold">
                              <div>{inv.id}</div>
                              {itemsCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDetailInvoiceTarget(inv)}
                                  className="mt-1 inline-flex items-center gap-1 text-[11px] font-sans font-normal text-primary hover:underline"
                                >
                                  <Eye className="w-3 h-3" />
                                  Ver detalle ({itemsCount})
                                </button>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-sm">{payer.name}</span>
                                {payer.payerType === 'OCCASIONAL' && (
                                  <span className="inline-flex items-center rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-300">
                                    Ocasional
                                  </span>
                                )}
                                {payer.payerType === 'ADVISOR' && (
                                  <span className="inline-flex items-center rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                    Asesor
                                  </span>
                                )}
                              </div>
                              {payer.documentId && (
                                <span className="text-xs text-muted-foreground">{payer.documentId}</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs font-mono">{inv.date || '—'}</TableCell>
                            <TableCell className="text-xs font-mono">{inv.dueDate || '—'}</TableCell>
                            <TableCell>
                              <Badge
                                variant={isPaid ? 'success' : inv.status === 'Vencido' ? 'destructive' : 'outline'}
                                className="text-[10px] uppercase"
                              >
                                {inv.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-bold font-mono">
                              {formatCurrency(inv.totalAmount)}
                            </TableCell>
                            {canWriteFinance && (
                              <TableCell className="text-right">
                                {!isPaid ? (
                                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openMarkPaidDialog(inv)}>
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                                    Marcar Pagado
                                  </Button>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Conciliada</span>
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ===================== TAB 4: ACCOUNTS ===================== */}
        {activeTab === 'accounts' && (
          <Card className="animate-in fade-in slide-in-from-bottom-4">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <div>
                  <CardTitle>Cuentas Bancarias y Cajas</CardTitle>
                  <CardDescription>
                    Saldos calculados al cierre del periodo ({periodLabel}) sobre CFBND_MASTER_CONFIG.
                  </CardDescription>
                </div>
                {canManageMasters && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingAccount(null);
                      setIsAccountModalOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4 mr-2" /> Añadir Cuenta
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {effectiveAccounts.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground w-full">
                  <Wallet className="h-8 w-8 mx-auto mb-2 opacity-20" />
                  <p>No hay cuentas registradas en el libro.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {effectiveAccounts.map((account) => (
                    <div
                      key={account.id}
                      className={`p-5 border rounded-xl transition-all bg-gradient-to-br from-card to-muted/10 group ${
                        canManageMasters ? 'cursor-pointer hover:border-primary/50 hover:shadow-md' : ''
                      }`}
                      onClick={() => {
                        if (!canManageMasters) return;
                        setEditingAccount(account);
                        setIsAccountModalOpen(true);
                      }}
                    >
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <p className="font-semibold text-lg group-hover:text-primary transition-colors">{account.name}</p>
                          <div className="flex items-center gap-1.5 mt-1">
                            <Badge variant="secondary" className="font-mono text-[10px]">
                              {account.type}
                            </Badge>
                            <Badge variant="outline" className="text-[10px]">
                              {account.isLiquidCash ? 'Líquida' : 'No líquida'}
                            </Badge>
                          </div>
                        </div>
                        <Wallet className="h-5 w-5 text-muted-foreground/30 group-hover:text-primary/50 transition-colors" />
                      </div>
                      <div className="font-bold text-2xl tracking-tight font-mono">{formatCurrency(account.balance)}</div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Saldo base inicial: {formatCurrency((account as any).initialBalance ?? 0)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* ===================== TAB 5: CATEGORIES ===================== */}
        {activeTab === 'categories' && (
          <Card className="animate-in fade-in slide-in-from-bottom-4">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <div>
                  <CardTitle>Maestro de Categorías</CardTitle>
                  <CardDescription>Clasificación sincronizada con CFBND_MASTER_CONFIG.</CardDescription>
                </div>
                {canManageMasters && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingCategory(null);
                      setIsCategoryModalOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4 mr-2" /> Crear Categoría
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {categories.length === 0 ? (
                <div className="text-center py-12 border-2 border-dashed rounded-lg text-muted-foreground w-full">
                  <Activity className="h-8 w-8 mx-auto mb-2 opacity-20" />
                  <p>Aún no hay categorías de clasificación.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {categories.map((category) => (
                    <div
                      key={category.id}
                      className={`flex items-center p-3 border rounded-lg transition-colors ${
                        canManageMasters ? 'cursor-pointer hover:bg-muted/50' : ''
                      }`}
                      onClick={() => {
                        if (!canManageMasters) return;
                        setEditingCategory(category);
                        setIsCategoryModalOpen(true);
                      }}
                    >
                      <div
                        className="w-3.5 h-3.5 rounded-full mr-3 shrink-0"
                        style={{ backgroundColor: category.color || '#cbd5e1' }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{category.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {category.type === 'INCOME' ? 'Ingreso' : 'Egreso'} · Impacto {category.cashflowImpact}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </Tabs>

      {/* ===================== MODALS ===================== */}
      {isTransactionModalOpen && (
        <TransactionFormDialog
          isOpen={isTransactionModalOpen}
          onOpenChange={setIsTransactionModalOpen}
          onSave={handleSaveTransaction}
          onDelete={canWriteFinance ? (tx: Transaction) => setDeleteTarget({ kind: 'transaction', item: tx }) : undefined}
          item={editingTransaction}
          initialType={initialTransactionType}
          defaultYear={selectedFinanceYear}
          accounts={[{ id: 'accounts-receivable-system-id', name: 'Cuentas por Cobrar (Sistema)', isLiquidCash: false }, ...effectiveAccounts]}
          categories={categories}
          clients={clientsLite}
        />
      )}

      {isAccountModalOpen && (
        <AccountFormDialog
          isOpen={isAccountModalOpen}
          onOpenChange={setIsAccountModalOpen}
          onSave={handleSaveAccount}
          onDelete={canManageMasters ? (acc: Account) => setDeleteTarget({ kind: 'account', item: acc }) : undefined}
          item={editingAccount}
        />
      )}

      {isCategoryModalOpen && (
        <CategoryFormDialog
          isOpen={isCategoryModalOpen}
          onOpenChange={setIsCategoryModalOpen}
          onSave={handleSaveCategory}
          onDelete={canManageMasters ? (cat: Category) => setDeleteTarget({ kind: 'category', item: cat }) : undefined}
          item={editingCategory}
        />
      )}

      {/* Invoice Items Detail Dialog */}
      <Dialog open={Boolean(detailInvoiceTarget)} onOpenChange={(open: boolean) => !open && setDetailInvoiceTarget(null)}>
        <DialogContent className="sm:max-w-lg">
          {detailInvoiceTarget && (() => {
            const payer = resolveInvoicePayer(detailInvoiceTarget);
            const items = Array.isArray(detailInvoiceTarget.items) ? detailInvoiceTarget.items : [];
            const isPaid = detailInvoiceTarget.status === 'Pagado';
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-primary" />
                    Detalle de Cuenta de Cobro
                  </DialogTitle>
                  <DialogDescription className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="font-mono font-semibold text-foreground">{detailInvoiceTarget.id}</span>
                    <span>·</span>
                    <span className="font-medium text-foreground">{payer.name}</span>
                    {payer.payerType === 'OCCASIONAL' && (
                      <span className="inline-flex items-center rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-300">
                        Ocasional
                      </span>
                    )}
                    {payer.payerType === 'ADVISOR' && (
                      <span className="inline-flex items-center rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        Asesor
                      </span>
                    )}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-1">
                  <div className="grid grid-cols-3 gap-2 text-xs rounded-lg border bg-muted/30 p-3">
                    <div>
                      <span className="text-muted-foreground block">Emisión</span>
                      <span className="font-mono font-medium">{detailInvoiceTarget.date || '—'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Vencimiento</span>
                      <span className="font-mono font-medium">{detailInvoiceTarget.dueDate || '—'}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-muted-foreground block">Total</span>
                      <span className="font-mono font-bold text-sm">{formatCurrency(detailInvoiceTarget.totalAmount)}</span>
                    </div>
                  </div>

                  <div className="border rounded-md overflow-hidden">
                    <div className="max-h-[300px] overflow-y-auto divide-y divide-border">
                      {items.length === 0 ? (
                        <div className="p-4 text-center text-xs text-muted-foreground">
                          Esta cuenta de cobro no tiene ítems detallados.
                        </div>
                      ) : (
                        items.map((item, idx) => (
                          <div key={idx} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                            <span className="text-foreground leading-snug">
                              <span className="font-mono text-muted-foreground mr-2">{String(idx + 1).padStart(2, '0')}</span>
                              {item.description}
                            </span>
                            <span className="font-mono font-semibold shrink-0">
                              {formatCurrency(item.total ?? item.unitPrice ?? 0)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {detailInvoiceTarget.notes && (
                    <p className="text-xs text-muted-foreground bg-muted/20 rounded-md px-3 py-2 border">
                      {detailInvoiceTarget.notes}
                    </p>
                  )}
                </div>

                <DialogFooter>
                  <Button variant="ghost" onClick={() => setDetailInvoiceTarget(null)}>
                    Cerrar
                  </Button>
                  {canWriteFinance && !isPaid && (
                    <Button
                      onClick={() => {
                        const target = detailInvoiceTarget;
                        setDetailInvoiceTarget(null);
                        openMarkPaidDialog(target);
                      }}
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Marcar Pagado
                    </Button>
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Mark Invoice Paid Dialog */}
      <Dialog open={Boolean(payInvoiceTarget)} onOpenChange={(open: boolean) => !open && setPayInvoiceTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar Pago de Factura</DialogTitle>
            <DialogDescription>
              {payInvoiceTarget ? (() => {
                const payer = resolveInvoicePayer(payInvoiceTarget);
                const roleSuffix = payer.payerType === 'OCCASIONAL' ? ' (Ocasional)' : payer.payerType === 'ADVISOR' ? ' (Asesor)' : '';
                return `Factura ${payInvoiceTarget.id} · ${payer.name}${roleSuffix} · ${formatCurrency(payInvoiceTarget.totalAmount)}`;
              })() : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Cuenta donde ingresa el dinero</Label>
              <Select value={payAccountId} onValueChange={setPayAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar cuenta..." />
                </SelectTrigger>
                <SelectContent>
                  {effectiveAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} ({formatCurrency(a.balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Fecha de Pago</Label>
                <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Categoría de Ingreso</Label>
                <Select
                  value={payCategoryId || '__NONE__'}
                  onValueChange={(v: string) => setPayCategoryId(v === '__NONE__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Opcional..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__NONE__">Ninguna</SelectItem>
                    {categories
                      .filter((c) => c.type === 'INCOME')
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Descripción del movimiento</Label>
              <Input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={isMarkingPaid} onClick={() => setPayInvoiceTarget(null)}>
              Cancelar
            </Button>
            <Button onClick={handleMarkInvoicePaid} disabled={isMarkingPaid || !payAccountId}>
              {isMarkingPaid ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
              Confirmar Pago
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create New Year Shard Dialog */}
      <Dialog open={isNewYearModalOpen} onOpenChange={setIsNewYearModalOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Nuevo Ejercicio Fiscal</DialogTitle>
            <DialogDescription>
              Clonará la plantilla financiera y arrastrará los saldos finales del año anterior automáticamente.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Año fiscal (YYYY)</Label>
            <Input
              type="number"
              min={2020}
              max={2100}
              value={newYearInput}
              onChange={(e) => setNewYearInput(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={isCreatingYear} onClick={() => setIsNewYearModalOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => handleCreateYearShard()} disabled={isCreatingYear}>
              {isCreatingYear ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarPlus className="w-4 h-4 mr-2" />}
              Crear CFBND_FINANCE_{newYearInput}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open: boolean) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar Eliminación</DialogTitle>
            <DialogDescription>
              {deleteTarget?.kind === 'transaction'
                ? `¿Eliminar el movimiento "${deleteTarget.item.description}" por ${formatCurrency(deleteTarget.item.amount)}? Se recalcularán los saldos del ejercicio.`
                : deleteTarget?.kind === 'account'
                ? `¿Eliminar la cuenta "${deleteTarget.item.name}" del catálogo maestro?`
                : deleteTarget?.kind === 'category'
                ? `¿Eliminar la categoría "${deleteTarget.item.name}" del catálogo maestro?`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" disabled={isDeleting} onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={isDeleting} onClick={handleConfirmDelete}>
              {isDeleting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hidden PDF Report Template */}
      <FinancialReportTemplate
        ref={reportRef}
        periodLabel={periodLabel}
        totalIncome={summary.totalIncome}
        totalExpense={summary.totalExpense}
        netFlow={summary.netProfit}
        accountsReceivable={summary.pendingInvoicesTotal}
        filteredTransactions={reportTransactions}
        accounts={effectiveAccounts}
      />
    </PageLayout>
  );
};
