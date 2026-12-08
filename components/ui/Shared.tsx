
import { 
  useState, 
  createContext, 
  useContext, 
  useRef, 
  forwardRef, 
  useId, 
  useEffect, 
  useLayoutEffect,
  useMemo,
  useCallback,
  Children, 
  isValidElement, 
  cloneElement,
  Fragment,
  type InputHTMLAttributes,
  type ButtonHTMLAttributes,
  type TextareaHTMLAttributes,
  type LabelHTMLAttributes,
  type HTMLAttributes,
  type ThHTMLAttributes,
  type TdHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type CSSProperties
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, X, Search } from 'lucide-react';
import { Controller, FormProvider, useFormContext } from 'react-hook-form';

// --- Base Components ---
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => {
    return (
      <input
        className={`flex h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all duration-200 ${className}`}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link', size?: 'default' | 'sm' | 'lg' | 'icon' }>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    const variants = {
        default: "bg-primary text-primary-foreground shadow-md hover:bg-primary/90 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline: "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline"
    }
    const sizes = {
        default: "h-11 px-4 py-2",
        sm: "h-9 rounded-md px-3 text-xs",
        lg: "h-12 rounded-lg px-8 text-base",
        icon: "h-11 w-11"
    }
    return (
      <button
        className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-95 ${variants[variant]} ${sizes[size]} ${className}`}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
    ({ className, ...props }, ref) => {
      return (
        <textarea
          className={`flex min-h-[80px] w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-all ${className}`}
          ref={ref}
          {...props}
        />
      )
    }
  )
Textarea.displayName = "Textarea"

export const Badge = ({ children, variant = 'default', className }: any) => {
    const variants: any = {
        default: 'border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/80',
        secondary: 'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        outline: 'text-foreground border-border',
        destructive: 'border-transparent bg-destructive text-destructive-foreground shadow hover:bg-destructive/80',
        success: 'border-transparent bg-green-500 text-white shadow hover:bg-green-600',
        warning: 'border-transparent bg-amber-500 text-white shadow hover:bg-amber-600',
        info: 'border-transparent bg-blue-500 text-white shadow hover:bg-blue-600',
        gray: 'border-transparent bg-gray-500 text-white shadow hover:bg-gray-600',
    };
    return (
        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${variants[variant] || variants.default} ${className}`}>
            {children}
        </span>
    );
};

export const Separator = ({ className }: any) => <div className={`shrink-0 bg-border h-[1px] w-full my-4 ${className}`} />;

export const ScrollArea = ({ children, className }: any) => (
    <div className={`overflow-y-auto ${className} scrollbar-thin`}>
        {children}
    </div>
);

export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(({ className, ...props }, ref) => (
  <label ref={ref} className={`text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 ${className}`} {...props} />
));
Label.displayName = "Label";

// --- Table ---
export const Table = forwardRef<HTMLTableElement, HTMLAttributes<HTMLTableElement>>(({ className, ...props }, ref) => (
  <div className="relative w-full overflow-auto rounded-lg border shadow-sm scrollbar-thin">
    <table ref={ref} className={`w-full caption-bottom text-sm ${className}`} {...props} />
  </div>
))
Table.displayName = "Table"

export const TableHeader = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(({ className, ...props }, ref) => (
  <thead ref={ref} className={`[&_tr]:border-b bg-muted/50 ${className}`} {...props} />
))
TableHeader.displayName = "TableHeader"

export const TableBody = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(({ className, ...props }, ref) => (
  <tbody ref={ref} className={`[&_tr:last-child]:border-0 ${className}`} {...props} />
))
TableBody.displayName = "TableBody"

export const TableFooter = forwardRef<HTMLTableSectionElement, HTMLAttributes<HTMLTableSectionElement>>(({ className, ...props }, ref) => (
  <tfoot ref={ref} className={`border-t bg-muted/50 font-medium [&>tr]:last:border-b-0 ${className}`} {...props} />
))
TableFooter.displayName = "TableFooter"

export const TableRow = forwardRef<HTMLTableRowElement, HTMLAttributes<HTMLTableRowElement>>(({ className, ...props }, ref) => (
  <tr ref={ref} className={`border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted ${className}`} {...props} />
))
TableRow.displayName = "TableRow"

