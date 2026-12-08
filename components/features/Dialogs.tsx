
import { useState, useEffect, useRef, useMemo, useContext, type ChangeEvent, type MouseEvent, type ReactNode } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { 
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
    Button, Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
    Input, ScrollArea, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
    Textarea, Tabs, TabsList, TabsTrigger, Separator, Badge,
    Accordion, AccordionContent, AccordionItem, AccordionTrigger,
    Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
    Table, TableHeader, TableRow, TableHead, TableBody, TableCell,
    Label, Card, CardContent, TabsContext
} from '@/components/ui/Shared';
import { useToast } from '@/hooks/use-toast';
import { 
    PlusCircle, Trash2, Edit, Save, X, Phone, Mail, MapPin, 
    MessageSquare, LayoutGrid, List, ExternalLink, Upload, Download, FileText, UserPlus, KeyRound, Link as LinkIcon,
    Copy, Eye, EyeOff, Shield, Check, FileJson, AlertTriangle, Wrench, Share2, Plus, Loader2
} from 'lucide-react';
import { 
    advisorSchema, managerSchema as entityManagerStateSchema, clientSchema, 
    entitySchema, advisorManagerSchema
} from '@/lib/schemas';
import { 
    DEFAULT_ENTITY_TYPES, entityContactDepartments, entityContactTypes, 
    documentTypes
} from '@/lib/constants';
import { useAppStore } from '@/lib/store';
import { normalizeString, calculateAdvisorCommission } from '@/lib/utils';
import type { Advisor, Client, Entity, EntityContact, ClientWithMultiple } from '@/lib/types';
import {
    CLIENT_STATUS,
    getClientStatusLabel,
    normalizeEntityTypeName,
    sanitizeEntityTypes,
} from '@/lib/crm-states';

// --- Helper Components ---

// MODIFICADO: TabsContent ahora usa CSS para ocultar en lugar de no renderizar.
// Esto mantiene vivo el estado de los formularios en pestañas inactivas.
const TabsContent = ({ value, children, className }: { value: string, children?: ReactNode, className?: string }) => {
    const context = useContext(TabsContext);
    if (!context) return null;
    const { activeTab } = context;
    
    return (
        <div className={`${className} ${activeTab === value ? '' : 'hidden'}`}>
            {children}
        </div>
    );
};

// --- Client Credentials Viewer ---
const isSafeHttpUrl = (url?: string) => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

interface ClientCredentialsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  entities: Entity[];
  isLoading?: boolean;
}

