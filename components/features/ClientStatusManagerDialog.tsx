import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Input,
  Label,
  Badge,
  Switch,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Shared';
import {
  PlusCircle,
  Edit,
  Trash2,
  Check,
  X,
  RotateCcw,
  Loader2,
  ArrowUp,
  ArrowDown,
  Tag,
} from 'lucide-react';
import { useAppStore } from '@/lib/store';
import { useToast } from '@/hooks/use-toast';
import type { ClientStatusColor, ClientStatusConfig, ClientStatusGroup } from '@/lib/types';
import {
  CLIENT_STATUS_COLOR_OPTIONS,
  CLIENT_STATUS_GROUP_OPTIONS,
  DEFAULT_CLIENT_STATUS_CONFIGS,
  getClientStatusBadgeVariant,
  slugifyStatusKey,
} from '@/lib/crm-states';

interface ClientStatusManagerDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  usageCounts?: Record<string, number>;
}

const getGroupLabel = (group?: ClientStatusGroup) =>
  CLIENT_STATUS_GROUP_OPTIONS.find((g) => g.value === group)?.label || 'Personalizado';

export function ClientStatusManagerDialog({
  isOpen,
  onOpenChange,
  usageCounts,
}: ClientStatusManagerDialogProps) {
  const { toast } = useToast();
  const {
    clientStatuses,
    clientsLite,
    clients: localClients,
    isAuthenticated,
    saveClientStatusesToGas,
  } = useAppStore();

  const [draft, setDraft] = useState<ClientStatusConfig[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState<ClientStatusColor>('blue');
  const [newGroup, setNewGroup] = useState<ClientStatusGroup>('custom');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editColor, setEditColor] = useState<ClientStatusColor>('gray');
  const [editGroup, setEditGroup] = useState<ClientStatusGroup>('custom');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(clientStatuses.map((s) => ({ ...s, active: s.active !== false })));
      setNewLabel('');
      setNewColor('blue');
      setNewGroup('custom');
      setEditingKey(null);
    }
  }, [isOpen, clientStatuses]);

  const effectiveUsageCounts = useMemo(() => {
    const counts: Record<string, number> = { ...(usageCounts || {}) };
    if (Object.keys(counts).length === 0) {
      const source = clientsLite.length > 0 ? clientsLite : localClients;
      source.forEach((c) => {
        if (c.serviceStatus) {
          counts[c.serviceStatus] = (counts[c.serviceStatus] || 0) + 1;
        }
      });
    }
    return counts;
  }, [usageCounts, clientsLite, localClients]);

  const getUsageCount = (status: ClientStatusConfig) => {
    return (
      (effectiveUsageCounts[status.key] || 0) +
      (status.label !== status.key ? effectiveUsageCounts[status.label] || 0 : 0)
    );
  };

  const handleAddStatus = () => {
    const trimmed = newLabel.trim();
    if (!trimmed) {
      toast({
        variant: 'destructive',
        title: 'Nombre requerido',
        description: 'Escribe el nombre visible del nuevo estado.',
      });
      return;
    }

    const duplicate = draft.some((s) => s.label.toLowerCase() === trimmed.toLowerCase());
    if (duplicate) {
      toast({
        variant: 'destructive',
        title: 'Estado duplicado',
        description: `Ya existe un estado llamado "${trimmed}".`,
      });
      return;
    }

    const key = slugifyStatusKey(
      trimmed,
      draft.map((s) => s.key)
    );

    setDraft((prev) => [
      ...prev,
      {
        key,
        label: trimmed,
        color: newColor,
        group: newGroup,
        active: true,
      },
    ]);
    setNewLabel('');
  };

  const startEdit = (status: ClientStatusConfig) => {
    setEditingKey(status.key);
    setEditLabel(status.label);
    setEditColor(status.color);
    setEditGroup(status.group || 'custom');
  };

  const confirmEdit = () => {
    if (!editingKey) return;
    const trimmed = editLabel.trim();
    if (!trimmed) {
      toast({
        variant: 'destructive',
        title: 'Nombre inválido',
        description: 'El nombre del estado no puede quedar vacío.',
      });
      return;
    }

    const duplicate = draft.some(
      (s) => s.key !== editingKey && s.label.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      toast({
        variant: 'destructive',
        title: 'Nombre duplicado',
        description: `Ya existe otro estado llamado "${trimmed}".`,
      });
      return;
    }

    setDraft((prev) =>
      prev.map((item) =>
        item.key === editingKey
          ? { ...item, label: trimmed, color: editColor, group: editGroup }
          : item
      )
    );
    setEditingKey(null);
  };

  const handleToggleActive = (key: string, nextActive: boolean) => {
    const activeCount = draft.filter((s) => s.active !== false).length;
    if (!nextActive && activeCount <= 1) {
      toast({
        variant: 'destructive',
        title: 'Mínimo un estado activo',
        description: 'Debe quedar al menos un estado visible para asignar a clientes.',
      });
      return;
    }
    setDraft((prev) =>
      prev.map((item) => (item.key === key ? { ...item, active: nextActive } : item))
    );
  };

  const handleDelete = (status: ClientStatusConfig) => {
    if (draft.length <= 1) {
      toast({
        variant: 'destructive',
        title: 'No se puede eliminar',
        description: 'Debe existir al menos un estado configurado.',
      });
      return;
    }

    const count = getUsageCount(status);
    if (count > 0) {
      toast({
        variant: 'destructive',
        title: 'Estado en uso',
        description: `${count} cliente(s) tienen este estado. Puedes ocultarlo con el interruptor en lugar de eliminarlo.`,
      });
      return;
    }

    setDraft((prev) => prev.filter((item) => item.key !== status.key));
    if (editingKey === status.key) setEditingKey(null);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleResetDefaults = () => {
    const existingKeys = new Set(DEFAULT_CLIENT_STATUS_CONFIGS.map((s) => s.key));
    // Preservar estados personalizados que estén en uso por clientes reales
    const customInUse = draft.filter((s) => !existingKeys.has(s.key) && getUsageCount(s) > 0);
    setDraft([
      ...DEFAULT_CLIENT_STATUS_CONFIGS.map((s) => ({ ...s, active: true })),
      ...customInUse,
    ]);
    setEditingKey(null);
    toast({
      title: 'Lista predeterminada cargada',
      description: 'Haz clic en Guardar para sincronizar los cambios.',
    });
  };

  const handleSave = async () => {
    if (draft.length === 0) return;
    const activeCount = draft.filter((s) => s.active !== false).length;
    if (activeCount === 0) {
      toast({
        variant: 'destructive',
        title: 'Activa al menos un estado',
        description: 'Debe haber al menos un estado visible.',
      });
      return;
    }

    setIsSaving(true);
    try {
      await saveClientStatusesToGas(draft);
      toast({
        title: isAuthenticated ? 'Estados sincronizados' : 'Estados guardados',
        description: isAuthenticated
          ? 'Los estados de cliente se actualizaron en Google Sheets.'
          : 'Los estados de cliente se guardaron localmente.',
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error sincronizando estados',
        description: err instanceof Error ? err.message : 'No se pudieron guardar los estados.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-5 sm:px-6 pt-5 pb-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl">
            <Tag className="w-5 h-5 text-primary" />
            Estados de Cliente
          </DialogTitle>
          <DialogDescription>
            Crea, edita, ordena u oculta los estados disponibles para tus clientes. Los cambios se sincronizan con Google Sheets.
          </DialogDescription>
        </DialogHeader>

        {/* Formulario rápido de creación */}
        <div className="px-5 sm:px-6 py-4 bg-muted/30 border-b shrink-0 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-5 space-y-1">
              <Label className="text-xs font-medium text-muted-foreground">Nuevo estado</Label>
              <Input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddStatus();
                  }
                }}
                placeholder="Ej: En revisión documental"
                className="h-10 bg-background"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <Label className="text-xs font-medium text-muted-foreground">Color</Label>
              <Select value={newColor} onValueChange={(v: ClientStatusColor) => setNewColor(v)}>
                <SelectTrigger className="h-10 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLIENT_STATUS_COLOR_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} displayLabel={opt.label}>
                      <span className="inline-flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${opt.dotClass}`} />
                        {opt.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs font-medium text-muted-foreground">Grupo</Label>
              <Select value={newGroup} onValueChange={(v: ClientStatusGroup) => setNewGroup(v)}>
                <SelectTrigger className="h-10 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLIENT_STATUS_GROUP_OPTIONS.map((g) => (
                    <SelectItem key={g.value} value={g.value}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Button type="button" onClick={handleAddStatus} className="w-full h-10">
                <PlusCircle className="w-4 h-4 mr-1.5" /> Agregar
              </Button>
            </div>
          </div>

          {newLabel.trim() && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Vista previa:</span>
              <Badge
                variant={getClientStatusBadgeVariant('__preview__', [
                  { key: '__preview__', label: newLabel.trim(), color: newColor },
                ])}
              >
                {newLabel.trim()}
              </Badge>
            </div>
          )}
        </div>

        {/* Lista de estados */}
        <ScrollArea className="flex-1 min-h-0 px-5 sm:px-6 py-4">
          <div className="space-y-2">
            {draft.map((status, index) => {
              const isEditing = editingKey === status.key;
              const usage = getUsageCount(status);
              const isActive = status.active !== false;

              if (isEditing) {
                return (
                  <div
                    key={status.key}
                    className="p-3.5 rounded-xl border border-primary/40 bg-primary/[0.04] space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5 space-y-1">
                        <Label className="text-xs text-muted-foreground">Nombre visible</Label>
                        <Input
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              confirmEdit();
                            }
                          }}
                          className="h-9 bg-background"
                          autoFocus
                        />
                      </div>
                      <div className="sm:col-span-4 space-y-1">
                        <Label className="text-xs text-muted-foreground">Color</Label>
                        <Select value={editColor} onValueChange={(v: ClientStatusColor) => setEditColor(v)}>
                          <SelectTrigger className="h-9 bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CLIENT_STATUS_COLOR_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} displayLabel={opt.label}>
                                <span className="inline-flex items-center gap-2">
                                  <span className={`w-2.5 h-2.5 rounded-full ${opt.dotClass}`} />
                                  {opt.label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="sm:col-span-3 space-y-1">
                        <Label className="text-xs text-muted-foreground">Grupo</Label>
                        <Select value={editGroup} onValueChange={(v: ClientStatusGroup) => setEditGroup(v)}>
                          <SelectTrigger className="h-9 bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CLIENT_STATUS_GROUP_OPTIONS.map((g) => (
                              <SelectItem key={g.value} value={g.value}>
                                {g.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-mono text-muted-foreground">
                        Clave interna: {status.key}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setEditingKey(null)}>
                          <X className="w-3.5 h-3.5 mr-1" /> Cancelar
                        </Button>
                        <Button type="button" size="sm" onClick={confirmEdit}>
                          <Check className="w-3.5 h-3.5 mr-1" /> Aplicar
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={status.key}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                    isActive ? 'bg-card border-border' : 'bg-muted/30 border-border/60 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 flex-wrap">
                    <Badge variant={getClientStatusBadgeVariant(status.key, draft)} className="shrink-0">
                      {status.label}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {getGroupLabel(status.group)}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground/70 hidden sm:inline">
                      ({status.key})
                    </span>
                    {usage > 0 && (
                      <span className="text-[11px] font-medium text-foreground bg-muted px-2 py-0.5 rounded-md tabular-nums">
                        {usage} {usage === 1 ? 'cliente' : 'clientes'}
                      </span>
                    )}
                    {!isActive && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                        Oculto
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div className="flex items-center gap-1.5 pr-1">
                      <span className="text-[11px] text-muted-foreground">Visible</span>
                      <Switch
                        checked={isActive}
                        onCheckedChange={(checked) => handleToggleActive(status.key, checked)}
                      />
                    </div>

                    <div className="flex items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        disabled={index === 0}
                        onClick={() => handleMove(index, -1)}
                        title="Subir"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground"
                        disabled={index === draft.length - 1}
                        onClick={() => handleMove(index, 1)}
                        title="Bajar"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => startEdit(status)}
                        title="Editar estado"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={`h-8 w-8 ${
                          usage > 0
                            ? 'text-muted-foreground/50 hover:text-muted-foreground'
                            : 'text-destructive hover:text-destructive'
                        }`}
                        onClick={() => handleDelete(status)}
                        title={
                          usage > 0
                            ? `En uso por ${usage} cliente(s): usa el interruptor para ocultarlo`
                            : 'Eliminar estado'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>

        <DialogFooter className="px-5 sm:px-6 py-4 border-t bg-muted/20 flex-col sm:flex-row sm:justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetDefaults}
            disabled={isSaving}
            className="text-muted-foreground hover:text-foreground justify-start sm:justify-center"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Restaurar predeterminados
          </Button>

          <div className="flex items-center gap-2 justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSaving}>
              {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isAuthenticated ? 'Guardar y Sincronizar' : 'Guardar Cambios'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