export const TableHead = forwardRef<HTMLTableCellElement, ThHTMLAttributes<HTMLTableCellElement>>(({ className, ...props }, ref) => (
  <th ref={ref} className={`h-12 px-4 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0 whitespace-nowrap ${className}`} {...props} />
))
TableHead.displayName = "TableHead"

export const TableCell = forwardRef<HTMLTableCellElement, TdHTMLAttributes<HTMLTableCellElement>>(({ className, ...props }, ref) => (
  <td ref={ref} className={`p-4 align-middle [&:has([role=checkbox])]:pr-0 ${className}`} {...props} />
))
TableCell.displayName = "TableCell"

export const TableCaption = forwardRef<HTMLTableCaptionElement, HTMLAttributes<HTMLTableCaptionElement>>(({ className, ...props }, ref) => (
  <caption ref={ref} className={`mt-4 text-sm text-muted-foreground ${className}`} {...props} />
))
TableCaption.displayName = "TableCaption"


// --- Card ---
export const Card = ({ className, children }: any) => <div className={`rounded-xl border bg-card text-card-foreground shadow-sm hover:shadow-md transition-shadow duration-300 ${className}`}>{children}</div>;
export const CardHeader = ({ className, children }: any) => <div className={`flex flex-col space-y-1.5 p-6 ${className}`}>{children}</div>;
export const CardTitle = ({ className, children }: any) => <h3 className={`text-2xl font-semibold leading-none tracking-tight ${className}`}>{children}</h3>;
export const CardDescription = ({ className, children }: any) => <p className={`text-sm text-muted-foreground ${className}`}>{children}</p>;
export const CardContent = ({ className, children }: any) => <div className={`p-6 pt-0 ${className}`}>{children}</div>;
export const CardFooter = ({ className, children }: any) => <div className={`flex items-center p-6 pt-0 ${className}`}>{children}</div>;

// --- Dialog ---
export const DialogTrigger = ({ children, asChild: _asChild, ...props }: any) => {
    if (!isValidElement(children)) return <span {...props}>{children}</span>;
    const childProps = (children.props as any) || {};
    return cloneElement(children as ReactElement<any>, {
        ...props,
        onClick: (e: any) => {
            childProps.onClick?.(e);
            props.onClick?.(e);
        },
    });
}
DialogTrigger.displayName = 'DialogTrigger';

export const DialogContent = ({ className = '', children }: any) => {
    const hasCustomMaxWidth = /\b(?:[a-z]+:)?max-w-/.test(className);
    const hasCustomDisplay = /\b(?:flex|block|inline-flex)\b/.test(className);
    const hasCustomPadding = /\bp-\d/.test(className);
    const hasCustomGap = /\bgap-\d/.test(className);
    const hasCustomOverflow = /\boverflow-/.test(className);

    return (
        <div
            className={`relative z-[1001] w-full ${hasCustomDisplay ? '' : 'grid'} ${hasCustomMaxWidth ? '' : 'max-w-lg'} ${hasCustomGap ? '' : 'gap-4'} border bg-background ${hasCustomPadding ? '' : 'p-6'} shadow-lg duration-200 sm:rounded-lg max-h-[92vh] ${hasCustomOverflow ? '' : 'overflow-y-auto'} scrollbar-thin ${className}`}
            onClick={(e) => e.stopPropagation()}
        >
            {children}
        </div>
    );
};
DialogContent.displayName = 'DialogContent';

export const DialogHeader = ({ className, ...props }: any) => (
  <div className={`flex flex-col space-y-1.5 text-center sm:text-left ${className}`} {...props} />
)
DialogHeader.displayName = "DialogHeader"

export const DialogFooter = ({ className, ...props }: any) => (
  <div className={`flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 ${className}`} {...props} />
)
DialogFooter.displayName = "DialogFooter"

export const DialogTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(({ className, ...props }, ref) => (
  <h2 ref={ref} className={`text-lg font-semibold leading-none tracking-tight ${className}`} {...props} />
))
DialogTitle.displayName = "DialogTitle"

export const DialogDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(({ className, ...props }, ref) => (
  <p ref={ref} className={`text-sm text-muted-foreground ${className}`} {...props} />
))
DialogDescription.displayName = "DialogDescription"

