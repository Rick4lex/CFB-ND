import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  MessageCircle,
  RotateCcw,
  Send,
} from 'lucide-react';
import { Button } from '../ui/Shared';
import { useToast } from '../../hooks/use-toast';

export interface WhatsAppMessageItem {
  description: string;
  value: number;
}

interface InvoiceWhatsAppPanelProps {
  totalAmount: number;
  payerName?: string;
  payerPhone?: string;
  items?: WhatsAppMessageItem[];
  resetKey: string | number;
}

type GreetingOption = 'Buen día' | 'Buenas tardes' | 'Buenas noches';

const GREETINGS: GreetingOption[] = ['Buen día', 'Buenas tardes', 'Buenas noches'];

const DEFAULT_PAYMENT_ACCOUNT = {
  method: 'Nequi',
  keyLabel: 'Llave 🔑',
  phone: '3146620654',
  holder: 'Ricardo Alvarez',
  efectyAgreement: '112493',
};

const formatColombianAmount = (amount: number): string =>
  new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(amount || 0));

const sanitizePhoneForWa = (raw?: string): string => {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  return digits;
};

export const InvoiceWhatsAppPanel = ({
  totalAmount,
  payerName,
  payerPhone,
  items = [],
  resetKey,
}: InvoiceWhatsAppPanelProps) => {
  const { toast } = useToast();
  const [greeting, setGreeting] = useState<GreetingOption>('Buen día');
  const [includePayerName, setIncludePayerName] = useState(false);
  const [includeDetails, setIncludeDetails] = useState(false);
  const [includeEfecty, setIncludeEfecty] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const generatedMessage = useMemo(() => {
    const formattedTotal = formatColombianAmount(totalAmount);
    const firstLine =
      includePayerName && payerName?.trim()
        ? `${greeting} ${payerName.trim()}`
        : greeting;

    const lines: string[] = [firstLine, `Serían ${formattedTotal}`];

    if (includeDetails && items.length > 0) {
      lines.push('');
      items.forEach((item) => {
        lines.push(`• ${item.description}: $${formatColombianAmount(item.value)}`);
      });
    }

    lines.push(
      '',
      DEFAULT_PAYMENT_ACCOUNT.method,
      DEFAULT_PAYMENT_ACCOUNT.keyLabel,
      DEFAULT_PAYMENT_ACCOUNT.phone,
      DEFAULT_PAYMENT_ACCOUNT.holder
    );

    if (includeEfecty) {
      lines.push(
        '',
        `Efecty — Convenio ${DEFAULT_PAYMENT_ACCOUNT.efectyAgreement} · Cel. ${DEFAULT_PAYMENT_ACCOUNT.phone}`
      );
    }

    return lines.join('\n');
  }, [greeting, includePayerName, includeDetails, includeEfecty, payerName, totalAmount, items]);

  // Reiniciar edición manual al cambiar de factura/previsualización
  useEffect(() => {
    setCustomMessage(null);
    setCopied(false);
  }, [resetKey]);

  const activeMessage = customMessage !== null ? customMessage : generatedMessage;
  const isEdited = customMessage !== null && customMessage !== generatedMessage;

  const waHref = useMemo(() => {
    const cleanPhone = sanitizePhoneForWa(payerPhone);
    const encoded = encodeURIComponent(activeMessage);
    return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  }, [payerPhone, activeMessage]);

  const currentTime = useMemo(
    () =>
      new Date().toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
    [resetKey]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeMessage);
      setCopied(true);
      toast({
        title: 'Mensaje copiado',
        description: 'Listo para pegar directamente en WhatsApp.',
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        variant: 'destructive',
        title: 'No se pudo copiar',
        description: 'Selecciona el texto manualmente para copiarlo.',
      });
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      {/* Encabezado de sección */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <MessageCircle className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-semibold text-foreground">Mensaje para WhatsApp</h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Copia y pega el cobro con los datos de pago listos.
          </p>
        </div>

        {isEdited && (
          <button
            type="button"
            onClick={() => setCustomMessage(null)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="Restablecer mensaje generado"
          >
            <RotateCcw className="h-3 w-3" />
            Restablecer
          </button>
        )}
      </div>

      {/* Selector rápido de saludo */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Saludo
        </span>
        <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-muted/40 p-1">
          {GREETINGS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setGreeting(option);
                setCustomMessage(null);
              }}
              className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                greeting === option && !isEdited
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {/* Opciones rápidas de contenido */}
      <div className="flex flex-wrap gap-1.5">
        {payerName?.trim() && (
          <button
            type="button"
            onClick={() => {
              setIncludePayerName((v) => !v);
              setCustomMessage(null);
            }}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              includePayerName
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            + Nombre
          </button>
        )}
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setIncludeDetails((v) => !v);
              setCustomMessage(null);
            }}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              includeDetails
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-border bg-background text-muted-foreground hover:text-foreground'
            }`}
          >
            + Detalle ítems
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setIncludeEfecty((v) => !v);
            setCustomMessage(null);
          }}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
            includeEfecty
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'border-border bg-background text-muted-foreground hover:text-foreground'
          }`}
        >
          + Efecty
        </button>
      </div>

      {/* Burbuja editable estilo WhatsApp */}
      <div className="flex-1 flex flex-col rounded-2xl border border-emerald-500/25 bg-[#e7ffdb]/80 dark:bg-[#005c4b]/35 p-3.5 shadow-inner">
        <textarea
          aria-label="Mensaje de cobro para WhatsApp"
          value={activeMessage}
          onChange={(e) => setCustomMessage(e.target.value)}
          rows={includeDetails ? 11 : 8}
          className="w-full flex-1 resize-none bg-transparent text-sm leading-relaxed text-slate-900 dark:text-emerald-50 focus:outline-none scrollbar-thin"
        />
        <div className="mt-2 flex items-center justify-between pt-1.5 border-t border-emerald-900/10 dark:border-emerald-200/10 text-[11px] text-emerald-900/60 dark:text-emerald-200/70">
          <span>Editable antes de copiar</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            {currentTime}
            <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
          </span>
        </div>
      </div>

      {/* Botones de acción rápida */}
      <div className="flex flex-col sm:flex-row lg:flex-col gap-2 pt-1">
        <Button
          type="button"
          onClick={() => void handleCopy()}
          className={`w-full gap-2 ${
            copied
              ? 'bg-emerald-600 text-white hover:bg-emerald-600'
              : 'bg-emerald-600 text-white hover:bg-emerald-700'
          }`}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Mensaje copiado' : 'Copiar mensaje'}
        </Button>

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Send className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Abrir en WhatsApp
        </a>
      </div>
    </div>
  );
};
