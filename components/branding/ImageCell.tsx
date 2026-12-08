import { useState, useEffect, type CSSProperties, type FC, type DragEvent } from 'react';
import { Edit2, AlertTriangle, Loader2, Upload, ArrowLeftRight } from 'lucide-react';
import { BrandingElement } from '../../lib/db';

interface ImageCellProps {
  element: BrandingElement;
  onClick: () => void;
  className?: string;
  style?: CSSProperties;
  onDropFile?: (id: string, file: File) => void;
  onSwapCells?: (sourceId: string, targetId: string) => void;
  isExporting?: boolean;
}

const POSITION_MAP: Record<string, string> = {
  center: 'center center',
  top: 'center top',
  bottom: 'center bottom',
  left: 'left center',
  right: 'right center',
};

export const ImageCell: FC<ImageCellProps> = ({
  element,
  onClick,
  className = '',
  style,
  onDropFile,
  onSwapCells,
  isExporting = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dragState, setDragState] = useState<'none' | 'file' | 'swap'>('none');

  // Reset states when URL changes
  useEffect(() => {
    setLoading(Boolean(element.data.url));
    setError(false);
  }, [element.data.url]);

  const objectFit = element.data.objectFit || (element.id === 'logo' ? 'contain' : 'cover');
  const objectPosition = POSITION_MAP[element.data.objectPosition || 'center'] || 'center center';
  const cellBgColor = element.data.bgColor || undefined;

  const handleDragStart = (e: DragEvent<HTMLDivElement>) => {
    if (isExporting) return;
    e.dataTransfer.setData(
      'application/x-cfbnd-cell',
      JSON.stringify({ id: element.id, type: 'image' })
    );
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (isExporting) return;
    const types = Array.from(e.dataTransfer.types || []);
    if (types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (dragState !== 'file') setDragState('file');
    } else if (types.includes('application/x-cfbnd-cell')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragState !== 'swap') setDragState('swap');
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragState('none');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragState('none');
    if (isExporting) return;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'));
      if (imageFile && onDropFile) {
        onDropFile(element.id, imageFile);
      }
      return;
    }

    const rawCell = e.dataTransfer.getData('application/x-cfbnd-cell');
    if (rawCell && onSwapCells) {
      try {
        const parsed = JSON.parse(rawCell) as { id?: string; type?: string };
        if (parsed.type === 'image' && parsed.id && parsed.id !== element.id) {
          onSwapCells(parsed.id, element.id);
        }
      } catch {
        // Ignorar payload inválido
      }
    }
  };

  return (
    <div
      draggable={!isExporting}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`group relative overflow-hidden rounded-xl border bg-muted/20 transition-all hover:shadow-lg cursor-pointer ${
        dragState !== 'none' ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[0.99]' : ''
      } ${className}`}
      style={{ ...style, backgroundColor: cellBgColor || style?.backgroundColor }}
      onClick={onClick}
    >
      {element.data.url && !error ? (
        <>
          <img
            src={element.data.url}
            alt={element.label}
            draggable={false}
            style={{ objectPosition }}
            className={`h-full w-full transition-transform duration-500 ${
              !isExporting ? 'group-hover:scale-105' : ''
            } ${loading ? 'opacity-0' : 'opacity-100'} ${
              objectFit === 'contain' ? 'object-contain p-4' : 'object-cover'
            }`}
            onLoad={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setError(true);
            }}
          />
          {loading && !isExporting && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/50">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-muted-foreground">
          <AlertTriangle className="h-8 w-8 opacity-50" />
          <span className="text-xs font-medium">Sin imagen o enlace roto</span>
          {!isExporting && (
            <span className="text-[10px] opacity-75">Arrastra una imagen o haz clic</span>
          )}
        </div>
      )}

      {/* Drag & Drop Target Overlay */}
      {!isExporting && dragState !== 'none' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 bg-primary/80 text-primary-foreground backdrop-blur-[2px]">
          {dragState === 'file' ? (
            <>
              <Upload className="h-6 w-6" />
              <span className="text-xs font-bold">Soltar imagen en {element.label}</span>
            </>
          ) : (
            <>
              <ArrowLeftRight className="h-6 w-6" />
              <span className="text-xs font-bold">Intercambiar con {element.label}</span>
            </>
          )}
        </div>
      )}

      {/* Hover Overlay */}
      {!isExporting && dragState === 'none' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex items-center gap-2 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-black shadow-sm">
            <Edit2 className="h-3 w-3" /> Editar {element.label}
          </div>
          <span className="rounded bg-black/60 px-2 py-0.5 text-[10px] text-white/90">
            Arrastra para intercambiar o suelta archivo
          </span>
        </div>
      )}

      {/* Label Badge */}
      {!isExporting && dragState === 'none' && (
        <div className="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[10px] font-bold text-white opacity-75 group-hover:opacity-0 transition-opacity">
          {element.label}
        </div>
      )}
    </div>
  );
};
