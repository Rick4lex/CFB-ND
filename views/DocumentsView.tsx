import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as htmlToImage from 'html-to-image';
import { useLocation } from 'react-router-dom';
import { Loader2, Eye, Printer, Download, FileText, DollarSign, Share2, Users, UserPlus, Trash2, Plus, DownloadCloud, Database, FileSpreadsheet, X } from 'lucide-react';
import Papa from 'papaparse';
import { useAppStore } from '../lib/store';
import { calculateAdvisorCommission, formatCurrency, parseCurrency } from '../lib/utils';
import type { Client, InvoicePayerType, InvoiceRecord, InvoiceSource } from '../lib/types';
import { PageLayout } from '../components/layout/Layout';
import { InvoicePreview, hasGroupableInvoiceItems } from '../components/features/InvoicePreview';
import { InvoiceWhatsAppPanel, type WhatsAppMessageItem } from '../components/features/InvoiceWhatsAppPanel';
import { GroupInvoiceCsvPanel, type CsvUploadMeta } from '../components/features/GroupInvoiceCsvPanel';
import type { CsvPayerRole } from '../lib/groupInvoiceCsv';
import { 
    Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
    Input, Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Separator, Switch
} from '../components/ui/Shared';
import { useToast } from '../hooks/use-toast';
import { useInvoiceBuilder, type InvoiceItem } from '../hooks/useInvoiceBuilder';
import { gasClient } from '../lib/api/gasClient';
import type { CommissionsReportResponse } from '../lib/api/types';

type DocumentTab = 'individual' | 'group' | 'commission';
type PreviewTarget = 'individual' | 'group' | 'group-csv';

const DOCUMENT_TABS: { id: DocumentTab; label: string; icon: typeof FileText }[] = [
    { id: 'individual', label: 'Cuenta Individual', icon: FileText },
    { id: 'group', label: 'Factura Grupal', icon: Users },
    { id: 'commission', label: 'Comisiones', icon: DollarSign },
];

const MONTHS_ES = Array.from({ length: 12 }, (_, i) => {
    const raw = new Date(2024, i, 1).toLocaleString('es-CO', { month: 'long' });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
});

