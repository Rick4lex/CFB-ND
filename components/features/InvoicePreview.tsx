import type { Client } from '../../lib/types';
import { useAppStore } from '../../lib/store';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { KeyRound } from 'lucide-react';
import { Separator } from '../ui/Shared';
import {
  FacebookIcon,
  MailIcon,
  PhoneIcon,
  NequiIcon,
  DaviplataIcon,
  DaleIcon,
  EntidadHabilitadaIcon,
  BrebIcon,
} from './icons';

export interface AdditionalItem {
  id: number;
  description: string;
  value: number;
}

export interface InvoiceLineItem {
  name: string;
  price: number;
}

export interface GroupedServiceBucket {
  serviceLabel: string;
  unitPrice: number;
  totalPrice: number;
  members: string[];
}

interface InvoicePreviewProps {
  client: Client;
  additionalItems: AdditionalItem[];
  totalAmount: number;
  invoiceDate?: Date;
  groupSimilarServices?: boolean;
  forceExtendedLayout?: boolean;
  prefixContractedWithClientName?: boolean;
}

const formatCurrencyNumber = (amount: number) =>
  new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));

const formatSignedCurrencyNumber = (amount: number) => {
  const rounded = Math.round(amount || 0);
  if (rounded < 0) {
    return `- ${formatCurrencyNumber(Math.abs(rounded))}`;
  }
  return formatCurrencyNumber(rounded);
};

const normalizeGroupKey = (val: string) =>
  val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Separa un ítem tipo "NOMBRE BENEFICIARIO - SERVICIO" en { member, service }.
 * Usa la última aparición del separador para no romper nombres compuestos.
 */
function splitBeneficiaryAndService(description: string): { member: string; service: string } | null {
  const trimmed = description.trim();
  const separators = [' - ', ' — ', ' – ', ' · '];
  let bestIdx = -1;
  let bestSep = '';

  for (const sep of separators) {
    const idx = trimmed.lastIndexOf(sep);
    if (idx > bestIdx) {
      bestIdx = idx;
      bestSep = sep;
    }
  }

  if (bestIdx <= 0) return null;
  const member = trimmed.slice(0, bestIdx).trim();
  const service = trimmed.slice(bestIdx + bestSep.length).trim();
  if (!member || !service) return null;
  return { member, service };
}

/**
 * Agrupa ítems positivos que comparten exactamente el mismo servicio y valor unitario
 * (mínimo 2 ocurrencias), manteniendo ítems únicos y descuentos por separado.
 */