export const Dialog = ({ open, onOpenChange, children }: any) => {
    let trigger: ReactElement | null = null;
    let content: ReactElement | null = null;

    Children.forEach(children, (child) => {
        if (isValidElement(child)) {
             if ((child.type as any).displayName === 'DialogTrigger') {
                trigger = child;
             } else if ((child.type as any).displayName === 'DialogContent') {
                content = child;
             } else {
                 if(!trigger) trigger = child;
             }
        }
    });

    return (
        <>
            {trigger && cloneElement(trigger as ReactElement<any>, { onClick: () => onOpenChange(true) })}
            {open && (
                <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 sm:p-6">
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in-0 duration-300" onClick={() => onOpenChange(false)} />
                    {content}
                </div>
            )}
        </>
    );
};

// --- Sheet (Sidebar) ---
export const SheetTrigger = ({ children, asChild: _asChild, ...props }: any) => {
    if (!isValidElement(children)) return <span {...props}>{children}</span>;
    const childProps = (children.props as any) || {};
    return cloneElement(children as ReactElement<any>, {
        ...props,
        onClick: (e: any) => {
            childProps.onClick?.(e);
            props.onClick?.(e);
        },
    });
}
SheetTrigger.displayName = 'SheetTrigger';

export const SheetContent = ({ className, children, side = "right" }: any) => {
    const sides: any = {
        left: "left-0 h-full w-3/4 border-r sm:max-w-sm animate-in slide-in-from-left duration-300",
        right: "right-0 h-full w-full sm:w-[450px] border-l animate-in slide-in-from-right duration-300",
        top: "top-0 w-full border-b animate-in slide-in-from-top duration-300",
        bottom: "bottom-0 w-full border-t animate-in slide-in-from-bottom duration-300",
    };

    return (
        <div className={`fixed z-[1001] gap-4 bg-background p-6 shadow-2xl transition ease-in-out ${sides[side]} ${className}`} onClick={(e) => e.stopPropagation()}>
            {children}
        </div>
    );
};
SheetContent.displayName = 'SheetContent';

export const SheetHeader = ({ className, ...props }: any) => (
  <div className={`flex flex-col space-y-2 text-left ${className}`} {...props} />
)
SheetHeader.displayName = "SheetHeader"

export const SheetTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(({ className, ...props }, ref) => (
  <h2 ref={ref} className={`text-xl font-bold text-foreground font-belanosima tracking-tight ${className}`} {...props} />
))
SheetTitle.displayName = "SheetTitle"

export const SheetDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(({ className, ...props }, ref) => (
  <p ref={ref} className={`text-sm text-muted-foreground ${className}`} {...props} />
))
SheetDescription.displayName = "SheetDescription"

export const Sheet = ({ open, onOpenChange, children }: any) => {
    let trigger: ReactElement | null = null;
    let content: ReactElement | null = null;

    Children.forEach(children, (child) => {
        if (isValidElement(child)) {
             if ((child.type as any).displayName === 'SheetTrigger') {
                trigger = child;
             } else if ((child.type as any).displayName === 'SheetContent') {
                content = child;
             } else {
                 if(!trigger) trigger = child;
             }
        }
    });

    return (
        <>
            {trigger && cloneElement(trigger as ReactElement<any>, { onClick: () => onOpenChange(true) })}
            {open && (
                <div className="fixed inset-0 z-[1000] flex items-center justify-end">
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in-0 duration-300" onClick={() => onOpenChange(false)} />
                    {content}
                </div>
            )}
        </>
    );
};


// --- Select Helpers ---
const normalizeSearchText = (text: string) =>
    text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

const extractTextFromNode = (node: ReactNode): string => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractTextFromNode).join(' ');
    if (isValidElement(node)) {
        return extractTextFromNode((node.props as any)?.children);
    }
    return '';
};

const collectSelectItemsMeta = (
    nodes: ReactNode,
    labelsMap: Map<string, ReactNode>,
    orderedValues: string[]
) => {
    Children.forEach(nodes, (child) => {
        if (!isValidElement(child)) return;
        const typeAny = child.type as any;
        const propsAny = child.props as any;
        if (typeAny?.displayName === 'SelectItem') {
            const val = propsAny?.value !== undefined ? String(propsAny.value) : '';
            labelsMap.set(val, propsAny?.displayLabel !== undefined ? propsAny.displayLabel : propsAny?.children);
            orderedValues.push(val);
            return;
        }
        if (propsAny?.children) {
            collectSelectItemsMeta(propsAny.children, labelsMap, orderedValues);
        }
    });
};

