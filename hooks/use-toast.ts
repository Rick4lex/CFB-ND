export interface ToastOptions {
  title: string;
  description?: string;
  variant?: 'default' | 'destructive';
}

/**
 * Función de toast a nivel de módulo con identidad referencial estable
 * para evitar loops infinitos cuando se usa dentro de useCallback / useEffect.
 */
function showToast({ title, description, variant = 'default' }: ToastOptions) {
  if (typeof document === 'undefined') return;

  const div = document.createElement('div');
  div.className = `fixed bottom-4 right-4 max-w-sm p-4 rounded-lg shadow-lg z-[9999] transition-opacity duration-300 animate-in slide-in-from-bottom-5 ${
    variant === 'destructive' ? 'bg-red-600 text-white' : 'bg-gray-800 text-white'
  }`;

  const heading = document.createElement('h4');
  heading.className = 'font-bold text-sm';
  heading.textContent = title;
  div.appendChild(heading);

  if (description) {
    const body = document.createElement('p');
    body.className = 'text-xs mt-0.5 opacity-95';
    body.textContent = description;
    div.appendChild(body);
  }

  document.body.appendChild(div);
  window.setTimeout(() => {
    div.classList.add('opacity-0');
    window.setTimeout(() => {
      if (div.parentNode) {
        div.parentNode.removeChild(div);
      }
    }, 300);
  }, 3200);
}

const STABLE_TOAST_RESULT = { toast: showToast };

export function useToast() {
  return STABLE_TOAST_RESULT;
}
