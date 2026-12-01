import React from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#0D1117]/40 backdrop-blur-[1px]" onClick={onClose} />
      <div
        className={`relative w-full ${maxWidthClass} bg-white rounded-2xl border border-[#E6ECEF] shadow-xl overflow-hidden max-h-[92vh] flex flex-col`}
      >
        <div className="px-6 py-4 border-b border-[#E6ECEF] flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[#0E5B64]">{title}</h3>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#F4F7F8] hover:bg-[#EAEFF2] text-[#475569] text-xs font-semibold flex items-center justify-center"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>
        <div className="p-6 overflow-y-auto no-scrollbar">{children}</div>
      </div>
    </div>
  );
}