const filterSelectNodes = (
    nodes: ReactNode,
    normalizedQuery: string
): { filtered: ReactNode; matchCount: number; totalCount: number } => {
    let matchCount = 0;
    let totalCount = 0;

    const walk = (input: ReactNode): ReactNode => {
        return Children.map(input, (child) => {
            if (!isValidElement(child)) return child;
            const typeAny = child.type as any;
            const propsAny = child.props as any;

            if (typeAny?.displayName === 'SelectItem') {
                totalCount += 1;
                if (!normalizedQuery) {
                    matchCount += 1;
                    return child;
                }
                const haystack = normalizeSearchText(
                    `${propsAny?.textValue ?? ''} ${propsAny?.displayLabel ?? ''} ${extractTextFromNode(propsAny?.children)}`
                );
                if (haystack.includes(normalizedQuery)) {
                    matchCount += 1;
                    return child;
                }
                return null;
            }

            if (child.type === Fragment || propsAny?.children) {
                const walkedChildren = walk(propsAny?.children);
                return cloneElement(child as ReactElement<any>, {}, walkedChildren);
            }

            return child;
        });
    };

    const filtered = walk(nodes);
    return { filtered, matchCount, totalCount };
};

// --- Select ---
export const SelectContext = createContext<any>(null);

export const Select = ({ children, onValueChange, defaultValue, value, disabled }: any) => {
    const [open, setOpen] = useState(false);
    const [selectedValue, setSelectedValue] = useState<string>(
        value !== undefined ? String(value) : defaultValue !== undefined ? String(defaultValue) : ''
    );
    const triggerRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        if (value !== undefined) {
            setSelectedValue(value === null ? '' : String(value));
        }
    }, [value]);

    useEffect(() => {
        if (value === undefined && defaultValue !== undefined) {
            setSelectedValue(defaultValue === null ? '' : String(defaultValue));
        }
    }, [defaultValue, value]);

    const { labelsMap, totalItems } = useMemo(() => {
        const map = new Map<string, ReactNode>();
        const ordered: string[] = [];
        collectSelectItemsMeta(children, map, ordered);
        return { labelsMap: map, totalItems: ordered.length };
    }, [children]);

    const handleSelect = useCallback((val: string) => {
        setSelectedValue(val);
        onValueChange?.(val);
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
    }, [onValueChange]);

    const contextValue = useMemo(() => ({
        open,
        setOpen,
        selectedValue,
        handleSelect,
        triggerRef,
        labelsMap,
        totalItems,
        disabled: Boolean(disabled)
    }), [open, selectedValue, handleSelect, labelsMap, totalItems, disabled]);

    return (
        <SelectContext.Provider value={contextValue}>
            <div className="relative">{children}</div>
        </SelectContext.Provider>
    );
};

