import React, { useState } from 'react';

/**
 * Official PASCO International Trading W.L.L. static registration metadata.
 * Used as display defaults in the letterhead and company settings view without
 * altering the persisted ERPState schema or localStorage keys.
 */
export const PASCO_IDENTITY = {
  legalName: 'PASCO INTERNATIONAL TRADING W.L.L.',
  titleName: 'PASCO International Trading W.L.L.',
  arabicName: 'باسكو انترناشيونال تريدينغ ذ.م.م',
  crNumber: '194097',
  tinNumber: '5006268981',
  entityNo: '17-2546-46',
  poBox: '47158',
  address: 'Office No. 1, Building 63, Street 750, Zone 71 Umm Salal, PO Box 47158, Doha, Qatar',
  addressLetterhead:
    'Office No. 1, Building 63, Street 750, Zone 71 Umm Salal, Doha - Qatar',
  phones: '7787 1414, 7047 9386',
  phonesAr: '٧٧٨٧١٤١٤ ، ٧٠٤٧٩٣٨٦',
  emails: 'info@pascoholding.com, sales@pascoholding.com',
  website: 'www.pascoholding.com',
  footerArabicLine:
    'باسكو انترناشيونال تريدينغ ذ.م.م | اتصال رقم: ٧٧٨٧١٤١٤ ، ٧٠٤٧٩٣٨٦ | ص.ب: ٤٧١٥٨ ، الدوحة - قطر',
  footerEnglishLine:
    'PASCO International Trading W.L.L | Contact No: 7787 1414, 7047 9386 | PO Box: 47158, Office No. 1, Building 63, Street 750, Zone 71 Umm Salal, Doha - Qatar',
  footerContactLine: 'Email: info@pascoholding.com, sales@pascoholding.com | www.pascoholding.com',
  lpoContactPerson: 'Mohammed Fabeer',
  lpoContactPhone: '00974 7787 1414',
  lpoContactEmail: 'fabeer@pascoholding.com',
  quoteSignatoryName: 'Hashir Cheriya',
  quoteSignatoryTitle: 'Operation Manager',
  quoteSignatoryCompany: 'PASCO INTERNATIONAL TRADING W.L.L., DOHA, QATAR',
} as const;

export function PascoEmblem({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="pascoRingGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E11D2A" />
          <stop offset="55%" stopColor="#B3121F" />
          <stop offset="100%" stopColor="#7A0A12" />
        </linearGradient>
      </defs>
      {/* Solid outer red circular emblem */}
      <circle cx="32" cy="32" r="30" fill="url(#pascoRingGrad)" />
      {/* Concentric crisp white arcs inspired by PASCO mark */}
      <path
        d="M32 9.5 A22.5 22.5 0 1 1 11.2 40.8"
        stroke="#FFFFFF"
        strokeWidth="4.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M32 16.5 A15.5 15.5 0 1 1 18.4 39.4"
        stroke="#FFFFFF"
        strokeWidth="3.8"
        strokeLinecap="round"
        fill="none"
        opacity="0.92"
      />
      <path
        d="M32 23.2 A8.8 8.8 0 1 1 24.7 36.8"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinecap="round"
        fill="none"
        opacity="0.86"
      />
      <circle cx="32" cy="32" r="3.6" fill="#FFFFFF" />
    </svg>
  );
}

/**
 * Loads /assets/pasco-logo.png when present; otherwise renders the official
 * PASCO emblem + Arabic "باسكو" + bold lowercase "pasco" + "International Trading W.L.L."
 */
export function PascoLogo({
  size = 'md',
  align = 'left',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg' | 'print';
  align?: 'left' | 'right' | 'center';
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm'
      ? { emblem: 34, imgH: 'h-9', ar: 'text-[10px]', word: 'text-[22px]', sub: 'text-[8.5px]', gap: 'gap-2.5' }
      : size === 'lg'
        ? { emblem: 54, imgH: 'h-14', ar: 'text-[14px]', word: 'text-[34px]', sub: 'text-[11px]', gap: 'gap-3.5' }
        : size === 'print'
          ? { emblem: 48, imgH: 'h-13', ar: 'text-[13px]', word: 'text-[30px]', sub: 'text-[9.5px]', gap: 'gap-3' }
          : { emblem: 38, imgH: 'h-10', ar: 'text-[11px]', word: 'text-[24px]', sub: 'text-[9px]', gap: 'gap-2.5' };

  const alignCls =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
        ? 'justify-center'
        : 'justify-start';

  if (!imgFailed) {
    return (
      <div className={`inline-flex items-center ${alignCls} ${className}`}>
        <img
          src="/assets/pasco-logo.png"
          alt="PASCO International Trading W.L.L."
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${dims.imgH} w-auto object-contain`}
        />
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center ${dims.gap} ${alignCls} ${className}`}>
      <PascoEmblem size={dims.emblem} />
      <div className="flex flex-col leading-none text-left min-w-0">
        <span
          className={`font-arabic font-bold text-[#B3121F] ${dims.ar} leading-none self-end tracking-normal mb-0.5`}
          dir="rtl"
        >
          باسكو
        </span>
        <span
          className={`font-display font-extrabold lowercase text-[#B3121F] ${dims.word} leading-[0.86] tracking-[-0.04em]`}
        >
          pasco
        </span>
        <span className={`font-sans font-semibold text-zinc-700 ${dims.sub} leading-tight mt-1 tracking-[0.01em] whitespace-nowrap`}>
          International Trading W.L.L.
        </span>
      </div>
    </div>
  );
}

/** 4px red gradient bar (#E11D2A → #7A0A12) matching PASCO company letterhead */
export function PascoGradientBar({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`w-full h-[4px] pasco-gradient-bar shrink-0 ${className}`} />;
}
