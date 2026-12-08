import { useEffect, useMemo, useState } from 'react';
import {
  Sheet,
  SheetContent,
  Badge,
  Button,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Shared';
import {
  Edit,
  FileText,
  CreditCard,
  Calendar,
  Receipt,
  Briefcase,
  FileClock,
  Phone,
  Mail,
  KeyRound,
  Loader2,
  Users,
  X,
  ArrowLeft,
  Copy,
  Check,
  MessageCircle,
  ExternalLink,
  MapPin,
  StickyNote,
  Percent,
  UserCheck,
  Building2,
  Wallet,
} from 'lucide-react';
import { useAppStore } from '../../lib/store';
import { gasClient } from '../../lib/api/gasClient';
import { Client, Transaction, InvoiceRecord } from '../../lib/types';
import { formatCurrency } from '../../lib/utils';
import { getClientStatusBadgeVariant, getClientStatusLabel } from '../../lib/crm-states';
import { useToast } from '../../hooks/use-toast';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { saveTransactionWithAccountBalance } from '../../lib/db';

interface ClientProfileSheetProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  onEdit: (client: Client) => void;
  onDocuments: (client: Client) => void;
  onCredentials: (client: Client) => void;
  onClientUpdated?: () => void;
}

const getSafeExternalUrl = (raw?: string): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