export const SelectTrigger = ({ className = '', children, id, disabled: triggerDisabled }: any) => {
    const { open, setOpen, triggerRef, disabled: contextDisabled } = useContext(SelectContext);
    const isDisabled = Boolean(triggerDisabled || contextDisabled);

    return (
        <button
            ref={triggerRef}
            type="button"
            id={id}
            role="combobox"
            aria-expanded={open}
            aria-haspopup="listbox"
            disabled={isDisabled}
            onClick={() => !isDisabled && setOpen((prev: boolean) => !prev)}
            onKeyDown={(e) => {
                if (isDisabled) return;
                if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
                    if (!open) {
                        e.preventDefault();
                        setOpen(true);
                    }
                } else if (e.key === 'Escape' && open) {
                    e.preventDefault();
                    setOpen(false);
                }
            }}
            className={`flex h-11 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left text-base md:text-sm ring-offset-background transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                open ? 'border-primary ring-2 ring-ring/30' : 'border-input hover:border-primary/50'
            } ${className}`}
        >
            <span className="min-w-0 flex-1 truncate">{children}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? 'rotate-180 text-primary' : 'opacity-70'}`} />
        </button>
    );
};

export const SelectContent = ({ children, className = '', searchable, searchPlaceholder = 'Buscar opción...' }: any) => {
    const { open, setOpen, triggerRef, totalItems } = useContext(SelectContext);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [positionStyle, setPositionStyle] = useState<CSSProperties>({ visibility: 'hidden' });
    const [maxListHeight, setMaxListHeight] = useState<number>(280);

    const showSearch = searchable !== undefined ? Boolean(searchable) : totalItems >= 6;

    const updatePosition = useCallback(() => {
        const triggerEl = triggerRef.current;
        if (!triggerEl) return;

        const rect = triggerEl.getBoundingClientRect();
        const viewportW = window.innerWidth;
        const viewportH = window.innerHeight;
        const margin = 10;
        const gap = 6;

        const spaceBelow = viewportH - rect.bottom - margin - gap;
        const spaceAbove = rect.top - margin - gap;
        const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
        const availableSpace = openUpward ? spaceAbove : spaceBelow;

        const desiredWidth = Math.max(rect.width, 220);
        const maxWidth = Math.min(viewportW - margin * 2, Math.max(rect.width, 460));
        const clampedMinWidth = Math.min(desiredWidth, maxWidth);

        let left = rect.left;
        if (left + clampedMinWidth > viewportW - margin) {
            left = Math.max(margin, viewportW - clampedMinWidth - margin);
        }
        left = Math.max(margin, left);

        const searchReserve = showSearch ? 52 : 8;
        const computedMaxListH = Math.max(120, Math.min(320, availableSpace - searchReserve));
        setMaxListHeight(computedMaxListH);

        const style: CSSProperties = {
            position: 'fixed',
            left: `${left}px`,
            minWidth: `${clampedMinWidth}px`,
            maxWidth: `${maxWidth}px`,
            zIndex: 9999,
            visibility: 'visible',
        };

        if (openUpward) {
            style.bottom = `${viewportH - rect.top + gap}px`;
        } else {
            style.top = `${rect.bottom + gap}px`;
        }

        setPositionStyle(style);
    }, [triggerRef, showSearch]);

    useLayoutEffect(() => {
        if (!open) {
            setSearchQuery('');
            return;
        }
        updatePosition();
    }, [open, updatePosition]);

    useEffect(() => {
        if (!open) return;

        if (showSearch) {
            const timer = requestAnimationFrame(() => {
                searchInputRef.current?.focus();
            });
            return () => cancelAnimationFrame(timer);
        }
    }, [open, showSearch]);

    useEffect(() => {
        if (!open) return;

        const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node | null;
            if (!target) return;
            if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) {
                return;
            }
            setOpen(false);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
                triggerRef.current?.focus();
            }
        };

        const handleScrollOrResize = (event: Event) => {
            if (contentRef.current && event.target instanceof Node && contentRef.current.contains(event.target)) {
                return;
            }
            updatePosition();
        };

        document.addEventListener('mousedown', handleOutsidePointer, true);
        document.addEventListener('touchstart', handleOutsidePointer, true);
        document.addEventListener('keydown', handleKeyDown, true);
        window.addEventListener('resize', handleScrollOrResize);
        window.addEventListener('scroll', handleScrollOrResize, true);

        return () => {
            document.removeEventListener('mousedown', handleOutsidePointer, true);
            document.removeEventListener('touchstart', handleOutsidePointer, true);
            document.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('resize', handleScrollOrResize);
            window.removeEventListener('scroll', handleScrollOrResize, true);
        };
    }, [open, setOpen, triggerRef, updatePosition]);

    const { filtered, matchCount, totalCount } = useMemo(() => {
        const normalized = normalizeSearchText(searchQuery);
        return filterSelectNodes(children, normalized);
    }, [children, searchQuery]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
        <div
            ref={contentRef}
            role="listbox"
            style={positionStyle}
            onClick={(e) => e.stopPropagation()}
            className={`rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl ring-1 ring-black/5 dark:ring-white/10 animate-in fade-in-0 zoom-in-95 duration-150 overflow-hidden ${className}`}
        >
            {showSearch && (
                <div className="p-2 border-b border-border/70 bg-popover">
                    <div className="relative flex items-center">
                        <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                            className="w-full h-9 pl-8 pr-8 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    searchInputRef.current?.focus();
                                }}
                                aria-label="Limpiar búsqueda"
                                className="absolute right-2 p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                </div>
            )}

            <div
                style={{ maxHeight: `${maxListHeight}px` }}
                className="overflow-y-auto overscroll-contain p-1.5 space-y-0.5 scrollbar-thin"
            >
                {totalCount === 0 ? (
                    <div className="py-6 px-3 text-center text-sm text-muted-foreground">
                        No hay opciones disponibles
                    </div>
                ) : matchCount === 0 ? (
                    <div className="py-6 px-3 text-center text-sm text-muted-foreground">
                        Sin resultados para "{searchQuery}"
                    </div>
                ) : (
                    filtered
                )}
            </div>

            {showSearch && totalCount > 0 && (
                <div className="px-3 py-1.5 border-t border-border/60 bg-muted/30 text-[11px] text-muted-foreground flex items-center justify-between">
                    <span>
                        {searchQuery ? `${matchCount} de ${totalCount} opciones` : `${totalCount} opciones disponibles`}
                    </span>
                    <span className="hidden sm:inline">Esc para cerrar</span>
                </div>
            )}
        </div>,
        document.body
    );
};
SelectContent.displayName = 'SelectContent';

export const SelectItem = ({ value, children, className = '', disabled }: any) => {
    const { selectedValue, handleSelect } = useContext(SelectContext);
    const stringValue = value !== undefined ? String(value) : '';
    const isSelected = selectedValue === stringValue && stringValue !== '';

    return (
        <button
            type="button"
            role="option"
            aria-selected={isSelected}
            disabled={disabled}
            onClick={() => !disabled && handleSelect(stringValue)}
            className={`relative flex w-full cursor-pointer select-none items-start rounded-lg py-2.5 pl-9 pr-3 text-left text-sm leading-snug outline-none transition-colors duration-100 whitespace-normal break-words disabled:pointer-events-none disabled:opacity-50 ${
                isSelected
                    ? 'bg-primary/15 text-foreground font-semibold'
                    : 'text-popover-foreground hover:bg-accent/70 hover:text-accent-foreground focus-visible:bg-accent/70'
            } ${className}`}
        >
            <span className="absolute left-2.5 top-2.5 flex h-4 w-4 items-center justify-center">
                {isSelected && <Check className="h-4 w-4 text-primary stroke-[2.5]" />}
            </span>
            <span className="min-w-0 flex-1">{children}</span>
        </button>
    );
};
SelectItem.displayName = 'SelectItem';

export const SelectValue = ({ placeholder }: any) => {
    const { selectedValue, labelsMap } = useContext(SelectContext);
    const hasValue = selectedValue !== undefined && selectedValue !== null && selectedValue !== '';
    const resolvedLabel = hasValue ? labelsMap?.get(String(selectedValue)) : null;

    if (!hasValue) {
        return <span className="block truncate text-muted-foreground">{placeholder || ''}</span>;
    }

    return (
        <span className="block truncate">
            {resolvedLabel !== undefined && resolvedLabel !== null ? resolvedLabel : selectedValue}
        </span>
    );
};
SelectValue.displayName = 'SelectValue';

// --- Tabs ---
export const TabsContext = createContext<any>(null);

export const Tabs = ({ value, onValueChange, defaultValue, children, className }: any) => {
    const [activeTab, setActiveTab] = useState(value || defaultValue);
    
    useEffect(() => {
        if (value !== undefined) setActiveTab(value);
    }, [value]);

    const handleTabChange = (val: string) => {
        setActiveTab(val);
        onValueChange?.(val);
    };

    return (
        <TabsContext.Provider value={{ activeTab, handleTabChange }}>
            <div className={className}>{children}</div>
        </TabsContext.Provider>
    );
};

export const TabsList = ({ className, children }: any) => (
    <div className={`inline-flex h-11 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground ${className}`}>
        {children}
    </div>
);

export const TabsTrigger = ({ value, children, className, disabled }: any) => {
    const { activeTab, handleTabChange } = useContext(TabsContext);
    const isActive = activeTab === value;
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={() => handleTabChange(value)}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 ${isActive ? 'bg-background text-foreground shadow-sm' : 'hover:bg-background/50'} ${className}`}
        >
            {children}
        </button>
    );
};

