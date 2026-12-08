import { useState, useMemo, useCallback, useRef, type ChangeEvent, useEffect } from 'react';
import {
  UserCog,
  Building,
  PlusCircle,
  Search,
  FileText,
  Trash2,
  Filter,
  ChevronLeft,
  ChevronRight,
  X,
  Download,
  Upload,
  KeyRound,
  Wrench,
  ClipboardList,
  Plus,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  MoreVertical,
  Calendar,
  Eye,
  Tag,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Papa from 'papaparse';
import { useAppStore } from '../lib/store';
import { useClientOperations } from '../hooks/useClientOperations';
import { gasClient } from '../lib/api/gasClient';
import type { ClientsQueryResponse } from '../lib/api/types';
import { PageLayout } from '../components/layout/Layout';
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/Shared';
import { EntityManagerDialog, AdvisorManagerDialog, ClientFormDialog, ClientCredentialsDialog } from '../components/features/Dialogs';
import { ClientStatusManagerDialog } from '../components/features/ClientStatusManagerDialog';
import { ClientProfileSheet } from '../components/features/ClientProfileSheet';
import { QuickImportDialog } from '../components/features/QuickImportDialog';
import { Client, Advisor, Entity, ClientWithMultiple } from '../lib/types';
import {
  CLIENT_STATUS,
  CLIENT_CSV_COLUMNS,
  getClientStatusBadgeVariant,
  getClientStatusLabel,
} from '../lib/crm-states';
import { useToast } from '../hooks/use-toast';
import { normalizeString, formatCurrency } from '../lib/utils';

const ITEMS_PER_PAGE = 20;

const isCurrentMonthEntry = (entryDate?: string): boolean => {
  if (!entryDate) return false;
  const trimmed = String(entryDate).trim();
  if (!trimmed) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) {
    return Number(isoMatch[1]) === currentYear && Number(isoMatch[2]) === currentMonth;
  }

  const latamMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (latamMatch) {
    return Number(latamMatch[3]) === currentYear && Number(latamMatch[2]) === currentMonth;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getFullYear() === currentYear && parsed.getMonth() + 1 === currentMonth;
};

export const ClientsView = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  // Store Global
  const {
    clients: localClients,
    clientsLite,
    advisors,
    entities,
    clientStatuses,
    transactions,
    catalogServices,
    authSession,
    isAuthenticated,
    setAdvisors,
    setEntities,
    loadClientsLite,
    saveMasterCollectionToGas,
  } = useAppStore();

  const canWrite = !isAuthenticated || authSession?.role === 'ADMIN' || authSession?.role === 'OPERATOR';
  const canDelete = !isAuthenticated || authSession?.role === 'ADMIN';

  // Hook Controlador
  const { saveClient, deleteClient, repairClient, isMutating } = useClientOperations();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fetchSeqRef = useRef(0);

  // Modals
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [isLoadingEditDetail, setIsLoadingEditDetail] = useState(false);

  // Profile Sheet
  const [isProfileSheetOpen, setIsProfileSheetOpen] = useState(false);
  const [profileClient, setProfileClient] = useState<Client | null>(null);

  const [isAdvisorModalOpen, setIsAdvisorModalOpen] = useState(false);
  const [isEntityModalOpen, setIsEntityModalOpen] = useState(false);
  const [isStatusManagerOpen, setIsStatusManagerOpen] = useState(false);
  const [isCredentialsModalOpen, setIsCredentialsModalOpen] = useState(false);
  const [credentialsClient, setCredentialsClient] = useState<Client | null>(null);
  const [isLoadingCredentials, setIsLoadingCredentials] = useState(false);

  // Delete confirmation dialog
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);

  // Quick Import
  const [isQuickImportOpen, setIsQuickImportOpen] = useState(false);

  // Repair Mode State
  const [isRepairMode, setIsRepairMode] = useState(false);

  // Filters State
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [advisorFilter, setAdvisorFilter] = useState<string>('all');
  const [debtFilter, setDebtFilter] = useState<'all' | 'debtors' | 'current'>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [onlyThisMonth, setOnlyThisMonth] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  // Pagination & Server Query State
  const [currentPage, setCurrentPage] = useState(1);
  const [serverData, setServerData] = useState<ClientsQueryResponse | null>(null);
  const [isLoadingClients, setIsLoadingClients] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Debounce real para la barra de búsqueda
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchTerm(searchTerm.trim());
      setCurrentPage(1);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  // Cargar índice liviano de clientes para métricas y selectores
  useEffect(() => {
    if (isAuthenticated) {
      loadClientsLite(false).catch(() => {});
    }
  }, [isAuthenticated, loadClientsLite]);

  // Consulta en servidor a CFBND_CRM_DB (CLIENTS_QUERY)
  const fetchClientsFromServer = useCallback(async () => {
    if (!isAuthenticated) return;
    const seq = ++fetchSeqRef.current;
    setIsLoadingClients(true);
    setQueryError(null);

    try {
      const sortBy = sortOrder === 'name' ? 'fullName' : 'entryDate';
      const sortDir = sortOrder === 'newest' ? 'desc' : 'asc';
      const hasBalance =
        debtFilter === 'debtors' ? 'positive' : debtFilter === 'current' ? 'zero' : '';

      const needsClientSideFilter = serviceFilter !== 'all' || onlyThisMonth;

      const res = await gasClient.clientsQuery({
        q: debouncedSearchTerm,
        serviceStatus: statusFilter === 'all' ? '' : statusFilter,
        assignedAdvisor: advisorFilter === 'all' ? '' : advisorFilter,
        hasBalance,
        sortBy,
        sortDir,
        page: needsClientSideFilter ? 1 : currentPage,
        pageSize: needsClientSideFilter ? 500 : ITEMS_PER_PAGE,
      });

      if (seq === fetchSeqRef.current) {
        setServerData(res);
      }
    } catch (err) {
      if (seq === fetchSeqRef.current) {
        const message = err instanceof Error ? err.message : 'No se pudieron consultar los clientes.';
        setQueryError(message);
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setIsLoadingClients(false);
      }
    }
  }, [isAuthenticated, debouncedSearchTerm, statusFilter, advisorFilter, debtFilter, serviceFilter, onlyThisMonth, sortOrder, currentPage]);

  useEffect(() => {
    fetchClientsFromServer();
  }, [fetchClientsFromServer]);

  const getStatusLabel = useCallback(
    (status: string) => getClientStatusLabel(status, clientStatuses),
    [clientStatuses]
  );

  const getStatusBadgeVariant = useCallback(
    (status: string) => getClientStatusBadgeVariant(status, clientStatuses),
    [clientStatuses]
  );

  // Opciones dinámicas de filtros (combinando estados personalizados + facetas reales de Sheets)
  const statusFilterOptions = useMemo(() => {
    const set = new Set<string>();
    clientStatuses
      .filter((s) => s.active !== false)
      .forEach((s) => set.add(s.key));
    if (serverData?.facets?.byStatus) {
      Object.keys(serverData.facets.byStatus).forEach((s) => {
        if (s && s !== 'Sin estado') set.add(s);
      });
    } else {
      localClients.forEach((c) => {
        if (c.serviceStatus) set.add(c.serviceStatus);
      });
    }
    return Array.from(set);
  }, [clientStatuses, serverData, localClients]);

  const advisorFilterOptions = useMemo(() => {
    const set = new Set<string>(advisors.map((a) => a.name).filter(Boolean));
    if (serverData?.facets?.byAdvisor) {
      Object.keys(serverData.facets.byAdvisor).forEach((adv) => {
        if (adv && adv !== 'Sin asesor') set.add(adv);
      });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [advisors, serverData]);

  const availableServices = useMemo(() => {
    const map = new Map<string, string>();
    catalogServices.forEach((s) => map.set(s.id, s.name));
    const sourceList = clientsLite.length > 0 ? clientsLite : localClients;
    sourceList.forEach((c) => {
      c.contractedServices?.forEach((s) => {
        if (!map.has(s)) map.set(s, s);
      });
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [catalogServices, clientsLite, localClients]);

  // Fallback local cuando no hay sesión GAS; en modo GAS usamos la respuesta del servidor
  const localFilteredClients = useMemo(() => {
    if (isAuthenticated) return [];
    const normalizedSearch = normalizeString(debouncedSearchTerm);

    const result = localClients
      .map((c) => {
        const clientIncome = transactions
          .filter((t) => t.clientId === c.id && t.type === 'INCOME')
          .reduce((sum, t) => sum + t.amount, 0);

        return {
          ...c,
          calculatedLtv: clientIncome || c.ltv || 0,
        };
      })
      .filter((c) => {
        const matchesSearch =
          !normalizedSearch ||
          normalizeString(c.fullName).includes(normalizedSearch) ||
          c.documentId.includes(normalizedSearch);
        const matchesStatus = statusFilter === 'all' || c.serviceStatus === statusFilter;
        const matchesAdvisor = advisorFilter === 'all' || c.assignedAdvisor === advisorFilter;
        const matchesDebt =
          debtFilter === 'all'
            ? true
            : debtFilter === 'debtors'
              ? (c.balance || 0) > 0
              : (c.balance || 0) <= 0;
        const matchesService =
          serviceFilter === 'all' || (c.contractedServices && c.contractedServices.includes(serviceFilter));
        const matchesMonth = !onlyThisMonth || isCurrentMonthEntry(c.entryDate);
        return matchesSearch && matchesStatus && matchesAdvisor && matchesDebt && matchesService && matchesMonth;
      });

    result.sort((a, b) => {
      if (sortOrder === 'name') return a.fullName.localeCompare(b.fullName);
      const dateA = new Date(a.entryDate).getTime();
      const dateB = new Date(b.entryDate).getTime();
      return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
    });

    return result;
  }, [isAuthenticated, localClients, transactions, debouncedSearchTerm, statusFilter, advisorFilter, debtFilter, serviceFilter, onlyThisMonth, sortOrder]);

  // Filas visibles en la tabla (servidor o local)
  const { displayedClients, totalFilteredCount, totalPages } = useMemo(() => {
    if (!isAuthenticated) {
      const pages = Math.max(1, Math.ceil(localFilteredClients.length / ITEMS_PER_PAGE));
      const slice = localFilteredClients.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
      return {
        displayedClients: slice,
        totalFilteredCount: localFilteredClients.length,
        totalPages: pages,
      };
    }

    const rawItems = (serverData?.items || []).map((c) => ({
      ...c,
      calculatedLtv: c.ltv || 0,
    }));

    if (serviceFilter !== 'all' || onlyThisMonth) {
      const filtered = rawItems.filter((c) => {
        const okService = serviceFilter === 'all' || Boolean(c.contractedServices?.includes(serviceFilter));
        const okMonth = !onlyThisMonth || isCurrentMonthEntry(c.entryDate);
        return okService && okMonth;
      });
      const pages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
      return {
        displayedClients: filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE),
        totalFilteredCount: filtered.length,
        totalPages: pages,
      };
    }

    return {
      displayedClients: rawItems,
      totalFilteredCount: serverData?.total ?? 0,
      totalPages: serverData?.totalPages ?? 1,
    };
  }, [isAuthenticated, serverData, localFilteredClients, serviceFilter, onlyThisMonth, currentPage]);

  // KPIs globales (7 métricas reales sin consultas extra)
  const stats = useMemo(() => {
    if (isAuthenticated) {
      const byStatus = serverData?.facets?.byStatus || {};
      const activeByLegacy = byStatus['Activo'] || 0;
      const activeByModern = byStatus['active_current'] || 0;
      const active = serverData
        ? activeByLegacy + activeByModern
        : clientsLite.filter((c) => c.serviceStatus === 'Activo' || c.serviceStatus === 'active_current').length;

      const pendingCandidates: Array<[string, number]> = [
        ['En trámite', byStatus['En trámite'] || 0],
        ['Documentación pendiente', byStatus['Documentación pendiente'] || 0],
        ['negotiation', byStatus['negotiation'] || 0],
      ];
      pendingCandidates.sort((a, b) => b[1] - a[1]);

      const pending = serverData
        ? pendingCandidates.reduce((sum, [, count]) => sum + count, 0)
        : clientsLite.filter((c) =>
            ['En trámite', 'Documentación pendiente', 'negotiation'].includes(c.serviceStatus)
          ).length;

      const debtors = clientsLite.filter((c) => (c.balance || 0) > 0).length;
      const receivable = clientsLite.reduce((sum, c) => sum + (c.balance || 0), 0);
      const newThisMonth = clientsLite.filter((c) => isCurrentMonthEntry(c.entryDate)).length;
      const totalLtv = clientsLite.reduce((sum, c) => sum + (c.ltv || 0), 0);

      return {
        total: serverData?.totalAllClients ?? clientsLite.length,
        active,
        debtors,
        receivable,
        pending,
        newThisMonth,
        totalLtv,
        activeStatusKey: activeByModern > activeByLegacy ? 'active_current' : 'Activo',
        pendingStatusKey: pendingCandidates[0][1] > 0 ? pendingCandidates[0][0] : 'En trámite',
      };
    }

    const incomeByClient = new Map<string, number>();
    transactions.forEach((t) => {
      if (t.type === 'INCOME' && t.clientId) {
        incomeByClient.set(t.clientId, (incomeByClient.get(t.clientId) || 0) + (t.amount || 0));
      }
    });

    const totalBalance = localClients.reduce((sum, c) => sum + (c.balance || 0), 0);
    const debtors = localClients.filter((c) => (c.balance || 0) > 0).length;
    const newThisMonth = localClients.filter((c) => isCurrentMonthEntry(c.entryDate)).length;
    const totalLtv = localClients.reduce((sum, c) => sum + (incomeByClient.get(c.id) || c.ltv || 0), 0);

    return {
      total: localClients.length,
      active: localClients.filter((c) => c.serviceStatus === 'Activo' || c.serviceStatus === 'active_current').length,
      debtors,
      receivable: totalBalance,
      pending: localClients.filter((c) =>
        ['En trámite', 'Documentación pendiente', 'negotiation'].includes(c.serviceStatus)
      ).length,
      newThisMonth,
      totalLtv,
      activeStatusKey: 'Activo',
      pendingStatusKey: 'En trámite',
    };
  }, [isAuthenticated, serverData, clientsLite, localClients, transactions]);

  // --- Handlers ---
  const handleOpenProfile = (client: Client) => {
    setProfileClient(client);
    setIsProfileSheetOpen(true);
  };

  const handleCreate = () => {
    setEditingClient(null);
    setIsRepairMode(false);
    setIsClientModalOpen(true);
  };

  const handleRepairClick = async (client: Client) => {
    setIsProfileSheetOpen(false);
    setIsRepairMode(true);
    setEditingClient(client);
    setIsClientModalOpen(true);

    // Cargar beneficiarios y credenciales completas desde GAS antes de editar
    if (isAuthenticated) {
      setIsLoadingEditDetail(true);
      try {
        const detail = await gasClient.clientGetDetail(client.id, false);
        setEditingClient(detail.client);
      } catch {
        // Mantener datos base si falla el detalle
      } finally {
        setIsLoadingEditDetail(false);
      }
    }
  };

  const handleShowCredentials = async (client: Client) => {
    setIsProfileSheetOpen(false);
    setCredentialsClient(client);
    setIsCredentialsModalOpen(true);

    if (isAuthenticated) {
      setIsLoadingCredentials(true);
      try {
        const detail = await gasClient.clientGetDetail(client.id, false);
        setCredentialsClient(detail.client);
      } catch (err) {
        toast({
          variant: 'destructive',
          title: 'Error cargando accesos',
          description: err instanceof Error ? err.message : 'No se pudieron obtener las credenciales.',
        });
      } finally {
        setIsLoadingCredentials(false);
      }
    }
  };

  const handleSaveClientWrapper = async (saveData: ClientWithMultiple) => {
    let success = false;
    if (isRepairMode && editingClient) {
      success = await repairClient(editingClient.id, saveData.client);
    } else {
      success = await saveClient(saveData);
    }

    if (success) {
      setIsClientModalOpen(false);
      setEditingClient(null);
      setIsRepairMode(false);
      if (isAuthenticated) {
        await fetchClientsFromServer();
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!clientToDelete) return;
    const ok = await deleteClient(clientToDelete.id, clientToDelete.fullName);
    setClientToDelete(null);
    if (ok && isAuthenticated) {
      await fetchClientsFromServer();
    }
  };

  const handleSaveAdvisors = async (newAdvisors: Advisor[]) => {
    setAdvisors(newAdvisors);
    if (isAuthenticated) {
      try {
        await saveMasterCollectionToGas('advisors', newAdvisors);
        toast({ title: 'Asesores sincronizados', description: 'Cambios guardados en Google Sheets.' });
      } catch (err) {
        toast({
          variant: 'destructive',
          title: 'Error sincronizando asesores',
          description: err instanceof Error ? err.message : 'Guardado solo localmente.',
        });
      }
    } else {
      toast({ title: 'Asesores actualizados', description: 'La lista de asesores ha sido guardada.' });
    }
  };

  const handleSaveEntities = async (newEntities: Entity[]) => {
    setEntities(newEntities);
    if (isAuthenticated) {
      try {
        await saveMasterCollectionToGas('entities', newEntities);
        toast({ title: 'Entidades sincronizadas', description: 'Cambios guardados en Google Sheets.' });
      } catch (err) {
        toast({
          variant: 'destructive',
          title: 'Error sincronizando entidades',
          description: err instanceof Error ? err.message : 'Guardado solo localmente.',
        });
      }
    } else {
      toast({ title: 'Entidades actualizadas', description: 'La lista de entidades ha sido guardada.' });
    }
  };

  const handleExportCSV = async () => {
    let sourceToExport: Client[] = displayedClients;

    if (isAuthenticated && totalFilteredCount > displayedClients.length) {
      try {
        const sortBy = sortOrder === 'name' ? 'fullName' : 'entryDate';
        const sortDir = sortOrder === 'newest' ? 'desc' : 'asc';
        const hasBalance =
          debtFilter === 'debtors' ? 'positive' : debtFilter === 'current' ? 'zero' : '';
        const allRes = await gasClient.clientsQuery({
          q: debouncedSearchTerm,
          serviceStatus: statusFilter === 'all' ? '' : statusFilter,
          assignedAdvisor: advisorFilter === 'all' ? '' : advisorFilter,
          hasBalance,
          sortBy,
          sortDir,
          page: 1,
          pageSize: 500,
        });
        sourceToExport = allRes.items.filter((c) => {
          const okService = serviceFilter === 'all' || Boolean(c.contractedServices?.includes(serviceFilter));
          const okMonth = !onlyThisMonth || isCurrentMonthEntry(c.entryDate);
          return okService && okMonth;
        });
      } catch {
        // Exportar página actual como respaldo
      }
    }

    if (sourceToExport.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin datos',
        description: 'No hay datos para exportar con los filtros actuales.',
      });
      return;
    }

    const csvData = sourceToExport.map((c) => {
      const row: Record<string, unknown> = {};
      CLIENT_CSV_COLUMNS.forEach((col) => {
        if (col.key === 'serviceStatus') {
          row[col.label] = getStatusLabel(c.serviceStatus);
        } else if (col.key === 'contractedServices') {
          row[col.label] = c.contractedServices?.join(';') || '';
        } else if (col.key === 'id') {
          row[col.label] = c.id && String(c.id) !== 'undefined' ? c.id : crypto.randomUUID();
        } else if (col.key === 'entryDate') {
          row[col.label] = c.entryDate;
        } else {
          row[col.label] = (c as any)[col.key] || '';
        }
      });
      return row;
    });

    const csvContent = Papa.unparse(csvData, { delimiter: ';' });
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `clientes_cfbnd_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const getStatusKeyFromLabel = (label: string) => {
    const cleaned = label.trim();
    const lower = cleaned.toLowerCase();
    const matched = clientStatuses.find(
      (s) => s.label.toLowerCase() === lower || s.key.toLowerCase() === lower
    );
    if (matched) return matched.key;

    if (lower === 'contacto inicial') return CLIENT_STATUS.INITIAL_CONTACT;
    if (lower === 'prospecto') return CLIENT_STATUS.PROSPECT;
    if (lower === 'activo' || lower === 'activo - al día' || lower === 'activo — al día')
      return CLIENT_STATUS.ACTIVE_CURRENT;
    if (lower === 'mora' || lower === 'con deuda / moroso') return CLIENT_STATUS.DEBTOR;
    if (lower === 'suspendido') return CLIENT_STATUS.SUSPENDED;
    if (lower === 'retirado') return CLIENT_STATUS.CHURNED;
    if (lower.includes('trámite') || lower.includes('pendiente')) return CLIENT_STATUS.INITIAL_CONTACT;

    return cleaned || CLIENT_STATUS.INITIAL_CONTACT;
  };

  const processCSVData = (csvText: string) => {
    Papa.parse(csvText, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const parsedData = results.data;
        const headers = results.meta.fields || [];
        const headerMap: Record<string, string> = {};

        headers.forEach((actualHeader) => {
          const normalizedActual = normalizeString(actualHeader);
          const matchingCol = CLIENT_CSV_COLUMNS.find(
            (col) =>
              normalizeString(col.label) === normalizedActual || normalizeString(col.key) === normalizedActual
          );
          if (matchingCol) {
            headerMap[actualHeader] = matchingCol.key;
          }
        });

        try {
          const importedClients: Client[] = parsedData.map((row: any) => {
            const client: any = { beneficiaries: [], credentials: [] };

            Object.entries(row).forEach(([actualHeader, val]) => {
              const key = headerMap[actualHeader];
              if (!key) return;
              const value = val !== undefined ? String(val).trim() : '';

              if (key === 'serviceStatus') {
                client.serviceStatus = getStatusKeyFromLabel(value);
              } else if (key === 'contractedServices') {
                client.contractedServices = value ? value.split(';') : [];
              } else if (key === 'documentId') {
                client.documentId = value.replace(/[.,\s]/g, '');
              } else if (
                [
                  'adminCost',
                  'referralCommissionAmount',
                  'discountPercentage',
                  'advisorCommissionAmount',
                  'advisorCommissionPercentage',
                  'ltv',
                  'balance',
                ].includes(key)
              ) {
                client[key] = value ? Number(value.replace(/[^0-9.-]/g, '')) : 0;
              } else if (key === 'id') {
                client.id = value && value !== 'undefined' ? value : crypto.randomUUID();
              } else if (key === 'entryDate') {
                client.entryDate = value || new Date().toISOString().split('T')[0];
              } else {
                client[key] = value;
              }
            });

            if (!client.id) client.id = crypto.randomUUID();
            return client as Client;
          });

          const ok = await saveClient({
            client: importedClients[0],
            addMultiple: (currentClients, currentAdvisors) => {
              const mergedClients = [...currentClients];
              const mergedAdvisors = [...currentAdvisors];
              let newAdvisorsCount = 0;

              importedClients.forEach((newClient) => {
                if (!newClient.fullName || !newClient.documentId) return;

                if (newClient.assignedAdvisor) {
                  const advisorNameNorm = normalizeString(newClient.assignedAdvisor);
                  const advisorExists = mergedAdvisors.some((a) => normalizeString(a.name) === advisorNameNorm);
                  if (!advisorExists) {
                    mergedAdvisors.push({
                      id: crypto.randomUUID(),
                      name: newClient.assignedAdvisor,
                      defaultCommissionBase: { commissionType: 'percentage', commissionValue: 0 },
                      commissionType: 'percentage',
                      commissionValue: 0,
                      serviceCommissions: [],
                      phone: '',
                      email: '',
                      paymentDetails: '',
                    });
                    newAdvisorsCount++;
                  }
                }

                const cleanDoc = String(newClient.documentId).replace(/[.,\s]/g, '');
                const existingIndex = mergedClients.findIndex(
                  (c) => String(c.documentId).replace(/[.,\s]/g, '') === cleanDoc
                );

                if (existingIndex >= 0) {
                  const existingId = mergedClients[existingIndex].id;
                  mergedClients[existingIndex] = {
                    ...mergedClients[existingIndex],
                    ...newClient,
                    id: existingId && existingId !== 'undefined' ? existingId : newClient.id,
                    beneficiaries: mergedClients[existingIndex].beneficiaries || newClient.beneficiaries || [],
                    credentials: mergedClients[existingIndex].credentials || newClient.credentials || [],
                  };
                } else {
                  mergedClients.push(newClient);
                }
              });

              if (newAdvisorsCount > 0) {
                toast({ title: 'Asesores creados', description: `Se crearon ${newAdvisorsCount} nuevos asesores.` });
              }

              return { updatedClients: mergedClients, updatedAdvisors: mergedAdvisors };
            },
          });

          if (ok && isAuthenticated) {
            await fetchClientsFromServer();
          }
        } catch {
          toast({
            variant: 'destructive',
            title: 'Error de importación',
            description: 'Los datos no tienen el formato correcto.',
          });
        }
      },
      error: () => {
        toast({ variant: 'destructive', title: 'Error de lectura', description: 'No se pudieron procesar los datos.' });
      },
    });
  };

  const handleImportCSV = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const csvText = event.target?.result as string;
      processCSVData(csvText);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const clearFilters = () => {
    setSearchTerm('');
    setDebouncedSearchTerm('');
    setStatusFilter('all');
    setAdvisorFilter('all');
    setDebtFilter('all');
    setServiceFilter('all');
    setOnlyThisMonth(false);
    setCurrentPage(1);
  };

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (advisorFilter !== 'all' ? 1 : 0) +
    (debtFilter !== 'all' ? 1 : 0) +
    (serviceFilter !== 'all' ? 1 : 0) +
    (onlyThisMonth ? 1 : 0);

  const isNoQuickFilter = statusFilter === 'all' && debtFilter === 'all' && !onlyThisMonth;
  const isActiveKpiSelected = statusFilter === stats.activeStatusKey;
  const isDebtKpiSelected = debtFilter === 'debtors';
  const isPendingKpiSelected = statusFilter === stats.pendingStatusKey;

  const handleQuickKpiFilter = (target: 'all' | 'active' | 'debtors' | 'pending' | 'thisMonth') => {
    setCurrentPage(1);
    if (target === 'all') {
      setStatusFilter('all');
      setDebtFilter('all');
      setOnlyThisMonth(false);
      return;
    }
    if (target === 'active') {
      setStatusFilter((prev) => (prev === stats.activeStatusKey ? 'all' : stats.activeStatusKey));
      return;
    }
    if (target === 'debtors') {
      setDebtFilter((prev) => (prev === 'debtors' ? 'all' : 'debtors'));
      return;
    }
    if (target === 'pending') {
      setStatusFilter((prev) => (prev === stats.pendingStatusKey ? 'all' : stats.pendingStatusKey));
      return;
    }
    if (target === 'thisMonth') {
      setOnlyThisMonth((prev) => !prev);
    }
  };

  const kpiItems: Array<{
    id: string;
    label: string;
    value: string | number;
    valueClass: string;
    active?: boolean;
    onClick?: () => void;
    title: string;
    wide?: boolean;
    mdSpan: string;
  }> = [
    {
      id: 'total',
      label: 'Total clientes',
      value: stats.total,
      valueClass: 'text-foreground',
      active: isNoQuickFilter,
      onClick: () => handleQuickKpiFilter('all'),
      title: 'Mostrar todos los clientes',
      mdSpan: 'md:col-span-2 xl:col-span-1',
    },
    {
      id: 'active',
      label: 'Activos',
      value: stats.active,
      valueClass: 'text-emerald-600 dark:text-emerald-400',
      active: isActiveKpiSelected,
      onClick: () => handleQuickKpiFilter('active'),
      title: 'Filtrar clientes con servicio activo',
      mdSpan: 'md:col-span-2 xl:col-span-1',
    },
    {
      id: 'debtors',
      label: 'Con deuda',
      value: stats.debtors,
      valueClass: 'text-rose-600 dark:text-rose-400',
      active: isDebtKpiSelected,
      onClick: () => handleQuickKpiFilter('debtors'),
      title: 'Filtrar clientes con saldo pendiente',
      mdSpan: 'md:col-span-3 xl:col-span-1',
    },
    {
      id: 'receivable',
      label: 'Cartera por cobrar',
      value: formatCurrency(stats.receivable),
      valueClass: 'text-rose-600 dark:text-rose-400',
      active: isDebtKpiSelected,
      onClick: () => handleQuickKpiFilter('debtors'),
      title: 'Filtrar clientes con saldo pendiente',
      wide: true,
      mdSpan: 'md:col-span-5 xl:col-span-1',
    },
    {
      id: 'pending',
      label: 'En trámite',
      value: stats.pending,
      valueClass: 'text-amber-600 dark:text-amber-400',
      active: isPendingKpiSelected,
      onClick: () => handleQuickKpiFilter('pending'),
      title: 'Filtrar clientes en trámite',
      mdSpan: 'md:col-span-3 xl:col-span-1',
    },
    {
      id: 'newThisMonth',
      label: 'Nuevos (mes)',
      value: stats.newThisMonth,
      valueClass: 'text-blue-600 dark:text-blue-400',
      active: onlyThisMonth,
      onClick: () => handleQuickKpiFilter('thisMonth'),
      title: 'Filtrar clientes ingresados este mes',
      mdSpan: 'md:col-span-4 xl:col-span-1',
    },
    {
      id: 'totalLtv',
      label: 'LTV acumulado',
      value: formatCurrency(stats.totalLtv),
      valueClass: 'text-foreground',
      title: 'Valor histórico total ingresado por clientes',
      wide: true,
      mdSpan: 'md:col-span-5 xl:col-span-1',
    },
  ];

  const rangeStart = totalFilteredCount === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
  const rangeEnd = Math.min(currentPage * ITEMS_PER_PAGE, totalFilteredCount);

  return (
    <PageLayout
      title="Gestión de Clientes"
      subtitle="Administra tu base de datos centralizada en Google Sheets."
      onBackRoute="/app/dashboard"
      actions={
        <div className="w-full sm:w-auto">
          {/* Acciones compactas en 1 sola fila para móvil */}
          <div className="flex sm:hidden items-center gap-2 w-full">
            {canWrite && (
              <Button className="flex-1 h-11 shadow-sm" onClick={handleCreate}>
                <PlusCircle className="mr-2 h-4 w-4" /> Nuevo Cliente
              </Button>
            )}
            {isAuthenticated && (
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0"
                onClick={() => {
                  fetchClientsFromServer();
                  loadClientsLite(true).catch(() => {});
                }}
                disabled={isLoadingClients}
                title="Actualizar desde Google Sheets"
              >
                <RefreshCw className={`h-4 w-4 ${isLoadingClients ? 'animate-spin' : ''}`} />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" title="Más opciones">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setIsAdvisorModalOpen(true)} className="cursor-pointer">
                  <UserCog className="mr-2 h-4 w-4" /> Gestionar Asesores
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsEntityModalOpen(true)} className="cursor-pointer">
                  <Building className="mr-2 h-4 w-4" /> Entidades y Tipos
                </DropdownMenuItem>
                {canWrite && (
                  <DropdownMenuItem onClick={() => setIsStatusManagerOpen(true)} className="cursor-pointer">
                    <Tag className="mr-2 h-4 w-4" /> Gestionar Estados
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleExportCSV} className="cursor-pointer">
                  <Download className="mr-2 h-4 w-4" /> Exportar CSV
                </DropdownMenuItem>
                {canWrite && (
                  <>
                    <DropdownMenuItem onClick={() => fileInputRef.current?.click()} className="cursor-pointer">
                      <Upload className="mr-2 h-4 w-4" /> Importar CSV (Archivo)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setIsQuickImportOpen(true)} className="cursor-pointer">
                      <ClipboardList className="mr-2 h-4 w-4" /> Pegar Datos (Texto)
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Acciones completas en escritorio */}
          <div className="hidden sm:flex flex-row gap-2 w-auto">
            {isAuthenticated && (
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  fetchClientsFromServer();
                  loadClientsLite(true).catch(() => {});
                }}
                disabled={isLoadingClients}
                title="Actualizar desde Google Sheets"
              >
                <RefreshCw className={`h-4 w-4 ${isLoadingClients ? 'animate-spin' : ''}`} />
              </Button>
            )}
            <Button variant="outline" onClick={() => setIsAdvisorModalOpen(true)}>
              <UserCog className="mr-2 h-4 w-4" /> Asesores
            </Button>
            <Button variant="outline" onClick={() => setIsEntityModalOpen(true)}>
              <Building className="mr-2 h-4 w-4" /> Entidades
            </Button>
            {canWrite && (
              <Button variant="outline" onClick={() => setIsStatusManagerOpen(true)}>
                <Tag className="mr-2 h-4 w-4" /> Estados
              </Button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" title="Importar/Exportar CSV">
                  <Download className="mr-2 h-4 w-4" /> CSV
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={handleExportCSV} className="cursor-pointer">
                  <Download className="mr-2 h-4 w-4" /> Exportar CSV
                </DropdownMenuItem>
                {canWrite && (
                  <>
                    <DropdownMenuItem onClick={() => fileInputRef.current?.click()} className="cursor-pointer">
                      <Upload className="mr-2 h-4 w-4" /> Importar CSV (Archivo)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setIsQuickImportOpen(true)} className="cursor-pointer">
                      <ClipboardList className="mr-2 h-4 w-4" /> Pegar Datos (Texto)
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {canWrite && (
              <Button className="shadow-lg shadow-primary/20" onClick={handleCreate}>
                <PlusCircle className="mr-2 h-4 w-4" /> Nuevo Cliente
              </Button>
            )}
          </div>
          <input type="file" ref={fileInputRef} className="hidden" accept=".csv" onChange={handleImportCSV} />
        </div>
      }
    >
      <QuickImportDialog open={isQuickImportOpen} onOpenChange={setIsQuickImportOpen} onImport={processCSVData} />

      {/* KPIs — Móvil: riel horizontal deslizable con número grande y toque para filtrar */}
      <div
        className="md:hidden -mx-4 px-4 flex gap-2.5 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Indicadores de clientes"
      >
        {kpiItems.map((kpi) => {
          const isInteractive = Boolean(kpi.onClick);
          const baseClasses = `snap-start shrink-0 ${
            kpi.wide ? 'min-w-[152px]' : 'min-w-[104px]'
          } rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            kpi.active
              ? 'border-primary bg-primary/5 ring-1 ring-primary/25'
              : 'border-border bg-card'
          }`;

          if (isInteractive) {
            return (
              <button
                key={kpi.id}
                type="button"
                onClick={kpi.onClick}
                aria-pressed={kpi.active}
                title={kpi.title}
                className={`${baseClasses} active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <span className={`block text-2xl font-bold tracking-tight leading-none tabular-nums whitespace-nowrap ${kpi.valueClass}`}>
                  {kpi.value}
                </span>
                <span className="block text-[11px] font-medium text-muted-foreground mt-1.5 whitespace-nowrap">
                  {kpi.label}
                </span>
              </button>
            );
          }

          return (
            <div key={kpi.id} title={kpi.title} className={baseClasses}>
              <span className={`block text-2xl font-bold tracking-tight leading-none tabular-nums whitespace-nowrap ${kpi.valueClass}`}>
                {kpi.value}
              </span>
              <span className="block text-[11px] font-medium text-muted-foreground mt-1.5 whitespace-nowrap">
                {kpi.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* KPIs — Escritorio (PC): barra ejecutiva horizontal unificada de 7 métricas con clic para filtrar */}
      <div className="hidden md:block rounded-xl border border-border bg-card overflow-hidden">
        <div className="grid md:grid-cols-12 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,0.85fr)_minmax(0,0.95fr)_minmax(0,1.45fr)_minmax(0,0.95fr)_minmax(0,1fr)_minmax(0,1.55fr)] -mr-px -mb-px">
          {kpiItems.map((kpi) => {
            const isInteractive = Boolean(kpi.onClick);
            const cellClasses = `relative px-4 py-3.5 text-left border-r border-b border-border/70 transition-colors ${kpi.mdSpan} ${
              kpi.active ? 'bg-primary/[0.06]' : ''
            }`;

            if (isInteractive) {
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={kpi.onClick}
                  aria-pressed={kpi.active}
                  title={kpi.title}
                  className={`${cellClasses} hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer`}
                >
                  <span className={`block text-2xl font-bold tracking-tight leading-none tabular-nums truncate ${kpi.valueClass}`}>
                    {kpi.value}
                  </span>
                  <span className="block text-xs font-medium text-muted-foreground mt-1.5 whitespace-nowrap truncate">
                    {kpi.label}
                  </span>
                  {kpi.active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" aria-hidden="true" />
                  )}
                </button>
              );
            }

            return (
              <div key={kpi.id} title={kpi.title} className={cellClasses}>
                <span className={`block text-2xl font-bold tracking-tight leading-none tabular-nums truncate ${kpi.valueClass}`}>
                  {kpi.value}
                </span>
                <span className="block text-xs font-medium text-muted-foreground mt-1.5 whitespace-nowrap truncate">
                  {kpi.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* FILTER BAR — Móvil: 1 sola fila compacta (búsqueda + botón de filtros/orden) */}
      <div className="md:hidden space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4 pointer-events-none" />
            <Input
              id="search-clients-mobile"
              name="search"
              autoComplete="off"
              placeholder="Buscar cliente o documento..."
              className="pl-9 pr-9 bg-card h-11 text-sm"
              value={searchTerm}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button
            type="button"
            variant={activeFilterCount > 0 ? 'default' : 'outline'}
            className="h-11 px-3.5 shrink-0 gap-2 whitespace-nowrap"
            onClick={() => setIsMobileFiltersOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="text-sm font-medium">
              Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
          </Button>
        </div>

        {/* Resumen compacto solo cuando hay filtros activos */}
        {activeFilterCount > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-xs">
            {statusFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-foreground whitespace-nowrap shrink-0"
              >
                <span className="text-muted-foreground">Estado:</span>
                <span className="font-semibold">{getStatusLabel(statusFilter)}</span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            )}
            {advisorFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setAdvisorFilter('all');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-foreground whitespace-nowrap shrink-0"
              >
                <span className="text-muted-foreground">Asesor:</span>
                <span className="font-semibold">{advisorFilter}</span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            )}
            {debtFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setDebtFilter('all');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-foreground whitespace-nowrap shrink-0"
              >
                <span className="text-muted-foreground">Pago:</span>
                <span className="font-semibold">{debtFilter === 'debtors' ? 'Con deuda' : 'Al día'}</span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            )}
            {serviceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setServiceFilter('all');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-foreground whitespace-nowrap shrink-0"
              >
                <span className="text-muted-foreground">Servicio:</span>
                <span className="font-semibold">
                  {availableServices.find((s) => s.id === serviceFilter)?.name || serviceFilter}
                </span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            )}
            {onlyThisMonth && (
              <button
                type="button"
                onClick={() => {
                  setOnlyThisMonth(false);
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-foreground whitespace-nowrap shrink-0"
              >
                <span className="text-muted-foreground">Ingreso:</span>
                <span className="font-semibold">Este mes</span>
                <X className="h-3 w-3 text-muted-foreground" />
              </button>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-destructive px-2 py-1.5 whitespace-nowrap shrink-0"
            >
              Limpiar
            </button>
          </div>
        )}
      </div>

      {/* FILTER BAR — Escritorio */}
      <div className="hidden md:block bg-card p-4 rounded-xl border shadow-sm space-y-4">
        <div className="flex flex-row gap-4">
          <div className="relative flex-grow">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              id="search-clients"
              name="search"
              autoComplete="off"
              placeholder="Buscar por nombre, documento, correo, asesor o teléfono..."
              className="pl-10 bg-background/50 h-11"
              value={searchTerm}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="w-[190px]">
            <Select
              value={sortOrder}
              onValueChange={(v: 'newest' | 'oldest' | 'name') => {
                setSortOrder(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-11 bg-background/50">
                <SelectValue placeholder="Ordenar por" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Más recientes</SelectItem>
                <SelectItem value="oldest">Más antiguos</SelectItem>
                <SelectItem value="name">Nombre (A-Z)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Dynamic Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-dashed border-muted">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mr-2">Filtros:</span>

          {advisorFilter !== 'all' && (
            <div className="flex items-center bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-full px-1 pl-3 h-8">
              <span className="text-xs font-medium text-blue-700 dark:text-blue-300 mr-2 flex items-center gap-1">
                <UserCog className="w-3 h-3" /> Asesor:
              </span>
              <Select
                value={advisorFilter}
                onValueChange={(v: string) => {
                  setAdvisorFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-6 border-none bg-transparent p-0 px-1 text-xs font-bold text-blue-900 dark:text-blue-100 focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Eliminar</SelectItem>
                  {advisorFilterOptions.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full ml-1 hover:bg-blue-200 dark:hover:bg-blue-800"
                onClick={() => {
                  setAdvisorFilter('all');
                  setCurrentPage(1);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {statusFilter !== 'all' && (
            <div className="flex items-center bg-purple-50 dark:bg-purple-900/30 border border-purple-200 dark:border-purple-800 rounded-full px-1 pl-3 h-8">
              <span className="text-xs font-medium text-purple-700 dark:text-purple-300 mr-2 flex items-center gap-1">
                <Filter className="w-3 h-3" /> Estado:
              </span>
              <Select
                value={statusFilter}
                onValueChange={(v: string) => {
                  setStatusFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-6 border-none bg-transparent p-0 px-1 text-xs font-bold text-purple-900 dark:text-purple-100 focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Eliminar</SelectItem>
                  {statusFilterOptions.map((s) => (
                    <SelectItem key={s} value={s} displayLabel={getStatusLabel(s)}>
                      {getStatusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full ml-1 hover:bg-purple-200 dark:hover:bg-purple-800"
                onClick={() => {
                  setStatusFilter('all');
                  setCurrentPage(1);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {debtFilter !== 'all' && (
            <div className="flex items-center bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 rounded-full px-1 pl-3 h-8">
              <span className="text-xs font-medium text-rose-700 dark:text-rose-300 mr-2 flex items-center gap-1">
                <ClipboardList className="w-3 h-3" /> Pago:
              </span>
              <Select
                value={debtFilter}
                onValueChange={(v: 'all' | 'debtors' | 'current') => {
                  setDebtFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-6 border-none bg-transparent p-0 px-1 text-xs font-bold text-rose-900 dark:text-rose-100 focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Eliminar</SelectItem>
                  <SelectItem value="debtors">Con Deuda</SelectItem>
                  <SelectItem value="current">Al Día</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full ml-1 hover:bg-rose-200 dark:hover:bg-rose-800"
                onClick={() => {
                  setDebtFilter('all');
                  setCurrentPage(1);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {serviceFilter !== 'all' && (
            <div className="flex items-center bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 rounded-full px-1 pl-3 h-8">
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 mr-2 flex items-center gap-1">
                <Wrench className="w-3 h-3" /> Servicio:
              </span>
              <Select
                value={serviceFilter}
                onValueChange={(v: string) => {
                  setServiceFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-6 border-none bg-transparent p-0 px-1 text-xs font-bold text-emerald-900 dark:text-emerald-100 focus:ring-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent searchable searchPlaceholder="Buscar servicio...">
                  <SelectItem value="all">Eliminar</SelectItem>
                  {availableServices.map((s) => (
                    <SelectItem key={s.id} value={s.id} displayLabel={s.name}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full ml-1 hover:bg-emerald-200 dark:hover:bg-emerald-800"
                onClick={() => {
                  setServiceFilter('all');
                  setCurrentPage(1);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {onlyThisMonth && (
            <div className="flex items-center bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-full px-1 pl-3 h-8">
              <span className="text-xs font-medium text-blue-700 dark:text-blue-300 mr-1.5 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Ingreso:
              </span>
              <span className="text-xs font-bold text-blue-900 dark:text-blue-100">Este mes</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 rounded-full ml-1 hover:bg-blue-200 dark:hover:bg-blue-800"
                onClick={() => {
                  setOnlyThisMonth(false);
                  setCurrentPage(1);
                }}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 rounded-full border-dashed gap-1 text-muted-foreground hover:text-primary hover:border-primary transition-all"
              >
                <Plus className="w-3 h-3" /> Agregar Filtro
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {statusFilter === 'all' && (
                <DropdownMenuItem onClick={() => setStatusFilter(statusFilterOptions[0] || 'Activo')}>
                  Estado de Servicio
                </DropdownMenuItem>
              )}
              {advisorFilter === 'all' && advisorFilterOptions.length > 0 && (
                <DropdownMenuItem onClick={() => setAdvisorFilter(advisorFilterOptions[0])}>
                  Asesor Asignado
                </DropdownMenuItem>
              )}
              {debtFilter === 'all' && (
                <DropdownMenuItem onClick={() => setDebtFilter('debtors')}>Estado de Deuda</DropdownMenuItem>
              )}
              {serviceFilter === 'all' && availableServices.length > 0 && (
                <DropdownMenuItem onClick={() => setServiceFilter(availableServices[0].id)}>
                  Servicio Específico
                </DropdownMenuItem>
              )}
              {!onlyThisMonth && (
                <DropdownMenuItem
                  onClick={() => {
                    setOnlyThisMonth(true);
                    setCurrentPage(1);
                  }}
                >
                  Nuevos este mes
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {(searchTerm || statusFilter !== 'all' || advisorFilter !== 'all' || debtFilter !== 'all' || serviceFilter !== 'all' || onlyThisMonth) && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 text-xs text-muted-foreground hover:text-destructive">
              Limpiar Todo
            </Button>
          )}
        </div>
      </div>

      {queryError && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center justify-between gap-4">
          <span>{queryError}</span>
          <Button size="sm" variant="outline" onClick={fetchClientsFromServer}>
            Reintentar
          </Button>
        </div>
      )}

      {/* DATA LIST (Móvil) + DATA TABLE (Escritorio) */}
      <Card className="overflow-hidden border shadow-sm">
        {/* Lista táctil optimizada para móvil (sin scroll horizontal) */}
        <div className="md:hidden divide-y divide-border">
          {isLoadingClients && displayedClients.length === 0 ? (
            <div className="py-14 px-4 text-center flex flex-col items-center justify-center text-muted-foreground gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="text-sm">Consultando clientes en Google Sheets...</p>
            </div>
          ) : displayedClients.length > 0 ? (
            displayedClients.map((c) => (
              <div
                key={c.id}
                className="px-3.5 py-3 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[15px] text-foreground truncate">
                      {c.fullName || 'Sin nombre registrado'}
                    </span>
                    <Badge variant={getStatusBadgeVariant(c.serviceStatus)} className="shrink-0 text-[11px] px-2 py-0.5">
                      {getStatusLabel(c.serviceStatus)}
                    </Badge>
                  </div>
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      {c.documentType} {c.documentId}
                    </span>
                    {(c.whatsapp || c.phone) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{c.whatsapp || c.phone}</span>
                      </>
                    )}
                    {c.balance && c.balance > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-destructive tabular-nums">
                          Deuda: {formatCurrency(c.balance)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 text-muted-foreground hover:text-primary"
                    onClick={() => handleOpenProfile(c)}
                    title="Ver Perfil"
                    aria-label={`Ver perfil de ${c.fullName}`}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 text-muted-foreground"
                        aria-label={`Acciones para ${c.fullName}`}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem onClick={() => handleOpenProfile(c)} className="cursor-pointer">
                        <Eye className="mr-2 h-4 w-4" /> Ver Perfil
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleShowCredentials(c)} className="cursor-pointer">
                        <KeyRound className="mr-2 h-4 w-4" /> Ver Accesos
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => navigate('/app/documentos', { state: { clientId: c.id } })}
                        className="cursor-pointer"
                      >
                        <FileText className="mr-2 h-4 w-4" /> Generar Documentos
                      </DropdownMenuItem>
                      {canWrite && (
                        <DropdownMenuItem onClick={() => handleRepairClick(c)} className="cursor-pointer">
                          <Wrench className="mr-2 h-4 w-4" /> Editar Registro
                        </DropdownMenuItem>
                      )}
                      {canDelete && (
                        <DropdownMenuItem
                          onClick={() => setClientToDelete(c)}
                          className="cursor-pointer text-destructive focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))
          ) : (
            <div className="py-14 px-4 text-center flex flex-col items-center justify-center text-muted-foreground">
              <Search className="h-9 w-9 mb-2 opacity-20" />
              <p className="text-sm">No se encontraron clientes con los filtros actuales.</p>
              <Button variant="link" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            </div>
          )}
        </div>

        {/* Tabla completa para escritorio */}
        <div className="hidden md:block">
        <Table className="min-w-full">
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="w-[250px]">Cliente</TableHead>
              <TableHead>Documento</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="hidden md:table-cell">Finanzas</TableHead>
              <TableHead className="hidden md:table-cell">Asesor</TableHead>
              <TableHead className="hidden lg:table-cell">Fecha Ingreso</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingClients && displayedClients.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-48 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground gap-2">
                    <Loader2 className="h-7 w-7 animate-spin text-primary" />
                    <p className="text-sm">Consultando clientes en Google Sheets...</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : displayedClients.length > 0 ? (
              displayedClients.map((c) => (
                <TableRow
                  key={c.id}
                  className="group hover:bg-muted/30 transition-colors duration-200"
                >
                  <TableCell className="font-medium">
                    <div className="flex flex-col">
                      <span className="text-base font-semibold">
                        {c.fullName || 'Sin nombre registrado'}
                      </span>
                      {(c.whatsapp || c.phone) && (
                        <span className="text-xs text-muted-foreground">{c.whatsapp || c.phone}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs bg-background/50 backdrop-blur-sm whitespace-nowrap">
                      {c.documentType} {c.documentId}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getStatusBadgeVariant(c.serviceStatus)}>{getStatusLabel(c.serviceStatus)}</Badge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-col">
                      <span
                        className="text-sm font-medium text-emerald-600 dark:text-emerald-400 block tabular-nums"
                        title="Lifetime Value (Total Ingresado)"
                      >
                        LTV: {formatCurrency(c.calculatedLtv)}
                      </span>
                      {c.balance && c.balance > 0 ? (
                        <span className="text-xs text-destructive flex items-center gap-1 font-semibold tabular-nums" title="Saldo Pendiente de Pago">
                          Deuda: {formatCurrency(c.balance)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground/70" title="Cliente al día con sus pagos">
                          Al día
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-muted-foreground text-sm">
                    {c.assignedAdvisor || '—'}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-muted-foreground text-sm tabular-nums">
                    {c.entryDate || '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1 opacity-85 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-primary hover:bg-primary/10"
                        onClick={() => handleOpenProfile(c)}
                        title="Ver Perfil"
                        aria-label={`Ver perfil de ${c.fullName}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-purple-600 hover:bg-purple-100 dark:hover:bg-purple-900/30"
                        onClick={() => handleShowCredentials(c)}
                        title="Ver Accesos"
                      >
                        <KeyRound className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/30"
                        onClick={() => navigate('/app/documentos', { state: { clientId: c.id } })}
                        title="Generar Documentos"
                      >
                        <FileText className="h-4 w-4" />
                      </Button>
                      {canWrite && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 hover:text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30"
                          onClick={() => handleRepairClick(c)}
                          title="Editar Registro"
                        >
                          <Wrench className="h-4 w-4" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 hover:text-red-600 hover:bg-red-100 dark:hover:bg-red-900/30"
                          onClick={() => setClientToDelete(c)}
                          title="Eliminar"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="h-48 text-center">
                  <div className="flex flex-col items-center justify-center text-muted-foreground">
                    <Search className="h-10 w-10 mb-2 opacity-20" />
                    <p>No se encontraron clientes con los filtros actuales.</p>
                    <Button variant="link" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        </div>

        {/* PAGINATION */}
        {totalFilteredCount > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-4 border-t gap-4">
            <div className="text-sm text-muted-foreground text-center sm:text-left tabular-nums">
              Mostrando {rangeStart} a {rangeEnd} de {totalFilteredCount} clientes
              {isLoadingClients && <Loader2 className="inline h-3.5 w-3.5 ml-2 animate-spin text-primary" />}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-2 justify-center sm:justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1 || isLoadingClients}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" /> Anterior
                </Button>
                <div className="text-sm font-medium px-2 tabular-nums">
                  Página {currentPage} de {totalPages}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages || isLoadingClients}
                >
                  Siguiente <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Modales y Paneles */}
      <ClientProfileSheet
        isOpen={isProfileSheetOpen}
        onOpenChange={setIsProfileSheetOpen}
        client={profileClient}
        onEdit={handleRepairClick}
        onDocuments={(client) => {
          setIsProfileSheetOpen(false);
          navigate('/app/documentos', { state: { clientId: client.id } });
        }}
        onCredentials={handleShowCredentials}
        onClientUpdated={() => {
          if (isAuthenticated) fetchClientsFromServer();
        }}
      />

      <ClientFormDialog
        isOpen={isClientModalOpen}
        onOpenChange={(open) => {
          setIsClientModalOpen(open);
          if (!open) setIsLoadingEditDetail(false);
        }}
        onSave={handleSaveClientWrapper}
        client={editingClient}
        advisors={advisors}
        entities={entities}
        isRepairMode={isRepairMode}
      />

      <AdvisorManagerDialog
        isOpen={isAdvisorModalOpen}
        onOpenChange={setIsAdvisorModalOpen}
        advisors={advisors}
        onSave={handleSaveAdvisors}
      />
      <EntityManagerDialog
        isOpen={isEntityModalOpen}
        onOpenChange={setIsEntityModalOpen}
        onSave={handleSaveEntities}
        allEntities={entities}
      />
      <ClientStatusManagerDialog
        isOpen={isStatusManagerOpen}
        onOpenChange={setIsStatusManagerOpen}
        usageCounts={serverData?.facets?.byStatus}
      />
      <ClientCredentialsDialog
        isOpen={isCredentialsModalOpen}
        onOpenChange={setIsCredentialsModalOpen}
        client={credentialsClient}
        entities={entities}
        isLoading={isLoadingCredentials}
      />

      {/* Confirmación de eliminación sin window.confirm */}
      <Dialog open={Boolean(clientToDelete)} onOpenChange={(open: boolean) => !open && setClientToDelete(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Eliminar cliente</DialogTitle>
            <DialogDescription>
              ¿Seguro que deseas archivar a <strong>{clientToDelete?.fullName}</strong>? Su historial financiero se
              conservará intacto en Google Sheets.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setClientToDelete(null)} disabled={isMutating}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={isMutating}>
              {isMutating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Eliminar cliente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de filtros y orden para móvil */}
      <Dialog open={isMobileFiltersOpen} onOpenChange={setIsMobileFiltersOpen}>
        <DialogContent className="max-w-md w-[94vw] rounded-2xl p-5">
          <DialogHeader>
            <DialogTitle>Filtrar y ordenar</DialogTitle>
            <DialogDescription>Ajusta los criterios para encontrar clientes rápidamente.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Ordenar por</label>
              <Select
                value={sortOrder}
                onValueChange={(v: 'newest' | 'oldest' | 'name') => {
                  setSortOrder(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="Ordenar por" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Más recientes</SelectItem>
                  <SelectItem value="oldest">Más antiguos</SelectItem>
                  <SelectItem value="name">Nombre (A-Z)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Estado de servicio</label>
              <Select
                value={statusFilter}
                onValueChange={(v: string) => {
                  setStatusFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="Todos los estados" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  {statusFilterOptions.map((s) => (
                    <SelectItem key={s} value={s} displayLabel={getStatusLabel(s)}>
                      {getStatusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {advisorFilterOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Asesor asignado</label>
                <Select
                  value={advisorFilter}
                  onValueChange={(v: string) => {
                    setAdvisorFilter(v);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue placeholder="Todos los asesores" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los asesores</SelectItem>
                    {advisorFilterOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Estado de pago</label>
              <Select
                value={debtFilter}
                onValueChange={(v: 'all' | 'debtors' | 'current') => {
                  setDebtFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="debtors">Con deuda</SelectItem>
                  <SelectItem value="current">Al día</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {availableServices.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Servicio específico</label>
                <Select
                  value={serviceFilter}
                  onValueChange={(v: string) => {
                    setServiceFilter(v);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-11">
                    <SelectValue placeholder="Todos los servicios" />
                  </SelectTrigger>
                  <SelectContent searchable searchPlaceholder="Buscar servicio...">
                    <SelectItem value="all">Todos los servicios</SelectItem>
                    {availableServices.map((s) => (
                      <SelectItem key={s.id} value={s.id} displayLabel={s.name}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter className="flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1 h-11"
              onClick={() => {
                clearFilters();
                setIsMobileFiltersOpen(false);
              }}
            >
              Limpiar
            </Button>
            <Button className="flex-1 h-11" onClick={() => setIsMobileFiltersOpen(false)}>
              Ver resultados
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isLoadingEditDetail && isClientModalOpen && (
        <div className="fixed bottom-6 left-6 z-50 bg-card border border-border px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          Cargando beneficiarios y accesos...
        </div>
      )}
    </PageLayout>
  );
};
