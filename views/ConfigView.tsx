
import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { useAppStore } from '../lib/store';
import { PageLayout } from '../components/layout/Layout';
import { CatalogService } from '../lib/types';
import { 
    Tabs, TabsList, TabsTrigger, Button, Input, Switch, ScrollArea, 
    Card, CardContent, CardHeader, CardTitle, CardDescription, Separator,
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
    Textarea, Label
} from '../components/ui/Shared';
import { Save, Download, Upload, PlusCircle, Trash2, Database, LifeBuoy, ShieldAlert, Code, Wallet, Activity, ClipboardCheck, Copy, Table2, Loader2, Tag, Building } from 'lucide-react';
import { useToast } from '../hooks/use-toast';
import { SheetsDatabaseTab } from '../components/features/SheetsDatabaseTab';
import { ClientStatusManagerDialog } from '../components/features/ClientStatusManagerDialog';
import { EntityManagerDialog } from '../components/features/Dialogs';
import type { Entity } from '../lib/types';

export const ConfigView = () => {
    const { 
        catalogServices, setCatalogServices,
        accounts, setAccounts,
        categories, setCategories,
        entities, setEntities,
        entityTypes,
        clientStatuses,
        isAuthenticated,
        saveMasterCollectionToGas,
    } = useAppStore();
    const { toast } = useToast();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [activeTab, setActiveTab] = useState('services');
    
    // UI state for modals
    const [isExportModalOpen, setIsExportModalOpen] = useState(false);
    const [isQuickDataModalOpen, setIsQuickDataModalOpen] = useState(false);
    const [quickDataType, setQuickDataType] = useState<'categories' | 'accounts' | null>(null);
    const [quickDataJson, setQuickDataJson] = useState('');
    const [isSavingServices, setIsSavingServices] = useState(false);
    const [isSavingQuickData, setIsSavingQuickData] = useState(false);
    const [pendingRestoreData, setPendingRestoreData] = useState<any | null>(null);
    const [isStatusManagerOpen, setIsStatusManagerOpen] = useState(false);
    const [isEntityManagerOpen, setIsEntityManagerOpen] = useState(false);

    // Local state for edits
    const [tempServices, setTempServices] = useState<CatalogService[]>(catalogServices || []);

    useEffect(() => {
        setTempServices(catalogServices || []);
    }, [catalogServices]);

    const handleSaveServices = async () => {
        setIsSavingServices(true);
        try {
            setCatalogServices(tempServices);
            if (isAuthenticated) {
                await saveMasterCollectionToGas('catalogServices', tempServices);
            }
            toast({
                title: "Catálogo Actualizado",
                description: isAuthenticated
                    ? "Los cambios se guardaron y sincronizaron con Google Sheets."
                    : "Los cambios se han guardado localmente."
            });
        } catch (err) {
            toast({
                variant: "destructive",
                title: "Guardado local, error al sincronizar",
                description: err instanceof Error ? err.message : "No se pudo subir a Google Sheets."
            });
        } finally {
            setIsSavingServices(false);
        }
    };

    const handleServiceChange = (index: number, field: string, value: any) => {
        const updated = [...tempServices];
        updated[index] = { ...updated[index], [field]: value };
        setTempServices(updated);
    };

    const handleAddService = () => {
        const newId = `extra_${Date.now()}`;
        setTempServices([{ 
            id: newId, 
            name: 'Nuevo Servicio Extra', 
            basePrice: 0, 
            type: 'EXTRA_SERVICE',
            category: 'Extras',
            displayInQuoter: true
        }, ...tempServices]);
    };

    const handleExportToCode = () => {
        const codeString = `import { CatalogService } from './types';\n\nexport const DEFAULT_CATALOG: CatalogService[] = ${JSON.stringify(tempServices, null, 4)};`;
        navigator.clipboard.writeText(codeString)
            .then(() => {
                toast({ title: "Código copiado", description: "El catálogo ha sido copiado al portapapeles." });
                setIsExportModalOpen(true);
            })
            .catch(() => toast({ variant: "destructive", title: "Error al copiar", description: "No se pudo acceder al portapapeles." }));
    };

    const handleBackup = () => {
        const state = useAppStore.getState();
        const data = {
            metadata: {
                version: "2.5",
                exportedAt: new Date().toISOString(),
                app: "CFBND"
            },
            data: {
                clients: state.clients,
                advisors: state.advisors,
                entities: state.entities,
                entityTypes: state.entityTypes,
                clientStatuses: state.clientStatuses,
                config: state.config,
                cotizadorProfiles: state.cotizadorProfiles,
                brandingElements: state.brandingElements,
                catalogServices: state.catalogServices,
                accounts: state.accounts,
                categories: state.categories,
                transactions: state.transactions,
                invoices: state.invoices
            }
        };

        try {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `full_backup_cfbnd_${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            toast({ title: "Respaldo Completo", description: "Todos los módulos (CRM + Finanzas + Branding) han sido exportados." });
        } catch (e) {
            console.error(e);
            toast({ variant: "destructive", title: "Error", description: "No se pudo generar el respaldo." });
        }
    };

    const handleRestore = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const content = e.target?.result as string;
                const parsed = JSON.parse(content);
                const incomingData = parsed.data || parsed;
                
                if (!Array.isArray(incomingData.clients) && !Array.isArray(incomingData.accounts)) {
                    throw new Error("Archivo inválido.");
                }

                setPendingRestoreData(incomingData);
            } catch (error) {
                toast({ variant: "destructive", title: "Error", description: "El archivo no es compatible o está dañado." });
            } finally {
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
        };
        reader.readAsText(file);
    };

    const handleConfirmRestore = () => {
        if (!pendingRestoreData) return;
        const store = useAppStore.getState();

        if (pendingRestoreData.clients) store.setClients(pendingRestoreData.clients);
        if (pendingRestoreData.advisors) store.setAdvisors(pendingRestoreData.advisors);
        if (pendingRestoreData.entities) store.setEntities(pendingRestoreData.entities);
        if (pendingRestoreData.entityTypes) store.setEntityTypes(pendingRestoreData.entityTypes);
        if (pendingRestoreData.clientStatuses) store.setClientStatuses(pendingRestoreData.clientStatuses);
        if (pendingRestoreData.config) store.setConfig(pendingRestoreData.config);
        if (pendingRestoreData.cotizadorProfiles) store.setCotizadorProfiles(pendingRestoreData.cotizadorProfiles);
        if (pendingRestoreData.brandingElements) store.setBrandingElements(pendingRestoreData.brandingElements);
        if (pendingRestoreData.catalogServices) store.setCatalogServices(pendingRestoreData.catalogServices);
        if (pendingRestoreData.accounts) store.setAccounts(pendingRestoreData.accounts);
        if (pendingRestoreData.categories) store.setCategories(pendingRestoreData.categories);
        if (pendingRestoreData.transactions) store.setTransactions(pendingRestoreData.transactions);
        if (pendingRestoreData.invoices) store.setInvoices(pendingRestoreData.invoices);

        setPendingRestoreData(null);
        toast({ title: "Datos Restaurados", description: "La copia de seguridad se cargó correctamente en memoria." });
    };

    const openQuickDataTransfer = (type: 'categories' | 'accounts') => {
        setQuickDataType(type);
        const data = type === 'categories' ? categories : accounts;
        setQuickDataJson(JSON.stringify(data, null, 2));
        setIsQuickDataModalOpen(true);
    };

    const handleQuickDataImport = async () => {
        try {
            const parsed = JSON.parse(quickDataJson);
            if (!Array.isArray(parsed)) throw new Error("Debe ser un array.");

            setIsSavingQuickData(true);
            if (quickDataType === 'categories') {
                setCategories(parsed);
                if (isAuthenticated) await saveMasterCollectionToGas('categories', parsed);
                toast({ title: "Maestro de Categorías Sincronizado", description: `${parsed.length} categorías actualizadas.` });
            } else if (quickDataType === 'accounts') {
                setAccounts(parsed);
                if (isAuthenticated) await saveMasterCollectionToGas('accounts', parsed);
                toast({ title: "Cuentas Bancarias Sincronizadas", description: `${parsed.length} cuentas actualizadas.` });
            }
            setIsQuickDataModalOpen(false);
        } catch (e) {
            toast({ variant: "destructive", title: "Error al importar", description: e instanceof Error ? e.message : "Verifica el formato del texto pegado." });
        } finally {
            setIsSavingQuickData(false);
        }
    };

    const handleSaveEntitiesFromConfig = async (newEntities: Entity[]) => {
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

    return (
        <PageLayout 
            title="Configuración Global" 
            subtitle="Gestiona el catálogo de servicios y la integridad de tus datos."
            onBackRoute="/app/dashboard"
        >
            <div className="max-w-5xl mx-auto w-full">
                <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-8">
                    <TabsList className="bg-muted p-1 rounded-2xl h-auto flex flex-wrap gap-1 w-full sm:w-fit">
                        <TabsTrigger value="services" className="rounded-xl px-5 h-11">
                            <LifeBuoy className="w-4 h-4 mr-2" /> Servicios
                        </TabsTrigger>
                        <TabsTrigger value="sheets" className="rounded-xl px-5 h-11">
                            <Table2 className="w-4 h-4 mr-2" /> Base de Datos (Sheets)
                        </TabsTrigger>
                        <TabsTrigger value="maestros" className="rounded-xl px-5 h-11">
                            <Database className="w-4 h-4 mr-2" /> Maestros Pro
                        </TabsTrigger>
                        <TabsTrigger value="backup" className="rounded-xl px-5 h-11">
                            <Activity className="w-4 h-4 mr-2" /> Sistema y Backup
                        </TabsTrigger>
                    </TabsList>

                    {activeTab === 'sheets' && <SheetsDatabaseTab />}

                    {activeTab === 'services' && (
                        <div className="space-y-6 animate-in fade-in slide-in-from-top-2 duration-500">
                            <Card className="border-primary/20 shadow-xl overflow-hidden">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-6 bg-primary/5">
                                    <div>
                                        <CardTitle className="text-2xl">Catálogo de Servicios</CardTitle>
                                        <CardDescription>Gestión unificada de servicios base (Core) y extras.</CardDescription>
                                    </div>
                                    <div className="flex gap-2">
                                        <Button onClick={handleAddService} size="sm" className="rounded-full shadow-lg" variant="secondary">
                                            <PlusCircle className="mr-2 h-4 w-4"/> Nuevo Extra
                                        </Button>
                                        <Button onClick={handleExportToCode} size="sm" className="rounded-full shadow-lg bg-indigo-600 hover:bg-indigo-700 text-white">
                                            <Code className="mr-2 h-4 w-4"/> 📋 Exportar a Código
                                        </Button>
                                    </div>
                                </CardHeader>
                                <Separator />
                                <CardContent className="p-0">
                                    <ScrollArea className="h-[500px]">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-6">
                                            {tempServices.map((service, index) => {
                                                const isCore = service.type === 'CORE_SYSTEM';
                                                return (
                                                <div key={service.id} className={`group p-5 rounded-3xl border bg-card/50 transition-all relative overflow-hidden ${isCore ? 'border-primary/10' : 'border-emerald-500/20 hover:border-emerald-500/40'}`}>
                                                    <div className="flex items-start justify-between gap-4 mb-4">
                                                        <div className="flex-1 space-y-1">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${isCore ? 'bg-primary/10 text-primary' : 'bg-emerald-500/10 text-emerald-600'}`}>
                                                                    {isCore ? 'Sistema Base' : 'Servicio Extra'}
                                                                </span>
                                                                {!isCore && (
                                                                    <Input
                                                                        value={service.category || ''}
                                                                        onChange={(e) => handleServiceChange(index, 'category', e.target.value)}
                                                                        placeholder="Categoría"
                                                                        className="h-6 text-xs w-32 bg-background border-dashed"
                                                                    />
                                                                )}
                                                            </div>
                                                            <Input 
                                                                value={service.name} 
                                                                onChange={(e) => handleServiceChange(index, 'name', e.target.value)}
                                                                readOnly={isCore}
                                                                className={`h-10 border-transparent bg-transparent hover:bg-muted/50 focus:bg-background transition-colors font-bold text-lg p-0 px-2 ${isCore && 'opacity-80 pointer-events-none'}`}
                                                            />
                                                        </div>
                                                        {!isCore && (
                                                            <Button 
                                                                variant="ghost" 
                                                                size="icon" 
                                                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full" 
                                                                onClick={() => setTempServices(tempServices.filter((_, i) => i !== index))}
                                                            >
                                                                <Trash2 className="h-4 w-4"/>
                                                            </Button>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center justify-between gap-4">
                                                        <div className="flex items-center gap-3 bg-muted/40 rounded-2xl px-4 py-2 flex-1">
                                                            <span className="text-sm font-black text-muted-foreground opacity-50">$</span>
                                                            <Input 
                                                                type="number"
                                                                value={service.basePrice} 
                                                                onChange={(e) => handleServiceChange(index, 'basePrice', Number(e.target.value))}
                                                                className="h-8 border-none bg-transparent p-0 text-lg font-mono focus-visible:ring-0"
                                                            />
                                                        </div>
                                                        <div className="flex items-center gap-3">
                                                            <span className="text-[10px] font-black uppercase text-muted-foreground tracking-tighter">
                                                                {service.displayInQuoter ? 'Visible' : 'Oculto'}
                                                            </span>
                                                            <Switch 
                                                                checked={service.displayInQuoter} 
                                                                onCheckedChange={(checked) => handleServiceChange(index, 'displayInQuoter', checked)}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )})}
                                        </div>
                                    </ScrollArea>
                                </CardContent>
                                <div className="p-6 bg-muted/30 border-t flex justify-end">
                                    <Button onClick={handleSaveServices} disabled={isSavingServices} className="px-10 h-12 rounded-2xl shadow-xl shadow-primary/20 text-lg">
                                        {isSavingServices ? <Loader2 className="mr-2 h-5 w-5 animate-spin"/> : <Save className="mr-2 h-5 w-5"/>}
                                        Guardar Todo
                                    </Button>
                                </div>
                            </Card>
                        </div>
                    )}

                    {activeTab === 'maestros' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in slide-in-from-top-2 duration-500">
                             <Card className="border-primary/20 shadow-lg relative overflow-hidden">
                                <CardHeader className="pb-4">
                                    <div className="flex justify-between items-center">
                                        <CardTitle className="text-xl">Estados de Cliente</CardTitle>
                                        <Tag className="w-6 h-6 text-primary opacity-30" />
                                    </div>
                                    <CardDescription>
                                        {clientStatuses.filter((s) => s.active !== false).length} activos de {clientStatuses.length} configurados.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                     <p className="text-xs text-muted-foreground">Crea, edita colores, ordena u oculta los estados de servicio sincronizados con Google Sheets.</p>
                                     <Button onClick={() => setIsStatusManagerOpen(true)} className="w-full h-11 rounded-xl" variant="outline">
                                         <Tag className="w-4 h-4 mr-2" /> Gestionar Estados
                                     </Button>
                                </CardContent>
                             </Card>

                             <Card className="border-amber-500/20 shadow-lg relative overflow-hidden">
                                <CardHeader className="pb-4">
                                    <div className="flex justify-between items-center">
                                        <CardTitle className="text-xl">Entidades y Tipos</CardTitle>
                                        <Building className="w-6 h-6 text-amber-500 opacity-30" />
                                    </div>
                                    <CardDescription>
                                        {entities.length} entidades · {entityTypes.length} tipos ({entityTypes.slice(0, 3).join(', ')}{entityTypes.length > 3 ? '…' : ''}).
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                     <p className="text-xs text-muted-foreground">Personaliza los tipos de entidad (EPS, ARL, OPERADOR PILA, etc.) y administra tu directorio.</p>
                                     <Button onClick={() => setIsEntityManagerOpen(true)} className="w-full h-11 rounded-xl" variant="outline">
                                         <Building className="w-4 h-4 mr-2" /> Gestionar Entidades y Tipos
                                     </Button>
                                </CardContent>
                             </Card>

                             <Card className="border-emerald-500/20 shadow-lg relative overflow-hidden">
                                <CardHeader className="pb-4">
                                    <div className="flex justify-between items-center">
                                        <CardTitle className="text-xl">Maestro de Categorías</CardTitle>
                                        <Activity className="w-6 h-6 text-emerald-500 opacity-20" />
                                    </div>
                                    <CardDescription>JSON de categorías de Ingresos/Gastos.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                     <p className="text-xs text-muted-foreground">Útil para transferir la jerarquía de clasificación financiera entre dispositivos de forma aislada.</p>
                                     <Button onClick={() => openQuickDataTransfer('categories')} className="w-full h-11 rounded-xl" variant="outline">
                                         <ClipboardCheck className="w-4 h-4 mr-2" /> Transferencia Rápida
                                     </Button>
                                </CardContent>
                             </Card>

                             <Card className="border-blue-500/20 shadow-lg relative overflow-hidden">
                                <CardHeader className="pb-4">
                                    <div className="flex justify-between items-center">
                                        <CardTitle className="text-xl">Cuentas y Cajas</CardTitle>
                                        <Wallet className="w-6 h-6 text-blue-500 opacity-20" />
                                    </div>
                                    <CardDescription>JSON de cuentas bancarias y balances.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                     <p className="text-xs text-muted-foreground">Transfiere tus bancos, billeteras digitales y cajas menores con sus balances actuales.</p>
                                     <Button onClick={() => openQuickDataTransfer('accounts')} className="w-full h-11 rounded-xl" variant="outline">
                                         <ClipboardCheck className="w-4 h-4 mr-2" /> Transferencia Rápida
                                     </Button>
                                </CardContent>
                             </Card>
                        </div>
                    )}

                    {activeTab === 'backup' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in slide-in-from-top-2 duration-500">
                            <Card className="border-primary/20 shadow-lg hover:shadow-xl transition-shadow">
                                <CardHeader className="text-center pb-2">
                                    <div className="mx-auto w-20 h-20 rounded-3xl bg-primary/10 flex items-center justify-center text-primary shadow-inner mb-4">
                                        <Download className="w-10 h-10" />
                                    </div>
                                    <CardTitle>Exportar Datos</CardTitle>
                                    <CardDescription>Crea un punto de restauración con toda la información actual.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 pt-4">
                                    <p className="text-sm text-center text-muted-foreground">
                                        Se generará un archivo .JSON compatible con la plataforma CFBND que incluye clientes, trámites y configuraciones.
                                    </p>
                                    <Button onClick={handleBackup} className="w-full h-14 rounded-2xl text-lg" variant="outline">
                                        Descargar JSON de Respaldo
                                    </Button>
                                </CardContent>
                            </Card>

                            <Card className="border-blue-500/20 shadow-lg hover:shadow-xl transition-shadow relative">
                                <CardHeader className="text-center pb-2">
                                    <div className="mx-auto w-20 h-20 rounded-3xl bg-blue-500/10 flex items-center justify-center text-blue-600 shadow-inner mb-4">
                                        <Upload className="w-10 h-10" />
                                    </div>
                                    <CardTitle>Restaurar Datos</CardTitle>
                                    <CardDescription>Carga una copia de seguridad previa.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 pt-4">
                                    <div className="flex items-center gap-2 p-3 bg-destructive/5 rounded-xl border border-destructive/20 text-destructive text-xs mb-2">
                                        <ShieldAlert className="w-5 h-5 shrink-0" />
                                        <p className="font-semibold uppercase tracking-tighter">Precaución: Esta acción es irreversible y sobrescribirá la base de datos actual.</p>
                                    </div>
                                    <Button variant="secondary" className="w-full h-14 rounded-2xl text-lg" onClick={() => fileInputRef.current?.click()}>
                                        Seleccionar Archivo JSON
                                    </Button>
                                    <input type="file" ref={fileInputRef} onChange={handleRestore} accept=".json" className="hidden" />
                                </CardContent>
                            </Card>
                        </div>
                    )}
                </Tabs>

                <Dialog open={isExportModalOpen} onOpenChange={setIsExportModalOpen}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Code className="w-5 h-5 text-primary" />
                                Puente a Código Fuente
                            </DialogTitle>
                            <DialogDescription>
                                Has copiado el array JSON actualizado. Para hacer estos cambios persistentes (hardcoded) y protegerlos contra reseteos del navegador:
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="text-sm text-muted-foreground space-y-2">
                                <p>1. Ve a tu editor de código.</p>
                                <p>2. Abre el archivo <code className="bg-muted px-1.5 py-0.5 rounded text-primary">lib/defaultCatalog.ts</code>.</p>
                                <p>3. Reemplaza el contenido completo con lo que acabas de copiar de tu portapapeles.</p>
                            </div>
                            <div className="bg-primary/5 p-4 rounded-xl border border-primary/20 text-xs font-mono text-primary/80">
                                import {'{'} CatalogService {'}'} from './types';<br/><br/>
                                export const DEFAULT_CATALOG: CatalogService[] = ...
                            </div>
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={() => setIsExportModalOpen(false)}>¡Entendido!</Button>
                        </div>
                    </DialogContent>
                </Dialog>

                <Dialog open={isQuickDataModalOpen} onOpenChange={setIsQuickDataModalOpen}>
                    <DialogContent className="sm:max-w-xl flex flex-col max-h-[90vh]">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <Code className="w-5 h-5 text-indigo-500" />
                                Transferencia Rápida — {quickDataType === 'categories' ? 'Categorías' : 'Cuentas'}
                            </DialogTitle>
                            <DialogDescription>
                                Copia el bloque JSON inferior o pega uno nuevo para actualizar el maestro instantáneamente.
                            </DialogDescription>
                        </DialogHeader>
                        
                        <div className="flex-1 min-h-0 py-4 space-y-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Bloque JSON de Datos</Label>
                                <Textarea 
                                    className="font-mono text-xs h-[300px] resize-none focus-visible:ring-indigo-500"
                                    value={quickDataJson}
                                    onChange={(e) => setQuickDataJson(e.target.value)}
                                    spellCheck={false}
                                />
                            </div>
                            
                            <div className="flex items-center gap-2 p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-lg border border-indigo-200 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-400 text-[10px] leading-relaxed">
                                <ShieldAlert className="w-4 h-4 shrink-0" />
                                <p>Al importar, los datos actuales de este módulo serán reemplazados. Asegúrate de que el formato sea un Array [] de objetos válido.</p>
                            </div>
                        </div>

                        <DialogFooter className="gap-2 sm:gap-0 mt-4">
                            <Button 
                                variant="outline" 
                                onClick={() => {
                                    navigator.clipboard.writeText(quickDataJson);
                                    toast({ title: "Copiado", description: "Datos listos para pegar en otro navegador." });
                                }}
                            >
                                <Copy className="w-4 h-4 mr-2" /> Copiar al Portapapeles
                            </Button>
                            <Button 
                                className="bg-indigo-600 hover:bg-indigo-700 text-white" 
                                onClick={handleQuickDataImport}
                                disabled={isSavingQuickData}
                            >
                                {isSavingQuickData ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                                Guardar e Importar
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                <Dialog open={Boolean(pendingRestoreData)} onOpenChange={(open: boolean) => !open && setPendingRestoreData(null)}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Confirmar restauración de respaldo</DialogTitle>
                            <DialogDescription>
                                Esta acción reemplazará los datos locales actuales con el archivo JSON seleccionado.
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter className="gap-2 pt-2">
                            <Button variant="outline" onClick={() => setPendingRestoreData(null)}>
                                Cancelar
                            </Button>
                            <Button variant="destructive" onClick={handleConfirmRestore}>
                                Restaurar ahora
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
                <ClientStatusManagerDialog
                    isOpen={isStatusManagerOpen}
                    onOpenChange={setIsStatusManagerOpen}
                />

                <EntityManagerDialog
                    isOpen={isEntityManagerOpen}
                    onOpenChange={setIsEntityManagerOpen}
                    onSave={handleSaveEntitiesFromConfig}
                    allEntities={entities}
                />
            </div>
        </PageLayout>
    );
};
