interface LoadScreenProps {
  visible: boolean;
  label?: string;
}

export function LoadScreen({ visible, label = "Preparing FrostGospel studio..." }: LoadScreenProps) {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#080B10] transition-opacity duration-200 ${
        visible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
      aria-hidden={!visible}
    >
      <div className="flex flex-col items-center gap-6 px-6 text-center">
        {/* Animated Frost Waveform Emblem */}
        <div className="flex items-end gap-1.5 h-11" aria-hidden="true">
          {[0.45, 0.85, 1, 0.7, 0.9, 0.5, 0.75].map((scale, idx) => (
            <span
              key={idx}
              className="w-1.5 rounded-full bg-[#7DD3FC] eq-bar"
              style={{
                height: `${Math.round(scale * 42)}px`,
                animationDelay: `${idx * 100}ms`,
                opacity: 0.6 + scale * 0.4,
              }}
            />
          ))}
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            FrostGospel
          </h1>
          <p className="text-xs font-mono tracking-wide text-slate-400">
            {label}
          </p>
        </div>

        {/* Sleek indeterminate frost sweep bar */}
        <div className="w-52 h-0.5 rounded-full bg-white/[0.08] overflow-hidden relative">
          <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-[#7DD3FC] to-transparent frost-sweep" />
        </div>
      </div>
    </div>
  );
}
