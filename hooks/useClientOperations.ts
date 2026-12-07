import { useState } from 'react';
import { useAppStore } from '../lib/store';
import { useToast } from './use-toast';
import { clientSchema } from '../lib/schemas';
import { gasClient } from '../lib/api/gasClient';
import { ClientWithMultiple, Client, Advisor } from '../lib/types';

export const useClientOperations = () => {
  const {
    clients,
    clientsLite,
    advisors,
    isAuthenticated,
    addClient,
    updateClient,
    removeClient,
    setClients,
    setAdvisors,
    loadClientsLite,
    saveMasterCollectionToGas,
  } = useAppStore();

  const { toast } = useToast();
  const [isMutating, setIsMutating] = useState(false);

  /**
   * Guarda un cliente (Creación, Edición o Importación Masiva CSV).
   * Sincroniza directamente con CFBND_CRM_DB en Google Sheets cuando hay sesión activa.
   */
  const saveClient = async (saveData: ClientWithMultiple): Promise<boolean> => {
    setIsMutating(true);
    try {
      // CASO 1: Importación Masiva (CSV)
      if (saveData.addMultiple) {
        const baseClients =
          clientsLite.length > 0
            ? (clientsLite as unknown as Client[])
            : clients;
        const { updatedClients, updatedAdvisors } = saveData.addMultiple(baseClients, advisors);

        if (isAuthenticated) {
          // Sincronizar nuevos asesores si surgieron del CSV
          if (updatedAdvisors.length !== advisors.length) {
            await saveMasterCollectionToGas('advisors', updatedAdvisors);
          }

          // Subir en bloques de 250 registros para evitar timeouts de GAS
          let inserted = 0;
          let updated = 0;
          const chunkSize = 250;
          for (let i = 0; i < updatedClients.length; i += chunkSize) {
            const chunk = updatedClients.slice(i, i + chunkSize);
            const res = await gasClient.clientsBulkUpsert(chunk, true);
            inserted += res.inserted;
            updated += res.updated;
          }

          setAdvisors(updatedAdvisors);
          await loadClientsLite(true).catch(() => {});
          toast({
            title: 'Importación sincronizada en Sheets',
            description: `Agregados: ${inserted} · Actualizados: ${updated} en CFBND_CRM_DB.`,
          });
          return true;
        }

        setClients(updatedClients);
        setAdvisors(updatedAdvisors);
        toast({
          title: 'Importación completada',
          description: `${Math.max(0, updatedClients.length - clients.length)} nuevos registros procesados.`,
        });
        return true;
      }

      // CASO 2: Cliente Individual (Crear/Editar)
      const clientData = saveData.client;
      const validationResult = clientSchema.safeParse(clientData);
      if (!validationResult.success) {
        const errorMessage = validationResult.error.issues[0]?.message || 'Datos inválidos';
        toast({
          variant: 'destructive',
          title: 'Error de validación',
          description: errorMessage,
        });
        return false;
      }

      // Validación de unicidad de documento usando el índice ligero completo (o store local)
      const referencePool = clientsLite.length > 0 ? clientsLite : clients;
      const originalClient = referencePool.find((c) => String(c.id) === String(clientData.id));
      let shouldCheckDuplicate = true;
      if (originalClient) {
        if (String(originalClient.documentId).trim() === String(clientData.documentId).trim()) {
          shouldCheckDuplicate = false;
        }
      }

      if (shouldCheckDuplicate && clientData.documentId) {
        const duplicate = referencePool.find((c) => {
          const sameDoc = String(c.documentId).trim() === String(clientData.documentId).trim();
          const isSelf = c.id && clientData.id && String(c.id) === String(clientData.id);
          return sameDoc && !isSelf;
        });

        if (duplicate) {
          toast({
            variant: 'destructive',
            title: 'Documento duplicado',
            description: `El documento ${clientData.documentId} ya pertenece a ${duplicate.fullName}.`,
          });
          return false;
        }
      }

      if (isAuthenticated) {
        const res = await gasClient.clientUpsert(clientData);
        const persisted = res.client;

        const existsLocal = clients.some((c) => String(c.id) === String(persisted.id));
        if (existsLocal) {
          updateClient(persisted);
        } else {
          addClient(persisted);
        }

        await loadClientsLite(true).catch(() => {});

        toast({
          title: res.action === 'updated' ? 'Cliente actualizado en Sheets' : 'Cliente registrado en Sheets',
          description: `${persisted.fullName} se guardó correctamente en CFBND_CRM_DB.`,
        });
        return true;
      }

      // Fallback offline / local
      const exists = clients.some((c) => String(c.id) === String(clientData.id));
      if (exists) {
        updateClient(clientData);
        toast({
          title: 'Datos actualizados',
          description: `Se guardaron los cambios para ${clientData.fullName}.`,
        });
      } else {
        addClient(clientData);
        toast({
          title: 'Cliente registrado',
          description: `${clientData.fullName} ha sido añadido exitosamente.`,
        });
      }
      return true;
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Error guardando cliente',
        description: error instanceof Error ? error.message : 'No se pudieron guardar los cambios.',
      });
      return false;
    } finally {
      setIsMutating(false);
    }
  };

  /**
   * Elimina un cliente (soft-delete en Google Sheets + limpieza local).
   */
  const deleteClient = async (clientId: string, clientName?: string): Promise<boolean> => {
    setIsMutating(true);
    try {
      const targetName =
        clientName ||
        clientsLite.find((c) => c.id === clientId)?.fullName ||
        clients.find((c) => c.id === clientId)?.fullName ||
        'el cliente';

      if (isAuthenticated) {
        await gasClient.clientDelete(clientId);
        removeClient(clientId);
        await loadClientsLite(true).catch(() => {});
        toast({
          title: 'Cliente eliminado',
          description: `${targetName} fue archivado correctamente en Google Sheets.`,
        });
        return true;
      }

      removeClient(clientId);
      toast({
        title: 'Cliente eliminado',
        description: `Se ha eliminado a ${targetName} de la base de datos.`,
      });
      return true;
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'No se pudo eliminar',
        description: error instanceof Error ? error.message : 'Error al eliminar el cliente.',
      });
      return false;
    } finally {
      setIsMutating(false);
    }
  };

  /**
   * Edita / repara un registro preservando su ID original para mantener el historial de facturas y LTV.
   */
  const repairClient = async (oldClientId: string, newClientData: Client): Promise<boolean> => {
    setIsMutating(true);
    try {
      const validationResult = clientSchema.safeParse(newClientData);
      if (!validationResult.success) {
        const errorMessage = validationResult.error.issues[0]?.message || 'Datos inválidos';
        toast({ variant: 'destructive', title: 'No se pudo actualizar', description: errorMessage });
        return false;
      }

      const cleanClient: Client = {
        ...newClientData,
        id: oldClientId || crypto.randomUUID(),
        contractedServices: newClientData.contractedServices || [],
        beneficiaries: newClientData.beneficiaries || [],
        credentials: newClientData.credentials || [],
      };

      if (isAuthenticated) {
        const res = await gasClient.clientUpsert(cleanClient);
        const persisted = res.client;
        const existsLocal = clients.some((c) => String(c.id) === String(persisted.id));
        if (existsLocal) {
          updateClient(persisted);
        } else {
          addClient(persisted);
        }
        await loadClientsLite(true).catch(() => {});
        toast({
          title: 'Registro actualizado en Sheets',
          description: `Los datos de ${persisted.fullName} se actualizaron preservando su historial.`,
        });
        return true;
      }

      updateClient(cleanClient);
      toast({
        title: 'Registro actualizado',
        description: `Se guardaron los datos corregidos para ${cleanClient.fullName}.`,
      });
      return true;
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Error actualizando cliente',
        description: error instanceof Error ? error.message : 'No se pudo actualizar el registro.',
      });
      return false;
    } finally {
      setIsMutating(false);
    }
  };

  const syncAdvisorsToSheets = async (newAdvisors: Advisor[]) => {
    setAdvisors(newAdvisors);
    if (isAuthenticated) {
      await saveMasterCollectionToGas('advisors', newAdvisors);
    }
  };

  return {
    saveClient,
    deleteClient,
    repairClient,
    syncAdvisorsToSheets,
    isMutating,
  };
};
