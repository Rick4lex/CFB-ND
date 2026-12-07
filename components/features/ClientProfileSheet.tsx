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
  Card,
  CardContent,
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
} from 'lucide-react';
import { useAppStore } from '../../lib/store';
import { gasClient } from '../../lib/api/gasClient';
import { Client, Transaction, InvoiceRecord } from '../../lib/types';
import { formatCurrency } from '../../lib/utils';
import { CLIENT_STATUS_META } from '../../lib/crm-states';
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

  const [detailedClient, setDetailedClient] = useState<Client | null>(client);
  const [remoteInvoices, setRemoteInvoices] = useState<InvoiceRecord[] | null>(null);
  const [remoteTransactions, setRemoteTransactions] = useState<Transaction[] | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    setDetailedClient(client);
    setRemoteInvoices(null);
    setRemoteTransactions(null);

    if (!isOpen || !client || !isAuthenticated) return;

    let cancelled = false;
    setIsLoadingDetail(true);

    Promise.all([
      gasClient.clientGetDetail(client.id, true),
      gasClient
        .financeQuery({
          year: selectedFinanceYear || new Date().getFullYear(),
          clientId: client.id,
          page: 1,
          pageSize: 50,
        })
        .catch(() => null),
    ])
      .then(([detailRes, txRes]) => {
        if (cancelled) return;
        setDetailedClient(detailRes.client);
        setRemoteInvoices(detailRes.invoices || []);
        if (txRes) {
          setRemoteTransactions(txRes.items || []);
        }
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
  }, [isOpen, client, isAuthenticated, selectedFinanceYear]);

  const activeClient = detailedClient || client;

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
      .filter((t) => t.clientId === activeClient.id)
      .sort((a, b) => b.date - a.date);
  }, [remoteTransactions, localTransactions, activeClient]);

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

  const handleMarkAsPaid = async (invoice: InvoiceRecord) => {
    const firstAccount = accounts?.find((a) => a.isLiquidCash) || accounts?.[0];
    if (!firstAccount) {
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
          sourceAccountId: firstAccount.id,
          description: `Pago cuenta de cobro ${invoice.id} - ${activeClient.fullName}`,
        });

        setRemoteInvoices((prev) =>
          (prev || []).map((i) => (i.id === invoice.id ? { ...i, status: 'Pagado' } : i))
        );
        if (res.transaction) {
          setRemoteTransactions((prev) => [res.transaction!, ...(prev || [])]);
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
          description: `La factura ${invoice.id} se marcó como pagada y se registró el ingreso en ${firstAccount.name}.`,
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
      sourceAccountId: firstAccount.id,
      clientId: activeClient?.id,
      documentId: invoice.id,
    };

    const updatedAccount = { ...firstAccount, balance: firstAccount.balance + invoice.totalAmount };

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
      description: `Se cobró la factura ${invoice.id} con éxito.`,
    });
  };

  if (!activeClient) return null;

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:w-[600px] sm:max-w-none p-0 flex flex-col h-full bg-background/95 backdrop-blur-xl border-l">
        <div className="flex-1 overflow-auto">
          {/* Header */}
          <div className="bg-gradient-to-br from-primary/10 via-background to-background p-6 border-b">
            <div className="flex justify-between items-start gap-3 mb-4">
              <div>
                <h2 className="text-2xl font-bold">{activeClient.fullName || 'Sin nombre'}</h2>
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 mt-1">
                  <Badge variant="outline" className="font-mono">
                    {activeClient.documentType} {activeClient.documentId}
                  </Badge>
                  <Badge variant="secondary">
                    {CLIENT_STATUS_META[activeClient.serviceStatus]?.label || activeClient.serviceStatus}
                  </Badge>
                  {isLoadingDetail && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                </div>
              </div>
              {canWrite && (
                <Button variant="outline" size="sm" onClick={() => onEdit(activeClient)}>
                  <Edit className="w-4 h-4 mr-2" /> Editar
                </Button>
              )}
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 mt-6">
              <Card className="bg-emerald-500/10 border-emerald-500/20 shadow-none">
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                    Life-Time Value
                  </p>
                  <h3 className="text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
                    {formatCurrency((activeClient.ltv || 0) > 0 ? activeClient.ltv! : ltv)}
                  </h3>
                  <p className="text-xs text-emerald-600/80 mt-1">Ingresos históricos</p>
                </CardContent>
              </Card>
              <Card className="bg-amber-500/10 border-amber-500/20 shadow-none">
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                    Saldo Pendiente
                  </p>
                  <h3 className="text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1 tabular-nums">
                    {formatCurrency(activeBalance > 0 ? activeBalance : activeClient.balance || 0)}
                  </h3>
                  <p className="text-xs text-amber-600/80 mt-1">Cuentas por cobrar</p>
                </CardContent>
              </Card>
            </div>

            <div className="flex gap-2 mt-4">
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => onDocuments(activeClient)}>
                <FileText className="w-4 h-4 mr-2" /> Documentos
              </Button>
              <Button size="sm" variant="secondary" className="flex-1" onClick={() => onCredentials(activeClient)}>
                <KeyRound className="w-4 h-4 mr-2" /> Accesos
              </Button>
            </div>
          </div>

          <Tabs defaultValue="overview" className="flex-1 flex flex-col">
            <div className="px-6 pt-4 border-b">
              <TabsList className="bg-transparent h-auto p-0 flex gap-6">
                <TabsTrigger
                  value="overview"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2"
                >
                  Visión General
                </TabsTrigger>
                <TabsTrigger
                  value="invoices"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2 relative"
                >
                  Facturación
                  {pendingInvoices.length > 0 && (
                    <span className="absolute -top-1 -right-4 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {pendingInvoices.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger
                  value="history"
                  className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-primary border-b-2 border-transparent rounded-none px-0 pb-2"
                >
                  Historial
                </TabsTrigger>
              </TabsList>
            </div>

            <ScrollArea className="flex-1">
              <div className="p-6">
                <TabsContent value="overview" className="m-0 space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <Mail className="w-3 h-3" /> Correo
                      </p>
                      <p className="font-medium text-sm mt-1 break-all">{activeClient.email || '—'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <Phone className="w-3 h-3" /> WhatsApp / Teléfono
                      </p>
                      <p className="font-medium text-sm mt-1">{activeClient.whatsapp || activeClient.phone || '—'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <Briefcase className="w-3 h-3" /> Asesor Asignado
                      </p>
                      <p className="font-medium text-sm mt-1">{activeClient.assignedAdvisor || 'Sin asignar'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Fecha de Ingreso
                      </p>
                      <p className="font-medium text-sm mt-1 tabular-nums">{activeClient.entryDate || '—'}</p>
                    </div>
                  </div>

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
                              className="flex items-center justify-between text-sm p-2.5 rounded-lg border bg-muted/20"
                            >
                              <span className="font-medium">{b.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">{b.documentId}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </TabsContent>

                <TabsContent value="invoices" className="m-0 space-y-4">
                  {pendingInvoices.length > 0 && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 mb-6">
                      <h4 className="text-red-700 dark:text-red-400 font-semibold text-sm flex items-center gap-2">
                        <Receipt className="w-4 h-4" /> Alerta de Cartera
                      </h4>
                      <p className="text-sm text-red-600/80 mt-1">
                        Este cliente tiene {pendingInvoices.length} factura(s) pendiente(s) de pago.
                      </p>
                    </div>
                  )}

                  <h3 className="text-sm font-semibold">Documentos y Facturas</h3>
                  {isLoadingDetail && remoteInvoices === null ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                      Consultando facturación...
                    </div>
                  ) : clientInvoices.length > 0 ? (
                    <div className="space-y-3">
                      {clientInvoices.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-3 border rounded-lg hover:bg-muted/50 transition-colors gap-3"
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
                              Emitida: {inv.date} • Vence: {inv.dueDate}
                            </p>
                          </div>
                          <div className="flex items-center justify-between w-full sm:w-auto gap-4">
                            <p className="font-semibold font-mono tabular-nums">{formatCurrency(inv.totalAmount)}</p>
                            {canWrite && inv.status === 'Pendiente' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={payingInvoiceId === inv.id}
                                className="h-8 text-xs bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800"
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
                    <div className="text-center py-8 text-muted-foreground border rounded-lg border-dashed">
                      <FileClock className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p className="text-sm">No hay facturas registradas.</p>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="history" className="m-0 space-y-4">
                  <h3 className="text-sm font-semibold">Movimientos Contables ({selectedFinanceYear})</h3>
                  {clientTransactions.length > 0 ? (
                    <div className="relative border-l border-muted ml-3 pl-4 space-y-6">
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
                    <div className="text-center py-8 text-muted-foreground border rounded-lg border-dashed">
                      <CreditCard className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p className="text-sm">No hay transacciones registradas en {selectedFinanceYear}.</p>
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
