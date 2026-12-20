interface TacLogoProps {
  compact?: boolean;
  darkText?: boolean;
}

export function TacLogo({ compact = false, darkText = false }: TacLogoProps) {
  const heightPx = compact || darkText ? 32 : 40;
  const widthPx = compact || darkText ? 63 : 79;

  if (darkText) {
    return (
      <div className="inline-flex items-center">
        <img
          src="/tac-logo-sm.png"
          alt="APOCASA — CASA & APOSA Logo"
          width={widthPx}
          height={heightPx}
          decoding="async"
          className="h-8 w-auto object-contain drop-shadow-xs"
        />
      </div>
    );
  }

  return (
    <img
      src="/tac-logo-sm.png"
      alt="APOCASA — CASA & APOSA Logo"
      width={widthPx}
      height={heightPx}
      decoding="async"
      className={compact ? 'h-8 w-auto object-contain drop-shadow-xs' : 'h-10 w-auto object-contain drop-shadow-xs'}
    />
  );
}