export const TabsContent = ({ value, className, children }: any) => {
    const { activeTab } = useContext(TabsContext);
    if (activeTab !== value) return null;
    return (
        <div className={`mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${className}`}>
            {children}
        </div>
    );
};

// --- Accordion ---
export const AccordionContext = createContext<any>(null);

export const Accordion = ({ children, defaultValue, className }: any) => {
    const [openItem, setOpenItem] = useState(defaultValue);
    return (
        <AccordionContext.Provider value={{ openItem, setOpenItem }}>
            <div className={className}>{children}</div>
        </AccordionContext.Provider>
    );
};

export const AccordionItem = ({ value, children, className }: any) => {
    const { openItem } = useContext(AccordionContext);
    const isOpen = openItem === value;
    return (
        <div className={`border-b ${className}`} data-state={isOpen ? 'open' : 'closed'}>
            {Children.map(children, child => {
                if (isValidElement(child)) {
                    return cloneElement(child as ReactElement<any>, { value, isOpen });
                }
                return child;
            })}
        </div>
    );
};

export const AccordionTrigger = ({ children, className, value, isOpen }: any) => {
    const { setOpenItem } = useContext(AccordionContext);
    return (
        <button
            type="button"
            onClick={() => setOpenItem(isOpen ? '' : value)}
            className={`flex flex-1 items-center justify-between py-4 font-medium transition-all hover:underline [&[data-state=open]>svg]:rotate-180 ${className}`}
            data-state={isOpen ? 'open' : 'closed'}
        >
            {children}
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200" />
        </button>
    );
};

