import { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  CloudUpload,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Shield,
  ShieldOff,
  Sparkles,
  Table2,
  Wifi,
} from 'lucide-react';
import { useAppStore } from '../../lib/store';
import {
  extractSpreadsheetId,
  gasClient,
  isSafeGoogleSheetUrl,
} from '../../lib/api/gasClient';
import type { AccessTokenMeta, GasUserRole, ShardRecord } from '../../lib/api/types';
import { useToast } from '../../hooks/use-toast';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/Shared';

const ROLE_LABELS: Record<GasUserRole, string> = {
  ADMIN: 'Administrador',
  OPERATOR: 'Operador',
  VIEWER: 'Solo lectura',
};

const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
};

export const SheetsDatabaseTab = () => {
  const { toast } = useToast();
  const {
    authSession,
    shards,
    autoCreateConfigured,
    autoCreateYearShard,
    syncStatus,
    lastSyncedAt,
    syncError,
    syncMastersFromGas,
    refreshShards,
    updateGlobalConfigInGas,
    catalogServices,
    advisors,
    entities,
    accounts,
    categories,
    clients,
  } = useAppStore();

  const isAdmin = authSession?.role === 'ADMIN';

  const [isTestingHealth, setIsTestingHealth] = useState(false);
  const [healthLatency, setHealthLatency] = useState<number | null>(null);
  const [isRefreshingShards, setIsRefreshingShards] = useState(false);
  const [isTogglingAutoYear, setIsTogglingAutoYear] = useState(false);

  // Modal: Crear Año Automáticamente
  const suggestedNextYear = useMemo(() => {
    const financeYears = shards
      .filter((s) => s.domain === 'FINANCE' && typeof s.year === 'number')
      .map((s) => s.year as number);
    const maxYear = financeYears.length > 0 ? Math.max(...financeYears) : new Date().getFullYear();
    return maxYear + 1;
  }, [shards]);

  const [isCreateYearOpen, setIsCreateYearOpen] = useState(false);
  const [newYearValue, setNewYearValue] = useState(String(suggestedNextYear));
  const [isCreatingYear, setIsCreatingYear] = useState(false);

  // Modal: Vincular Sheet Manualmente
  const [isLinkManualOpen, setIsLinkManualOpen] = useState(false);
  const [manualDomain, setManualDomain] = useState<'FINANCE' | 'CRM'>('FINANCE');
  const [manualYear, setManualYear] = useState(String(suggestedNextYear));
  const [manualSheetInput, setManualSheetInput] = useState('');
  const [isLinkingManual, setIsLinkingManual] = useState(false);

  // Gestión de Tokens (solo ADMIN)
  const [tokens, setTokens] = useState<AccessTokenMeta[]>([]);
  const [isLoadingTokens, setIsLoadingTokens] = useState(false);
  const [isNewTokenOpen, setIsNewTokenOpen] = useState(false);
  const [tokenLabel, setTokenLabel] = useState('');
  const [tokenRole, setTokenRole] = useState<GasUserRole>('OPERATOR');
  const [tokenExpiresAt, setTokenExpiresAt] = useState('');
  const [isCreatingToken, setIsCreatingToken] = useState(false);
  const [createdRawToken, setCreatedRawToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [tokenToRevoke, setTokenToRevoke] = useState<AccessTokenMeta | null>(null);
  const [isRevokingToken, setIsRevokingToken] = useState(false);

  // Migración local -> Google Sheets
  const [isMigratingMasters, setIsMigratingMasters] = useState(false);
  const [isMigratingClients, setIsMigratingClients] = useState(false);

  useEffect(() => {
    setNewYearValue(String(suggestedNextYear));
    setManualYear(String(suggestedNextYear));
  }, [suggestedNextYear]);

  useEffect(() => {
    if (shards.length === 0) {
      refreshShards().catch(() => {});
    }
    if (isAdmin) {
      loadTokens();
    }
  }, [isAdmin]);

  const loadTokens = async () => {
    setIsLoadingTokens(true);
    try {
      const list = await gasClient.tokensList();
      setTokens(list);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'No se pudieron cargar los tokens',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
      });
    } finally {
      setIsLoadingTokens(false);
    }
  };

  const handleTestHealth = async () => {
    setIsTestingHealth(true);
    try {
      const res = await gasClient.checkHealth();
      setHealthLatency(res.latencyMs);
      toast({
        title: 'Conexión verificada',
        description: `Servicio activo (v${res.health.version}) en ${res.latencyMs} ms.`,
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error de conexión',
        description: err instanceof Error ? err.message : 'No se pudo contactar Apps Script.',
      });
    } finally {
      setIsTestingHealth(false);
    }
  };

  const handleForceSyncMasters = async () => {
    setIsRefreshingShards(true);
    try {
      await syncMastersFromGas(true);
      toast({
        title: 'Sincronización completada',
        description: 'Catálogos maestros y registro de archivos actualizados desde Google Sheets.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error al sincronizar',
        description: err instanceof Error ? err.message : 'No se pudo actualizar desde Google Sheets.',
      });
    } finally {
      setIsRefreshingShards(false);
    }
  };

  const handleToggleAutoYear = async (checked: boolean) => {
    setIsTogglingAutoYear(true);
    try {
      await updateGlobalConfigInGas({ autoCreateYearShard: checked });
      toast({
        title: checked ? 'Creación anual automática activada' : 'Creación anual automática pausada',
        description: checked
          ? 'Se generará un nuevo archivo anual automáticamente al cambiar de año o registrar movimientos.'
          : 'Deberás crear o vincular cada año nuevo manualmente desde este panel.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar la preferencia',
        description: err instanceof Error ? err.message : 'Intenta de nuevo.',
      });
    } finally {
      setIsTogglingAutoYear(false);
    }
  };

  const handleCreateYearShard = async () => {
    const yearNum = Number.parseInt(newYearValue, 10);
    if (!Number.isFinite(yearNum) || yearNum < 2020 || yearNum > 2100) {
      toast({ variant: 'destructive', title: 'Año inválido', description: 'Ingresa un año entre 2020 y 2100.' });
      return;
    }

    setIsCreatingYear(true);
    try {
      const created = await gasClient.shardsCreateYear(yearNum);
      await refreshShards();
      setIsCreateYearOpen(false);
      toast({
        title: `Archivo ${created.shardKey} creado`,
        description: 'Clonado desde TEMPLATE_FINANCE con arrastre de saldos iniciales.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'No se pudo crear el año financiero',
        description: err instanceof Error ? err.message : 'Verifica TEMPLATE_FINANCE_ID y FINANCE_FOLDER_ID.',
      });
    } finally {
      setIsCreatingYear(false);
    }
  };

  const handleLinkManualShard = async () => {
    const extractedId = extractSpreadsheetId(manualSheetInput);
    if (!extractedId || extractedId.length < 15) {
      toast({
        variant: 'destructive',
        title: 'ID de Google Sheet inválido',
        description: 'Pega el enlace completo o el ID del documento de Google Sheets.',
      });
      return;
    }

    const yearNum = manualDomain === 'FINANCE' ? Number.parseInt(manualYear, 10) : undefined;
    if (manualDomain === 'FINANCE' && (!yearNum || yearNum < 2020 || yearNum > 2100)) {
      toast({ variant: 'destructive', title: 'Año inválido', description: 'Ingresa un año válido.' });
      return;
    }

    setIsLinkingManual(true);
    try {
      const linked = await gasClient.shardsLinkManual({
        domain: manualDomain,
        year: yearNum,
        spreadsheetId: extractedId,
      });
      await refreshShards();
      setIsLinkManualOpen(false);
      setManualSheetInput('');
      toast({
        title: `Archivo ${linked.shardKey} vinculado`,
        description: 'Pestañas verificadas y registradas en Registry_Shards.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error al vincular Sheet',
        description: err instanceof Error ? err.message : 'Verifica permisos de acceso al documento.',
      });
    } finally {
      setIsLinkingManual(false);
    }
  };

  const handleCreateToken = async () => {
    if (!tokenLabel.trim()) {
      toast({ variant: 'destructive', title: 'Etiqueta requerida', description: 'Indica a quién pertenece este acceso.' });
      return;
    }
    setIsCreatingToken(true);
    try {
      const res = await gasClient.tokenCreate({
        label: tokenLabel.trim(),
        role: tokenRole,
        expiresAt: tokenExpiresAt ? new Date(`${tokenExpiresAt}T23:59:59`).toISOString() : '',
      });
      setCreatedRawToken(res.rawToken);
      setCopiedToken(false);
      setTokenLabel('');
      setTokenExpiresAt('');
      await loadTokens();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error generando token',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
      });
    } finally {
      setIsCreatingToken(false);
    }
  };

  const handleConfirmRevokeToken = async () => {
    if (!tokenToRevoke) return;
    setIsRevokingToken(true);
    try {
      await gasClient.tokenRevoke(tokenToRevoke.tokenId);
      setTokenToRevoke(null);
      await loadTokens();
      toast({
        title: 'Token revocado',
        description: `El acceso "${tokenToRevoke.label}" fue desactivado de inmediato.`,
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'No se pudo revocar el token',
        description: err instanceof Error ? err.message : 'Intenta de nuevo.',
      });
    } finally {
      setIsRevokingToken(false);
    }
  };

  const handlePushLocalMasters = async () => {
    setIsMigratingMasters(true);
    try {
      const tasks: Promise<unknown>[] = [];
      if (catalogServices.length > 0) tasks.push(gasClient.masterBulkUpsert('catalogServices', catalogServices));
      if (advisors.length > 0) tasks.push(gasClient.masterBulkUpsert('advisors', advisors));
      if (entities.length > 0) tasks.push(gasClient.masterBulkUpsert('entities', entities));
      if (accounts.length > 0) tasks.push(gasClient.masterBulkUpsert('accounts', accounts));
      if (categories.length > 0) tasks.push(gasClient.masterBulkUpsert('categories', categories));

      await Promise.all(tasks);
      await syncMastersFromGas(true);
      toast({
        title: 'Catálogos sincronizados',
        description: 'Servicios, asesores, entidades, cuentas y categorías locales subidos a Google Sheets.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error subiendo catálogos',
        description: err instanceof Error ? err.message : 'Revisa la conexión e intenta nuevamente.',
      });
    } finally {
      setIsMigratingMasters(false);
    }
  };

  const handlePushLocalClients = async () => {
    if (clients.length === 0) {
      toast({ title: 'Sin clientes locales', description: 'No hay clientes pendientes en el navegador.' });
      return;
    }
    setIsMigratingClients(true);
    try {
      let inserted = 0;
      let updated = 0;
      const chunkSize = 250;
      for (let i = 0; i < clients.length; i += chunkSize) {
        const chunk = clients.slice(i, i + chunkSize);
        const res = await gasClient.clientsBulkUpsert(chunk, true);
        inserted += res.inserted;
        updated += res.updated;
      }
      await refreshShards();
      toast({
        title: 'Clientes migrados a Sheets',
        description: `${inserted} nuevos y ${updated} actualizados en CFBND_CRM_DB.`,
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Error migrando clientes',
        description: err instanceof Error ? err.message : 'Intenta nuevamente.',
      });
    } finally {
      setIsMigratingClients(false);
    }
  };

  const renderShardOriginLabel = (shard: ShardRecord) => {
    if (shard.origin === 'AUTO') return 'Automático';
    if (shard.origin === 'MANUAL_CODE') return 'Manual (Código)';
    return 'Manual';
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-top-2 duration-500">
      {/* 1. Estado de Conexión y Sincronización */}
      <Card className="border-primary/20 shadow-lg">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5">
          <div className="space-y-1">
            <CardTitle className="text-xl flex items-center gap-2">
              <Table2 className="w-5 h-5 text-primary" />
              Conexión con Google Sheets
            </CardTitle>
            <CardDescription>
              Sesión activa como{' '}
              <span className="font-semibold text-foreground">{authSession?.label || 'Usuario'}</span> (
              {authSession ? ROLE_LABELS[authSession.role] : '—'})
              {lastSyncedAt ? ` · Última sincronización: ${formatDateTime(lastSyncedAt)}` : ''}
              {healthLatency !== null ? ` · Respuesta: ${healthLatency} ms` : ''}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl"
              onClick={handleTestHealth}
              disabled={isTestingHealth}
            >
              {isTestingHealth ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wifi className="w-4 h-4 mr-2" />}
              Probar conexión
            </Button>
            <Button
              size="sm"
              className="rounded-xl"
              onClick={handleForceSyncMasters}
              disabled={isRefreshingShards || syncStatus === 'syncing'}
            >
              {isRefreshingShards || syncStatus === 'syncing' ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-2" />
              )}
              Sincronizar ahora
            </Button>
          </div>
        </CardHeader>
        {syncError && (
          <CardContent className="pt-0">
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
              {syncError}
            </div>
          </CardContent>
        )}
      </Card>

      {/* 2. Registro de Archivos (Shards CRM + Finanzas Anuales) */}
      <Card className="border-border/80 shadow-lg">
        <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4">
          <div className="space-y-1">
            <CardTitle className="text-xl">Archivos de Base de Datos (Shards)</CardTitle>
            <CardDescription>
              Centraliza el CRM y añade un archivo nuevo cada año para mantener las finanzas rápidas a gran escala.
            </CardDescription>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl"
                onClick={() => setIsLinkManualOpen(true)}
              >
                <Link2 className="w-4 h-4 mr-2" />
                Vincular Sheet Manual
              </Button>
              <Button
                size="sm"
                className="rounded-xl"
                onClick={() => setIsCreateYearOpen(true)}
              >
                <CalendarPlus className="w-4 h-4 mr-2" />
                Crear Año Automático
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-5">
          {isAdmin && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-muted/40 border border-border/60">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Aprovisionamiento automático por cambio de año
                </p>
                <p className="text-xs text-muted-foreground">
                  Clona <code className="font-mono text-foreground">TEMPLATE_FINANCE</code> automáticamente al registrar
                  movimientos en un nuevo año o al cierre de diciembre.
                  {!autoCreateConfigured && (
                    <span className="text-amber-600 dark:text-amber-400 font-medium ml-1">
                      (Verifica TEMPLATE_FINANCE_ID y FINANCE_FOLDER_ID en 01_Config.gs)
                    </span>
                  )}
                </p>
              </div>
              <Switch
                checked={autoCreateYearShard}
                disabled={isTogglingAutoYear}
                onCheckedChange={handleToggleAutoYear}
              />
            </div>
          )}

          <div className="rounded-2xl border border-border/60 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead>Archivo / Shard</TableHead>
                  <TableHead>Dominio</TableHead>
                  <TableHead>Origen</TableHead>
                  <TableHead className="text-right">Registros</TableHead>
                  <TableHead>Actualizado</TableHead>
                  <TableHead className="text-right">Hoja</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shards.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground text-sm">
                      No hay archivos cargados todavía. Pulsa &ldquo;Sincronizar ahora&rdquo; para consultar Registry_Shards.
                    </TableCell>
                  </TableRow>
                ) : (
                  shards.map((shard) => {
                    const count = shard.domain === 'FINANCE' ? shard.txCount : shard.rowCount;
                    return (
                      <TableRow key={shard.shardKey}>
                        <TableCell className="font-mono text-xs font-semibold text-foreground">
                          {shard.shardKey}
                        </TableCell>
                        <TableCell className="text-sm">
                          {shard.domain === 'FINANCE'
                            ? `Finanzas ${shard.year ?? ''}`
                            : 'CRM Clientes'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {renderShardOriginLabel(shard)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums font-medium">
                          {count.toLocaleString('es-CO')}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {formatDateTime(shard.updatedAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          {isSafeGoogleSheetUrl(shard.spreadsheetUrl) ? (
                            <a
                              href={shard.spreadsheetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              Abrir <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* 3. Migración puntual de datos locales -> Sheets (Solo ADMIN) */}
      {isAdmin && (
        <Card className="border-border/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <CloudUpload className="w-5 h-5 text-primary" />
              Subir Datos Locales a Google Sheets
            </CardTitle>
            <CardDescription>
              Si tenías catálogos o clientes guardados en este navegador antes de activar Sheets, súbelos en lote sin duplicar.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="rounded-xl"
              onClick={handlePushLocalMasters}
              disabled={isMigratingMasters}
            >
              {isMigratingMasters ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4 mr-2" />
              )}
              Subir Maestros ({catalogServices.length} serv · {advisors.length} asesores · {accounts.length} cuentas)
            </Button>
            <Button
              variant="outline"
              className="rounded-xl"
              onClick={handlePushLocalClients}
              disabled={isMigratingClients || clients.length === 0}
            >
              {isMigratingClients ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4 mr-2" />
              )}
              Subir Clientes Locales ({clients.length})
            </Button>
          </CardContent>
        </Card>
      )}

      {/* 4. Gestión de Tokens de Acceso (Solo ADMIN) */}
      {isAdmin && (
        <Card className="border-border/80 shadow-lg">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4">
            <div className="space-y-1">
              <CardTitle className="text-xl flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-primary" />
                Tokens de Acceso
              </CardTitle>
              <CardDescription>
                Emite credenciales por rol (Administrador, Operador o Solo lectura) y revoca accesos al instante.
              </CardDescription>
            </div>
            <Button
              size="sm"
              className="rounded-xl"
              onClick={() => {
                setCreatedRawToken(null);
                setIsNewTokenOpen(true);
              }}
            >
              <Shield className="w-4 h-4 mr-2" />
              Generar Nuevo Token
            </Button>
          </CardHeader>
          <CardContent>
            <div className="rounded-2xl border border-border/60 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead>Etiqueta</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Último uso</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingTokens ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-sm text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                        Cargando tokens...
                      </TableCell>
                    </TableRow>
                  ) : tokens.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-sm text-muted-foreground">
                        No se encontraron tokens registrados.
                      </TableCell>
                    </TableRow>
                  ) : (
                    tokens.map((tok) => {
                      const isCurrent = tok.tokenId === authSession?.tokenId;
                      return (
                        <TableRow key={tok.tokenId}>
                          <TableCell className="font-medium text-sm">
                            {tok.label}
                            {isCurrent && (
                              <span className="ml-2 text-xs text-primary font-semibold">(Sesión actual)</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-medium">{ROLE_LABELS[tok.role] || tok.role}</TableCell>
                          <TableCell className="text-xs">
                            <span
                              className={
                                tok.active
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-muted-foreground line-through'
                              }
                            >
                              {tok.active ? 'Activo' : 'Revocado'}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {formatDateTime(tok.lastUsedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            {tok.active && !isCurrent ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8"
                                onClick={() => setTokenToRevoke(tok)}
                              >
                                <ShieldOff className="w-3.5 h-3.5 mr-1.5" />
                                Revocar
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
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

      {/* Dialog: Crear Año Automático */}
      <Dialog open={isCreateYearOpen} onOpenChange={setIsCreateYearOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Crear Año Financiero Automáticamente</DialogTitle>
            <DialogDescription>
              Clona <code className="font-mono text-foreground">TEMPLATE_FINANCE</code> en tu carpeta de finanzas,
              arrastra los saldos finales del año anterior y lo registra en la plataforma.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="space-y-2">
              <Label htmlFor="auto-year">Año fiscal</Label>
              <Input
                id="auto-year"
                type="number"
                min={2020}
                max={2100}
                value={newYearValue}
                onChange={(e) => setNewYearValue(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setIsCreateYearOpen(false)} disabled={isCreatingYear}>
              Cancelar
            </Button>
            <Button onClick={handleCreateYearShard} disabled={isCreatingYear}>
              {isCreatingYear && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Crear CFBND_FINANCE_{newYearValue || 'YYYY'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Vincular Sheet Manualmente */}
      <Dialog open={isLinkManualOpen} onOpenChange={setIsLinkManualOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Vincular Google Sheet Existente</DialogTitle>
            <DialogDescription>
              Registra un archivo creado manualmente. Apps Script verificará permisos y creará las pestañas que falten.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Dominio</Label>
                <Select value={manualDomain} onValueChange={(v: 'FINANCE' | 'CRM') => setManualDomain(v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona dominio" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FINANCE">Finanzas (Anual)</SelectItem>
                    <SelectItem value="CRM">CRM Clientes (Principal)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {manualDomain === 'FINANCE' && (
                <div className="space-y-2">
                  <Label htmlFor="manual-year">Año fiscal</Label>
                  <Input
                    id="manual-year"
                    type="number"
                    min={2020}
                    max={2100}
                    value={manualYear}
                    onChange={(e) => setManualYear(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-sheet-id">URL o ID del Google Sheet</Label>
              <Input
                id="manual-sheet-id"
                placeholder="https://docs.google.com/spreadsheets/d/1abc.../edit"
                value={manualSheetInput}
                onChange={(e) => setManualSheetInput(e.target.value)}
                className="font-mono text-xs"
              />
              {manualSheetInput.trim() && (
                <p className="text-xs text-muted-foreground">
                  ID detectado:{' '}
                  <code className="font-mono text-foreground">{extractSpreadsheetId(manualSheetInput)}</code>
                </p>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setIsLinkManualOpen(false)} disabled={isLinkingManual}>
              Cancelar
            </Button>
            <Button onClick={handleLinkManualShard} disabled={isLinkingManual}>
              {isLinkingManual && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Verificar y Vincular
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Generar Nuevo Token */}
      <Dialog open={isNewTokenOpen} onOpenChange={setIsNewTokenOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Generar Nuevo Token de Acceso</DialogTitle>
            <DialogDescription>
              {createdRawToken
                ? 'Copia este token ahora. Por seguridad solo se guarda su huella cifrada y no volverá a mostrarse.'
                : 'Define un nombre identificador y el nivel de permisos para el nuevo usuario.'}
            </DialogDescription>
          </DialogHeader>

          {createdRawToken ? (
            <div className="space-y-4 py-3">
              <div className="p-4 rounded-xl bg-muted border border-border font-mono text-xs break-all select-all">
                {createdRawToken}
              </div>
              <Button
                className="w-full"
                onClick={() => {
                  navigator.clipboard.writeText(createdRawToken).then(() => {
                    setCopiedToken(true);
                    toast({ title: 'Token copiado', description: 'Compártelo por un canal seguro.' });
                  });
                }}
              >
                {copiedToken ? <Check className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
                {copiedToken ? 'Copiado al portapapeles' : 'Copiar Token'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4 py-3">
              <div className="space-y-2">
                <Label htmlFor="tok-label">Nombre o etiqueta</Label>
                <Input
                  id="tok-label"
                  placeholder="Ej. Asesor Carolina"
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Rol</Label>
                <Select value={tokenRole} onValueChange={(v: GasUserRole) => setTokenRole(v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona rol" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OPERATOR">Operador (CRM y Finanzas)</SelectItem>
                    <SelectItem value="VIEWER">Solo lectura (Consultas y Reportes)</SelectItem>
                    <SelectItem value="ADMIN">Administrador (Acceso total)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tok-exp">Fecha de expiración (opcional)</Label>
                <Input
                  id="tok-exp"
                  type="date"
                  value={tokenExpiresAt}
                  onChange={(e) => setTokenExpiresAt(e.target.value)}
                />
              </div>
            </div>
          )}

          <Separator className="my-1" />
          <DialogFooter>
            {createdRawToken ? (
              <Button variant="outline" onClick={() => setIsNewTokenOpen(false)}>
                Cerrar
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => setIsNewTokenOpen(false)} disabled={isCreatingToken}>
                  Cancelar
                </Button>
                <Button onClick={handleCreateToken} disabled={isCreatingToken}>
                  {isCreatingToken && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Crear Token
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Confirmar revocación de token */}
      <Dialog open={Boolean(tokenToRevoke)} onOpenChange={(open: boolean) => !open && setTokenToRevoke(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Revocar Token de Acceso</DialogTitle>
            <DialogDescription>
              El acceso <strong>{tokenToRevoke?.label}</strong> dejará de funcionar de inmediato y no podrá reactivarse.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setTokenToRevoke(null)} disabled={isRevokingToken}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirmRevokeToken} disabled={isRevokingToken}>
              {isRevokingToken && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Revocar acceso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
