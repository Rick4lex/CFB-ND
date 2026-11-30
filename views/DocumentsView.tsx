import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as htmlToImage from 'html-to-image';
import { useLocation } from 'react-router-dom';
import { Loader2, Eye, Printer, Download, FileText, DollarSign, Share2, Users, UserPlus, Trash2, Plus, DownloadCloud } from 'lucide-react';
import Papa from 'papaparse';
import { useAppStore } from '../lib/store';
import { calculateAdvisorCommission, formatCurrency, parseCurrency } from '../lib/utils';
import type { Client } from '../lib/types';
import { PageLayout } from '../components/layout/Layout';
import { InvoicePreview } from '../components/features/InvoicePreview';
import { 
    Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
    Input, Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Separator
} from '../components/ui/Shared';
import { useToast } from '../hooks/use-toast';
import { useInvoiceBuilder, type InvoiceItem } from '../hooks/useInvoiceBuilder';

type DocumentTab = 'individual' | 'group' | 'commission';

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
  const { clients, advisors, config, catalogServices, addInvoice } = useAppStore();

  // Active Pill Tab
  const [activeTab, setActiveTab] = useState<DocumentTab>('individual');

  // Invoice state (Individual)
  const [selectedInvoiceClient, setSelectedInvoiceClient] = useState<string>('');
  const [individualInvoiceDate, setIndividualInvoiceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const individualInvoice = useInvoiceBuilder();

  // Group Invoice State
  const [groupPayerId, setGroupPayerId] = useState<string>('');
  const [groupBeneficiaryId, setGroupBeneficiaryId] = useState<string>('');
  const [groupInvoiceDate, setGroupInvoiceDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const groupInvoice = useInvoiceBuilder();

  // Commission report state
  const [reportAdvisor, setReportAdvisor] = useState('');
  const [reportMonth, setReportMonth] = useState(new Date().getMonth());
  const [reportYear, setReportYear] = useState(new Date().getFullYear());
  const [reportStatus, setReportStatus] = useState('Liquidado');

  // Image Generation State
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [captureTarget, setCaptureTarget] = useState<'individual' | 'group' | null>(null);

  // Refs for capture
  const captureRef = useRef<HTMLDivElement>(null);

  // Active Preview logic
  const [activePreviewType, setActivePreviewType] = useState<'individual' | 'group'>('individual');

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
      return clients.find(c => c.id === groupPayerId);
  }, [groupPayerId, clients]);

  const groupTotalAmount = useMemo(() => {
      const payerServicesCost = groupPayerClient?.contractedServices?.reduce((acc, serviceIdentifier) => {
          return acc + resolveService(serviceIdentifier).price;
      }, 0) || 0;

      const itemsCost = groupInvoice.items.reduce((acc, item) => acc + item.value, 0);
      return payerServicesCost + itemsCost;
  }, [groupPayerClient, groupInvoice.items, resolveService]);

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

  const handleOpenInvoicePreview = async (type: 'individual' | 'group') => {
    setActivePreviewType(type);
    setCaptureTarget(type);
    setIsGenerating(true);
    setIsPreviewModalOpen(true);
    setGeneratedImage(null);
  };

  const handleSaveInvoiceToStore = () => {
      try {
          const isIndividual = activePreviewType === 'individual';
          const client = isIndividual ? clientForInvoice : groupPayerClient;
          if (!client) {
              toast({ variant: 'destructive', title: 'Error', description: 'No hay cliente seleccionado.' });
              return;
          }

          const totalAmount = isIndividual ? totalInvoiceAmount : groupTotalAmount;
          const date = isIndividual ? individualInvoiceDate : groupInvoiceDate;
          const additionalItems = isIndividual ? individualInvoice.items : groupInvoice.items;

          if (!date) {
               toast({ variant: 'destructive', title: 'Error', description: 'La fecha es inválida.' });
               return;
          }

          const invoiceId = `INV-${crypto.randomUUID().split('-')[0].toUpperCase()}`;

          const mappedItems = additionalItems.map(i => ({
              description: i.description,
              quantity: 1,
              unitPrice: i.value,
              total: i.value
          }));

          client.contractedServices?.forEach(sId => {
              const s = resolveService(sId);
              mappedItems.unshift({
                  description: s.name,
                  quantity: 1,
                  unitPrice: s.price,
                  total: s.price
              });
          });

          const createdDate = new Date(date).getTime();
          if (isNaN(createdDate)) {
               toast({ variant: 'destructive', title: 'Error', description: 'La fecha parseada es inválida.' });
               return;
          }

          addInvoice({
              id: invoiceId,
              clientId: client.id,
              date: date,
              dueDate: new Date(createdDate + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
              totalAmount: totalAmount || 0,
              status: 'Pendiente',
              items: mappedItems
          });

          useAppStore.getState().addTransaction({
              id: `TX-${crypto.randomUUID().split('-')[0].toUpperCase()}`,
              date: createdDate,
              type: 'INCOME',
              amount: totalAmount || 0,
              description: `Cuenta por Cobrar - Factura ${invoiceId}`,
              categoryId: '',
              sourceAccountId: 'accounts-receivable-system-id',
              clientId: client.id,
              documentId: invoiceId,
          });

          toast({
              title: "Factura registrada",
              description: `Se ha registrado la factura ${invoiceId} y el movimiento contable.`,
          });
          setIsPreviewModalOpen(false);
      } catch (err: any) {
          toast({ variant: 'destructive', title: 'Error Interno', description: err.message });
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

  // Reports
  const commissionReportData = useMemo(() => {
    if (!reportAdvisor) return [];
    return clients.filter(client => {
      if (!client.entryDate) return false;
      const entryDate = new Date(client.entryDate);
      return client.assignedAdvisor === reportAdvisor &&
             entryDate.getMonth() === reportMonth &&
             entryDate.getFullYear() === reportYear;
    });
  }, [clients, reportAdvisor, reportMonth, reportYear]);

  const totalCommission = useMemo(() => {
    return commissionReportData.reduce((total, client) => {
      if (typeof client.advisorCommissionAmount === 'number') {
          return total + client.advisorCommissionAmount;
      }
      const advisorDetails = advisors.find(a => a.name === reportAdvisor);
      if (!advisorDetails) return total;

      const { commission } = calculateAdvisorCommission(advisorDetails, client.contractedServices || [], catalogServices);
      return total + commission;
    }, 0);
  }, [commissionReportData, advisors, reportAdvisor, catalogServices]);

  const handleGenerateCommissionReport = () => {
     if (commissionReportData.length === 0) {
      toast({ variant: 'destructive', title: 'Sin Datos', description: 'No se encontraron clientes para este asesor en el periodo seleccionado.' });
      return;
    }
    window.print();
  };

  const handleExportCSV = () => {
    if (commissionReportData.length === 0) {
      toast({ variant: 'destructive', title: 'Sin Datos', description: 'No hay datos para exportar.' });
      return;
    }

    const csvData = commissionReportData.map(client => {
      const servicesCost = client.contractedServices?.reduce((acc, serviceIdentifier) => {
          return acc + resolveService(serviceIdentifier).price;
      }, 0) || 0;

      let commission = 0;
      let commissionDisplay = "N/A";

      if (typeof client.advisorCommissionAmount === 'number') {
          commission = client.advisorCommissionAmount;
          if (client.advisorCommissionPercentage) {
              commissionDisplay = `${client.advisorCommissionPercentage}% (Histórico)`;
          } else {
              commissionDisplay = "Valor Fijo (Histórico)";
          }
      } else {
          const advisorDetails = advisors.find(a => a.name === client.assignedAdvisor);
          if(advisorDetails){
              const { commission: calcComm, commissionDisplay: calcDisp } = calculateAdvisorCommission(advisorDetails, client.contractedServices || [], catalogServices);
              commission = calcComm;
              commissionDisplay = calcDisp;
          }
      }

      return {
        'Asesor': reportAdvisor,
        'Periodo': `${MONTHS_ES[reportMonth]} ${reportYear}`,
        'Cliente': client.fullName,
        'Costo Total Trámites': servicesCost,
        'Tipo de Comisión': commissionDisplay,
        'Valor a Pagar': commission,
        'Estado': reportStatus
      };
    });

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
                                    <SelectValue placeholder="Selecciona o busca un cliente..." />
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
                    <div className="space-y-1">
                        <h2 className="text-xl font-semibold tracking-tight text-foreground">Factura Grupal Multi-Cliente</h2>
                        <p className="text-sm text-muted-foreground">
                            Consolida en una sola cuenta de cobro los servicios del titular y de sus beneficiarios asociados.
                        </p>
                    </div>

                    {/* Payer Selection */}
                    <div className="flex flex-col md:flex-row gap-4 items-end">
                        <div className="space-y-1.5 flex-1 w-full">
                            <label className="text-sm font-medium text-foreground block">1. Pagador (Deudor Principal)</label>
                            <Select value={groupPayerId} onValueChange={setGroupPayerId}>
                                <SelectTrigger className="h-11">
                                    <SelectValue placeholder="Selecciona quién va a pagar..." />
                                </SelectTrigger>
                                <SelectContent searchable searchPlaceholder="Buscar pagador por nombre o documento...">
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
                                value={groupInvoiceDate}
                                onChange={(e) => setGroupInvoiceDate(e.target.value)}
                            />
                        </div>
                    </div>

                    {!groupPayerId ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 py-10 px-6 text-center space-y-1.5">
                            <p className="text-sm font-medium text-foreground">
                                {clients.length === 0 ? 'No hay clientes registrados aún' : 'Selecciona el pagador principal'}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Después podrás importar los servicios de otros beneficiarios y añadir ítems adicionales.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-6 animate-in fade-in-0 duration-150">
                            <Separator className="my-2" />

                            {/* Add Beneficiaries */}
                            <div className="space-y-2.5">
                                <label className="text-sm font-medium text-foreground block">2. Importar servicios de beneficiarios</label>
                                <div className="flex flex-col md:flex-row gap-3 items-end p-4 bg-muted/25 rounded-xl border border-border/70">
                                    <div className="flex-1 w-full space-y-1">
                                        <span className="text-xs text-muted-foreground">Selecciona un beneficiario para importar sus servicios activos</span>
                                        <Select value={groupBeneficiaryId} onValueChange={setGroupBeneficiaryId}>
                                            <SelectTrigger>
                                                <SelectValue placeholder="Seleccionar beneficiario..." />
                                            </SelectTrigger>
                                            <SelectContent searchable searchPlaceholder="Buscar beneficiario por nombre o documento...">
                                                {clients.filter(c => c.id !== groupPayerId).map(client => (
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
                                        {(groupPayerClient?.contractedServices?.length || 0)} del titular · {groupInvoice.items.length} ítems agregados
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
                                    disabled={isGenerating}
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
                            disabled={commissionReportData.length === 0}
                        >
                            <Printer className="mr-2 h-4 w-4" />Imprimir Reporte
                        </Button>
                        <Button
                            className="w-full sm:w-auto"
                            variant="secondary"
                            onClick={handleExportCSV}
                            disabled={commissionReportData.length === 0}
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
                    ) : commissionReportData.length === 0 ? (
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
                                        {commissionReportData.map(client => {
                                            const servicesCost = client.contractedServices?.reduce((acc, serviceIdentifier) => {
                                                return acc + resolveService(serviceIdentifier).price;
                                            }, 0) || 0;

                                            let commission = 0;
                                            let commissionDisplay = "N/A";

                                            if (typeof client.advisorCommissionAmount === 'number') {
                                                commission = client.advisorCommissionAmount;
                                                if (client.advisorCommissionPercentage) {
                                                    commissionDisplay = `${client.advisorCommissionPercentage}% (Histórico)`;
                                                } else {
                                                    commissionDisplay = "Valor Fijo (Histórico)";
                                                }
                                            } else {
                                                const advisorDetails = advisors.find(a => a.name === client.assignedAdvisor);
                                                if(advisorDetails){
                                                    const { commission: calcComm, commissionDisplay: calcDisp } = calculateAdvisorCommission(advisorDetails, client.contractedServices || [], catalogServices);
                                                    commission = calcComm;
                                                    commissionDisplay = calcDisp;
                                                }
                                            }

                                            return (
                                                <tr key={client.id} className="border-t border-border/60 hover:bg-muted/20 transition-colors">
                                                    <td className="p-3 font-medium text-foreground">{client.fullName}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums">{formatCurrency(servicesCost)}</td>
                                                    <td className="p-3 text-xs text-muted-foreground">{commissionDisplay}</td>
                                                    <td className="p-3 text-right font-mono tabular-nums font-semibold text-foreground">{formatCurrency(commission)}</td>
                                                </tr>
                                            );
                                        })}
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
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Previsualización de Cuenta de Cobro</DialogTitle>
                </DialogHeader>
                <div className="p-4 flex justify-center items-center bg-gray-100 rounded-md my-4 relative overflow-hidden">
                    {isGenerating ? (
                        <div className="flex flex-col items-center justify-center py-12">
                            <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
                            <p className="text-sm text-muted-foreground animate-pulse">Renderizando documento de alta calidad...</p>
                            
                            {/* Hidden container for capture, but in the DOM and visible to html-to-image */}
                            <div className="absolute top-0 left-0 opacity-0 pointer-events-none" style={{ zIndex: -1 }}>
                                <div ref={captureRef} style={{ width: '816px' }}>
                                    {captureTarget === 'individual' && clientForInvoice && (
                                        <InvoicePreview
                                            client={clientForInvoice}
                                            additionalItems={individualInvoice.items}
                                            totalAmount={totalInvoiceAmount}
                                            invoiceDate={new Date(individualInvoiceDate + 'T12:00:00')}
                                        />
                                    )}
                                    {captureTarget === 'group' && groupPayerClient && (
                                        <InvoicePreview
                                            client={groupPayerClient}
                                            additionalItems={groupInvoice.items}
                                            totalAmount={groupTotalAmount}
                                            invoiceDate={new Date(groupInvoiceDate + 'T12:00:00')}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : generatedImage ? (
                        <img src={generatedImage} alt="Cuenta de Cobro" className="w-full h-auto shadow-lg"/>
                    ) : (
                        <div className="h-96 flex items-center justify-center">
                            <p className="text-muted-foreground">No se pudo generar la imagen.</p>
                        </div>
                    )}
                </div>
                <DialogFooter className="sm:justify-between gap-2">
                    <Button variant="outline" onClick={() => setIsPreviewModalOpen(false)}>Cerrar</Button>
                    <div className="flex gap-2">
                        <Button variant="secondary" onClick={handleSaveInvoiceToStore} disabled={isGenerating}>
                            <DollarSign className="mr-2 h-4 w-4" /> Registrar como Cuenta por Cobrar
                        </Button>
                        <Button onClick={handleShare} disabled={!generatedImage || isGenerating}>
                            <Share2 className="mr-2 h-4 w-4" /> Compartir
                        </Button>
                        <Button onClick={handleDownload} disabled={!generatedImage || isGenerating}>
                            <Download className="mr-2 h-4 w-4" /> Descargar
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </PageLayout>
  );
}