export const AccordionContent = ({ children, className, isOpen }: any) => {
    if (!isOpen) return null;
    return (
        <div className={`text-sm transition-all animate-in slide-in-from-top-1 ${className}`}>
            <div className="pb-4 pt-0">{children}</div>
        </div>
    );
};

// --- Form ---
export const Form = FormProvider;

export const FormItemContext = createContext<any>({});

export const FormItem = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(({ className, ...props }, ref) => {
    const id = useId();
    return (
        <FormItemContext.Provider value={{ id }}>
            <div ref={ref} className={`space-y-2 ${className}`} {...props} />
        </FormItemContext.Provider>
    )
});
FormItem.displayName = "FormItem";

export const FormLabel = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(({ className, ...props }, ref) => {
   const { id } = useContext(FormItemContext);
   return <Label ref={ref} className={className} htmlFor={id} {...props} />
});
FormLabel.displayName = "FormLabel";

export const FormControl = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(({ className, children, ...props }, ref) => {
    const { id } = useContext(FormItemContext);
    return cloneElement(children as ReactElement, { id, ...props });
});
FormControl.displayName = "FormControl";

export const FormMessage = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(({ className, children, ...props }, ref) => {
    useFormContext();
    if (!children) return null;
    return (
        <p ref={ref} className={`text-[0.8rem] font-medium text-destructive ${className}`} {...props}>
            {children}
        </p>
    )
});
FormMessage.displayName = "FormMessage";

interface FormFieldProps {
    control: any;
    name: string;
    rules?: any;
    defaultValue?: any;
    render: (props: { field: any; fieldState: any }) => ReactElement;
}

export const FormField = (props: FormFieldProps) => {
    return (
        <Controller
            {...props}
            render={({ field, fieldState }) => (
                <FormItemContext.Provider value={{ id: field.name }}>
                    {props.render({ 
                        field: { ...field, id: field.name }, 
                        fieldState 
                    })}
                    {fieldState.error && (
                        <FormMessage>{fieldState.error.message}</FormMessage>
                    )}
                </FormItemContext.Provider>
            )}
        />
    );
};

// --- Checkbox ---
interface CheckboxProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
}

export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(({ className = '', checked = false, onCheckedChange, ...props }, ref) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    ref={ref}
    onClick={() => onCheckedChange?.(!checked)}
    className={`peer h-4 w-4 shrink-0 rounded-sm border border-primary ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground ${checked ? 'bg-primary text-primary-foreground' : ''} ${className}`}
    {...props}
  >
    {checked && <Check className="h-3 w-3 flex items-center justify-center mx-auto" />}
  </button>
))
Checkbox.displayName = "Checkbox"

// --- Switch ---
interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
}

export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(({ className = '', checked = false, onCheckedChange, ...props }, ref) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    ref={ref}
    onClick={() => onCheckedChange?.(!checked)}
    className={`peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'bg-primary' : 'bg-input'} ${className}`}
    {...props}
  >
    <span
      className={`pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`}
    />
  </button>
))
Switch.displayName = "Switch"

