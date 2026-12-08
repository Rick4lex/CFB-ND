import { useState, type FC, type CSSProperties, type DragEvent, type MouseEvent } from 'react';
import { Edit2, Copy, Check, ArrowLeftRight } from 'lucide-react';
import { BrandingElement } from '../../lib/db';

interface ColorCellProps {
  element: BrandingElement;
  onClick: () => void;
  className?: string;
  style?: CSSProperties;
  shape?: 'square' | 'circle';
  onSwapCells?: (sourceId: string, targetId: string) => void;
  onCopyHex?: (hex: string) => void;
  isExporting?: boolean;
}

export const ColorCell: FC<ColorCellProps> = ({
  element,
  onClick,
  className = '',
  style,
  shape = 'square',
  onSwapCells,
  onCopyHex,
  isExporting = false,
}) => {
  const { color1 = '#000000', color2, style: patternStyle } = element.data;
  const [copied, setCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const getBackgroundStyle = () => {
    if (patternStyle === 'diagonal' && color2) {
      return { background: `linear-gradient(45deg, ${color1} 50%, ${color2} 50%)` };
    }
    if (patternStyle === 'central-circle' && color2) {
      return { background: `radial-gradient(circle, ${color2} 30%, ${color1} 31%)` };
    }
    return { backgroundColor: color1 };
  };

  const borderRadius = shape === 'circle' ? '50%' : style?.borderRadius || '0.75rem';

  const handleCopy = async (e: MouseEvent) => {
    e.stopPropagation();
    const hexUpper = color1.toUpperCase();
    try {
      await navigator.clipboard.writeText(hexUpper);
    } catch {
      // Fallback silencioso
    }
    setCopied(true);
    onCopyHex?.(hexUpper);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>) => {
    if (isExporting) return;
    e.dataTransfer.setData(
      'application/x-cfbnd-cell',
      JSON.stringify({ id: element.id, type: 'color' })
    );
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (isExporting) return;
    if (Array.from(e.dataTransfer.types || []).includes('application/x-cfbnd-cell')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isExporting || !onSwapCells) return;
    const raw = e.dataTransfer.getData('application/x-cfbnd-cell');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { id?: string; type?: string };
      if (parsed.type === 'color' && parsed.id && parsed.id !== element.id) {
        onSwapCells(parsed.id, element.id);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <div
      draggable={!isExporting}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative overflow-hidden border shadow-sm transition-all ${
        !isExporting ? 'hover:scale-[1.02] hover:shadow-md cursor-pointer' : ''
      } ${isDragOver ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-95' : ''} ${className}`}
      style={{ ...style, ...getBackgroundStyle(), borderRadius }}
      onClick={onClick}
    >
      {/* Drag target cue */}
      {!isExporting && isDragOver && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 text-white">
          <ArrowLeftRight className="h-5 w-5" />
        </div>
      )}

      {/* Hover Overlay */}
      {!isExporting && !isDragOver && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/25 opacity-0 transition-opacity group-hover:opacity-100 p-1">
          <Edit2 className="h-3.5 w-3.5 text-white drop-shadow-md" />
          <button
            type="button"
            onClick={handleCopy}
            title="Copiar código HEX"
            className="inline-flex items-center gap-1 rounded bg-black/65 hover:bg-black/85 px-1.5 py-0.5 text-[10px] font-mono text-white backdrop-blur-sm transition-colors"
          >
            {copied ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Copy className="h-2.5 w-2.5" />}
            <span>{copied ? 'Copiado' : color1.toUpperCase()}</span>
          </button>
        </div>
      )}
    </div>
  );
};