export function ClientCredentialsDialog({ isOpen, onOpenChange, client, entities, isLoading = false }: ClientCredentialsDialogProps) {
  const { toast } = useToast();
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  const togglePassword = (id: string) => {
    setVisiblePasswords(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado", description: `${label} copiado al portapapeles.` });
  };

  const handleShareCredential = (cred: any, entity: Entity | undefined) => {
      const url = entity?.links?.[0]?.url || '';
      const name = entity?.name || cred.entityName || 'Servicio';
      const type = entity?.type || cred.entityType || 'OPERADOR';
      const user = cred.username || '---';
      const pass = cred.password || '---';

      // Construcción del mensaje estilo WhatsApp con formato de cita
      const lines = [
          url ? `> ${url}` : null,
          `> *${type.toUpperCase()}* ${name}`,
          `> *USUARIO* ${user}`,
          `> *CLAVE* ${pass}`
      ];

      const textToCopy = lines.filter(Boolean).join('\n');

      navigator.clipboard.writeText(textToCopy);
      toast({ 
          title: "Acceso Copiado", 
          description: "Formato listo para pegar en WhatsApp.",
          variant: "default" 
      });
  };

  if (!client) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            Accesos: {client.fullName}
          </DialogTitle>
          <DialogDescription>
            Credenciales y códigos de operación para gestión de pagos.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="h-[60vh] pr-4">
            <div className="space-y-4">
                {isLoading && (
                    <div className="text-center py-10 text-muted-foreground bg-muted/20 rounded-xl border border-dashed">
                        <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin text-primary" />
                        <p className="text-sm">Descifrando accesos desde Google Sheets...</p>
                    </div>
                )}
                {!isLoading && (!client.credentials || client.credentials.length === 0) && (
                    <div className="text-center py-10 text-muted-foreground bg-muted/20 rounded-xl border border-dashed">
                        <KeyRound className="h-10 w-10 mx-auto mb-2 opacity-20" />
                        <p>Este cliente no tiene credenciales registradas.</p>
                    </div>
                )}
                {client.credentials?.map((cred) => {
                    // Sincronización en tiempo real: Buscamos la entidad por ID en el directorio actual
                    const entity = entities.find(e => e.id === cred.entityId);
                    
                    // Usamos datos del directorio si existen, sino fallback a los datos guardados en la credencial
                    const entityName = entity?.name || cred.entityName || 'Entidad no encontrada';
                    const entityType = entity?.type || cred.entityType || 'N/A';
                    const entityCode = entity?.code; // El código siempre viene del directorio
                    const entityUrl = entity?.links?.[0]?.url; // El enlace siempre viene del directorio

                    return (
                        <div key={cred.id} className="border rounded-xl p-4 bg-card shadow-sm hover:border-primary/30 transition-colors">
                            {/* Entity Header */}
                            <div className="flex justify-between items-start mb-4 border-b pb-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h4 className="font-bold text-lg">{entityName}</h4>
                                        <Badge variant="secondary" className="text-[10px]">{entityType}</Badge>
                                    </div>
                                    {entityCode && (
                                        <div className="flex items-center gap-1 mt-1.5 text-xs text-muted-foreground font-mono bg-muted/50 px-2 py-1 rounded w-fit border border-border/50">
                                            <span className="font-bold">COD:</span> 
                                            <span className="select-all">{entityCode}</span>
                                            <Button variant="ghost" size="icon" className="h-4 w-4 ml-1 hover:text-foreground" onClick={() => copyToClipboard(entityCode, 'Código Operador')}>
                                                <Copy className="h-3 w-3" />
                                            </Button>
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button 
                                        size="sm" 
                                        variant="ghost" 
                                        className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-50" 
                                        title="Copiar formato para compartir"
                                        onClick={() => handleShareCredential(cred, entity)}
                                    >
                                        <Share2 className="h-4 w-4" />
                                    </Button>
                                    {isSafeHttpUrl(entityUrl) && (
                                        <a
                                            href={entityUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 h-8 px-3 rounded-md border border-input bg-background hover:bg-accent hover:text-accent-foreground text-xs font-medium shadow-sm transition-colors"
                                        >
                                            <ExternalLink className="h-3.5 w-3.5" /> Portal
                                        </a>
                                    )}
                                </div>
                            </div>

                            {/* Credentials Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                <div className="space-y-1">
                                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Usuario</span>
                                    <div className="flex items-center gap-2 bg-muted/30 p-2 rounded-md border border-transparent hover:border-border transition-colors">
                                        <span className="truncate flex-1 font-mono font-medium">{cred.username || '---'}</span>
                                        {cred.username && <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => copyToClipboard(cred.username!, 'Usuario')}><Copy className="h-3 w-3" /></Button>}
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contraseña</span>
                                    <div className="flex items-center gap-2 bg-muted/30 p-2 rounded-md border border-transparent hover:border-border transition-colors">
                                        <span className="truncate flex-1 font-mono font-medium">
                                            {visiblePasswords[cred.id] ? cred.password : '••••••••'}
                                        </span>
                                        {cred.password && (
                                            <>
                                                <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => togglePassword(cred.id)}>
                                                    {visiblePasswords[cred.id] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                                </Button>
                                                <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => copyToClipboard(cred.password!, 'Contraseña')}>
                                                    <Copy className="h-3 w-3" />
                                                </Button>
                                            </>
                                        )}
                                        {!cred.password && <span className="text-muted-foreground text-xs italic">Sin clave</span>}
                                    </div>
                                </div>

                                {cred.registeredEmail && (
                                    <div className="space-y-1 md:col-span-2">
                                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Correo Registrado</span>
                                        <div className="flex items-center gap-2 p-1">
                                            <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                                            <span className="font-mono text-xs">{cred.registeredEmail}</span>
                                        </div>
                                    </div>
                                )}
                                
                                {cred.notes && (
                                    <div className="space-y-1 md:col-span-2 bg-amber-50 dark:bg-amber-950/20 p-2 rounded text-xs border border-amber-100 dark:border-amber-900/50">
                                        <span className="font-bold text-amber-700 dark:text-amber-500 block mb-0.5 text-[10px] uppercase">Notas de Acceso:</span>
                                        <p className="text-amber-900 dark:text-amber-100/80 leading-relaxed">{cred.notes}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </ScrollArea>
        <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Service Commissions Nested Component ---
function ServiceCommissionsList({ nestIndex, control, catalogServices }: { nestIndex: number, control: any, catalogServices: any[] }) {
  const { fields, append, remove } = useFieldArray({
    control,
    name: `advisors.${nestIndex}.serviceCommissions` as const
  });

  if (catalogServices.length === 0) return null;

  return (
    <div className="space-y-2 mt-4 p-4 border border-blue-100 dark:border-blue-900/40 rounded-lg bg-blue-50/30 dark:bg-blue-900/10">
       <span className="font-semibold text-sm text-blue-800 dark:text-blue-300">Reglas por Servicio Específico</span>
       <p className="text-[10px] text-muted-foreground mb-2">Aplica sólo a estos servicios. Si no está en la lista, se usará la Comisión Base.</p>
       
       {fields.map((item, k) => (
          <div key={item.id} className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-5">
               <FormField name={`advisors.${nestIndex}.serviceCommissions.${k}.serviceId`} control={control} render={({ field }: any) => (
                  <FormItem>
                      <Select key={item.id} onValueChange={field.onChange} defaultValue={field.value || ''}>
                          <FormControl>
                             <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Servicio" /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                             {catalogServices.map(s => <SelectItem key={s.id} value={s.id} className="text-xs">{s.name}</SelectItem>)}
                          </SelectContent>
                      </Select>
                  </FormItem>
               )} />
            </div>
            <div className="col-span-3">
               <FormField name={`advisors.${nestIndex}.serviceCommissions.${k}.commissionType`} control={control} render={({ field }: any) => (
                  <FormItem>
                      <Select onValueChange={field.onChange} defaultValue={field.value || 'percentage'}>
                          <FormControl>
                             <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          </FormControl>
                          <SelectContent>
                             <SelectItem value="percentage" className="text-xs">Porcentaje</SelectItem>
                             <SelectItem value="fixed" className="text-xs">Valor Fijo</SelectItem>
                          </SelectContent>
                      </Select>
                  </FormItem>
               )} />
            </div>
            <div className="col-span-3">
                <FormField name={`advisors.${nestIndex}.serviceCommissions.${k}.commissionValue`} control={control} render={({ field }: any) => (
                  <FormItem><FormControl><Input {...field} type="number" className="h-8 text-xs" onChange={e => field.onChange(Number(e.target.value))}/></FormControl></FormItem>
                )} />
            </div>
            <div className="col-span-1 text-right">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(k)}><Trash2 className="h-3 w-3"/></Button>
            </div>
          </div>
       ))}
       <Button type="button" variant="outline" size="sm" className="w-full mt-2 text-xs border-dashed" onClick={() => append({ serviceId: '', commissionType: 'percentage', commissionValue: 0 })}>
          <Plus className="h-3 w-3 mr-1"/> Añadir Regla Excepcional
       </Button>
    </div>
  );
}

// --- Advisor Manager ---
interface AdvisorManagerDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  advisors: Advisor[];
  onSave: (advisors: Advisor[]) => void;
}

export function AdvisorManagerDialog({ isOpen, onOpenChange, advisors: initialAdvisors, onSave }: AdvisorManagerDialogProps) {
  const { toast } = useToast();
  const { clients, clientsLite, catalogServices } = useAppStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<{ advisors: Advisor[] }>({
    resolver: zodResolver(advisorManagerSchema) as any,
    defaultValues: { advisors: [] },
  });
  
  const { control, reset, getValues } = form;

  const { fields, append, remove } = useFieldArray({
    control: control,
    name: "advisors",
  });

  useEffect(() => {
    if(isOpen) {
        reset({ advisors: initialAdvisors });
        setEditingId(null);
    }
  }, [initialAdvisors, isOpen, reset]);

  const handleDirectSave = () => {
    const data = getValues();
    onSave(data.advisors);
    toast({ title: 'Asesores actualizados', description: 'La lista de asesores ha sido guardada.' });
    onOpenChange(false);
  };
  
  const handleAddNew = () => {
    const newId = crypto.randomUUID();
    append({
        id: newId,
        name: '',
        defaultCommissionBase: {
            commissionType: 'percentage',
            commissionValue: 10,
        },
        commissionType: 'percentage',
        commissionValue: 10, 
        serviceCommissions: [],
        phone: '',
        email: '',
        paymentDetails: '',
    });
    setEditingId(newId);
  }

  // --- JSON EXPORT ---
  const handleExport = () => {
      const data = getValues().advisors;
      if (data.length === 0) {
          toast({ variant: "destructive", title: "Sin datos", description: "No hay asesores para exportar." });
          return;
      }
      
      const exportObject = {
          type: 'advisors_backup',
          version: '1.0',
          exportedAt: new Date().toISOString(),
          data: data
      };

      const jsonString = JSON.stringify(exportObject, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `asesores_export_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
  };

  // --- JSON IMPORT ---
  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const content = event.target?.result as string;
              const parsed = JSON.parse(content);
              
              // Validación básica: soporta array directo o objeto con propiedad 'data'
              const importedData = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.data) ? parsed.data : null);

              if (!importedData || importedData.length === 0) {
                  throw new Error("Formato inválido o vacío");
              }

              const currentAdvisors = getValues().advisors || [];
              const mergedAdvisors = [...currentAdvisors];

              let addedCount = 0;
              let updatedCount = 0;

              importedData.forEach((row: any) => {
                  if (!row.name) return;
                  
                  // Intentar encontrar por ID o Nombre Normalizado
                  const safeName = normalizeString(row.name);
                  const existingIndex = mergedAdvisors.findIndex(
                      a => a.id === row.id || normalizeString(a.name) === safeName
                  );

                  const newAdvisor: Advisor = {
                      id: row.id || crypto.randomUUID(),
                      name: row.name,
                      defaultCommissionBase: row.defaultCommissionBase || {
                          commissionType: row.commissionType === 'fixed' ? 'fixed' : 'percentage',
                          commissionValue: Number(row.commissionValue) || 0,
                      },
                      commissionType: row.commissionType === 'fixed' ? 'fixed' : 'percentage',
                      commissionValue: Number(row.commissionValue) || 0,
                      serviceCommissions: row.serviceCommissions || [],
                      phone: row.phone || '',
                      email: row.email || '',
                      paymentDetails: row.paymentDetails || ''
                  };

                  if (existingIndex >= 0) {
                      // Actualizar existente preservando ID original si no viene en el JSON
                      mergedAdvisors[existingIndex] = { 
                          ...mergedAdvisors[existingIndex], 
                          ...newAdvisor, 
                          id: mergedAdvisors[existingIndex].id 
                      }; 
                      updatedCount++;
                  } else {
                      mergedAdvisors.push(newAdvisor);
                      addedCount++;
                  }
              });

              reset({ advisors: mergedAdvisors });
              toast({ 
                  title: "Importación JSON Completada", 
                  description: `Se añadieron ${addedCount} y se actualizaron ${updatedCount} asesores.` 
              });

          } catch (error) {
              console.error(error);
              toast({ variant: "destructive", title: "Error de lectura", description: "El archivo JSON no es válido." });
          }
      };
      reader.readAsText(file);
      e.target.value = ''; // Reset input
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="flex justify-between items-center pr-8">
              <div>
                <DialogTitle>Gestionar Asesores</DialogTitle>
                <DialogDescription>
                    Añade, edita o elimina asesores de tu equipo.
                </DialogDescription>
              </div>
              <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleExport} title="Exportar JSON">
                      <Download className="h-4 w-4 mr-1" /> JSON
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} title="Importar JSON">
                      <Upload className="h-4 w-4 mr-1" /> JSON
                  </Button>
                  <input type="file" ref={fileInputRef} className="hidden" accept=".json" onChange={handleImport} />
              </div>
          </div>
        </DialogHeader>
        <Form {...form}>
          <div className="space-y-4">
            <ScrollArea className="h-[60vh] p-1 pr-4">
              <div className="space-y-4">
                {fields.map((field, index) => {
                  const isEditing = editingId === field.id;
                  const baseCommType = form.getValues(`advisors.${index}.defaultCommissionBase.commissionType`) || form.getValues(`advisors.${index}.commissionType`) || 'percentage';
                  const currentCommissionValue = form.getValues(`advisors.${index}.defaultCommissionBase.commissionValue`) ?? form.getValues(`advisors.${index}.commissionValue`) ?? 0;
                  const advisorName = form.getValues(`advisors.${index}.name`);
                  const clientPool = clientsLite.length > 0 ? clientsLite : clients;
                  const clientCount = clientPool.filter(c => normalizeString(c.assignedAdvisor || '') === normalizeString(advisorName || '')).length;

                  return (
                    <div key={field.id} className="p-4 border rounded-lg space-y-4 relative bg-card">
                       {isEditing ? (
                        <>
                          <FormField name={`advisors.${index}.name`} control={form.control} render={({ field }: any) => (
                            <FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} placeholder="Nombre completo del asesor" /></FormControl><FormMessage /></FormItem>
                          )} />
                          <div className="grid grid-cols-2 gap-4">
                            <FormField name={`advisors.${index}.phone`} control={form.control} render={({ field }: any) => (
                                <FormItem><FormLabel>Teléfono</FormLabel><FormControl><Input {...field} placeholder="3001234567" /></FormControl><FormMessage /></FormItem>
                            )} />
                            <FormField name={`advisors.${index}.email`} control={form.control} render={({ field }: any) => (
                                <FormItem><FormLabel>Email</FormLabel><FormControl><Input {...field} type="email" placeholder="asesor@email.com" /></FormControl><FormMessage /></FormItem>
                            )} />
                          </div>
                          
                          <div className="grid grid-cols-2 gap-4">
                             <FormField name={`advisors.${index}.defaultCommissionBase.commissionType`} control={form.control} render={({ field }: any) => (
                                 <FormItem>
                                     <FormLabel>Tipo Comisión Base</FormLabel>
                                     <Select onValueChange={field.onChange} defaultValue={field.value}>
                                         <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                         <SelectContent>
                                             <SelectItem value="percentage">Porcentaje (%)</SelectItem>
                                             <SelectItem value="fixed">Valor Fijo ($)</SelectItem>
                                         </SelectContent>
                                     </Select>
                                      <FormMessage />
                                 </FormItem>
                             )} />
                              <FormField name={`advisors.${index}.defaultCommissionBase.commissionValue`} control={form.control} render={({ field }: any) => (
                                 <FormItem><FormLabel>Valor Comisión Base</FormLabel><FormControl><Input {...field} type="number" onChange={e => field.onChange(Number(e.target.value))} /></FormControl><FormMessage /></FormItem>
                             )} />
                           </div>
                           
                           <ServiceCommissionsList nestIndex={index} control={form.control} catalogServices={catalogServices} />
                           <FormField name={`advisors.${index}.paymentDetails`} control={form.control} render={({ field }: any) => (
                                <FormItem><FormLabel>Datos de Pago</FormLabel><FormControl><Textarea {...field} placeholder="Ej: Cuenta de Ahorros Bancolombia #123-456789-00" /></FormControl><FormMessage /></FormItem>
                           )} />

                          <div className="absolute top-2 right-2 flex gap-2">
                             <Button type="button" size="icon" onClick={() => setEditingId(null)}><Save className="w-4 h-4"/></Button>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between items-start">
                           <div>
                                <div className="flex items-center gap-2 mb-1">
                                    <p className="font-semibold">{form.getValues(`advisors.${index}.name`) || 'Nuevo Asesor'}</p>
                                    <Badge style={{ backgroundColor: '#E03C79', color: 'white' }} className="text-[10px] font-bold">
                                        {clientCount} {clientCount === 1 ? 'cliente' : 'clientes'}
                                    </Badge>
                                </div>
                                <p className="text-sm text-muted-foreground">{form.getValues(`advisors.${index}.email`)}</p>
                                <p className="text-sm text-muted-foreground">
                                    Comisión Base: {baseCommType === 'percentage' 
                                        ? `${currentCommissionValue}%` 
                                        : `${typeof currentCommissionValue === 'number' ? currentCommissionValue.toLocaleString('es-CO', { style: 'currency', currency: 'COP' }) : '$0'} (fijo)`
                                    }
                                </p>
                           </div>
                           <div className="flex gap-2">
                                <Button type="button" variant="ghost" size="icon" onClick={() => setEditingId(field.id)}><Edit className="w-4 h-4"/></Button>
                                <Button type="button" variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => remove(index)}><Trash2 className="w-4 h-4"/></Button>
                           </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </ScrollArea>
             <Button type="button" variant="outline" size="sm" onClick={handleAddNew} className="w-full">
                <PlusCircle className="mr-2 h-4 w-4" /> Añadir Nuevo Asesor
            </Button>

            <DialogFooter className="mt-4 pt-4 border-t">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="button" onClick={handleDirectSave}>Guardar Cambios</Button>
            </DialogFooter>
          </div>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// --- Entity Manager ---
const contactIcons = {
    phone: <Phone className="mr-2 h-4 w-4 text-blue-500" />,
    whatsapp: <MessageSquare className="mr-2 h-4 w-4 text-green-500" />,
    email: <Mail className="mr-2 h-4 w-4 text-red-500" />,
    location: <MapPin className="mr-2 h-4 w-4 text-purple-500" />,
};

const ContactValue = ({ contact }: { contact: EntityContact }) => {
    let href = contact.value;
    if (contact.type === 'phone') href = `tel:${contact.value}`;
    if (contact.type === 'email') href = `mailto:${contact.value}`;
    if (contact.type === 'whatsapp') href = `https://wa.me/${contact.value.replace(/\s/g, '')}`;
    if (contact.type === 'location') href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.value)}`;
    
    return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline text-sm text-foreground">
            {contact.value}
        </a>
    )
};

const EditEntityForm = ({
    index,
    control,
    setEditingId,
    availableEntityTypes,
}: {
    index: number;
    control: any;
    setEditingId: (id: string | null) => void;
    availableEntityTypes: string[];
}) => {
    const { fields: linkFields, append: appendLink, remove: removeLink } = useFieldArray({
        control,
        name: `entities.${index}.links`
    });
    
    const { fields: contactFields, append: appendContact, remove: removeContact } = useFieldArray({
        control,
        name: `entities.${index}.contacts`
    });

    return (
        <div className="space-y-4">
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField name={`entities.${index}.name`} control={control} render={({ field }: any) => (
                    <FormItem><FormLabel>Nombre Entidad</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField name={`entities.${index}.type`} control={control} render={({ field }: any) => {
                    const options = field.value && !availableEntityTypes.includes(field.value)
                        ? [...availableEntityTypes, field.value]
                        : availableEntityTypes;
                    return (
                        <FormItem>
                            <FormLabel>Tipo</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar tipo..." /></SelectTrigger></FormControl>
                                <SelectContent>
                                    {options.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                    );
                }} />
             </div>
             <FormField name={`entities.${index}.code`} control={control} render={({ field }: any) => (
                <FormItem><FormLabel>Código (Opcional)</FormLabel><FormControl><Input {...field} placeholder="EPS001" /></FormControl><FormMessage /></FormItem>
             )} />

             <Separator className="my-2" />
             
             <div>
                <div className="flex justify-between items-center mb-2">
                    <Label className="text-xs font-bold uppercase">Enlaces / Portales</Label>
                    <Button type="button" variant="outline" size="sm" className="h-6 text-xs" onClick={() => appendLink({ id: crypto.randomUUID(), name: '', url: '' })}><PlusCircle className="mr-1 h-3 w-3"/> Link</Button>
                </div>
                <div className="space-y-2">
                    {linkFields.map((field: any, k) => (
                        <div key={field.id} className="flex gap-2">
                            <FormField name={`entities.${index}.links.${k}.name`} control={control} render={({ field }: any) => <FormControl><Input {...field} placeholder="Nombre" className="h-8 text-xs" /></FormControl>} />
                            <FormField name={`entities.${index}.links.${k}.url`} control={control} render={({ field }: any) => <FormControl><Input {...field} placeholder="URL" className="h-8 text-xs" /></FormControl>} />
                            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => removeLink(k)}><Trash2 className="h-3 w-3"/></Button>
                        </div>
                    ))}
                </div>
             </div>

             <div>
                <div className="flex justify-between items-center mb-2">
                    <Label className="text-xs font-bold uppercase">Directorios de Contacto</Label>
                    <Button type="button" variant="outline" size="sm" className="h-6 text-xs" onClick={() => appendContact({ id: crypto.randomUUID(), type: 'phone', department: 'General', label: '', value: '' })}><PlusCircle className="mr-1 h-3 w-3"/> Contacto</Button>
                </div>
                <div className="space-y-2">
                    {contactFields.map((field: any, k) => (
                        <div key={field.id} className="grid grid-cols-12 gap-2 items-start border p-2 rounded-md bg-muted/20">
                            <div className="col-span-3">
                                 <FormField name={`entities.${index}.contacts.${k}.department`} control={control} render={({ field }: any) => (
                                     <Select onValueChange={field.onChange} defaultValue={field.value}>
                                        <FormControl><SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Depto" /></SelectTrigger></FormControl>
                                        <SelectContent>{entityContactDepartments.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                                    </Select>
                                 )} />
                            </div>
                            <div className="col-span-3">
                                 <FormField name={`entities.${index}.contacts.${k}.type`} control={control} render={({ field }: any) => (
                                     <Select onValueChange={field.onChange} defaultValue={field.value}>
                                        <FormControl><SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Tipo" /></SelectTrigger></FormControl>
                                        <SelectContent>{entityContactTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                                    </Select>
                                 )} />
                            </div>
                            <div className="col-span-5 space-y-1">
                                <FormField name={`entities.${index}.contacts.${k}.label`} control={control} render={({ field }: any) => <FormControl><Input {...field} placeholder="Etiqueta" className="h-7 text-xs" /></FormControl>} />
                                <FormField name={`entities.${index}.contacts.${k}.value`} control={control} render={({ field }: any) => <FormControl><Input {...field} placeholder="Valor" className="h-7 text-xs" /></FormControl>} />
                            </div>
                            <div className="col-span-1">
                                <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeContact(k)}><Trash2 className="h-3 w-3"/></Button>
                            </div>
                        </div>
                    ))}
                </div>
             </div>

             <div className="flex justify-end pt-2">
                 <Button type="button" size="sm" onClick={() => setEditingId(null)}>Terminar Edición</Button>
             </div>
        </div>
    );
};

const ViewEntityCard = ({ entity, onEdit, onRemove, groupedContacts }: any) => {
    const contactsByDept = groupedContacts(entity.contacts);
    return (
        <>
            <div className="flex justify-between items-start mb-2">
                <div>
                    <div className="flex items-center gap-2">
                        <h4 className="font-bold text-lg">{entity.name}</h4>
                        <Badge variant="outline">{entity.type}</Badge>
                    </div>
                    {entity.code && <span className="text-xs font-mono text-muted-foreground bg-muted px-1 rounded">CODE: {entity.code}</span>}
                </div>
                <div className="flex gap-1">
                     <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={onEdit}><Edit className="h-3 w-3"/></Button>
                     <Button type="button" variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={onRemove}><Trash2 className="h-3 w-3"/></Button>
                </div>
            </div>
            
            {/* Links */}
            {entity.links && entity.links.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                    {entity.links.map((link: any, i: number) => (
                        <a key={i} href={link.url} target="_blank" rel="noreferrer" className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded-full flex items-center hover:underline">
                            <ExternalLink className="h-3 w-3 mr-1" /> {link.name}
                        </a>
                    ))}
                </div>
            )}

            {/* Contacts */}
            <div className="space-y-2">
                {Object.entries(contactsByDept).map(([dept, contacts]: any) => (
                     <div key={dept} className="text-xs">
                         <span className="font-semibold text-muted-foreground uppercase text-[10px]">{dept}</span>
                         <div className="grid grid-cols-1 gap-1 pl-1 border-l-2 border-muted">
                             {contacts.map((c: any, i: number) => (
                                 <div key={i} className="flex items-center gap-2">
                                     {contactIcons[c.type as keyof typeof contactIcons]}
                                     <span className="font-medium">{c.label}:</span>
                                     <ContactValue contact={c} />
                                 </div>
                             ))}
                         </div>
                     </div>
                ))}
            </div>
        </>
    )
}

interface EntityManagerDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (entities: Entity[]) => void;
  allEntities: Entity[];
}

export function EntityManagerDialog({ isOpen, onOpenChange, onSave, allEntities }: EntityManagerDialogProps) {
  const { toast } = useToast();
  const { entityTypes: storedEntityTypes, saveEntityTypesToGas, isAuthenticated } = useAppStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [activeSection, setActiveSection] = useState<'entities' | 'types'>('entities');
  const [draftEntityTypes, setDraftEntityTypes] = useState<string[]>([]);
  const [newTypeName, setNewTypeName] = useState('');
  const [editingTypeOld, setEditingTypeOld] = useState<string | null>(null);
  const [editingTypeValue, setEditingTypeValue] = useState('');
  const [isSavingAll, setIsSavingAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<{ entities: Entity[] }>({
    resolver: zodResolver(entityManagerStateSchema) as any,
    defaultValues: { entities: [] },
  });

  const { control, reset, getValues, watch } = form;
  const watchedEntities = watch('entities') || [];

  const { fields, append, remove } = useFieldArray({
    control,
    name: "entities",
  });

  useEffect(() => {
    if (isOpen) {
      reset({ entities: allEntities });
      const mergedTypes = sanitizeEntityTypes([
        ...storedEntityTypes,
        ...allEntities.map((e) => e.type).filter(Boolean),
      ]);
      setDraftEntityTypes(mergedTypes);
      setEditingId(null);
      setActiveSection('entities');
      setNewTypeName('');
      setEditingTypeOld(null);
      setEditingTypeValue('');
    }
  }, [allEntities, storedEntityTypes, isOpen, reset]);

  const entityCountByType = useMemo(() => {
    const map: Record<string, number> = {};
    watchedEntities.forEach((ent) => {
      const normalized = normalizeEntityTypeName(ent?.type || '');
      if (normalized) map[normalized] = (map[normalized] || 0) + 1;
    });
    return map;
  }, [watchedEntities]);

  const handleAddEntityType = () => {
    const normalized = normalizeEntityTypeName(newTypeName);
    if (!normalized) {
      toast({ variant: 'destructive', title: 'Nombre requerido', description: 'Ingresa el nombre del tipo de entidad.' });
      return;
    }
    if (draftEntityTypes.includes(normalized)) {
      toast({ variant: 'destructive', title: 'Tipo duplicado', description: `El tipo "${normalized}" ya existe.` });
      return;
    }
    setDraftEntityTypes((prev) => [...prev, normalized]);
    setNewTypeName('');
  };

  const handleStartRenameType = (typeName: string) => {
    setEditingTypeOld(typeName);
    setEditingTypeValue(typeName);
  };

  const handleConfirmRenameType = () => {
    if (!editingTypeOld) return;
    const nextName = normalizeEntityTypeName(editingTypeValue);
    if (!nextName) {
      toast({ variant: 'destructive', title: 'Nombre inválido', description: 'El tipo no puede quedar vacío.' });
      return;
    }
    if (nextName !== editingTypeOld && draftEntityTypes.includes(nextName)) {
      toast({ variant: 'destructive', title: 'Tipo duplicado', description: `Ya existe un tipo llamado "${nextName}".` });
      return;
    }

    setDraftEntityTypes((prev) => prev.map((t) => (t === editingTypeOld ? nextName : t)));

    // Renombrar en cascada todas las entidades que usaban el tipo anterior
    const currentEntities = getValues().entities || [];
    let updatedEntitiesCount = 0;
    const updatedEntities = currentEntities.map((ent) => {
      if (normalizeEntityTypeName(ent.type) === editingTypeOld) {
        updatedEntitiesCount += 1;
        return { ...ent, type: nextName };
      }
      return ent;
    });
    if (updatedEntitiesCount > 0) {
      reset({ entities: updatedEntities });
    }

    setEditingTypeOld(null);
    setEditingTypeValue('');
    toast({
      title: 'Tipo actualizado',
      description:
        updatedEntitiesCount > 0
          ? `Renombrado a "${nextName}" y aplicado a ${updatedEntitiesCount} entidad(es).`
          : `Renombrado a "${nextName}".`,
    });
  };

  const handleDeleteEntityType = (typeName: string) => {
    if (draftEntityTypes.length <= 1) {
      toast({ variant: 'destructive', title: 'No permitido', description: 'Debe existir al menos un tipo de entidad.' });
      return;
    }
    const usedCount = entityCountByType[typeName] || 0;
    if (usedCount > 0) {
      toast({
        variant: 'destructive',
        title: 'Tipo en uso',
        description: `${usedCount} entidad(es) usan "${typeName}". Renómbralo o cambia el tipo de esas entidades antes de eliminarlo.`,
      });
      return;
    }
    setDraftEntityTypes((prev) => prev.filter((t) => t !== typeName));
  };

  const handleResetDefaultTypes = () => {
    const usedTypes = Object.keys(entityCountByType).filter((t) => (entityCountByType[t] || 0) > 0);
    setDraftEntityTypes(sanitizeEntityTypes([...DEFAULT_ENTITY_TYPES, ...usedTypes]));
    toast({
      title: 'Tipos predeterminados restaurados',
      description: 'Se conservaron los tipos actualmente usados por tus entidades.',
    });
  };

  const handleDirectSave = async () => {
    setIsSavingAll(true);
    try {
      const data = getValues();
      const cleanedTypes = sanitizeEntityTypes(draftEntityTypes);
      const typesChanged =
        cleanedTypes.length !== storedEntityTypes.length ||
        cleanedTypes.some((t, idx) => storedEntityTypes[idx] !== t);

      if (typesChanged) {
        await saveEntityTypesToGas(cleanedTypes);
      }
      await Promise.resolve(onSave(data.entities));
      onOpenChange(false);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar',
        description: err instanceof Error ? err.message : 'No se pudieron sincronizar los tipos de entidad.',
      });
    } finally {
      setIsSavingAll(false);
    }
  };
  
  const handleAddNew = () => {
    const newId = crypto.randomUUID();
    append({
      id: newId,
      name: '',
      type: draftEntityTypes[0] || 'EPS',
      code: '',
      links: [],
      contacts: [],
    });
    setActiveSection('entities');
    setEditingId(newId);
  };

  const groupedContacts = (contacts: EntityContact[] = []) => {
    return contacts.reduce((acc, contact) => {
        (acc[contact.department] = acc[contact.department] || []).push(contact);
        return acc;
    }, {} as Record<string, EntityContact[]>);
  };

  // --- JSON EXPORT ---
  const handleExport = () => {
      const data = getValues().entities;
      if (data.length === 0) {
          toast({ variant: "destructive", title: "Sin datos", description: "No hay entidades para exportar." });
          return;
      }
      
      const exportObject = {
          type: 'entities_backup',
          version: '1.1',
          exportedAt: new Date().toISOString(),
          entityTypes: draftEntityTypes,
          data: data
      };

      const jsonString = JSON.stringify(exportObject, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `entidades_export_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
  };

  // --- JSON IMPORT ---
  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
          try {
              const content = event.target?.result as string;
              const parsed = JSON.parse(content);
              
              // Validación básica
              const importedData = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.data) ? parsed.data : null);

              if (!importedData || importedData.length === 0) {
                  throw new Error("Formato inválido o vacío");
              }

              const currentEntities = getValues().entities || [];
              const mergedEntities = [...currentEntities];
              const discoveredTypes: string[] = Array.isArray(parsed.entityTypes) ? parsed.entityTypes : [];
              
              let addedCount = 0;
              let updatedCount = 0;

              importedData.forEach((row: any) => {
                  if (!row.name) return;

                  const links = Array.isArray(row.links) ? row.links : [];
                  const contacts = Array.isArray(row.contacts) ? row.contacts : [];
                  const rawType = normalizeEntityTypeName(row.type || 'OTRO');
                  if (rawType) discoveredTypes.push(rawType);

                  const safeName = normalizeString(row.name);
                  const existingIndex = mergedEntities.findIndex(
                      ent => ent.id === row.id || normalizeString(ent.name) === safeName
                  );

                  const newEntity: Entity = {
                      id: row.id || crypto.randomUUID(),
                      name: row.name,
                      type: rawType || 'OTRO',
                      code: row.code || '',
                      links: links,
                      contacts: contacts
                  };

                  if (existingIndex >= 0) {
                      mergedEntities[existingIndex] = { 
                          ...mergedEntities[existingIndex], 
                          ...newEntity, 
                          id: mergedEntities[existingIndex].id 
                      };
                      updatedCount++;
                  } else {
                      mergedEntities.push(newEntity);
                      addedCount++;
                  }
              });

              reset({ entities: mergedEntities });
              if (discoveredTypes.length > 0) {
                  setDraftEntityTypes((prev) => sanitizeEntityTypes([...prev, ...discoveredTypes]));
              }
              toast({ 
                  title: "Importación JSON Completada", 
                  description: `Se añadieron ${addedCount} y se actualizaron ${updatedCount} entidades.` 
              });
          } catch (error) {
              console.error(error);
              toast({ variant: "destructive", title: "Error de lectura", description: "El archivo JSON no es válido." });
          }
      };
      reader.readAsText(file);
      e.target.value = '';
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
           <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 pr-8">
              <div>
                <DialogTitle>Gestionar Entidades y Tipos</DialogTitle>
                <DialogDescription>
                    Administra el directorio de entidades y personaliza sus tipos sincronizados con Google Sheets.
                </DialogDescription>
              </div>
              <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleExport} title="Exportar JSON">
                      <Download className="h-4 w-4 mr-1" /> JSON
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} title="Importar JSON">
                      <Upload className="h-4 w-4 mr-1" /> JSON
                  </Button>
                  <input type="file" ref={fileInputRef} className="hidden" accept=".json" onChange={handleImport} />
              </div>
          </div>
        </DialogHeader>

        {/* Selector de pestaña: Entidades vs Tipos de Entidad */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-1 border-b">
            <div className="flex bg-muted p-1 rounded-lg">
                <Button
                    type="button"
                    variant={activeSection === 'entities' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-8 rounded-md text-xs sm:text-sm"
                    onClick={() => setActiveSection('entities')}
                >
                    Entidades ({fields.length})
                </Button>
                <Button
                    type="button"
                    variant={activeSection === 'types' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-8 rounded-md text-xs sm:text-sm"
                    onClick={() => setActiveSection('types')}
                >
                    Tipos de Entidad ({draftEntityTypes.length})
                </Button>
            </div>

            {activeSection === 'entities' && (
                <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" onClick={handleAddNew} className="h-9 text-xs sm:text-sm">
                        <PlusCircle className="mr-1.5 h-4 w-4" /> Nueva Entidad
                    </Button>
                    <div className="hidden sm:flex bg-muted p-1 rounded-lg">
                        <Button 
                            type="button"
                            variant={viewMode === 'cards' ? 'secondary' : 'ghost'} 
                            size="sm" 
                            className="h-7 rounded-md px-2.5"
                            onClick={() => setViewMode('cards')}
                        >
                            <LayoutGrid className="h-3.5 w-3.5 mr-1.5" /> Tarjetas
                        </Button>
                        <Button 
                            type="button"
                            variant={viewMode === 'list' ? 'secondary' : 'ghost'} 
                            size="sm" 
                            className="h-7 rounded-md px-2.5"
                            onClick={() => setViewMode('list')}
                        >
                            <List className="h-3.5 w-3.5 mr-1.5" /> Lista
                        </Button>
                    </div>
                </div>
            )}
        </div>

        <Form {...form}>
          <div className="space-y-4 flex-1 min-h-0 flex flex-col">
            {activeSection === 'entities' ? (
              <ScrollArea className="h-[52vh] p-1 pr-4">
                {viewMode === 'cards' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {fields.map((field, index) => {
                      const isEditing = editingId === field.id;
                      const currentEntity = watchedEntities[index] || getValues(`entities.${index}`);

                      return (
                        <div key={field.id} className="p-4 border rounded-lg space-y-4 relative bg-card h-fit">
                          {isEditing ? (
                            <EditEntityForm
                              index={index}
                              control={control}
                              setEditingId={setEditingId}
                              availableEntityTypes={draftEntityTypes}
                            />
                          ) : (
                            <ViewEntityCard entity={currentEntity} onEdit={() => setEditingId(field.id)} onRemove={() => remove(index)} groupedContacts={groupedContacts} />
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <Table>
                      <TableHeader>
                          <TableRow>
                              <TableHead>Entidad</TableHead>
                              <TableHead>Tipo</TableHead>
                              <TableHead className="hidden md:table-cell">Recursos</TableHead>
                              <TableHead className="text-right">Acciones</TableHead>
                          </TableRow>
                      </TableHeader>
                      <TableBody>
                          {fields.map((field, index) => {
                              const isEditing = editingId === field.id;
                              const entity = watchedEntities[index] || getValues(`entities.${index}`);
                              
                              if (isEditing) {
                                  return (
                                      <TableRow key={field.id}>
                                          <TableCell colSpan={4}>
                                              <div className="p-4 bg-muted/20 rounded-lg">
                                                  <EditEntityForm
                                                    index={index}
                                                    control={control}
                                                    setEditingId={setEditingId}
                                                    availableEntityTypes={draftEntityTypes}
                                                  />
                                              </div>
                                          </TableCell>
                                      </TableRow>
                                  );
                              }

                              return (
                                  <TableRow key={field.id}>
                                      <TableCell className="font-medium">
                                          {entity.name || 'Sin nombre'}
                                          {entity.code && <span className="ml-2 text-xs text-muted-foreground">({entity.code})</span>}
                                      </TableCell>
                                      <TableCell><Badge variant="secondary">{entity.type || 'N/A'}</Badge></TableCell>
                                      <TableCell className="hidden md:table-cell">
                                          <div className="flex gap-2 text-muted-foreground text-xs">
                                              <span>{entity.links?.length || 0} enlaces</span>
                                              <span>•</span>
                                              <span>{entity.contacts?.length || 0} contactos</span>
                                          </div>
                                      </TableCell>
                                      <TableCell className="text-right">
                                          <div className="flex justify-end gap-2">
                                              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditingId(field.id)}><Edit className="h-4 w-4"/></Button>
                                              <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(index)}><Trash2 className="h-4 w-4"/></Button>
                                          </div>
                                      </TableCell>
                                  </TableRow>
                              );
                          })}
                      </TableBody>
                  </Table>
                )}
              </ScrollArea>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                        value={newTypeName}
                        onChange={(e) => setNewTypeName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddEntityType();
                            }
                        }}
                        placeholder="Ej: OPERADOR PILA, MEDICINA PREPAGADA..."
                        className="h-10 flex-1"
                    />
                    <Button type="button" onClick={handleAddEntityType} className="h-10 shrink-0">
                        <PlusCircle className="w-4 h-4 mr-1.5" /> Agregar Tipo
                    </Button>
                </div>

                <ScrollArea className="h-[42vh] pr-2">
                    <div className="space-y-2">
                        {draftEntityTypes.map((typeName) => {
                            const count = entityCountByType[typeName] || 0;
                            const isEditingType = editingTypeOld === typeName;

                            return (
                                <div
                                    key={typeName}
                                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border bg-card"
                                >
                                    {isEditingType ? (
                                        <div className="flex items-center gap-2 flex-1">
                                            <Input
                                                value={editingTypeValue}
                                                onChange={(e) => setEditingTypeValue(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleConfirmRenameType();
                                                    }
                                                }}
                                                className="h-9 flex-1 uppercase"
                                                autoFocus
                                            />
                                            <Button type="button" size="sm" onClick={handleConfirmRenameType}>
                                                <Check className="w-3.5 h-3.5 mr-1" /> Aplicar
                                            </Button>
                                            <Button type="button" variant="ghost" size="icon" className="h-9 w-9" onClick={() => setEditingTypeOld(null)}>
                                                <X className="w-4 h-4" />
                                            </Button>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <Badge variant="outline" className="font-semibold">
                                                    {typeName}
                                                </Badge>
                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                    {count} {count === 1 ? 'entidad' : 'entidades'}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8"
                                                    onClick={() => handleStartRenameType(typeName)}
                                                    title="Renombrar tipo (actualiza las entidades asociadas)"
                                                >
                                                    <Edit className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className={`h-8 w-8 ${count > 0 ? 'text-muted-foreground/50' : 'text-destructive hover:text-destructive'}`}
                                                    onClick={() => handleDeleteEntityType(typeName)}
                                                    title={count > 0 ? `En uso por ${count} entidad(es)` : 'Eliminar tipo'}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </ScrollArea>

                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                    <span>Al renombrar un tipo, todas las entidades que lo usan se actualizan automáticamente.</span>
                    <Button type="button" variant="ghost" size="sm" className="h-8 text-xs shrink-0" onClick={handleResetDefaultTypes}>
                        Restaurar predeterminados
                    </Button>
                </div>
              </div>
            )}

            <DialogFooter className="mt-2 pt-3 border-t">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSavingAll}>Cancelar</Button>
              <Button type="button" onClick={handleDirectSave} disabled={isSavingAll}>
                {isSavingAll && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isAuthenticated ? 'Guardar y Sincronizar' : 'Guardar Cambios'}
              </Button>
            </DialogFooter>
          </div>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// --- Client Form Dialog ---
interface ClientFormDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (saveData: ClientWithMultiple) => void;
  client: Client | null;
  advisors: Advisor[];
  entities?: Entity[];
  isRepairMode?: boolean; // Prop added for repair mode
}

    export function ClientFormDialog({ isOpen, onOpenChange, onSave, client, advisors, entities = [], isRepairMode = false }: ClientFormDialogProps) {
        const { toast } = useToast();
        const { catalogServices, clientStatuses } = useAppStore();
        const activeClientStatuses = useMemo(
            () => clientStatuses.filter((s) => s.active !== false),
            [clientStatuses]
        );
    
        const form = useForm({
        resolver: zodResolver(clientSchema),
        defaultValues: {
            id: '', fullName: '', documentType: 'CC', documentId: '', email: '', whatsapp: '',
            address: '', serviceStatus: CLIENT_STATUS.INITIAL_CONTACT, entryDate: new Date().toISOString().split('T')[0],
            assignedAdvisor: '', adminCost: 0, referralCommissionAmount: 0, discountPercentage: 0,
            contractedServices: [], beneficiaries: [], credentials: [], notes: '',
            ltv: 0, balance: 0
        } as any
    });

    const { reset, control, handleSubmit, watch, setValue } = form;

    const { fields: beneficiaryFields, append: appendBen, remove: removeBen } = useFieldArray({ control, name: 'beneficiaries' });
    const { fields: credentialFields, append: appendCred, remove: removeCred } = useFieldArray({ control, name: 'credentials' });

    // MODIFICADO: Sanitize legacy data (null arrays) when loading a client
    useEffect(() => {
        if (isOpen) {
            if (client) {
                // Ensure arrays are initialized, handling legacy null values
                reset({
                    ...client,
                    contractedServices: client.contractedServices || [],
                    beneficiaries: client.beneficiaries || [],
                    credentials: client.credentials || []
                });
            } else {
                reset({
                    id: crypto.randomUUID(),
                    fullName: '', documentType: 'CC', documentId: '', email: '', whatsapp: '',
                    address: '', serviceStatus: CLIENT_STATUS.INITIAL_CONTACT, entryDate: new Date().toISOString().split('T')[0],
                    assignedAdvisor: '', adminCost: 0, referralCommissionAmount: 0, discountPercentage: 0,
                    contractedServices: [], beneficiaries: [], credentials: [], notes: '',
                    ltv: 0, balance: 0
                });
            }
        }
    }, [isOpen, client, reset]);

    const onSubmit = (data: any) => {
        if (data.assignedAdvisor) {
            const advisor = advisors.find(a => a.name === data.assignedAdvisor);
            if (advisor) {
                const { commission } = calculateAdvisorCommission(advisor, data.contractedServices || [], catalogServices);
                data.advisorCommissionAmount = commission;
                data.advisorCommissionPercentage = undefined; // clear out older field since snapshot amount covers it
            }
        } else {
            data.advisorCommissionPercentage = undefined;
            data.advisorCommissionAmount = undefined;
        }
        onSave({ client: data });
        // onOpenChange(false); // Handled in parent
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className={`max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-0 ${isRepairMode ? 'border-2 border-amber-500' : ''}`}>
                <DialogHeader className={`px-6 py-4 border-b ${isRepairMode ? 'bg-amber-50 dark:bg-amber-950/20' : ''}`}>
                    <div className="flex items-center gap-2">
                        {isRepairMode && <Wrench className="h-5 w-5 text-amber-600" />}
                        <div>
                            <DialogTitle>{isRepairMode ? 'Reparación de Registro' : 'Nuevo Cliente'}</DialogTitle>
                            <DialogDescription>
                                {isRepairMode 
                                    ? 'Corrige los datos a continuación. Al confirmar, se sustituirá el registro antiguo por uno nuevo y limpio.' 
                                    : 'Completa la información requerida.'}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>
                
                {isRepairMode && (
                    <div className="bg-amber-100 dark:bg-amber-900/40 p-3 text-xs text-amber-800 dark:text-amber-200 flex gap-2 items-center px-6">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>Estás en modo reparación. Esto eliminará el registro corrupto actual y creará uno nuevo con estos datos.</span>
                    </div>
                )}
                
                <Form {...form}>
                    <form onSubmit={handleSubmit(onSubmit)} className="flex-1 overflow-hidden flex flex-col">
                        <Tabs defaultValue="personal" className="flex-1 flex flex-col overflow-hidden">
                            <div className="px-6 py-2 bg-muted/30 border-b">
                                <TabsList className="grid w-full grid-cols-4">
                                    <TabsTrigger value="personal">Personal</TabsTrigger>
                                    <TabsTrigger value="services">Servicios</TabsTrigger>
                                    <TabsTrigger value="beneficiaries">Beneficiarios</TabsTrigger>
                                    <TabsTrigger value="credentials">Credenciales</TabsTrigger>
                                </TabsList>
                            </div>
                            
                            <ScrollArea className="flex-1 p-6">
                                <TabsContent value="personal" className="space-y-4 mt-0">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <FormField name="fullName" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Nombre Completo</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                        <div className="grid grid-cols-2 gap-2">
                                            <FormField name="documentType" control={control} render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>Tipo Doc</FormLabel>
                                                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                                        <SelectContent>{documentTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                                                    </Select>
                                                    <FormMessage />
                                                </FormItem>
                                            )} />
                                            <FormField name="documentId" control={control} render={({ field }) => (
                                                <FormItem><FormLabel>Número Doc</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                                            )} />
                                        </div>
                                        <FormField name="email" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Correo Electrónico</FormLabel><FormControl><Input {...field} type="email" /></FormControl><FormMessage /></FormItem>
                                        )} />
                                        <FormField name="whatsapp" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Celular / WhatsApp</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                        <FormField name="address" control={control} render={({ field }) => (
                                            <FormItem className="md:col-span-2"><FormLabel>Dirección</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                    </div>
                                </TabsContent>

                                <TabsContent value="services" className="space-y-4 mt-0">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <FormField name="serviceStatus" control={control} render={({ field }) => {
                                            const options = [...activeClientStatuses];
                                            if (field.value && !options.some((s) => s.key === field.value)) {
                                                options.push({
                                                    key: field.value,
                                                    label: getClientStatusLabel(field.value, clientStatuses),
                                                    color: 'gray',
                                                    active: true,
                                                });
                                            }
                                            return (
                                                <FormItem>
                                                    <FormLabel>Estado del Servicio</FormLabel>
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                                        <SelectContent>
                                                            {options.map((st) => (
                                                                <SelectItem key={st.key} value={st.key} displayLabel={st.label}>
                                                                    {st.label}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <FormMessage />
                                                </FormItem>
                                            );
                                        }} />
                                        <FormField name="assignedAdvisor" control={control} render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Asesor Asignado</FormLabel>
                                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                    <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger></FormControl>
                                                    <SelectContent>{advisors.map(a => <SelectItem key={a.id} value={a.name}>{a.name}</SelectItem>)}</SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )} />
                                        <FormField name="entryDate" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Fecha Ingreso</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                         <FormField name="adminCost" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Costo Administración</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                        <FormField name="ltv" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Valor de Vida (LTV) $</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                        <FormField name="balance" control={control} render={({ field }) => (
                                            <FormItem><FormLabel>Saldo Pendiente $</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                                        )} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Servicios Contratados</Label>
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 border p-3 rounded-lg">
                                            {(catalogServices || []).filter(s => s.type === 'CORE_SYSTEM' || s.displayInQuoter).map(service => (
                                                <div key={service.id} className="flex items-center space-x-2">
                                                    <Checkbox 
                                                        id={`srv-${service.id}`} 
                                                        checked={(watch('contractedServices') || []).includes(service.id)}
                                                        onCheckedChange={(checked) => {
                                                            const current = watch('contractedServices') || [];
                                                            if (checked) setValue('contractedServices', [...current, service.id]);
                                                            else setValue('contractedServices', current.filter((id: string) => id !== service.id));
                                                        }}
                                                    />
                                                    <label htmlFor={`srv-${service.id}`} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer">
                                                        {service.name}
                                                    </label>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <FormField name="notes" control={control} render={({ field }) => (
                                        <FormItem><FormLabel>Notas Internas</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>
                                    )} />
                                </TabsContent>
                                
                                <TabsContent value="beneficiaries" className="space-y-4 mt-0">
                                    <div className="flex justify-end">
                                        <Button type="button" variant="outline" size="sm" onClick={() => appendBen({ id: crypto.randomUUID(), name: '', documentId: '', documentImageUrl: '' })}>
                                            <PlusCircle className="mr-2 h-4 w-4"/> Añadir Beneficiario
                                        </Button>
                                    </div>
                                    {beneficiaryFields.map((field, index) => (
                                        <div key={field.id} className="flex gap-4 items-end border p-3 rounded-lg relative">
                                            <FormField name={`beneficiaries.${index}.name`} control={control} render={({ field }) => (
                                                <FormItem className="flex-1"><FormLabel>Nombre</FormLabel><FormControl><Input {...field} /></FormControl></FormItem>
                                            )} />
                                            <FormField name={`beneficiaries.${index}.documentId`} control={control} render={({ field }) => (
                                                <FormItem className="flex-1"><FormLabel>Documento</FormLabel><FormControl><Input {...field} /></FormControl></FormItem>
                                            )} />
                                            <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => removeBen(index)}><Trash2 className="h-4 w-4"/></Button>
                                        </div>
                                    ))}
                                    {beneficiaryFields.length === 0 && <p className="text-center text-muted-foreground py-8">No hay beneficiarios registrados.</p>}
                                </TabsContent>

                                <TabsContent value="credentials" className="space-y-4 mt-0">
                                    <div className="flex justify-end">
                                        <Button type="button" variant="outline" size="sm" onClick={() => appendCred({ id: crypto.randomUUID(), entityId: '', entityType: '', entityName: '', username: '', password: '', notes: '' })}>
                                            <PlusCircle className="mr-2 h-4 w-4"/> Añadir Credencial
                                        </Button>
                                    </div>
                                    {credentialFields.map((field, index) => (
                                        <Card key={field.id} className="relative">
                                            <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                                                {/* ENTITY SELECTION - LINKED TO DATABASE */}
                                                <div className="md:col-span-2">
                                                    <FormField name={`credentials.${index}.entityId`} control={control} render={({ field }) => (
                                                        <FormItem>
                                                            <div className="flex justify-between">
                                                                <FormLabel>Entidad</FormLabel>
                                                                {/* Display Badge of Type if selected */}
                                                                {watch(`credentials.${index}.entityType`) && (
                                                                    <Badge variant="outline" className="text-[10px]">{watch(`credentials.${index}.entityType`)}</Badge>
                                                                )}
                                                            </div>
                                                            <Select 
                                                                value={field.value} 
                                                                onValueChange={(val: string) => {
                                                                    field.onChange(val);
                                                                    // Auto-fill related fields based on selection
                                                                    const selectedEntity = entities.find(e => e.id === val);
                                                                    if (selectedEntity) {
                                                                        setValue(`credentials.${index}.entityName`, selectedEntity.name, { shouldValidate: true, shouldDirty: true });
                                                                        setValue(`credentials.${index}.entityType`, selectedEntity.type, { shouldValidate: true, shouldDirty: true });
                                                                    }
                                                                }}
                                                            >
                                                                <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar entidad..." /></SelectTrigger></FormControl>
                                                                <SelectContent>
                                                                    {entities.map(e => (
                                                                        <SelectItem key={e.id} value={e.id}>
                                                                            {e.name} <span className="text-xs text-muted-foreground">({e.type})</span>
                                                                        </SelectItem>
                                                                    ))}
                                                                </SelectContent>
                                                            </Select>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )} />
                                                    {/* Hidden fields to store denormalized data for display if entity is deleted later */}
                                                    <input type="hidden" {...form.register(`credentials.${index}.entityName`)} />
                                                    <input type="hidden" {...form.register(`credentials.${index}.entityType`)} />
                                                </div>

                                                <FormField name={`credentials.${index}.username`} control={control} render={({ field }) => (
                                                    <FormItem><FormLabel>Usuario</FormLabel><FormControl><Input {...field} /></FormControl></FormItem>
                                                )} />
                                                <FormField name={`credentials.${index}.password`} control={control} render={({ field }) => (
                                                    <FormItem><FormLabel>Contraseña</FormLabel><FormControl><Input {...field} /></FormControl></FormItem>
                                                )} />
                                                <FormField name={`credentials.${index}.notes`} control={control} render={({ field }) => (
                                                    <FormItem className="md:col-span-2"><FormLabel>Notas</FormLabel><FormControl><Input {...field} /></FormControl></FormItem>
                                                )} />
                                                
                                                <div className="absolute top-2 right-2 flex gap-1">
                                                    {/* "Save"/Check Visual Button requested */}
                                                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-50" title="Credencial Lista">
                                                        <Check className="h-4 w-4" />
                                                    </Button>
                                                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => removeCred(index)}>
                                                        <Trash2 className="h-4 w-4"/>
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    ))}
                                    {credentialFields.length === 0 && <p className="text-center text-muted-foreground py-8">No hay credenciales registradas.</p>}
                                </TabsContent>
                            </ScrollArea>
                        </Tabs>
                        
                        <div className="p-6 border-t bg-muted/10 flex justify-end gap-2">
                            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                            <Button 
                                type="submit" 
                                className={isRepairMode ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}
                            >
                                {isRepairMode ? "Confirmar Reparación" : "Guardar Cliente"}
                            </Button>
                        </div>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
const toDateInputValue = (timestamp: number | string | undefined, fallbackYear?: number): string => {
    if (typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}/.test(timestamp)) {
        return timestamp.slice(0, 10);
    }
    const d = typeof timestamp === 'number' && Number.isFinite(timestamp)
        ? new Date(timestamp)
        : (fallbackYear && fallbackYear !== new Date().getFullYear()
            ? new Date(fallbackYear, 0, 15, 12, 0, 0)
            : new Date());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const fromDateInputValue = (dateStr: string): number => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return Date.now();
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0).getTime();
};

export function TransactionFormDialog({
    isOpen,
    onOpenChange,
    onSave,
    onDelete,
    item,
    initialType = 'INCOME',
    defaultYear,
    categories,
    accounts,
    clients,
}: any) {
    const isNew = !item;
    const [isSaving, setIsSaving] = useState(false);

    const buildDefaults = () => {
        if (item) {
            return {
                id: item.id,
                date: typeof item.date === 'number' ? item.date : fromDateInputValue(item.isoDate),
                type: item.type || initialType,
                amount: Number(item.amount) || 0,
                description: item.description || '',
                categoryId: item.categoryId || '',
                sourceAccountId: item.sourceAccountId || '',
                destinationAccountId: item.destinationAccountId || '',
                clientId: item.clientId || '',
                documentId: item.documentId || '',
            };
        }
        const defaultDateStr = toDateInputValue(undefined, defaultYear);
        return {
            id: crypto.randomUUID(),
            date: fromDateInputValue(defaultDateStr),
            type: initialType,
            amount: 0,
            description: '',
            categoryId: '',
            sourceAccountId: '',
            destinationAccountId: '',
            clientId: '',
            documentId: '',
        };
    };

    const form = useForm({
        defaultValues: buildDefaults(),
    });

    useEffect(() => {
        if (isOpen) {
            form.reset(buildDefaults());
            setIsSaving(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, item, initialType, defaultYear]);

    const type = form.watch('type');

    const handleFormSubmit = async (data: any) => {
        try {
            setIsSaving(true);
            await onSave(data);
            onOpenChange(false);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{isNew ? 'Nueva Transacción' : 'Editar Transacción'}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(handleFormSubmit)} className="space-y-4">
                        <FormField name="type" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tipo</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="INCOME">Ingreso</SelectItem>
                                        <SelectItem value="EXPENSE">Gasto</SelectItem>
                                        <SelectItem value="TRANSFER">Transferencia</SelectItem>
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )} />
                        
                        <FormField name="description" control={form.control} render={({ field }) => (
                            <FormItem><FormLabel>Descripción</FormLabel><FormControl><Input {...field} required /></FormControl></FormItem>
                        )} />

                        <div className="grid grid-cols-2 gap-4">
                            <FormField name="amount" control={form.control} render={({ field }) => (
                                <FormItem><FormLabel>Monto</FormLabel><FormControl><Input type="number" step="0.01" min="0" {...field} required onChange={e => field.onChange(Number(e.target.value))}/></FormControl></FormItem>
                            )} />
                            <FormField name="date" control={form.control} render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Fecha</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="date"
                                            value={toDateInputValue(field.value, defaultYear)}
                                            onChange={e => field.onChange(fromDateInputValue(e.target.value))}
                                            required
                                        />
                                    </FormControl>
                                </FormItem>
                            )} />
                        </div>

                        <FormField name="sourceAccountId" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>{type === 'INCOME' ? 'Cuenta Destino' : 'Cuenta Origen'}</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value || ''}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar..."/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        {accounts?.map((a: any) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {accounts?.find((a: any) => a.id === field.value && !a.isLiquidCash) && (
                                    <div className="p-3 mt-2 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md text-xs">
                                        <strong>Nota:</strong> Esta cuenta no es de dinero líquido. El movimiento no afectará el Flujo de Caja Mensual.
                                    </div>
                                )}
                                <FormMessage />
                            </FormItem>
                        )} />

                        {type === 'TRANSFER' && (
                            <FormField name="destinationAccountId" control={form.control} render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Cuenta Destino</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value || ''}>
                                        <FormControl><SelectTrigger><SelectValue placeholder="Seleccionar..."/></SelectTrigger></FormControl>
                                        <SelectContent>
                                            {accounts?.map((a: any) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    {accounts?.find((a: any) => a.id === field.value && !a.isLiquidCash) && (
                                        <div className="p-3 mt-2 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md text-xs">
                                            <strong>Nota:</strong> Esta cuenta de destino no es de dinero líquido. El dinero transferido será restado de tu Flujo de Caja.
                                        </div>
                                    )}
                                </FormItem>
                            )} />
                        )}

                        {type !== 'TRANSFER' && (
                           <FormField name="categoryId" control={form.control} render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Categoría</FormLabel>
                                    <Select onValueChange={(v: string) => field.onChange(v === '__NONE__' ? '' : v)} value={field.value || '__NONE__'}>
                                        <FormControl><SelectTrigger><SelectValue placeholder="Opcional..."/></SelectTrigger></FormControl>
                                        <SelectContent>
                                            <SelectItem value="__NONE__">Ninguna</SelectItem>
                                            {categories?.filter((c: any) => c.type === type).map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </FormItem>
                            )} />
                        )}

                        <FormField name="clientId" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Vincular a Cliente (Opcional)</FormLabel>
                                <Select onValueChange={(v: string) => field.onChange(v === '__NONE__' ? '' : v)} value={field.value || '__NONE__'}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Opcional..."/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="__NONE__">Ninguno</SelectItem>
                                        {clients?.map((c: any) => (
                                            <SelectItem key={c.id} value={c.id}>
                                                {c.fullName}{c.documentId ? ` (${c.documentId})` : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )} />

                        <DialogFooter className="gap-2 sm:justify-between">
                            {!isNew && onDelete ? (
                                <Button
                                    type="button"
                                    variant="destructive"
                                    size="sm"
                                    disabled={isSaving}
                                    onClick={() => {
                                        onOpenChange(false);
                                        onDelete(item);
                                    }}
                                >
                                    <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Eliminar
                                </Button>
                            ) : <div />}
                            <div className="flex gap-2 justify-end">
                                <Button type="button" variant="ghost" disabled={isSaving} onClick={() => onOpenChange(false)}>Cancelar</Button>
                                <Button type="submit" disabled={isSaving}>
                                    {isSaving ? 'Guardando...' : 'Guardar'}
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// Account Form Dialog
export function AccountFormDialog({ isOpen, onOpenChange, onSave, onDelete, item }: any) {
    const isNew = !item;
    const [isSaving, setIsSaving] = useState(false);

    const buildDefaults = () => item ? {
        id: item.id,
        name: item.name || '',
        type: item.type || 'ASSET',
        initialBalance: item.initialBalance !== undefined ? Number(item.initialBalance) : (Number(item.balance) || 0),
        balance: Number(item.balance) || 0,
        currency: item.currency || 'COP',
        isLiquidCash: item.isLiquidCash !== undefined ? Boolean(item.isLiquidCash) : true,
    } : {
        id: crypto.randomUUID(),
        name: '',
        type: 'ASSET',
        initialBalance: 0,
        balance: 0,
        currency: 'COP',
        isLiquidCash: true,
    };

    const form = useForm({
        defaultValues: buildDefaults(),
    });

    useEffect(() => {
        if (isOpen) {
            form.reset(buildDefaults());
            setIsSaving(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, item]);

    const handleFormSubmit = async (data: any) => {
        try {
            setIsSaving(true);
            const payload = {
                ...data,
                initialBalance: Number(data.initialBalance) || 0,
                balance: isNew ? (Number(data.initialBalance) || 0) : (Number(item?.balance) ?? Number(data.initialBalance) ?? 0),
            };
            await onSave(payload);
            onOpenChange(false);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{isNew ? 'Nueva Cuenta' : 'Editar Cuenta'}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(handleFormSubmit)} className="space-y-4">
                        <FormField name="name" control={form.control} render={({ field }) => (
                            <FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} required /></FormControl></FormItem>
                        )} />
                        <FormField name="type" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tipo</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="ASSET">Activo / Banco</SelectItem>
                                        <SelectItem value="LIABILITY">Pasivo / Deuda</SelectItem>
                                        <SelectItem value="EQUITY">Patrimonio</SelectItem>
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )} />
                        <FormField name="isLiquidCash" control={form.control} render={({ field }) => (
                             <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                                 <FormControl>
                                     <Checkbox
                                         checked={field.value}
                                         onCheckedChange={field.onChange}
                                     />
                                 </FormControl>
                                 <div className="space-y-1 leading-none">
                                     <FormLabel>Es Dinero Líquido (Real)</FormLabel>
                                     <p className="text-sm text-muted-foreground">
                                         Marcar si esta cuenta representa dinero en efectivo o en banco (ej. Nequi, Caja, Bancolombia). Dejar sin marcar para Cuentas por Cobrar/Pagar.
                                     </p>
                                 </div>
                             </FormItem>
                        )} />
                        <div className="grid grid-cols-2 gap-4">
                             <FormField name="initialBalance" control={form.control} render={({ field }) => (
                                <FormItem><FormLabel>Saldo Base Inicial</FormLabel><FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(Number(e.target.value))} required /></FormControl></FormItem>
                            )} />
                            <FormField name="currency" control={form.control} render={({ field }) => (
                                <FormItem><FormLabel>Moneda</FormLabel><FormControl><Input {...field} required /></FormControl></FormItem>
                            )} />
                        </div>
                        <DialogFooter className="gap-2 sm:justify-between">
                            {!isNew && onDelete ? (
                                <Button
                                    type="button"
                                    variant="destructive"
                                    size="sm"
                                    disabled={isSaving}
                                    onClick={() => {
                                        onOpenChange(false);
                                        onDelete(item);
                                    }}
                                >
                                    <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Eliminar
                                </Button>
                            ) : <div />}
                            <div className="flex gap-2 justify-end">
                                <Button type="button" variant="ghost" disabled={isSaving} onClick={() => onOpenChange(false)}>Cancelar</Button>
                                <Button type="submit" disabled={isSaving}>{isSaving ? 'Guardando...' : 'Guardar'}</Button>
                            </div>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// Category Form Dialog
export function CategoryFormDialog({ isOpen, onOpenChange, onSave, onDelete, item }: any) {
    const isNew = !item;
    const [isSaving, setIsSaving] = useState(false);

    const buildDefaults = () => item ? {
        id: item.id,
        name: item.name || '',
        type: item.type || 'EXPENSE',
        color: item.color || '#64748b',
        cashflowImpact: item.cashflowImpact || (item.type === 'INCOME' ? 'positive' : 'negative'),
        categoryNature: item.categoryNature || 'operative_expense',
    } : {
        id: crypto.randomUUID(),
        name: '',
        type: 'EXPENSE',
        color: '#64748b',
        cashflowImpact: 'negative',
        categoryNature: 'operative_expense',
    };

    const form = useForm({
        defaultValues: buildDefaults(),
    });

    useEffect(() => {
        if (isOpen) {
            form.reset(buildDefaults());
            setIsSaving(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, item]);

    const handleFormSubmit = async (data: any) => {
        try {
            setIsSaving(true);
            await onSave(data);
            onOpenChange(false);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{isNew ? 'Nueva Categoría' : 'Editar Categoría'}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(handleFormSubmit)} className="space-y-4">
                        <FormField name="name" control={form.control} render={({ field }) => (
                            <FormItem><FormLabel>Nombre</FormLabel><FormControl><Input {...field} required /></FormControl></FormItem>
                        )} />
                        <FormField name="type" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Tipo</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="INCOME">Ingreso</SelectItem>
                                        <SelectItem value="EXPENSE">Gasto</SelectItem>
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )} />
                        <FormField name="color" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Color Distintivo</FormLabel>
                                <div className="flex gap-2 items-center">
                                    <FormControl><Input type="color" {...field} className="w-12 h-10 p-1" /></FormControl>
                                    <Input type="text" value={field.value} onChange={field.onChange} className="flex-1 uppercase font-mono text-sm" />
                                </div>
                            </FormItem>
                        )} />
                        {form.watch("type") === 'EXPENSE' && (
                            <FormField name="categoryNature" control={form.control} render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Naturaleza del Gasto</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl><SelectTrigger><SelectValue placeholder="Seleccione..."/></SelectTrigger></FormControl>
                                        <SelectContent>
                                            <SelectItem value="direct_cost">Costo Directo (Ligado a Servicio)</SelectItem>
                                            <SelectItem value="operative_expense">Gasto Operativo (Ej. Arriendo, Fijos)</SelectItem>
                                            <SelectItem value="non_operative">Gasto No Operativo (Ej. Intereses, Multas)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </FormItem>
                            )} />
                        )}
                        <FormField name="cashflowImpact" control={form.control} render={({ field }) => (
                            <FormItem>
                                <FormLabel>Impacto en Flujo de Caja</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl><SelectTrigger><SelectValue placeholder="Seleccione..."/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        <SelectItem value="positive">Positivo (Suma dinero real al banco)</SelectItem>
                                        <SelectItem value="negative">Negativo (Resta dinero real del banco)</SelectItem>
                                        <SelectItem value="neutral">Neutral (Técnico/No mueve dinero hoy)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </FormItem>
                        )} />
                        <DialogFooter className="gap-2 sm:justify-between">
                            {!isNew && onDelete ? (
                                <Button
                                    type="button"
                                    variant="destructive"
                                    size="sm"
                                    disabled={isSaving}
                                    onClick={() => {
                                        onOpenChange(false);
                                        onDelete(item);
                                    }}
                                >
                                    <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Eliminar
                                </Button>
                            ) : <div />}
                            <div className="flex gap-2 justify-end">
                                <Button type="button" variant="ghost" disabled={isSaving} onClick={() => onOpenChange(false)}>Cancelar</Button>
                                <Button type="submit" disabled={isSaving}>{isSaving ? 'Guardando...' : 'Guardar'}</Button>
                            </div>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}