// --- Dropdown Menu (Portal-based with Viewport Clamping) ---
const DropdownMenuContext = createContext<any>(null);

export const DropdownMenu = ({ children }: any) => {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLDivElement | null>(null);

    return (
        <DropdownMenuContext.Provider value={{ open, setOpen, triggerRef }}>
            <div className="relative inline-block text-left">{children}</div>
        </DropdownMenuContext.Provider>
    );
};

export const DropdownMenuTrigger = ({ children, asChild: _asChild, ...props }: any) => {
    const { open, setOpen, triggerRef } = useContext(DropdownMenuContext);
    return (
        <div
            ref={triggerRef}
            {...props}
            onClick={(e) => {
                e.stopPropagation();
                setOpen(!open);
                props.onClick?.(e);
            }}
            className={`inline-flex ${props.className || ''}`}
        >
            {children}
        </div>
    );
};

export const DropdownMenuContent = ({ children, className = '', align = 'end' }: any) => {
    const { open, setOpen, triggerRef } = useContext(DropdownMenuContext);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const [positionStyle, setPositionStyle] = useState<CSSProperties>({ visibility: 'hidden' });

    const updatePosition = useCallback(() => {
        const triggerEl = triggerRef.current;
        if (!triggerEl) return;

        const rect = triggerEl.getBoundingClientRect();
        const viewportW = window.innerWidth;
        const viewportH = window.innerHeight;
        const margin = 10;
        const gap = 6;
        const estimatedW = contentRef.current?.offsetWidth || 224;
        const estimatedH = contentRef.current?.offsetHeight || 200;

        const spaceBelow = viewportH - rect.bottom - margin - gap;
        const spaceAbove = rect.top - margin - gap;
        const openUpward = spaceBelow < Math.min(estimatedH, 200) && spaceAbove > spaceBelow;

        let left = align === 'start' ? rect.left : rect.right - estimatedW;
        if (left + estimatedW > viewportW - margin) {
            left = viewportW - estimatedW - margin;
        }
        left = Math.max(margin, left);

        const style: CSSProperties = {
            position: 'fixed',
            left: `${left}px`,
            zIndex: 9999,
            visibility: 'visible',
            maxHeight: `${Math.max(140, Math.min(340, openUpward ? spaceAbove : spaceBelow))}px`,
        };

        if (openUpward) {
            style.bottom = `${viewportH - rect.top + gap}px`;
        } else {
            style.top = `${rect.bottom + gap}px`;
        }

        setPositionStyle(style);
    }, [triggerRef, align]);

    useLayoutEffect(() => {
        if (!open) return;
        updatePosition();
    }, [open, updatePosition]);

    useEffect(() => {
        if (!open) return;

        const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node | null;
            if (!target) return;
            if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) {
                return;
            }
            setOpen(false);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };

        const handleReposition = (event: Event) => {
            if (contentRef.current && event.target instanceof Node && contentRef.current.contains(event.target)) {
                return;
            }
            updatePosition();
        };

        document.addEventListener('mousedown', handleOutsidePointer, true);
        document.addEventListener('touchstart', handleOutsidePointer, true);
        document.addEventListener('keydown', handleKeyDown, true);
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);

        return () => {
            document.removeEventListener('mousedown', handleOutsidePointer, true);
            document.removeEventListener('touchstart', handleOutsidePointer, true);
            document.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [open, setOpen, triggerRef, updatePosition]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
        <div
            ref={contentRef}
            role="menu"
            style={positionStyle}
            onClick={(e) => e.stopPropagation()}
            className={`min-w-[13rem] overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-2xl ring-1 ring-black/5 dark:ring-white/10 outline-none animate-in fade-in-0 zoom-in-95 duration-150 scrollbar-thin ${className}`}
        >
            {children}
        </div>,
        document.body
    );
};

export const DropdownMenuItem = ({ children, className = '', onClick, disabled }: any) => {
    const { setOpen } = useContext(DropdownMenuContext);
    return (
        <button
            type="button"
            role="menuitem"
            disabled={disabled}
            onClick={(e) => {
                if (disabled) return;
                onClick?.(e);
                setOpen(false);
            }}
            className={`relative flex w-full cursor-pointer select-none items-center rounded-lg px-3 py-2 text-left text-sm outline-none transition-colors duration-100 hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 ${className}`}
        >
            {children}
        </button>
    );
};