const buildWhatsAppUrl = (rawPhone?: string, message?: string): string | null => {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  const phone = digits.length === 10 && digits.startsWith('3') ? `57${digits}` : digits;
  const base = `https://wa.me/${phone}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
};

export const ClientProfileSheet = ({
  isOpen,
  onOpenChange,
  client,
  onEdit,
  onDocuments,
  onCredentials,
  onClientUpdated,
}: ClientProfileSheetProps) => {
  const {
    transactions: localTransactions,
    invoices: localInvoices,
    accounts,
    catalogServices,
    clientStatuses,
    config,
    isAuthenticated,
    authSession,
    selectedFinanceYear,
    addTransaction,
    updateInvoice,
    updateClient,
    updateAccount,
    loadClientsLite,
  } = useAppStore();
  const { toast } = useToast();

  const canWrite = !isAuthenticated || authSession?.role === 'ADMIN' || authSession?.role === 'OPERATOR';

  const currentCalendarYear = new Date().getFullYear();
  const defaultYear = selectedFinanceYear || currentCalendarYear;

  const [detailedClient, setDetailedClient] = useState<Client | null>(client);
  const [remoteInvoices, setRemoteInvoices] = useState<InvoiceRecord[] | null>(null);
  const [remoteTransactions, setRemoteTransactions] = useState<Transaction[] | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [historyYear, setHistoryYear] = useState<number>(defaultYear);
  const [paymentAccountId, setPaymentAccountId] = useState<string>('');

  const availableHistoryYears = useMemo(() => {
    const startYear = 2023;
    const maxYear = Math.max(currentCalendarYear, defaultYear);
    const years: number[] = [];
    for (let y = maxYear; y >= startYear; y -= 1) {
      years.push(y);
    }
    return years;
  }, [currentCalendarYear, defaultYear]);

  // Inicializar cuenta destino de pago por defecto
  useEffect(() => {
    if (!accounts || accounts.length === 0) {
      setPaymentAccountId('');
      return;
    }
    setPaymentAccountId((prev) => {
      if (prev && accounts.some((a) => a.id === prev)) return prev;
      const preferred = accounts.find((a) => a.isLiquidCash) || accounts[0];
      return preferred?.id || '';
    });
  }, [accounts]);

  // Sincronizar año inicial cuando se abre otro cliente
  useEffect(() => {
    if (isOpen) {
      setHistoryYear(defaultYear);
    }
  }, [isOpen, client?.id, defaultYear]);

  // Carga de detalle y facturas al abrir el panel
  useEffect(() => {
    setDetailedClient(client);
    setRemoteInvoices(null);

    if (!isOpen || !client || !isAuthenticated) return;

    let cancelled = false;
    setIsLoadingDetail(true);

    gasClient
      .clientGetDetail(client.id, true)
      .then((detailRes) => {
        if (cancelled) return;
        setDetailedClient(detailRes.client);
        setRemoteInvoices(detailRes.invoices || []);
      })
      .catch(() => {
        // Mantener datos base si falla la carga remota
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, client, isAuthenticated]);

  // Carga de historial financiero por año seleccionado
  useEffect(() => {
    setRemoteTransactions(null);
    if (!isOpen || !client || !isAuthenticated) return;

    let cancelled = false;
    setIsLoadingHistory(true);

    gasClient
      .financeQuery({
        year: historyYear,
        clientId: client.id,
        page: 1,
        pageSize: 50,
      })
      .then((txRes) => {
        if (cancelled) return;
        setRemoteTransactions(txRes.items || []);
      })
      .catch(() => {
        if (!cancelled) setRemoteTransactions([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, client, isAuthenticated, historyYear]);

  const activeClient = detailedClient || client;

  const statusOptions = useMemo(() => {
    const map = new Map<string, string>();
    clientStatuses
      .filter((s) => s.active !== false)
      .forEach((s) => {
        map.set(s.key, s.label);
      });
    if (activeClient?.serviceStatus && !map.has(activeClient.serviceStatus)) {
      map.set(
        activeClient.serviceStatus,
        getClientStatusLabel(activeClient.serviceStatus, clientStatuses)
      );
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [clientStatuses, activeClient?.serviceStatus]);

  const resolveServiceName = (serviceId: string) => {
    const fromCat = catalogServices.find((s) => s.id === serviceId || s.name === serviceId);
    if (fromCat) return fromCat.name;
    const fromLegacy = config?.servicesCatalog?.find((s) => s.id === serviceId || s.name === serviceId);
    if (fromLegacy) return fromLegacy.name;
    return serviceId;
  };

  const clientTransactions = useMemo(() => {
    if (!activeClient) return [];
    if (remoteTransactions !== null) {
      return [...remoteTransactions].sort((a, b) => b.date - a.date);
    }
    return localTransactions
      .filter((t) => {
        if (t.clientId !== activeClient.id) return false;
        const txYear = new Date(t.date).getFullYear();
        return txYear === historyYear;
      })
      .sort((a, b) => b.date - a.date);
  }, [remoteTransactions, localTransactions, activeClient, historyYear]);

  const clientInvoices = useMemo(() => {
    if (!activeClient) return [];
    if (remoteInvoices !== null) {
      return [...remoteInvoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }
    return localInvoices
      .filter((i) => i.clientId === activeClient.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [remoteInvoices, localInvoices, activeClient]);

  const pendingInvoices = useMemo(
    () => clientInvoices.filter((i) => i.status !== 'Pagado' && i.status !== 'Anulado'),
    [clientInvoices]
  );

  const ltv = useMemo(
    () => clientTransactions.filter((t) => t.type === 'INCOME').reduce((sum, t) => sum + t.amount, 0),
    [clientTransactions]
  );

  const activeBalance = useMemo(
    () => pendingInvoices.reduce((sum, i) => sum + i.totalAmount, 0),
    [pendingInvoices]
  );

  const effectiveLtv = (activeClient?.ltv || 0) > 0 ? activeClient!.ltv! : ltv;
  const effectiveBalance = activeBalance > 0 ? activeBalance : activeClient?.balance || 0;

  const handleCopyText = async (value: string, key: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
      toast({ title: 'Copiado', description: `${label} copiado al portapapeles.` });
    } catch {
      toast({ variant: 'destructive', title: 'No se pudo copiar', description: 'Copia el texto manualmente.' });
    }
  };

  const handleQuickStatusChange = async (newStatus: string) => {
    if (!activeClient || newStatus === activeClient.serviceStatus) return;

    const previousStatus = activeClient.serviceStatus;
    setDetailedClient((prev) => (prev ? { ...prev, serviceStatus: newStatus } : prev));

    if (!isAuthenticated) {
      updateClient({ ...activeClient, serviceStatus: newStatus });
      toast({
        title: 'Estado actualizado',
        description: `Estado cambiado a ${getClientStatusLabel(newStatus, clientStatuses)}.`,
      });
      return;
    }

    setIsUpdatingStatus(true);
    try {
      // Omitir beneficiaries/credentials para no sobrescribir tablas hijas en GAS
      const { beneficiaries: _b, credentials: _c, ...clientScalarFields } = activeClient;
      await gasClient.clientUpsert({
        ...clientScalarFields,
        serviceStatus: newStatus,
      });
      updateClient({ ...activeClient, serviceStatus: newStatus });
      loadClientsLite(true).catch(() => {});
      onClientUpdated?.();
      toast({
        title: 'Estado guardado',
        description: `Ahora figura como ${getClientStatusLabel(newStatus, clientStatuses)}.`,
      });
    } catch (err) {
      setDetailedClient((prev) => (prev ? { ...prev, serviceStatus: previousStatus } : prev));
      toast({
        variant: 'destructive',
        title: 'Error actualizando estado',
        description: err instanceof Error ? err.message : 'No se pudo guardar el cambio en Google Sheets.',
      });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleMarkAsPaid = async (invoice: InvoiceRecord) => {
    const selectedAccount =
      accounts?.find((a) => a.id === paymentAccountId) ||
      accounts?.find((a) => a.isLiquidCash) ||
      accounts?.[0];

    if (!selectedAccount) {
      toast({
        variant: 'destructive',
        title: 'Sin cuenta financiera',
        description: 'Crea al menos una cuenta bancaria o caja antes de registrar el pago.',
      });
      return;
    }

    if (isAuthenticated && activeClient) {
      setPayingInvoiceId(invoice.id);
      try {
        const parsedYear = Number(invoice.date?.slice(0, 4)) || selectedFinanceYear || new Date().getFullYear();
        const res = await gasClient.invoiceMarkPaid({
          invoiceId: invoice.id,
          year: parsedYear,
          sourceAccountId: selectedAccount.id,
          description: `Pago cuenta de cobro ${invoice.id} - ${activeClient.fullName}`,
        });

        setRemoteInvoices((prev) =>
          (prev || []).map((i) => (i.id === invoice.id ? { ...i, status: 'Pagado' } : i))
        );
        if (res.transaction) {
          if (parsedYear === historyYear) {
            setRemoteTransactions((prev) => [res.transaction!, ...(prev || [])]);
          }
          addTransaction(res.transaction);
        }
        setDetailedClient((prev) =>
          prev
            ? {
                ...prev,
                ltv: (prev.ltv || 0) + (res.alreadyPaid ? 0 : invoice.totalAmount),
                balance: Math.max(0, (prev.balance || 0) - invoice.totalAmount),
              }
            : prev
        );

        loadClientsLite(true).catch(() => {});
        onClientUpdated?.();

        toast({
          title: 'Pago registrado en Google Sheets',
          description: `La factura ${invoice.id} se marcó como pagada en ${selectedAccount.name}.`,
        });
      } catch (err) {
        toast({
          variant: 'destructive',
          title: 'Error registrando pago',
          description: err instanceof Error ? err.message : 'No se pudo actualizar la factura.',
        });
      } finally {
        setPayingInvoiceId(null);
      }
      return;
    }

    // Modo local / offline
    const newTx: Transaction = {
      id: `TX-${crypto.randomUUID().split('-')[0].toUpperCase()}`,
      date: Date.now(),
      type: 'INCOME',
      amount: invoice.totalAmount,
      description: `Ingreso por Pago Factura ${invoice.id}`,
      sourceAccountId: selectedAccount.id,
      clientId: activeClient?.id,
      documentId: invoice.id,
    };

    const updatedAccount = { ...selectedAccount, balance: selectedAccount.balance + invoice.totalAmount };

    try {
      await saveTransactionWithAccountBalance(newTx, updatedAccount);
      addTransaction(newTx);
      updateAccount(updatedAccount);
    } catch {
      toast({ variant: 'destructive', title: 'Error Atómico', description: 'Fallo registrando en el Libro Mayor.' });
      return;
    }

    updateInvoice({ ...invoice, status: 'Pagado' });
    if (activeClient) {
      updateClient({
        ...activeClient,
        balance: Math.max(0, (activeClient.balance || 0) - invoice.totalAmount),
      });
    }

    toast({
      title: 'Pago registrado',
      description: `Se cobró la factura ${invoice.id} en ${selectedAccount.name}.`,
    });
  };

  if (!activeClient) return null;

  const clientPhone = activeClient.whatsapp || activeClient.phone || '';
  const whatsappMessage =
    effectiveBalance > 0
      ? `Buen día\nSerían ${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Math.round(effectiveBalance))}\n\nNequi\nLlave 🔑\n3146620654\nRicardo Alvarez`
      : `Buen día ${activeClient.fullName.split(' ')[0] || ''}`.trim();
  const whatsappHref = buildWhatsAppUrl(clientPhone, whatsappMessage);
  const safeProofsUrl = getSafeExternalUrl(activeClient.proofsLink);

  const hasCommercialDetails = Boolean(
    (activeClient.adminCost && activeClient.adminCost > 0) ||
      (activeClient.discountPercentage && activeClient.discountPercentage > 0) ||
      activeClient.referredBy ||
      activeClient.address ||
      activeClient.legalRepName
  );

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:w-[580px] sm:max-w-none p-0 flex flex-col h-full bg-background/95 backdrop-blur-xl border-l"
      >
        {/* Barra superior fija con cierre evidente en móvil y PC */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 px-3.5 sm:px-5 h-14 border-b border-border/80 bg-background/95 backdrop-blur-md shrink-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="sm:hidden min-h-[44px] px-2 -ml-1 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground active:opacity-70"
          >
            <ArrowLeft className="w-4 h-4" />
            Cerrar
          </button>

          <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span>Perfil del cliente</span>
            {isLoadingDetail && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
          </div>

          <div className="flex items-center gap-1.5">
            {isLoadingDetail && <Loader2 className="sm:hidden w-4 h-4 animate-spin text-primary mr-1" />}
            {canWrite && (
              <Button variant="outline" size="sm" className="h-9" onClick={() => onEdit(activeClient)}>
                <Edit className="w-3.5 h-3.5 mr-1.5" /> Editar
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 sm:h-9 sm:w-9 text-muted-foreground hover:text-foreground"
              onClick={() => onOpenChange(false)}
              title="Cerrar panel"
              aria-label="Cerrar panel de cliente"
            >
              <X className="w-5 h-5 sm:w-4 sm:h-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {/* Header compacto con documento copiable, cambio rápido de estado y métricas */}
          <div className="bg-gradient-to-br from-primary/8 via-background to-background px-4 sm:px-6 py-4 sm:py-5 border-b space-y-3.5">
            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold leading-tight text-foreground">
                {activeClient.fullName || 'Sin nombre'}
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText(activeClient.documentId, 'doc', 'Documento')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-mono text-foreground hover:border-primary/60 transition-colors"
                  title="Copiar número de documento"
                >
                  <span className="tabular-nums">
                    {activeClient.documentType} {activeClient.documentId}
                  </span>
                  {copiedKey === 'doc' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3 text-muted-foreground" />
                  )}
                </button>

                {canWrite ? (
                  <div className="inline-flex items-center gap-1.5">
                    <Select
                      value={activeClient.serviceStatus}
                      onValueChange={handleQuickStatusChange}
                      disabled={isUpdatingStatus}
                    >
                      <SelectTrigger className="h-7 w-auto min-w-[130px] text-xs font-semibold px-2.5 bg-primary/15 border-primary/30 text-foreground rounded-lg">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value} displayLabel={opt.label}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isUpdatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                  </div>
                ) : (
                  <Badge variant={getClientStatusBadgeVariant(activeClient.serviceStatus, clientStatuses)}>
                    {getClientStatusLabel(activeClient.serviceStatus, clientStatuses)}
                  </Badge>
                )}
              </div>
            </div>

            {/* Métricas financieras en tira compacta de 2 columnas */}
            <div className="grid grid-cols-2 rounded-xl border border-border bg-card divide-x divide-border/70 overflow-hidden">
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Life-Time Value
                </p>
                <p className="text-lg sm:text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums truncate">
                  {formatCurrency(effectiveLtv)}
                </p>
              </div>
              <div className="px-3.5 py-2.5">
                <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Saldo Pendiente
                </p>
                <p
                  className={`text-lg sm:text-xl font-bold mt-0.5 tabular-nums truncate ${
                    effectiveBalance > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {formatCurrency(effectiveBalance)}
                </p>
              </div>
            </div>

            {/* Acciones rápidas con jerarquía clara */}
            <div className="flex items-center gap-2">
              <Button size="sm" className="flex-1 h-10 sm:h-9" onClick={() => onDocuments(activeClient)}>
                <FileText className="w-4 h-4 mr-1.5" /> Documentos
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1 h-10 sm:h-9"
                onClick={() => onCredentials(activeClient)}
              >
                <KeyRound className="w-4 h-4 mr-1.5" /> Accesos
              </Button>
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center h-10 w-10 sm:h-9 sm:w-auto sm:px-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors shrink-0 text-xs font-semibold gap-1.5"
                  title={effectiveBalance > 0 ? 'Enviar recordatorio por WhatsApp' : 'Escribir por WhatsApp'}
                  aria-label="Abrir WhatsApp"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">WhatsApp</span>
                </a>
              )}
            </div>
          </div>

          <Tabs defaultValue="overview" className="flex-1 flex flex-col">
            <div className="px-4 sm:px-6 pt-3 border-b">
              <TabsList className="bg-transparent h-auto p-0 flex gap-6">
                <TabsTrigger
                  value="overview"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2.5 text-sm"
                >
                  Visión General
                </TabsTrigger>
                <TabsTrigger
                  value="invoices"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2.5 text-sm relative"
                >
                  Facturación
                  {pendingInvoices.length > 0 && (
                    <span className="ml-1.5 inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white tabular-nums">
                      {pendingInvoices.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger
                  value="history"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2.5 text-sm"
                >
                  Historial
                </TabsTrigger>
              </TabsList>
            </div>

            <ScrollArea className="flex-1">
              <div className="p-4 sm:p-6">
                <TabsContent value="overview" className="m-0 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5" /> Correo
                      </p>
                      {activeClient.email ? (
                        <div className="flex items-center gap-1.5 mt-1">
                          <a
                            href={`mailto:${activeClient.email}`}
                            className="font-medium text-sm text-foreground hover:text-primary break-all"
                          >
                            {activeClient.email}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyText(activeClient.email!, 'email', 'Correo')}
                            className="p-1 rounded text-muted-foreground hover:text-foreground shrink-0"
                            title="Copiar correo"
                          >
                            {copiedKey === 'email' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <p className="font-medium text-sm mt-1 text-muted-foreground">—</p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" /> WhatsApp / Teléfono
                      </p>
                      {clientPhone ? (
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="font-medium text-sm tabular-nums">{clientPhone}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(clientPhone, 'phone', 'Teléfono')}
                            className="p-1 rounded text-muted-foreground hover:text-foreground shrink-0"
                            title="Copiar teléfono"
                          >
                            {copiedKey === 'phone' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <p className="font-medium text-sm mt-1 text-muted-foreground">—</p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Briefcase className="w-3.5 h-3.5" /> Asesor Asignado
                      </p>
                      <p className="font-medium text-sm mt-1">{activeClient.assignedAdvisor || 'Sin asignar'}</p>
                    </div>

                    <div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" /> Fecha de Ingreso
                      </p>
                      <p className="font-medium text-sm mt-1 tabular-nums">{activeClient.entryDate || '—'}</p>
                    </div>
                  </div>

                  {/* Enlace directo a soportes/comprobantes */}
                  {safeProofsUrl && (
                    <a
                      href={safeProofsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-sm font-medium text-foreground hover:border-primary/50 hover:bg-muted/50 transition-colors"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <ExternalLink className="w-4 h-4 text-primary shrink-0" />
                        Abrir carpeta de soportes y comprobantes
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">Abrir</span>
                    </a>
                  )}

                  {/* Notas del cliente */}
                  {activeClient.notes && activeClient.notes.trim() && (
                    <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5">
                      <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <StickyNote className="w-3.5 h-3.5 text-primary" /> Notas
                      </p>
                      <p className="text-sm text-foreground whitespace-pre-line leading-relaxed">
                        {activeClient.notes}
                      </p>
                    </div>
                  )}

                  {/* Condiciones comerciales y datos adicionales */}
                  {hasCommercialDetails && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <h3 className="text-sm font-semibold">Detalles Comerciales</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                          {activeClient.adminCost && activeClient.adminCost > 0 ? (
                            <div className="flex items-center justify-between sm:block rounded-lg border border-border/70 px-3 py-2">
                              <span className="text-xs text-muted-foreground">Administración</span>
                              <p className="font-semibold tabular-nums mt-0.5">
                                {formatCurrency(activeClient.adminCost)}
                              </p>
                            </div>
                          ) : null}
                          {activeClient.discountPercentage && activeClient.discountPercentage > 0 ? (
                            <div className="flex items-center justify-between sm:block rounded-lg border border-border/70 px-3 py-2">
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <Percent className="w-3 h-3" /> Descuento
                              </span>
                              <p className="font-semibold tabular-nums mt-0.5">{activeClient.discountPercentage}%</p>
                            </div>
                          ) : null}
                          {activeClient.referredBy && (
                            <div className="rounded-lg border border-border/70 px-3 py-2">
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <UserCheck className="w-3 h-3" /> Referido por
                              </span>
                              <p className="font-medium mt-0.5">{activeClient.referredBy}</p>
                            </div>
                          )}
                          {activeClient.legalRepName && (
                            <div className="rounded-lg border border-border/70 px-3 py-2">
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <Building2 className="w-3 h-3" /> Representante legal
                              </span>
                              <p className="font-medium mt-0.5">
                                {activeClient.legalRepName}
                                {activeClient.legalRepId ? ` (${activeClient.legalRepId})` : ''}
                              </p>
                            </div>
                          )}
                          {activeClient.address && (
                            <div className="sm:col-span-2 rounded-lg border border-border/70 px-3 py-2">
                              <span className="text-xs text-muted-foreground flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> Dirección
                              </span>
                              <p className="font-medium mt-0.5">{activeClient.address}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  <Separator />

                  <div>
                    <h3 className="text-sm font-semibold mb-3">Servicios Contratados</h3>
                    {activeClient.contractedServices && activeClient.contractedServices.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {activeClient.contractedServices.map((serviceId) => (
                          <Badge key={serviceId} variant="secondary">
                            {resolveServiceName(serviceId)}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No hay servicios contratados registrados.</p>
                    )}
                  </div>

                  {activeClient.beneficiaries && activeClient.beneficiaries.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-semibold mb-3 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-primary" />
                          Beneficiarios ({activeClient.beneficiaries.length})
                        </h3>
                        <div className="space-y-2">
                          {activeClient.beneficiaries.map((b) => (
                            <div
                              key={b.id}
                              className="flex items-center justify-between gap-2 text-sm p-2.5 rounded-lg border bg-muted/20"
                            >
                              <span className="font-medium truncate">{b.name}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyText(b.documentId, `ben-${b.id}`, `Documento de ${b.name}`)}
                                className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground shrink-0"
                                title="Copiar documento del beneficiario"
                              >
                                <span className="tabular-nums">{b.documentId}</span>
                                {copiedKey === `ben-${b.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </TabsContent>

                <TabsContent value="invoices" className="m-0 space-y-4">
                  {pendingInvoices.length > 0 && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3.5 space-y-3">
                      <div>
                        <h4 className="text-red-700 dark:text-red-400 font-semibold text-sm flex items-center gap-2">
                          <Receipt className="w-4 h-4" /> Alerta de Cartera
                        </h4>
                        <p className="text-xs sm:text-sm text-red-600/80 dark:text-red-300/80 mt-0.5">
                          Este cliente tiene {pendingInvoices.length} factura(s) pendiente(s) por{' '}
                          <strong className="tabular-nums">{formatCurrency(activeBalance)}</strong>.
                        </p>
                      </div>

                      {canWrite && accounts && accounts.length > 0 && (
                        <div className="pt-2 border-t border-red-500/15 flex flex-col sm:flex-row sm:items-center gap-2">
                          <label className="text-xs font-medium text-foreground flex items-center gap-1.5 shrink-0">
                            <Wallet className="w-3.5 h-3.5 text-primary" /> Cuenta destino del recaudo:
                          </label>
                          <Select value={paymentAccountId} onValueChange={setPaymentAccountId}>
                            <SelectTrigger className="h-9 text-xs bg-background flex-1">
                              <SelectValue placeholder="Seleccionar cuenta" />
                            </SelectTrigger>
                            <SelectContent>
                              {accounts.map((acc) => (
                                <SelectItem key={acc.id} value={acc.id} displayLabel={acc.name}>
                                  {acc.name} ({formatCurrency(acc.balance)})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  )}

                  <h3 className="text-sm font-semibold">Documentos y Facturas</h3>
                  {isLoadingDetail && remoteInvoices === null ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                      Consultando facturación...
                    </div>
                  ) : clientInvoices.length > 0 ? (
                    <div className="space-y-2.5">
                      {clientInvoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-3 border rounded-xl hover:bg-muted/40 transition-colors gap-2.5"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-sm font-mono">{inv.id}</p>
                              <Badge
                                variant={
                                  inv.status === 'Pagado'
                                    ? 'default'
                                    : inv.status === 'Pendiente'
                                      ? 'destructive'
                                      : 'secondary'
                                }
                                className="text-[10px] h-4 cursor-default"
                              >
                                {inv.status}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                              Emitida: {inv.date} · Vence: {inv.dueDate}
                            </p>
                          </div>
                          <div className="flex items-center justify-between w-full sm:w-auto gap-3">
                            <p className="font-semibold font-mono tabular-nums">{formatCurrency(inv.totalAmount)}</p>
                            {canWrite && inv.status === 'Pendiente' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={payingInvoiceId === inv.id}
                                className="h-9 sm:h-8 text-xs bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800"
                                onClick={() => handleMarkAsPaid(inv)}
                              >
                                {payingInvoiceId === inv.id && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                                Marcar Pagado
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-muted-foreground border rounded-xl border-dashed">
                      <FileClock className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p className="text-sm">No hay facturas registradas.</p>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="history" className="m-0 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">Movimientos Contables</h3>
                    <div className="w-28">
                      <Select
                        value={String(historyYear)}
                        onValueChange={(v: string) => setHistoryYear(Number(v))}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {availableHistoryYears.map((yr) => (
                            <SelectItem key={yr} value={String(yr)}>
                              {yr}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {isLoadingHistory ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                      Consultando movimientos de {historyYear}...
                    </div>
                  ) : clientTransactions.length > 0 ? (
                    <div className="relative border-l border-muted ml-3 pl-4 space-y-5">
                      {clientTransactions.map((tx) => (
                        <div key={tx.id} className="relative">
                          <div
                            className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-background ring-2 ${
                              tx.type === 'INCOME'
                                ? 'bg-emerald-500 ring-emerald-500/20'
                                : 'bg-red-500 ring-red-500/20'
                            }`}
                          />
                          <div>
                            <div className="flex justify-between items-start gap-2">
                              <p className="text-sm font-medium">{tx.description}</p>
                              <p
                                className={`text-sm font-semibold font-mono tabular-nums shrink-0 ${
                                  tx.type === 'INCOME'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {tx.type === 'INCOME' ? '+' : '-'}
                                {formatCurrency(tx.amount)}
                              </p>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                              {format(new Date(tx.date), "d 'de' MMMM, yyyy", { locale: es })}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-muted-foreground border rounded-xl border-dashed">
                      <CreditCard className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p className="text-sm">No hay transacciones registradas en {historyYear}.</p>
                    </div>
                  )}
                </TabsContent>
              </div>
            </ScrollArea>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
};
