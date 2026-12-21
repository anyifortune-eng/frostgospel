import { Music2 } from "lucide-react";
import { useEffect, useState } from "react";

interface CoverImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function CoverImage({ src, alt, className = "h-12 w-12 rounded-md" }: CoverImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#16202E] via-[#101620] to-[#0B0F16] border border-white/[0.08] text-[#7DD3FC]/70 shrink-0 ${className}`}
        aria-label={alt}
      >
        <Music2 className="w-1/3 h-1/3 min-w-4 min-h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#11151C] shrink-0 ${className}`}
    />
  );
}