export const DocumentsView = () => {
  const location = useLocation();
  const { toast } = useToast();
  const {
    clients: localClients,
    clientsLite,
    isLoadingClientsLite,
    advisors,
    config,
    catalogServices,
    isAuthenticated,
    authSession,
    addInvoice,
    loadClientsLite,
  } = useAppStore();

  const canWrite = !isAuthenticated || authSession?.role === 'ADMIN' || authSession?.role === 'OPERATOR';

  // Usar índice ligero completo desde Google Sheets cuando haya sesión activa
  const clients = useMemo<Client[]>(() => {
    if (isAuthenticated && clientsLite.length > 0) {
      return clientsLite as unknown as Client[];
    }
    return localClients;
  }, [isAuthenticated, clientsLite, localClients]);

  useEffect(() => {
    if (isAuthenticated) {
      loadClientsLite(false).catch(() => {});
    }
  }, [isAuthenticated, loadClientsLite]);

  // Active Pill Tab
  const [activeTab, setActiveTab] = useState<DocumentTab>('individual');

  // Invoice state (Individual)
  const [selectedInvoiceClient, setSelectedInvoiceClient] = useState<string>('');
  const [individualInvoiceDate, setIndividualInvoiceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const individualInvoice = useInvoiceBuilder();

  // Group Invoice State (DB mode)
  const [groupSourceMode, setGroupSourceMode] = useState<'db' | 'csv'>('db');
  const [groupPayerRole, setGroupPayerRole] = useState<CsvPayerRole>('Cliente');
  const [groupPayerId, setGroupPayerId] = useState<string>('');
  const [groupBeneficiaryId, setGroupBeneficiaryId] = useState<string>('');
  const [groupInvoiceDate, setGroupInvoiceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const groupInvoice = useInvoiceBuilder();

  // Group Invoice State (Independent CSV mode — 100% isolated from Google Sheets / Store)
  const [csvPayerName, setCsvPayerName] = useState<string>('');
  const [csvPayerRole, setCsvPayerRole] = useState<CsvPayerRole>('Asesor');
  const [csvInvoiceDate, setCsvInvoiceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [csvFileMeta, setCsvFileMeta] = useState<CsvUploadMeta | null>(null);
  const csvGroupInvoice = useInvoiceBuilder();

  // Commission report state
  const [reportAdvisor, setReportAdvisor] = useState('');
  const [reportMonth, setReportMonth] = useState(new Date().getMonth());
  const [reportYear, setReportYear] = useState(new Date().getFullYear());
  const [reportStatus, setReportStatus] = useState('Liquidado');
  const [remoteCommissionReport, setRemoteCommissionReport] = useState<CommissionsReportResponse | null>(null);
  const [isLoadingCommissions, setIsLoadingCommissions] = useState(false);

  // Image Generation & Saving State
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingInvoice, setIsSavingInvoice] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [captureTarget, setCaptureTarget] = useState<PreviewTarget | null>(null);

  // Refs for capture
  const captureRef = useRef<HTMLDivElement>(null);

  // Active Preview logic
  const [activePreviewType, setActivePreviewType] = useState<PreviewTarget>('individual');
  const [groupSimilarServices, setGroupSimilarServices] = useState<boolean>(true);

  useEffect(() => {
      // Check for client ID passed via navigation state
      const state = location.state as { clientId?: string } | null;
      if (state && state.clientId) {
          setSelectedInvoiceClient(state.clientId);
          setActiveTab('individual');
      }
  }, [location.state]);

  // Reset additional items when client changes
  useEffect(() => {
    individualInvoice.clearItems();
  }, [selectedInvoiceClient]);

  // Unified service lookup (catalogServices first, fallback to legacy config.servicesCatalog)
  const resolveService = useCallback((serviceIdentifier: string) => {
      const fromCatalog = catalogServices?.find(
          s => s.id === serviceIdentifier || s.name === serviceIdentifier
      );
      if (fromCatalog) {
          return { name: fromCatalog.name, price: fromCatalog.basePrice || 0 };
      }
      const fromLegacy = config?.servicesCatalog?.find(
          s => s.id === serviceIdentifier || s.name === serviceIdentifier
      );
      if (fromLegacy) {
          return { name: fromLegacy.name, price: fromLegacy.price || 0 };
      }
      return { name: serviceIdentifier, price: 0 };
  }, [catalogServices, config?.servicesCatalog]);

  const getClientServicesSummary = useCallback((client: Client) => {
      const services = client.contractedServices || [];
      const total = services.reduce((acc, id) => acc + resolveService(id).price, 0);
      return { count: services.length, total };
  }, [resolveService]);

  // --- Logic for Individual Invoice ---
  const clientForInvoice = useMemo(() => {
    return clients.find(c => c.id === selectedInvoiceClient);
  }, [selectedInvoiceClient, clients]);

  const totalInvoiceAmount = useMemo(() => {
    const servicesCost = clientForInvoice?.contractedServices?.reduce((acc, serviceIdentifier) => {
      return acc + resolveService(serviceIdentifier).price;
    }, 0) || 0;

    const additionalCost = individualInvoice.items.reduce((acc, item) => acc + item.value, 0);
    return servicesCost + additionalCost;
  }, [clientForInvoice, individualInvoice.items, resolveService]);

  // --- Logic for Group Invoice ---
  const groupPayerClient = useMemo(() => {
      if (groupPayerRole !== 'Cliente') return undefined;
      return clients.find(c => c.id === groupPayerId);
  }, [groupPayerRole, groupPayerId, clients]);

  const groupPayerAdvisor = useMemo(() => {
      if (groupPayerRole !== 'Asesor') return undefined;
      return advisors.find(a => a.id === groupPayerId);
  }, [groupPayerRole, groupPayerId, advisors]);

  const groupPreviewClient = useMemo<Client | null>(() => {
      if (groupPayerRole === 'Cliente') {
          return groupPayerClient || null;
      }
      if (!groupPayerAdvisor) return null;
      return {
          id: `ADV:${groupPayerAdvisor.id}`,
          fullName: groupPayerAdvisor.name,
          documentType: 'CC',
          documentId: '',
          email: '',
          whatsapp: groupPayerAdvisor.phone || '',
          phone: groupPayerAdvisor.phone || '',
          serviceStatus: 'Activo',
          entryDate: groupInvoiceDate,
          contractedServices: [],
      };
  }, [groupPayerRole, groupPayerClient, groupPayerAdvisor, groupInvoiceDate]);

  const advisorLinkedClients = useMemo(() => {
      if (groupPayerRole !== 'Asesor' || !groupPayerAdvisor) return [];
      const advId = groupPayerAdvisor.id.trim().toLowerCase();
      const advName = groupPayerAdvisor.name.trim().toLowerCase();
      return clients.filter((c) => {
          const assigned = String(c.assignedAdvisor || '').trim().toLowerCase();
          if (!assigned) return false;
          return (assigned === advId || assigned === advName) && (c.contractedServices?.length || 0) > 0;
      });
  }, [groupPayerRole, groupPayerAdvisor, clients]);

  const groupTotalAmount = useMemo(() => {
      const payerServicesCost = groupPayerClient?.contractedServices?.reduce((acc, serviceIdentifier) => {
          return acc + resolveService(serviceIdentifier).price;
      }, 0) || 0;

      const itemsCost = groupInvoice.items.reduce((acc, item) => acc + item.value, 0);
      return payerServicesCost + itemsCost;
  }, [groupPayerClient, groupInvoice.items, resolveService]);

  const csvGroupTotalAmount = useMemo(() => {
      return csvGroupInvoice.items.reduce((acc, item) => acc + item.value, 0);
  }, [csvGroupInvoice.items]);

  const ephemeralCsvPayerClient = useMemo<Client>(() => ({
      id: 'csv-ephemeral',
      fullName: csvPayerName.trim(),
      documentType: 'CC',
      documentId: '',
      email: '',
      whatsapp: '',
      serviceStatus: 'Activo',
      entryDate: csvInvoiceDate,
      contractedServices: [],
  }), [csvPayerName, csvInvoiceDate]);

  // Datos consolidados de la previsualización activa (para cabecera del modal y mensaje WhatsApp)
  const activePreviewSummary = useMemo<{
      payerName: string;
      payerPhone: string;
      totalAmount: number;
      items: WhatsAppMessageItem[];
  }>(() => {
      if (activePreviewType === 'individual') {
          const baseItems: WhatsAppMessageItem[] = (clientForInvoice?.contractedServices || []).map((id) => {
              const s = resolveService(id);
              return { description: s.name, value: s.price };
          });
          const extraItems: WhatsAppMessageItem[] = individualInvoice.items.map((i) => ({
              description: i.description,
              value: i.value,
          }));
          return {
              payerName: clientForInvoice?.fullName || '',
              payerPhone: clientForInvoice?.whatsapp || clientForInvoice?.phone || '',
              totalAmount: totalInvoiceAmount,
              items: [...baseItems, ...extraItems],
          };
      }
      if (activePreviewType === 'group') {
          const baseItems: WhatsAppMessageItem[] = (groupPayerClient?.contractedServices || []).map((id) => {
              const s = resolveService(id);
              return { description: `${groupPayerClient?.fullName || 'Titular'} - ${s.name}`, value: s.price };
          });
          const extraItems: WhatsAppMessageItem[] = groupInvoice.items.map((i) => ({
              description: i.description,
              value: i.value,
          }));
          return {
              payerName: groupPreviewClient?.fullName || '',
              payerPhone: groupPreviewClient?.whatsapp || groupPreviewClient?.phone || '',
              totalAmount: groupTotalAmount,
              items: [...baseItems, ...extraItems],
          };
      }
      return {
          payerName: ephemeralCsvPayerClient.fullName,
          payerPhone: '',
          totalAmount: csvGroupTotalAmount,
          items: csvGroupInvoice.items.map((i) => ({
              description: i.description,
              value: i.value,
          })),
      };
  }, [
      activePreviewType,
      clientForInvoice,
      individualInvoice.items,
      totalInvoiceAmount,
      groupPayerClient,
      groupPreviewClient,
      groupInvoice.items,
      groupTotalAmount,
      ephemeralCsvPayerClient.fullName,
      csvGroupInvoice.items,
      csvGroupTotalAmount,
      resolveService,
  ]);

  const canGroupActivePreview = useMemo(
      () =>
          hasGroupableInvoiceItems(
              activePreviewSummary.items.map((i) => ({ name: i.description, price: i.value }))
          ),
      [activePreviewSummary.items]
  );

  const handleToggleGroupSimilar = (checked: boolean) => {
      setGroupSimilarServices(checked);
      if (isPreviewModalOpen) {
          setCaptureTarget(activePreviewType);
          setIsGenerating(true);
          setGeneratedImage(null);
      }
  };

  // --- Handlers ---
  const handleAddBeneficiaryToGroup = () => {
      if (!groupBeneficiaryId) return;

      const beneficiary = clients.find(c => c.id === groupBeneficiaryId);
      if (!beneficiary) return;

      const newItems: InvoiceItem[] = [];

      if (beneficiary.contractedServices && beneficiary.contractedServices.length > 0) {
          beneficiary.contractedServices.forEach(serviceId => {
              const service = resolveService(serviceId);
              newItems.push({
                  id: Date.now() + Math.random(),
                  description: `${beneficiary.fullName} - ${service.name}`,
                  value: service.price
              });
          });
          toast({ title: 'Beneficiario Agregado', description: `Se añadieron ${newItems.length} servicios de ${beneficiary.fullName}.` });
      } else {
           toast({ title: 'Sin Servicios', description: `${beneficiary.fullName} no tiene servicios contratados para importar.` });
      }

      if (newItems.length > 0) {
          groupInvoice.addItemsBulk(newItems);
      }
      setGroupBeneficiaryId('');
  };

  const handleImportAdvisorClients = () => {
      if (!groupPayerAdvisor || advisorLinkedClients.length === 0) return;
      const newItems: InvoiceItem[] = [];
      advisorLinkedClients.forEach((client) => {
          (client.contractedServices || []).forEach((serviceId) => {
              const service = resolveService(serviceId);
              newItems.push({
                  id: Date.now() + Math.random(),
                  description: `${client.fullName} - ${service.name}`,
                  value: service.price,
              });
          });
      });
      if (newItems.length > 0) {
          groupInvoice.addItemsBulk(newItems);
          toast({
              title: 'Servicios importados',
              description: `Se cargaron ${newItems.length} servicios de ${advisorLinkedClients.length} clientes asignados a ${groupPayerAdvisor.name}.`,
          });
      }
  };

  const handleOpenInvoicePreview = async (type: PreviewTarget) => {
    setActivePreviewType(type);
    setCaptureTarget(type);
    setIsGenerating(true);
    setIsPreviewModalOpen(true);
    setGeneratedImage(null);
  };

  const handleSaveInvoiceToStore = async () => {
      try {
          let clientId = '';
          let payerName = '';
          let payerType: InvoicePayerType = 'CLIENT';
          let source: InvoiceSource = 'DB';
          let totalAmount = 0;
          let date = '';
          let mappedItems: NonNullable<InvoiceRecord['items']> = [];

          if (activePreviewType === 'individual') {
              if (!clientForInvoice) {
                  toast({ variant: 'destructive', title: 'Error', description: 'No hay cliente seleccionado.' });
                  return;
              }
              clientId = clientForInvoice.id;
              payerName = clientForInvoice.fullName;
              payerType = 'CLIENT';
              source = 'DB';
              totalAmount = totalInvoiceAmount;
              date = individualInvoiceDate;
              mappedItems = [
                  ...(clientForInvoice.contractedServices || []).map((sId) => {
                      const s = resolveService(sId);
                      return { description: s.name, quantity: 1, unitPrice: s.price, total: s.price };
                  }),
                  ...individualInvoice.items.map((i) => ({
                      description: i.description,
                      quantity: 1,
                      unitPrice: i.value,
                      total: i.value,
                  })),
              ];
          } else if (activePreviewType === 'group') {
              if (groupPayerRole === 'Cliente') {
                  if (!groupPayerClient) {
                      toast({ variant: 'destructive', title: 'Error', description: 'No hay pagador seleccionado.' });
                      return;
                  }
                  clientId = groupPayerClient.id;
                  payerName = groupPayerClient.fullName;
                  payerType = 'CLIENT';
                  source = 'DB';
                  mappedItems = [
                      ...(groupPayerClient.contractedServices || []).map((sId) => {
                          const s = resolveService(sId);
                          return {
                              description: `${groupPayerClient.fullName} - ${s.name}`,
                              quantity: 1,
                              unitPrice: s.price,
                              total: s.price,
                          };
                      }),
                      ...groupInvoice.items.map((i) => ({
                          description: i.description,
                          quantity: 1,
                          unitPrice: i.value,
                          total: i.value,
                      })),
                  ];
              } else {
                  if (!groupPayerAdvisor) {
                      toast({ variant: 'destructive', title: 'Error', description: 'No hay asesor seleccionado.' });
                      return;
                  }
                  clientId = `ADV:${groupPayerAdvisor.id}`;
                  payerName = groupPayerAdvisor.name;
                  payerType = 'ADVISOR';
                  source = 'DB';
                  mappedItems = groupInvoice.items.map((i) => ({
                      description: i.description,
                      quantity: 1,
                      unitPrice: i.value,
                      total: i.value,
                  }));
              }
              totalAmount = groupTotalAmount;
              date = groupInvoiceDate;
          } else {
              const cleanName = csvPayerName.trim();
              if (!cleanName) {
                  toast({ variant: 'destructive', title: 'Error', description: 'Ingresa el nombre del pagador.' });
                  return;
              }
              if (csvGroupInvoice.items.length === 0) {
                  toast({ variant: 'destructive', title: 'Error', description: 'Agrega al menos un ítem para registrar la cuenta por cobrar.' });
                  return;
              }
              const matchedAdvisor =
                  csvPayerRole === 'Asesor'
                      ? advisors.find(
                            (a) => a.name.trim().toLowerCase() === cleanName.toLowerCase()
                        )
                      : undefined;

              if (matchedAdvisor) {
                  clientId = `ADV:${matchedAdvisor.id}`;
                  payerName = matchedAdvisor.name;
                  payerType = 'ADVISOR';
              } else {
                  clientId = `OCC:${cleanName.slice(0, 80)}`;
                  payerName = cleanName;
                  payerType = 'OCCASIONAL';
              }
              source = 'CSV';
              totalAmount = csvGroupTotalAmount;
              date = csvInvoiceDate;
              mappedItems = csvGroupInvoice.items.map((i) => ({
                  description: i.description,
                  quantity: 1,
                  unitPrice: i.value,
                  total: i.value,
              }));
          }

          if (!date) {
               toast({ variant: 'destructive', title: 'Error', description: 'La fecha es inválida.' });
               return;
          }

          const invoiceId = `INV-${date.slice(0, 4)}-${crypto.randomUUID().split('-')[0].toUpperCase()}`;

          const createdDate = new Date(date + 'T12:00:00').getTime();
          if (isNaN(createdDate)) {
               toast({ variant: 'destructive', title: 'Error', description: 'La fecha parseada es inválida.' });
               return;
          }

          const newInvoice: InvoiceRecord = {
              id: invoiceId,
              clientId,
              payerName,
              payerType,
              source,
              date,
              dueDate: new Date(createdDate + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
              totalAmount: totalAmount || 0,
              status: 'Pendiente',
              items: mappedItems
          };

          const payerLabel =
              payerType === 'ADVISOR' ? 'Asesor' : payerType === 'OCCASIONAL' ? 'Ocasional' : 'Cliente';

          if (isAuthenticated) {
              setIsSavingInvoice(true);
              try {
                  const res = await gasClient.invoiceUpsert(newInvoice);
                  addInvoice({
                      ...res.invoice,
                      payerName: res.invoice.payerName || payerName,
                      payerType: res.invoice.payerType || payerType,
                      source: res.invoice.source || source,
                  });
                  if (payerType === 'CLIENT') {
                      loadClientsLite(true).catch(() => {});
                  }
                  toast({
                      title: 'Cuenta por cobrar registrada',
                      description: `Factura ${res.invoice.id} (${payerName} · ${payerLabel}) guardada en CFBND_FINANCE_${res.year}.`,
                  });
                  setIsPreviewModalOpen(false);
              } finally {
                  setIsSavingInvoice(false);
              }
              return;
          }

          addInvoice(newInvoice);

          useAppStore.getState().addTransaction({
              id: `TX-${crypto.randomUUID().split('-')[0].toUpperCase()}`,
              date: createdDate,
              type: 'INCOME',
              amount: totalAmount || 0,
              description: `Cuenta por Cobrar - ${invoiceId} · ${payerName}`,
              categoryId: '',
              sourceAccountId: 'accounts-receivable-system-id',
              clientId: payerType === 'CLIENT' ? clientId : '',
              documentId: invoiceId,
          });

          toast({
              title: 'Cuenta por cobrar registrada',
              description: `Factura ${invoiceId} (${payerName} · ${payerLabel}) registrada para seguimiento de pago.`,
          });
          setIsPreviewModalOpen(false);
      } catch (err: any) {
          toast({ variant: 'destructive', title: 'Error guardando factura', description: err.message });
      }
  };

  const handleItemDescriptionChange = (e: React.ChangeEvent<HTMLInputElement>, invoiceHandler: typeof individualInvoice | typeof groupInvoice) => {
    const val = e.target.value;
    const matchedService = catalogServices.find(s => s.name.toLowerCase() === val.toLowerCase());

    if (matchedService) {
        invoiceHandler.setNewItem(prev => ({
            ...prev,
            description: matchedService.name,
            value: formatCurrency(matchedService.basePrice)
        }));
    } else {
        invoiceHandler.setNewItem(prev => ({...prev, description: val}));
    }
  };

  useEffect(() => {
    if (isGenerating && captureTarget && captureRef.current) {
      const generateImage = async () => {
        try {
          await document.fonts.ready;

          const images = Array.from(captureRef.current?.querySelectorAll('img') || []);
          await Promise.all(images.map(img => {
            if (img.complete) return Promise.resolve();
            return new Promise(resolve => {
              img.onload = resolve;
              img.onerror = resolve;
            });
          }));

          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

          const dataUrl = await htmlToImage.toPng(captureRef.current!, {
            quality: 1,
            pixelRatio: 2,
            backgroundColor: '#ffffff',
            filter: (node) => {
                if (node.tagName === 'LINK' && (node as HTMLLinkElement).href && (node as HTMLLinkElement).href.includes('font-awesome')) {
                    return false;
                }
                return true;
            }
          });

          setGeneratedImage(dataUrl);
        } catch(error) {
          console.error("Error generating image:", error);
          toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar la imagen de la factura.' });
          setIsPreviewModalOpen(false);
        } finally {
          setIsGenerating(false);
          setCaptureTarget(null);
        }
      };

      generateImage();
    }
  }, [isGenerating, captureTarget, toast]);

  const handleShare = async () => {
      if (!generatedImage) return;
      try {
        const blob = await (await fetch(generatedImage)).blob();
        const file = new File([blob], "cuenta-de-cobro-cfbnd.png", { type: "image/png" });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ title: 'Cuenta de Cobro', text: `Cuenta de cobro generada por CFBND.`, files: [file] });
        } else {
           handleDownload();
        }
      } catch (e) {
          console.error("Share failed", e);
          handleDownload();
      }
  };

  const handleDownload = () => {
      if (!generatedImage) return;
      const link = document.createElement('a');
      link.download = `cuenta-de-cobro-${activePreviewType}_${new Date().getTime()}.png`;
      link.href = generatedImage;
      link.click();
  };

  // Consulta de comisiones en servidor (COMMISSIONS_REPORT) cuando hay sesión GAS
  useEffect(() => {
    if (!isAuthenticated || activeTab !== 'commission' || !reportAdvisor) {
      setRemoteCommissionReport(null);
      return;
    }

    let cancelled = false;
    setIsLoadingCommissions(true);

    const mm = String(reportMonth + 1).padStart(2, '0');
    const lastDay = new Date(reportYear, reportMonth + 1, 0).getDate();
    const fromDate = `${reportYear}-${mm}-01`;
    const toDate = `${reportYear}-${mm}-${String(lastDay).padStart(2, '0')}`;
    const advisorObj = advisors.find((a) => a.name === reportAdvisor);

    gasClient
      .commissionsReport({
        advisorId: advisorObj?.id || reportAdvisor,
        fromDate,
        toDate,
      })
      .then((res) => {
        if (!cancelled) setRemoteCommissionReport(res);
      })
      .catch(() => {
        if (!cancelled) setRemoteCommissionReport(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCommissions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, activeTab, reportAdvisor, reportMonth, reportYear, advisors]);

  // Filas unificadas del reporte de comisiones (servidor GAS o cálculo local)
  const commissionRows = useMemo(() => {
    if (!reportAdvisor) return [];

    if (isAuthenticated && remoteCommissionReport) {
      return remoteCommissionReport.items.map((item) => {
        const detailSummary =
          item.services && item.services.length > 0
            ? item.services
                .map((s) =>
                  s.ruleType === 'fixed'
                    ? `${s.serviceName}: ${formatCurrency(s.ruleValue)} fijo`
                    : `${s.serviceName}: ${s.ruleValue}%`
                )
                .join(' · ')
            : 'Base asesor';
        return {
          clientId: item.clientId,
          clientName: item.clientName,
          servicesCost: item.baseAmount,
          commissionDisplay: detailSummary,
          commission: item.commissionAmount,
        };
      });
    }

    const filtered = clients.filter((client) => {
      if (!client.entryDate) return false;
      const entryDate = new Date(client.entryDate + 'T12:00:00');
      return (
        client.assignedAdvisor === reportAdvisor &&
        entryDate.getMonth() === reportMonth &&
        entryDate.getFullYear() === reportYear
      );
    });

    return filtered.map((client) => {
      const servicesCost =
        client.contractedServices?.reduce((acc, serviceIdentifier) => acc + resolveService(serviceIdentifier).price, 0) || 0;

      let commission = 0;
      let commissionDisplay = 'N/A';

      if (typeof client.advisorCommissionAmount === 'number' && client.advisorCommissionAmount > 0) {
        commission = client.advisorCommissionAmount;
        commissionDisplay = client.advisorCommissionPercentage
          ? `${client.advisorCommissionPercentage}% (Histórico)`
          : 'Valor Fijo (Histórico)';
      } else {
        const advisorDetails = advisors.find((a) => a.name === client.assignedAdvisor);
        if (advisorDetails) {
          const { commission: calcComm, commissionDisplay: calcDisp } = calculateAdvisorCommission(
            advisorDetails,
            client.contractedServices || [],
            catalogServices
          );
          commission = calcComm;
          commissionDisplay = calcDisp;
        }
      }

      return {
        clientId: client.id,
        clientName: client.fullName,
        servicesCost,
        commissionDisplay,
        commission,
      };
    });
  }, [isAuthenticated, remoteCommissionReport, clients, reportAdvisor, reportMonth, reportYear, advisors, catalogServices, resolveService]);

  const totalCommission = useMemo(() => {
    if (isAuthenticated && remoteCommissionReport) {
      return remoteCommissionReport.grandTotalCommission;
    }
    return commissionRows.reduce((sum, row) => sum + row.commission, 0);
  }, [isAuthenticated, remoteCommissionReport, commissionRows]);

  const handleGenerateCommissionReport = () => {
     if (commissionRows.length === 0) {
      toast({ variant: 'destructive', title: 'Sin Datos', description: 'No se encontraron clientes para este asesor en el periodo seleccionado.' });
      return;
    }
    window.print();
  };

  const handleExportCSV = () => {
    if (commissionRows.length === 0) {
      toast({ variant: 'destructive', title: 'Sin Datos', description: 'No hay datos para exportar.' });
      return;
    }

    const csvData = commissionRows.map((row) => ({
      'Asesor': reportAdvisor,
      'Periodo': `${MONTHS_ES[reportMonth]} ${reportYear}`,
      'Cliente': row.clientName,
      'Costo Total Trámites': row.servicesCost,
      'Tipo de Comisión': row.commissionDisplay,
      'Valor a Pagar': row.commission,
      'Estado': reportStatus
    }));

    const csv = Papa.unparse(csvData);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `Comisiones_${reportAdvisor}_${reportMonth + 1}_${reportYear}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({ title: 'Exportación Exitosa', description: 'El archivo CSV se ha descargado correctamente.' });
  };

  const renderClientOptionContent = (client: Client) => {
      const summary = getClientServicesSummary(client);
      const docInfo = client.documentId ? `${client.documentType || 'Doc'} ${client.documentId}` : null;
      return (
          <div className="flex flex-col gap-0.5 min-w-0">
              <span className="font-medium text-foreground leading-snug">{client.fullName}</span>
              <span className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  {docInfo && <span>{docInfo}</span>}
                  {docInfo && <span aria-hidden="true">·</span>}
                  <span>{summary.count === 1 ? '1 servicio' : `${summary.count} servicios`}</span>
                  {summary.total > 0 && (
                      <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums font-medium text-foreground/80">
                              {formatCurrency(summary.total)}
                          </span>
                      </>
                  )}
              </span>
          </div>
      );
  };

  return (
    <PageLayout
        title="Generador de Documentos"
        subtitle="Crea cuentas de cobro individuales, grupales y reportes de comisiones."
        onBackRoute="/app/dashboard"
    >
        <datalist id="catalog-services-list">
            {catalogServices.map(s => (
                <option key={s.id} value={s.name} />
            ))}
        </datalist>

        <section className="max-w-5xl mx-auto space-y-6">
            {/* Pill Segmented Tab Navigation */}
            <div className="flex justify-center sm:justify-start">
                <div
                    role="tablist"
                    aria-label="Secciones del generador de documentos"
                    className="inline-flex w-full sm:w-auto items-center gap-1 p-1.5 rounded-full bg-muted/80 border border-border shadow-sm overflow-x-auto scrollbar-thin"
                >
                    {DOCUMENT_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                aria-controls={`panel-${tab.id}`}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                                    isActive
                                        ? 'bg-primary text-primary-foreground shadow-md'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-background/70'
                                }`}
                            >
                                <Icon className="h-4 w-4 shrink-0" />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Panel 1: Cuenta de Cobro Individual */}
            {activeTab === 'individual' && (
                <div
                    id="panel-individual"
                    role="tabpanel"
                    className="bg-card rounded-2xl border border-border p-6 space-y-6 animate-in fade-in-0 duration-150"
                >
                    <div className="space-y-1">
                        <h2 className="text-xl font-semibold tracking-tight text-foreground">Cuenta de Cobro Individual</h2>
                        <p className="text-sm text-muted-foreground">
                            Selecciona un cliente para consolidar sus servicios contratados y añadir descuentos o conceptos adicionales.
                        </p>
                    </div>

                    <div className="flex flex-col md:flex-row gap-4 items-end">
                        <div className="flex-1 w-full space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Cliente</label>
                            <Select value={selectedInvoiceClient} onValueChange={setSelectedInvoiceClient}>
                                <SelectTrigger>
                                    <SelectValue placeholder={isLoadingClientsLite ? 'Cargando clientes desde Sheets...' : 'Selecciona o busca un cliente...'} />
                                </SelectTrigger>
                                <SelectContent searchable searchPlaceholder="Buscar por nombre o documento...">
                                    {clients.map(client => (
                                        <SelectItem
                                            key={client.id}
                                            value={client.id}
                                            displayLabel={client.fullName}
                                            textValue={`${client.fullName} ${client.documentId || ''} ${client.whatsapp || ''} ${client.email || ''}`}
                                        >
                                            {renderClientOptionContent(client)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="w-full md:w-48 space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Fecha de Facturación</label>
                            <Input
                                type="date"
                                value={individualInvoiceDate}
                                onChange={(e) => setIndividualInvoiceDate(e.target.value)}
                            />
                        </div>

                        <Button
                            className="w-full md:w-auto shrink-0"
                            onClick={() => handleOpenInvoicePreview('individual')}
                            disabled={!clientForInvoice || isGenerating}
                        >
                            {isGenerating ? (
                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Generando...</>
                            ) : (
                                <><Eye className="mr-2 h-4 w-4" />Previsualizar</>
                            )}
                        </Button>
                    </div>

                    {!clientForInvoice ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-1.5">
                            <p className="text-sm font-medium text-foreground">
                                {clients.length === 0 ? 'No hay clientes registrados aún' : 'Selecciona un cliente para continuar'}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {clients.length === 0
                                    ? 'Registra un cliente en el módulo de Clientes para generar cuentas de cobro.'
                                    : 'Verás automáticamente sus servicios base y podrás añadir ítems o descuentos.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <Separator className="my-2" />

                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h3 className="text-base font-semibold text-foreground">Detalle de la Cuenta</h3>
                                <span className="text-xs text-muted-foreground">
                                    {(clientForInvoice.contractedServices?.length || 0)} servicios base · {individualInvoice.items.length} ítems adicionales
                                </span>
                            </div>

                            <div className="border border-border rounded-xl overflow-x-auto bg-background">
                                <table className="w-full text-sm">
                                    <thead className="bg-muted/50 text-muted-foreground text-xs">
                                        <tr>
                                            <th className="p-3 text-left font-medium">Concepto</th>
                                            <th className="p-3 text-right font-medium w-44">Valor</th>
                                            <th className="p-3 w-20 text-center font-medium">Acción</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {clientForInvoice.contractedServices?.map((srvId, idx) => {
                                            const srv = resolveService(srvId);
                                            return (
                                                <tr key={`ind-base-${idx}`} className="border-t border-border/60 bg-primary/5">
                                                    <td className="p-3 font-medium text-foreground">{srv.name}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(srv.price)}</td>
                                                    <td className="p-3 text-center text-xs text-muted-foreground">Base</td>
                                                </tr>
                                            );
                                        })}

                                        {individualInvoice.items.map(item => (
                                            <tr key={item.id} className="border-t border-border/60 hover:bg-muted/20 transition-colors">
                                                <td className="p-3 text-foreground">{item.description}</td>
                                                <td className={`p-3 text-right font-mono tabular-nums ${item.value < 0 ? 'text-destructive font-medium' : ''}`}>
                                                    {formatCurrency(item.value)}
                                                </td>
                                                <td className="p-3 text-center">
                                                    <button
                                                        type="button"
                                                        aria-label={`Eliminar ${item.description}`}
                                                        onClick={() => individualInvoice.removeItem(item.id)}
                                                        className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}

                                        <tr className="border-t border-border/60 bg-muted/15">
                                            <td className="p-2.5">
                                                <Input
                                                    list="catalog-services-list"
                                                    aria-label="Descripción del ítem adicional"
                                                    placeholder="Añadir ítem o descuento (ej: Descuento combo)"
                                                    value={individualInvoice.newItem.description}
                                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleItemDescriptionChange(e, individualInvoice)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            individualInvoice.addItem();
                                                        }
                                                    }}
                                                    className="h-9 text-sm"
                                                />
                                            </td>
                                            <td className="p-2.5">
                                                <Input
                                                    aria-label="Valor del ítem"
                                                    placeholder="$0 (-5000 desc.)"
                                                    value={individualInvoice.newItem.value}
                                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => individualInvoice.setNewItem(prev => ({...prev, value: formatCurrency(parseCurrency(e.target.value))}))}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            individualInvoice.addItem();
                                                        }
                                                    }}
                                                    className="h-9 text-sm text-right font-mono tabular-nums"
                                                />
                                            </td>
                                            <td className="p-2.5 text-center">
                                                <Button size="sm" variant="secondary" onClick={individualInvoice.addItem} className="h-9 px-3">
                                                    <Plus className="h-4 w-4" />
                                                </Button>
                                            </td>
                                        </tr>
                                    </tbody>
                                    <tfoot className="border-t border-border bg-muted/40 font-semibold">
                                        <tr>
                                            <td className="p-3.5 text-right text-foreground">Total a cobrar</td>
                                            <td className="p-3.5 text-right text-lg font-mono tabular-nums text-foreground">
                                                {formatCurrency(totalInvoiceAmount)}
                                            </td>
                                            <td />
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Panel 2: Factura Grupal Multi-Cliente */}
            {activeTab === 'group' && (
                <div
                    id="panel-group"
                    role="tabpanel"
                    className="bg-card rounded-2xl border border-border p-6 space-y-6 animate-in fade-in-0 duration-150"
                >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                            <h2 className="text-xl font-semibold tracking-tight text-foreground">Factura Grupal Multi-Cliente</h2>
                            <p className="text-sm text-muted-foreground">
                                {groupSourceMode === 'db'
                                    ? 'Consolida en una sola cuenta de cobro los servicios del titular y de sus beneficiarios asociados.'
                                    : 'Sube un archivo CSV con pagador (asesor o cliente) e ítems para emitir una cuenta de cobro independiente.'}
                            </p>
                        </div>

                        {/* Mode Switcher: Database vs Independent CSV */}
                        <div
                            role="group"
                            aria-label="Origen de datos de Factura Grupal"
                            className="inline-flex items-center gap-1 p-1 rounded-lg bg-muted border border-border self-start md:self-auto shrink-0"
                        >
                            <button
                                type="button"
                                onClick={() => setGroupSourceMode('db')}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                                    groupSourceMode === 'db'
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                <Database className="h-3.5 w-3.5 shrink-0" />
                                Desde Base de Datos
                            </button>
                            <button
                                type="button"
                                onClick={() => setGroupSourceMode('csv')}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                                    groupSourceMode === 'csv'
                                        ? 'bg-background text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                                Desde Archivo CSV
                            </button>
                        </div>
                    </div>

                    {groupSourceMode === 'csv' ? (
                        <GroupInvoiceCsvPanel
                            payerName={csvPayerName}
                            onPayerNameChange={setCsvPayerName}
                            payerRole={csvPayerRole}
                            onPayerRoleChange={setCsvPayerRole}
                            invoiceDate={csvInvoiceDate}
                            onInvoiceDateChange={setCsvInvoiceDate}
                            items={csvGroupInvoice.items}
                            newItem={csvGroupInvoice.newItem}
                            onNewItemChange={csvGroupInvoice.setNewItem}
                            onAddItem={csvGroupInvoice.addItem}
                            onUpdateItem={csvGroupInvoice.updateItem}
                            onRemoveItem={csvGroupInvoice.removeItem}
                            onReplaceItems={csvGroupInvoice.replaceItems}
                            onAppendItems={csvGroupInvoice.addItemsBulk}
                            onClearAll={() => {
                                setCsvPayerName('');
                                setCsvFileMeta(null);
                                csvGroupInvoice.clearItems();
                                csvGroupInvoice.setNewItem({ description: '', value: '' });
                            }}
                            fileMeta={csvFileMeta}
                            onFileMetaChange={setCsvFileMeta}
                            totalAmount={csvGroupTotalAmount}
                            isGenerating={isGenerating}
                            onPreview={() => handleOpenInvoicePreview('group-csv')}
                            advisors={advisors}
                            clients={clients}
                            catalogServices={catalogServices}
                        />
                    ) : (
                    <>
                    {/* Payer Selection (Cliente o Asesor) */}
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <label className="text-sm font-medium text-foreground block">1. Pagador (Deudor Principal)</label>
                            <div
                                role="group"
                                aria-label="Tipo de pagador"
                                className="inline-flex items-center gap-1 p-1 rounded-lg bg-muted border border-border self-start sm:self-auto"
                            >
                                {(['Cliente', 'Asesor'] as CsvPayerRole[]).map((roleOption) => {
                                    const active = groupPayerRole === roleOption;
                                    return (
                                        <button
                                            key={roleOption}
                                            type="button"
                                            onClick={() => {
                                                if (groupPayerRole !== roleOption) {
                                                    setGroupPayerRole(roleOption);
                                                    setGroupPayerId('');
                                                }
                                            }}
                                            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                                                active
                                                    ? 'bg-background text-foreground shadow-sm'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {roleOption}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="flex flex-col md:flex-row gap-4 items-end">
                            <div className="space-y-1.5 flex-1 w-full">
                                {groupPayerRole === 'Cliente' ? (
                                    <Select value={groupPayerId} onValueChange={setGroupPayerId}>
                                        <SelectTrigger className="h-11">
                                            <SelectValue placeholder="Selecciona el cliente pagador..." />
                                        </SelectTrigger>
                                        <SelectContent searchable searchPlaceholder="Buscar cliente por nombre o documento...">
                                            {clients.map(client => (
                                                <SelectItem
                                                    key={client.id}
                                                    value={client.id}
                                                    displayLabel={client.fullName}
                                                    textValue={`${client.fullName} ${client.documentId || ''} ${client.whatsapp || ''} ${client.email || ''}`}
                                                >
                                                    {renderClientOptionContent(client)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                ) : (
                                    <Select value={groupPayerId} onValueChange={setGroupPayerId}>
                                        <SelectTrigger className="h-11">
                                            <SelectValue placeholder="Selecciona el asesor pagador..." />
                                        </SelectTrigger>
                                        <SelectContent searchable searchPlaceholder="Buscar asesor por nombre o teléfono...">
                                            {advisors.map(adv => (
                                                <SelectItem
                                                    key={adv.id}
                                                    value={adv.id}
                                                    displayLabel={adv.name}
                                                    textValue={`${adv.name} ${adv.phone || ''}`}
                                                >
                                                    <div className="flex items-center justify-between gap-2 w-full">
                                                        <span className="font-medium truncate">{adv.name}</span>
                                                        {adv.phone && (
                                                            <span className="text-xs text-muted-foreground font-mono shrink-0">
                                                                {adv.phone}
                                                            </span>
                                                        )}
                                                    </div>
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                            <div className="w-full md:w-48 space-y-1.5">
                                <label className="text-sm font-medium text-foreground block">Fecha de Facturación</label>
                                <Input
                                    type="date"
                                    value={groupInvoiceDate}
                                    onChange={(e) => setGroupInvoiceDate(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>

                    {!groupPreviewClient ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-1.5">
                            <p className="text-sm font-medium text-foreground">
                                {groupPayerRole === 'Cliente'
                                    ? (clients.length === 0 ? 'No hay clientes registrados aún' : 'Selecciona el cliente pagador principal')
                                    : (advisors.length === 0 ? 'No hay asesores registrados aún' : 'Selecciona el asesor pagador principal')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Después podrás importar los servicios de beneficiarios y añadir ítems adicionales.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-6 animate-in fade-in-0 duration-150">
                            <Separator className="my-2" />

                            {/* Add Beneficiaries */}
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="text-sm font-medium text-foreground block">2. Importar servicios de beneficiarios</label>
                                    {groupPayerRole === 'Asesor' && advisorLinkedClients.length > 0 && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleImportAdvisorClients}
                                            className="h-8 text-xs"
                                        >
                                            <Users className="mr-1.5 h-3.5 w-3.5" />
                                            Importar clientes del asesor ({advisorLinkedClients.length})
                                        </Button>
                                    )}
                                </div>
                                <div className="flex flex-col md:flex-row gap-3 items-end p-4 bg-muted/25 rounded-xl border border-border/70">
                                    <div className="flex-1 w-full space-y-1">
                                        <span className="text-xs text-muted-foreground">Selecciona un beneficiario para importar sus servicios activos</span>
                                        <Select value={groupBeneficiaryId} onValueChange={setGroupBeneficiaryId}>
                                            <SelectTrigger>
                                                <SelectValue placeholder="Seleccionar beneficiario..." />
                                            </SelectTrigger>
                                            <SelectContent searchable searchPlaceholder="Buscar beneficiario por nombre o documento...">
                                                {clients
                                                    .filter(c => (groupPayerRole === 'Cliente' ? c.id !== groupPayerId : true))
                                                    .map(client => (
                                                    <SelectItem
                                                        key={client.id}
                                                        value={client.id}
                                                        displayLabel={client.fullName}
                                                        textValue={`${client.fullName} ${client.documentId || ''} ${client.whatsapp || ''} ${client.email || ''}`}
                                                    >
                                                        {renderClientOptionContent(client)}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <Button onClick={handleAddBeneficiaryToGroup} disabled={!groupBeneficiaryId} className="w-full md:w-auto shrink-0">
                                        <UserPlus className="mr-2 h-4 w-4" /> Agregar Servicios
                                    </Button>
                                </div>
                            </div>

                            {/* Cart / Manual Items */}
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap justify-between items-baseline gap-2">
                                    <h3 className="text-base font-semibold text-foreground">Detalle de la Factura</h3>
                                    <span className="text-xs text-muted-foreground">
                                        {groupPayerRole === 'Cliente'
                                            ? `${groupPayerClient?.contractedServices?.length || 0} del titular · ${groupInvoice.items.length} ítems agregados`
                                            : `Pagador: ${groupPayerAdvisor?.name} (Asesor) · ${groupInvoice.items.length} ítems agregados`}
                                    </span>
                                </div>

                                <div className="border border-border rounded-xl overflow-x-auto bg-background">
                                    <table className="w-full text-sm">
                                        <thead className="bg-muted/50 text-muted-foreground text-xs">
                                            <tr>
                                                <th className="p-3 text-left font-medium">Descripción / Beneficiario</th>
                                                <th className="p-3 text-right font-medium w-44">Valor</th>
                                                <th className="p-3 w-20 text-center font-medium">Acción</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {/* Payer's own services */}
                                            {groupPayerClient?.contractedServices?.map((srvId, idx) => {
                                                const srv = resolveService(srvId);
                                                return (
                                                    <tr key={`payer-${idx}`} className="border-t border-border/60 bg-primary/5">
                                                        <td className="p-3">
                                                            <span className="font-semibold text-foreground">{groupPayerClient.fullName}</span>
                                                            <span className="text-muted-foreground"> · {srv.name}</span>
                                                        </td>
                                                        <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(srv.price)}</td>
                                                        <td className="p-3 text-center text-xs text-muted-foreground">Titular</td>
                                                    </tr>
                                                );
                                            })}

                                            {/* Added Items */}
                                            {groupInvoice.items.map((item) => (
                                                <tr key={item.id} className="border-t border-border/60 hover:bg-muted/20 transition-colors">
                                                    <td className="p-3 text-foreground">{item.description}</td>
                                                    <td className={`p-3 text-right font-mono tabular-nums ${item.value < 0 ? 'text-destructive font-medium' : ''}`}>
                                                        {formatCurrency(item.value)}
                                                    </td>
                                                    <td className="p-3 text-center">
                                                        <button
                                                            type="button"
                                                            aria-label={`Eliminar ${item.description}`}
                                                            onClick={() => groupInvoice.removeItem(item.id)}
                                                            className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}

                                            {/* Input Row */}
                                            <tr className="border-t border-border/60 bg-muted/15">
                                                <td className="p-2.5">
                                                    <Input
                                                        list="catalog-services-list"
                                                        aria-label="Ítem manual o descuento"
                                                        placeholder="Ítem manual o descuento..."
                                                        value={groupInvoice.newItem.description}
                                                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleItemDescriptionChange(e, groupInvoice)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                groupInvoice.addItem();
                                                            }
                                                        }}
                                                        className="h-9 text-sm"
                                                    />
                                                </td>
                                                <td className="p-2.5">
                                                    <Input
                                                        aria-label="Valor del ítem"
                                                        placeholder="$0"
                                                        value={groupInvoice.newItem.value}
                                                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => groupInvoice.setNewItem(prev => ({...prev, value: formatCurrency(parseCurrency(e.target.value))}))}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                groupInvoice.addItem();
                                                            }
                                                        }}
                                                        className="h-9 text-sm text-right font-mono tabular-nums"
                                                    />
                                                </td>
                                                <td className="p-2.5 text-center">
                                                    <Button size="sm" variant="secondary" className="h-9 px-3" onClick={groupInvoice.addItem}>
                                                        <Plus className="h-4 w-4" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        </tbody>
                                        <tfoot className="border-t border-border bg-muted/40 font-semibold">
                                            <tr>
                                                <td className="p-3.5 text-right text-foreground">Total a cobrar</td>
                                                <td className="p-3.5 text-right text-lg font-mono tabular-nums text-foreground">
                                                    {formatCurrency(groupTotalAmount)}
                                                </td>
                                                <td />
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            </div>

                            <div className="flex justify-end">
                                <Button
                                    size="lg"
                                    className="w-full sm:w-auto"
                                    onClick={() => handleOpenInvoicePreview('group')}
                                    disabled={
                                        isGenerating ||
                                        (groupPayerRole === 'Asesor' && groupInvoice.items.length === 0)
                                    }
                                >
                                    {isGenerating ? (
                                        <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Generando...</>
                                    ) : (
                                        <><Eye className="mr-2 h-5 w-5" />Previsualizar Factura Grupal</>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                    </>
                    )}
                </div>
            )}

            {/* Panel 3: Reporte de Comisiones por Asesor */}
            {activeTab === 'commission' && (
                <div
                    id="panel-commission"
                    role="tabpanel"
                    className="bg-card rounded-2xl border border-border p-6 space-y-6 animate-in fade-in-0 duration-150"
                >
                    <div className="space-y-1">
                        <h2 className="text-xl font-semibold tracking-tight text-foreground">Reporte de Comisiones por Asesor</h2>
                        <p className="text-sm text-muted-foreground">
                            Filtra por asesor y periodo para revisar, imprimir o exportar el cálculo de comisiones.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Asesor</label>
                            <Select value={reportAdvisor} onValueChange={setReportAdvisor}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Selecciona un asesor..." />
                                </SelectTrigger>
                                <SelectContent searchable searchPlaceholder="Buscar asesor...">
                                    {advisors.map(a => (
                                        <SelectItem key={a.id} value={a.name}>
                                            {a.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Mes</label>
                            <Select value={String(reportMonth)} onValueChange={(v: string) => setReportMonth(Number(v))}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Mes..." />
                                </SelectTrigger>
                                <SelectContent searchable={false}>
                                    {MONTHS_ES.map((monthName, idx) => (
                                        <SelectItem key={idx} value={String(idx)}>
                                            {monthName}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Año</label>
                            <Input
                                aria-label="Año del reporte"
                                type="number"
                                value={reportYear}
                                onChange={(e) => setReportYear(Number(e.target.value))}
                                placeholder="Año"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-sm font-medium text-foreground block">Estado</label>
                            <Select value={reportStatus} onValueChange={setReportStatus}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Estado..." />
                                </SelectTrigger>
                                <SelectContent searchable={false}>
                                    <SelectItem value="Liquidado">Liquidado</SelectItem>
                                    <SelectItem value="Pendiente">Pendiente</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                        <Button
                            className="w-full sm:w-auto"
                            onClick={handleGenerateCommissionReport}
                            disabled={commissionRows.length === 0 || isLoadingCommissions}
                        >
                            <Printer className="mr-2 h-4 w-4" />Imprimir Reporte
                        </Button>
                        <Button
                            className="w-full sm:w-auto"
                            variant="secondary"
                            onClick={handleExportCSV}
                            disabled={commissionRows.length === 0 || isLoadingCommissions}
                        >
                            <DownloadCloud className="mr-2 h-4 w-4" />Exportar a Excel (CSV)
                        </Button>
                    </div>

                    {!reportAdvisor ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-1.5">
                            <p className="text-sm font-medium text-foreground">Selecciona un asesor para generar el reporte</p>
                            <p className="text-xs text-muted-foreground">
                                Podrás ver el desglose por cliente, imprimir el resumen o descargarlo en formato CSV.
                            </p>
                        </div>
                    ) : isLoadingCommissions ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-2">
                            <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
                            <p className="text-sm text-muted-foreground">Calculando comisiones en Google Sheets...</p>
                        </div>
                    ) : commissionRows.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-1.5">
                            <p className="text-sm font-medium text-foreground">Sin movimientos en este periodo</p>
                            <p className="text-xs text-muted-foreground">
                                No se encontraron clientes asignados a {reportAdvisor} en {MONTHS_ES[reportMonth]} de {reportYear}.
                            </p>
                        </div>
                    ) : (
                        <div id="printable-commission" className="border border-border rounded-xl overflow-hidden bg-background">
                            <div className="p-5 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div>
                                    <h3 className="text-lg font-semibold text-foreground">Reporte de Comisión</h3>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        {reportAdvisor} · {MONTHS_ES[reportMonth]} {reportYear} · {reportStatus}
                                    </p>
                                </div>
                                <div className="text-left sm:text-right">
                                    <span className="text-xs text-muted-foreground block">Total a Pagar</span>
                                    <span className="text-xl font-bold font-mono tabular-nums text-foreground">
                                        {formatCurrency(totalCommission)}
                                    </span>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead className="bg-muted/50 text-muted-foreground text-xs">
                                        <tr>
                                            <th className="p-3 text-left font-medium">Cliente</th>
                                            <th className="p-3 text-right font-medium">Costo Trámite</th>
                                            <th className="p-3 text-left font-medium">Detalle Comisión</th>
                                            <th className="p-3 text-right font-medium">Valor Comisión</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {commissionRows.map(row => (
                                            <tr key={row.clientId} className="border-t border-border/60 hover:bg-muted/20 transition-colors">
                                                <td className="p-3 font-medium text-foreground">{row.clientName}</td>
                                                <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(row.servicesCost)}</td>
                                                <td className="p-3 text-xs text-muted-foreground">{row.commissionDisplay}</td>
                                                <td className="p-3 text-right font-mono tabular-nums font-semibold text-foreground">{formatCurrency(row.commission)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot className="border-t border-border bg-muted/40 font-semibold">
                                        <tr>
                                            <td colSpan={3} className="p-3.5 text-right text-foreground">Total a Pagar</td>
                                            <td className="p-3.5 text-right text-lg font-mono tabular-nums text-foreground">
                                                {formatCurrency(totalCommission)}
                                            </td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </section>

        <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-commission, #printable-commission * {
             visibility: visible;
          }
          #printable-commission {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}</style>
        <Dialog open={isPreviewModalOpen} onOpenChange={(open: boolean) => {
            if (!open) {
                setIsPreviewModalOpen(false);
                setCaptureTarget(null);
                setIsGenerating(false);
            }
        }}>
            <DialogContent className="max-w-6xl w-[96vw] p-0 gap-0 overflow-hidden flex flex-col max-h-[92vh]">
                {/* Header fijo */}
                <div className="flex items-center justify-between gap-4 border-b border-border px-5 sm:px-6 py-4 bg-card shrink-0">
                    <DialogHeader className="text-left space-y-0.5">
                        <DialogTitle className="font-belanosima text-xl sm:text-2xl tracking-tight">
                            Previsualización de Cuenta de Cobro
                        </DialogTitle>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {activePreviewSummary.payerName && (
                                <span className="font-medium text-foreground/90">
                                    Deudor: {activePreviewSummary.payerName}
                                </span>
                            )}
                            <span className="font-mono font-semibold text-primary tabular-nums">
                                Total: {formatCurrency(activePreviewSummary.totalAmount)}
                            </span>
                            {activePreviewType === 'group-csv' && (
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                                    {csvPayerRole === 'Asesor' &&
                                    advisors.some(
                                        (a) =>
                                            a.name.trim().toLowerCase() ===
                                            csvPayerName.trim().toLowerCase()
                                    )
                                        ? 'Asesor'
                                        : 'Ocasional'}
                                </span>
                            )}
                            {activePreviewType === 'group' && groupPayerRole === 'Asesor' && (
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80">
                                    Asesor
                                </span>
                            )}
                        </div>
                    </DialogHeader>
                    <div className="flex items-center gap-3 shrink-0">
                        {(activePreviewType === 'group' ||
                            activePreviewType === 'group-csv' ||
                            canGroupActivePreview) && (
                            <label
                                title={
                                    canGroupActivePreview
                                        ? 'Agrupa servicios repetidos con el mismo valor en un solo bloque'
                                        : 'Se aplica automáticamente cuando hay 2 o más servicios iguales'
                                }
                                className={`inline-flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground select-none ${
                                    canGroupActivePreview ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                                }`}
                            >
                                <Switch
                                    checked={groupSimilarServices}
                                    onCheckedChange={handleToggleGroupSimilar}
                                    disabled={isGenerating || !canGroupActivePreview}
                                />
                                <span className="hidden sm:inline">Agrupar servicios iguales</span>
                                <span className="sm:hidden">Agrupar</span>
                            </label>
                        )}
                        <button
                            type="button"
                            onClick={() => setIsPreviewModalOpen(false)}
                            aria-label="Cerrar previsualización"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>

                {/* Cuerpo en 2 columnas en PC (Documento a la izquierda, WhatsApp a la derecha) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
                    {/* Columna izquierda: Vista previa de imagen */}
                    <div className="lg:col-span-8 bg-muted/40 p-4 sm:p-6 flex justify-center items-start relative overflow-x-hidden lg:overflow-y-auto scrollbar-thin">
                        {isGenerating ? (
                            <div className="flex flex-col items-center justify-center py-20 w-full">
                                <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
                                <p className="text-sm text-muted-foreground animate-pulse">Renderizando documento de alta calidad...</p>
                                
                                {/* Hidden container for capture, visible to html-to-image */}
                                <div className="absolute top-0 left-0 opacity-0 pointer-events-none" style={{ zIndex: -1 }}>
                                    <div ref={captureRef} style={{ width: '816px' }}>
                                        {captureTarget === 'individual' && clientForInvoice && (
                                            <InvoicePreview
                                                client={clientForInvoice}
                                                additionalItems={individualInvoice.items}
                                                totalAmount={totalInvoiceAmount}
                                                invoiceDate={new Date(individualInvoiceDate + 'T12:00:00')}
                                                groupSimilarServices={groupSimilarServices}
                                            />
                                        )}
                                        {captureTarget === 'group' && groupPreviewClient && (
                                            <InvoicePreview
                                                client={groupPreviewClient}
                                                additionalItems={groupInvoice.items}
                                                totalAmount={groupTotalAmount}
                                                invoiceDate={new Date(groupInvoiceDate + 'T12:00:00')}
                                                groupSimilarServices={groupSimilarServices}
                                                forceExtendedLayout={true}
                                                prefixContractedWithClientName={groupPayerRole === 'Cliente'}
                                            />
                                        )}
                                        {captureTarget === 'group-csv' && ephemeralCsvPayerClient.fullName && (
                                            <InvoicePreview
                                                client={ephemeralCsvPayerClient}
                                                additionalItems={csvGroupInvoice.items}
                                                totalAmount={csvGroupTotalAmount}
                                                invoiceDate={new Date(csvInvoiceDate + 'T12:00:00')}
                                                groupSimilarServices={groupSimilarServices}
                                                forceExtendedLayout={true}
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : generatedImage ? (
                            <img
                                src={generatedImage}
                                alt="Cuenta de Cobro"
                                className="w-full max-w-[760px] h-auto rounded-lg shadow-xl ring-1 ring-black/10 bg-white"
                            />
                        ) : (
                            <div className="h-80 flex items-center justify-center">
                                <p className="text-muted-foreground">No se pudo generar la imagen.</p>
                            </div>
                        )}
                    </div>

                    {/* Columna derecha: Sección de mensaje estilo WhatsApp para copiar y pegar */}
                    <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-border bg-card p-5 lg:overflow-y-auto scrollbar-thin">
                        <InvoiceWhatsAppPanel
                            totalAmount={activePreviewSummary.totalAmount}
                            payerName={activePreviewSummary.payerName}
                            payerPhone={activePreviewSummary.payerPhone}
                            items={activePreviewSummary.items}
                            resetKey={`${activePreviewType}-${activePreviewSummary.payerName}-${activePreviewSummary.totalAmount}-${isPreviewModalOpen}`}
                        />
                    </aside>
                </div>

                {/* Footer fijo con acciones del documento */}
                <DialogFooter className="border-t border-border bg-card/95 px-5 sm:px-6 py-3.5 sm:justify-between items-center gap-3 shrink-0">
                    <div className="flex items-center gap-3 w-full sm:w-auto">
                        <Button variant="outline" onClick={() => setIsPreviewModalOpen(false)} className="w-full sm:w-auto">
                            Cerrar
                        </Button>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2 w-full sm:w-auto">
                        {canWrite && (
                            <Button variant="secondary" onClick={handleSaveInvoiceToStore} disabled={isGenerating || isSavingInvoice}>
                                {isSavingInvoice ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <DollarSign className="mr-2 h-4 w-4" />
                                )}
                                Registrar como Cuenta por Cobrar
                            </Button>
                        )}
                        <Button variant="outline" onClick={handleShare} disabled={!generatedImage || isGenerating}>
                            <Share2 className="mr-2 h-4 w-4" /> Compartir
                        </Button>
                        <Button onClick={handleDownload} disabled={!generatedImage || isGenerating}>
                            <Download className="mr-2 h-4 w-4" /> Descargar PNG
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </PageLayout>
  );
}