export function partitionInvoiceItems(items: InvoiceLineItem[]): {
  groupedServices: GroupedServiceBucket[];
  standalonePositive: InvoiceLineItem[];
  discounts: InvoiceLineItem[];
} {
  const positiveItems: InvoiceLineItem[] = [];
  const discounts: InvoiceLineItem[] = [];

  for (const item of items) {
    if (item.price < 0) {
      discounts.push(item);
    } else {
      positiveItems.push(item);
    }
  }

  type BucketAcc = {
    serviceLabel: string;
    unitPrice: number;
    entries: { member: string; original: InvoiceLineItem }[];
  };

  const buckets = new Map<string, BucketAcc>();
  const bucketOrder: string[] = [];

  for (const item of positiveItems) {
    const split = splitBeneficiaryAndService(item.name);
    const serviceLabel = split ? split.service : item.name.trim();
    const memberLabel = split ? split.member : item.name.trim();
    const key = `${normalizeGroupKey(serviceLabel)}::${Math.round(item.price)}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { serviceLabel, unitPrice: item.price, entries: [] };
      buckets.set(key, bucket);
      bucketOrder.push(key);
    }
    bucket.entries.push({ member: memberLabel, original: item });
  }

  const groupedServices: GroupedServiceBucket[] = [];
  const standalonePositive: InvoiceLineItem[] = [];

  for (const key of bucketOrder) {
    const bucket = buckets.get(key)!;
    if (bucket.entries.length >= 2) {
      groupedServices.push({
        serviceLabel: bucket.serviceLabel,
        unitPrice: bucket.unitPrice,
        totalPrice: bucket.entries.reduce((sum, e) => sum + e.original.price, 0),
        members: bucket.entries.map((e) => e.member),
      });
    } else {
      standalonePositive.push(bucket.entries[0].original);
    }
  }

  return { groupedServices, standalonePositive, discounts };
}

export function hasGroupableInvoiceItems(items: InvoiceLineItem[]): boolean {
  return partitionInvoiceItems(items).groupedServices.length > 0;
}

export function InvoicePreview({
  client,
  additionalItems,
  totalAmount: _unusedTotalAmount,
  invoiceDate = new Date(),
  groupSimilarServices = true,
  forceExtendedLayout = false,
  prefixContractedWithClientName = false,
}: InvoicePreviewProps) {
  const { catalogServices } = useAppStore();
  const catalog = catalogServices || [];

  const generationDate = format(invoiceDate, "dd 'de' MMMM 'de' yyyy", { locale: es });

  const allItems: InvoiceLineItem[] = [
    ...(client.contractedServices || []).map((serviceIdentifier) => {
      const service =
        catalog.find((s) => s.id === serviceIdentifier) ||
        catalog.find((s) => s.name === serviceIdentifier);
      const baseName = service?.name || serviceIdentifier;
      return {
        name:
          prefixContractedWithClientName && client.fullName
            ? `${client.fullName} - ${baseName}`
            : baseName,
        price: service?.basePrice || 0,
      };
    }),
    ...additionalItems.map((item) => ({ name: item.description, price: item.value })),
  ];

  const realTotal = allItems.reduce((acc, item) => acc + item.price, 0);
  const positiveItems = allItems.filter((item) => item.price >= 0);
  const discountItems = allItems.filter((item) => item.price < 0);
  const subtotalPositive = positiveItems.reduce((acc, item) => acc + item.price, 0);
  const totalDiscounts = discountItems.reduce((acc, item) => acc + item.price, 0);

  const partitioned = partitionInvoiceItems(allItems);
  const canApplyGrouping = groupSimilarServices && partitioned.groupedServices.length > 0;
  const useExtendedLayout = forceExtendedLayout || allItems.length >= 6 || canApplyGrouping;

  const nameLength = (client.fullName || '').length;
  let debtorTextSize = 'text-xl print:text-lg';
  if (nameLength > 45) {
    debtorTextSize = 'text-sm print:text-xs';
  } else if (nameLength > 30) {
    debtorTextSize = 'text-base print:text-sm';
  }

  // ============================================================================
  // LAYOUT EXTENSO (6+ ítems o con agrupación de servicios):
  // Ancho completo (100%) + 2 columnas de ítems + banda inferior de pagos
  // ============================================================================
  if (useExtendedLayout) {
    const positiveCount = positiveItems.length;

    return (
      <div className="w-full bg-white text-[#3A2E27] font-sans p-6 shadow-lg rounded-lg border box-border space-y-5">
        {/* 1. Cabecera compacta a ancho completo */}
        <div className="flex items-center gap-5">
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full ring-2 ring-[#3A2E27]/15">
            <img
              src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1733031738/tu_imagen_gapghc.png"
              alt="Asesor"
              className="absolute inset-0 h-full w-full object-cover"
              crossOrigin="anonymous"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-3xl font-bold text-[#3A2E27] uppercase tracking-tight leading-none">
                Cuenta de Cobro
              </h1>
              <p className="text-xs text-gray-500 whitespace-nowrap pt-1">
                Creado el {generationDate}
              </p>
            </div>
            <p className="text-sm text-gray-600 text-left mt-2 leading-snug">
              Puede realizar transferencia a cualquiera de los medios habilitados.
            </p>
            <p className="font-bold text-purple-700 text-xs mt-1.5">
              Una vez realizado el pago, le solicitamos enviar el comprobante
            </p>
          </div>
        </div>

        {/* 2. Barra combinada: DEUDOR + TOTAL A PAGAR lado a lado */}
        <div className="grid grid-cols-12 gap-3 items-stretch">
          <div className="col-span-7 flex items-stretch">
            <div className="bg-[#3A2E27] text-white font-bold text-sm px-4 py-2.5 rounded-l-md whitespace-nowrap flex items-center">
              DEUDOR
            </div>
            <div
              className={`bg-[#E08C79]/30 text-[#3A2E27] font-semibold ${debtorTextSize} px-4 py-2 flex-grow rounded-r-md border border-[#3A2E27]/25 whitespace-nowrap overflow-hidden text-ellipsis flex items-center justify-center`}
            >
              {client.fullName}
            </div>
          </div>

          <div className="col-span-5 flex items-stretch">
            <div className="bg-[#3A2E27] text-white font-bold text-sm px-3.5 py-2.5 flex-grow rounded-l-md flex items-center whitespace-nowrap">
              TOTAL A PAGAR
            </div>
            <div className="bg-[#F7DC6F] text-[#3A2E27] font-bold text-xl px-4 py-2 text-right rounded-r-md flex items-center justify-end whitespace-nowrap shrink-0">
              <span className="text-base mr-1.5">$</span>
              {formatSignedCurrencyNumber(realTotal)}
            </div>
          </div>
        </div>

        {/* 3. Detalle de los servicios prestados — 100% ancho en 2 columnas (sin tabla cebra) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-[#3A2E27]/15 pb-1.5">
            <h3 className="font-bold text-sm text-[#3A2E27] uppercase tracking-wide">
              Detalles de los servicios prestados
            </h3>
            <span className="text-xs font-semibold text-gray-500">
              {positiveCount === 1 ? '1 servicio' : `${positiveCount} servicios`}
              {discountItems.length > 0 ? ` · ${discountItems.length} desc.` : ''}
            </span>
          </div>

          {canApplyGrouping ? (
            <div className="space-y-3">
              {/* Bloques de servicios repetidos agrupados + beneficiarios en 2 columnas */}
              {partitioned.groupedServices.map((group, gIdx) => (
                <div
                  key={`grp-${gIdx}`}
                  className="rounded-lg border border-[#3A2E27]/20 overflow-hidden bg-white"
                >
                  {/* Encabezado de marca del grupo (sin subtotal duplicado) */}
                  <div className="bg-[#3A2E27] text-white px-4 py-2 flex items-center justify-between gap-3">
                    <span className="font-bold text-sm tracking-wide">
                      {group.serviceLabel}
                    </span>
                    <span className="rounded bg-white/15 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap">
                      {group.members.length} personas × ${formatCurrencyNumber(group.unitPrice)}
                    </span>
                  </div>

                  {/* Lista numerada en 2 columnas */}
                  <div className="p-2.5 grid grid-cols-2 gap-1.5 bg-white">
                    {group.members.map((member, mIdx) => (
                      <div
                        key={`m-${gIdx}-${mIdx}`}
                        className="flex items-center gap-2 rounded-md border border-[#3A2E27]/15 bg-[#F8EDD2]/40 px-2.5 py-1.5 text-xs"
                      >
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#3A2E27] text-[10px] font-bold text-white">
                          {String(mIdx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-[#3A2E27] leading-tight truncate">
                          {member}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* Ítems positivos individuales restantes en 2 columnas */}
              {partitioned.standalonePositive.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {partitioned.standalonePositive.map((item, idx) => (
                    <div key={`solo-${idx}`} className="flex items-stretch">
                      <div className="bg-[#3A2E27] text-white font-semibold text-xs px-3 py-2 flex-grow rounded-l-md flex items-center leading-tight">
                        {item.name}
                      </div>
                      <div className="bg-[#F8EDD2] text-[#3A2E27] font-bold text-sm px-3 py-2 w-28 text-right rounded-r-md flex items-center justify-end shrink-0">
                        <span className="text-xs mr-1">$</span>
                        {formatCurrencyNumber(item.price)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Descuentos / ajustes negativos a ancho completo */}
              {partitioned.discounts.length > 0 && (
                <div className="space-y-1.5">
                  {partitioned.discounts.map((item, idx) => (
                    <div key={`disc-${idx}`} className="flex items-stretch">
                      <div className="bg-[#3A2E27] text-white font-semibold text-xs px-4 py-2 flex-grow rounded-l-md flex items-center leading-tight">
                        {item.name}
                      </div>
                      <div className="bg-[#F8EDD2] text-red-600 font-bold text-base px-4 py-2 w-36 text-right rounded-r-md flex items-center justify-end shrink-0">
                        <span className="text-sm mr-1.5 text-red-500">$</span>
                        {formatSignedCurrencyNumber(item.price)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Sin agrupación: bloques de marca en 2 columnas (o ancho completo si es 1 ítem) + descuentos */
            <div className="space-y-2.5">
              <div className={positiveItems.length === 1 ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                {positiveItems.map((item, idx) => (
                  <div key={`pos-${idx}`} className="flex items-stretch">
                    <div className="bg-[#3A2E27] text-white font-semibold text-xs px-3 py-2 flex-grow rounded-l-md flex items-center gap-2 leading-tight min-w-0">
                      <span className="text-[10px] font-bold text-[#F7DC6F] shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="whitespace-normal break-words">{item.name}</span>
                    </div>
                    <div className="bg-[#F8EDD2] text-[#3A2E27] font-bold text-sm px-3 py-2 w-28 text-right rounded-r-md flex items-center justify-end shrink-0">
                      <span className="text-xs mr-1">$</span>
                      {formatCurrencyNumber(item.price)}
                    </div>
                  </div>
                ))}
              </div>

              {discountItems.length > 0 && (
                <div className="space-y-1.5">
                  {discountItems.map((item, idx) => (
                    <div key={`disc-u-${idx}`} className="flex items-stretch">
                      <div className="bg-[#3A2E27] text-white font-semibold text-xs px-4 py-2 flex-grow rounded-l-md flex items-center leading-tight">
                        {item.name}
                      </div>
                      <div className="bg-[#F8EDD2] text-red-600 font-bold text-base px-4 py-2 w-36 text-right rounded-r-md flex items-center justify-end shrink-0">
                        <span className="text-sm mr-1.5 text-red-500">$</span>
                        {formatSignedCurrencyNumber(item.price)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Barra resumen de cierre para validar suma sin volver arriba */}
          <div className="flex items-stretch pt-1">
            <div className="bg-[#3A2E27] text-white px-4 py-2.5 flex-grow rounded-l-md flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sm uppercase tracking-wide">Total a Pagar</span>
              <span className="text-xs text-[#F8EDD2]">
                {discountItems.length > 0
                  ? `Subtotal $${formatCurrencyNumber(subtotalPositive)} · Desc. $${formatSignedCurrencyNumber(totalDiscounts)}`
                  : `${positiveCount === 1 ? '1 servicio incluido' : `${positiveCount} servicios incluidos`}`}
              </span>
            </div>
            <div className="bg-[#F7DC6F] text-[#3A2E27] font-bold text-xl px-4 py-2 w-36 text-right rounded-r-md flex items-center justify-end shrink-0">
              <span className="text-base mr-1.5">$</span>
              {formatSignedCurrencyNumber(realTotal)}
            </div>
          </div>
        </div>

        {/* 4. Banda inferior en 2 filas: (QR 2 cols + Billeteras 1 col) y Contacto 3 cols */}
        <div className="space-y-3 pt-1">
          {/* Fila 1: Código QR (2 columnas) + Billeteras digitales y Llave (1 columna) */}
          <div className="grid grid-cols-12 gap-3.5 items-stretch">
            {/* QR — 2 columnas */}
            <div className="col-span-8 bg-white p-3 rounded-lg border-2 border-dashed border-gray-300 flex items-center gap-4">
              <img
                src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1777767669/codigo_QR_MOVii_yiv4sc.png"
                alt="QR Code"
                width={176}
                height={176}
                className="w-44 h-44 shrink-0 object-contain"
                crossOrigin="anonymous"
              />
              <div className="flex flex-col justify-center gap-2.5 flex-1 min-w-0">
                <p className="font-bold text-sm leading-snug text-[#3A2E27]">
                  Paga desde la app de cualquier entidad habilitada
                </p>
                <div className="max-w-[240px]">
                  <EntidadHabilitadaIcon />
                </div>
              </div>
            </div>

            {/* Billeteras digitales y Llave — 1 columna */}
            <div className="col-span-4 bg-[#3A2E27] text-white px-4 py-3.5 rounded-lg flex flex-col justify-between gap-2.5 text-center">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 items-center justify-items-center flex-1">
                <NequiIcon />
                <DaviplataIcon />
                <DaleIcon />
                <BrebIcon />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#F8EDD2] leading-none">
                  <KeyRound className="w-3.5 h-3.5 text-[#F7DC6F] shrink-0" />
                  <span>Llave</span>
                </div>
                <div className="text-center text-white font-bold text-base bg-[#E08C79]/50 py-1 px-2 rounded-md tracking-wide">
                  314 662 0654
                </div>
              </div>
            </div>
          </div>

          {/* Fila 2: Contacto horizontal ocupando las 3 columnas */}
          <div className="bg-[#3A2E27] text-white px-4 py-2.5 rounded-lg grid grid-cols-3 items-center">
            <div className="flex items-center justify-center gap-2.5 pr-3 border-r border-white/20">
              <PhoneIcon className="h-6 w-auto shrink-0" />
              <span className="text-sm font-semibold whitespace-nowrap">315 751 33 25</span>
            </div>
            <div className="flex items-center justify-center gap-2.5 px-3 border-r border-white/20">
              <MailIcon className="h-6 w-auto shrink-0" />
              <span className="text-sm font-semibold whitespace-nowrap">cfb.dig@gmail.com</span>
            </div>
            <div className="flex items-center justify-center gap-2.5 pl-3">
              <FacebookIcon className="h-6 w-auto shrink-0" />
              <span className="text-sm font-semibold whitespace-nowrap">cfbraind</span>
            </div>
          </div>
        </div>

        {/* 5. Logo y pie legal */}
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <div className="flex items-center justify-center gap-2">
            <img
              src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1748304382/codefaker-04_pjvwsp.png"
              alt="CFBND Logo"
              width={28}
              height={28}
              crossOrigin="anonymous"
            />
            <span className="font-bold text-lg text-[#E08C79]">CFBND</span>
          </div>
          <p className="text-xs text-gray-600 text-center">
            Cuentas a nombre de Ricardo Alvarez. Quedamos atentos para resolver cualquier consulta adicional y le agradecemos de antemano su atención y cumplimiento.
          </p>
        </div>
      </div>
    );
  }

  // ============================================================================
  // LAYOUT CLÁSICO (1 a 5 ítems sin repeticiones agrupables):
  // Pulido, sin Efecty ni Pagar con ePayco
  // ============================================================================
  return (
    <div className="w-full bg-white text-[#3A2E27] font-sans p-5 shadow-lg rounded-lg border print:p-2 print:shadow-none print:border-none box-border">
      <div className="grid grid-cols-12 gap-6 print:grid print:grid-cols-12 print:gap-4">
        <div className="col-span-12 md:col-span-9 print:col-span-9 space-y-4">
          {/* Encabezado */}
          <div className="grid grid-cols-9 gap-5 print:grid print:grid-cols-9 print:gap-4 items-center">
            <div className="col-span-9 md:col-span-3 print:col-span-3">
              <div className="relative w-full aspect-square overflow-hidden rounded-lg">
                <img
                  src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1733031738/tu_imagen_gapghc.png"
                  alt="Asesor"
                  className="absolute inset-0 w-full h-full object-cover"
                  crossOrigin="anonymous"
                />
              </div>
            </div>

            <div className="col-span-9 md:col-span-6 print:col-span-6 flex flex-col h-full justify-between">
              <p className="text-right print:text-sm text-sm text-gray-500 whitespace-nowrap">
                Creado el {generationDate}
              </p>
              <div className="flex flex-col items-start justify-center my-2">
                <h1 className="text-4xl font-bold text-[#3A2E27] uppercase whitespace-nowrap print:text-2xl">
                  Cuenta de Cobro
                </h1>
              </div>
              <div className="flex flex-col justify-end mt-1">
                <p className="text-sm text-gray-600 text-left print:text-xs leading-snug">
                  Puede realizar transferencia a cualquiera de los medios habilitados.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-stretch print:flex print:items-stretch">
            <div
              className="bg-[#3A2E27] text-white font-bold text-lg px-4 py-2 rounded-l-md whitespace-nowrap print:text-base flex items-center"
              style={{ flexBasis: '33.3333%' }}
            >
              DEUDOR
            </div>
            <div
              className={`bg-[#E08C79]/30 text-[#3A2E27] font-semibold ${debtorTextSize} px-4 py-1.5 flex-grow rounded-r-md border border-[#3A2E27]/30 whitespace-nowrap overflow-hidden text-ellipsis flex items-center justify-center`}
            >
              {client.fullName}
            </div>
          </div>

          <div className="grid grid-cols-9 gap-5 print:grid print:grid-cols-9 print:gap-4">
            <div className="col-span-9 md:col-span-3 print:col-span-3 flex flex-col justify-start">
              <div className="bg-white p-4 rounded-lg text-center border-2 border-dashed print:p-2">
                <img
                  src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1777767669/codigo_QR_MOVii_yiv4sc.png"
                  alt="QR Code"
                  width={200}
                  height={200}
                  className="mx-auto w-full max-w-[170px]"
                  crossOrigin="anonymous"
                />
                <p className="font-bold text-sm mt-2 print:text-xs">
                  Paga desde la app de cualquier entidad habilitada
                </p>
                <div className="flex justify-center mt-2 print:flex print:justify-center">
                  <EntidadHabilitadaIcon />
                </div>
              </div>
            </div>

            <div className="col-span-9 md:col-span-6 print:col-span-6 space-y-4 flex flex-col">
              <p className="font-bold text-purple-700 text-sm print:text-xs">
                Una vez realizado el pago, le solicitamos enviar el comprobante
              </p>

              <div className="flex items-stretch print:flex print:items-stretch">
                <div className="bg-[#3A2E27] text-white font-bold text-lg px-4 py-2 flex-grow rounded-l-md print:text-base">
                  TOTAL A PAGAR
                </div>
                <div className="bg-[#F7DC6F] text-[#3A2E27] font-bold text-2xl px-4 py-1.5 w-44 text-right rounded-r-md flex items-center justify-end print:text-xl print:w-40 shrink-0">
                  <span className="text-lg align-middle mr-2 print:text-base">$</span>
                  {formatSignedCurrencyNumber(realTotal)}
                </div>
              </div>

              <div className="space-y-2 flex-grow print:space-y-1">
                <h3 className="font-semibold text-gray-700 print:font-semibold print:text-sm">
                  Detalles de los servicios prestados
                </h3>
                {allItems.map((item, index) => (
                  <div key={index} className="flex items-stretch print:flex print:items-stretch">
                    <div className="bg-[#3A2E27] text-white font-semibold text-sm px-4 py-2 flex-grow rounded-l-md flex items-center print:text-xs whitespace-normal leading-tight">
                      {item.name}
                    </div>
                    <div
                      className={`bg-[#F8EDD2] ${
                        item.price < 0 ? 'text-red-600' : 'text-[#3A2E27]'
                      } font-bold text-xl px-4 py-1.5 w-40 text-right rounded-r-md flex items-center justify-end print:text-base print:w-32 flex-shrink-0`}
                    >
                      <span
                        className={`text-base align-middle mr-2 print:text-sm ${
                          item.price < 0 ? 'text-red-500' : ''
                        }`}
                      >
                        $
                      </span>
                      {formatSignedCurrencyNumber(item.price)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-center gap-2 print:flex print:items-center mt-auto pt-4">
                <img
                  src="https://res.cloudinary.com/dyeppbrfl/image/upload/v1748304382/codefaker-04_pjvwsp.png"
                  alt="CFBND Logo"
                  width={32}
                  height={32}
                  crossOrigin="anonymous"
                />
                <span className="font-bold text-xl text-[#E08C79]">CFBND</span>
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: Contacto + Billeteras digitales (sin ePayco) */}
        <div className="col-span-12 md:col-span-3 print:col-span-3 space-y-4 flex flex-col justify-start">
          <div className="bg-[#3A2E27] text-white p-4 rounded-lg space-y-3 print:p-2 print:space-y-2">
            <div className="flex flex-col items-center gap-1">
              <PhoneIcon />
              <p className="text-base font-semibold print:text-xs">315 751 33 25</p>
            </div>
            <Separator className="bg-white/20" />
            <div className="flex flex-col items-center gap-1">
              <MailIcon />
              <p className="text-xs font-semibold print:text-xs">cfb.dig@gmail.com</p>
            </div>
            <Separator className="bg-white/20" />
            <div className="flex flex-col items-center gap-1">
              <FacebookIcon />
              <p className="text-base font-semibold print:text-xs">cfbraind</p>
            </div>
          </div>

          <div className="bg-[#3A2E27] p-4 rounded-lg space-y-3 text-center print:p-2 print:space-y-2">
            <div className="grid grid-cols-2 gap-4 items-center justify-items-center py-2 print:grid print:grid-cols-2 print:gap-2">
              <NequiIcon />
              <DaviplataIcon />
              <DaleIcon />
              <BrebIcon />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#F8EDD2] leading-none">
                <KeyRound className="w-3.5 h-3.5 text-[#F7DC6F] shrink-0" />
                <span>Llave</span>
              </div>
              <div className="text-center text-white font-bold text-lg bg-[#E08C79]/50 py-1.5 rounded-md print:text-base">
                314 662 0654
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center space-y-2 pt-6 print:pt-4">
        <p className="text-xs text-gray-600 print:text-[8px]">
          Cuentas a nombre de Ricardo Alvarez. Quedamos atentos para resolver cualquier consulta adicional y le agradecemos de antemano su atención y cumplimiento.
        </p>
      </div>
    </div>
  );
}
