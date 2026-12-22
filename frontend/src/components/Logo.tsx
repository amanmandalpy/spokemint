import React from "react";

export function SpokemintLogo({ size = 34 }: { size?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_14px_rgba(45,212,191,0.35)]"
      >
        <defs>
          <linearGradient id="spokemintGrad" x1="3" y1="3" x2="37" y2="37" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2DD4BF" />
            <stop offset="0.5" stopColor="#38BDF8" />
            <stop offset="1" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <path
          d="M20 3C10.611 3 3 9.95 3 18.525C3 22.86 4.956 26.782 8.118 29.596L6.6 36.2L13.52 33.04C15.54 33.694 17.725 34.05 20 34.05C29.389 34.05 37 27.1 37 18.525C37 9.95 29.389 3 20 3Z"
          fill="url(#spokemintGrad)"
        />
        <path
          d="M13 18.5V18.5M17.5 14V23M22.5 12V25M27 16V21"
          stroke="white"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-teal-400 via-sky-400 to-purple-400 bg-clip-text text-transparent">
        Spokemint
      </span>
    </div>
  );
}
