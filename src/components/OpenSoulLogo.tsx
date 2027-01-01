"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

interface OpenSoulLogoProps {
  className?: string;
  size?: number;
}

export function OpenSoulLogo({ className, size = 36 }: OpenSoulLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `os-bg-${uid}`;
  const flameId = `os-flame-${uid}`;
  const coreId = `os-core-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B0A0C" />
          <stop offset="100%" stopColor="#0A0708" />
        </linearGradient>
        <linearGradient id={flameId} x1="32" y1="10" x2="32" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B91C1C" />
          <stop offset="55%" stopColor="#8B0000" />
          <stop offset="100%" stopColor="#450A0A" />
        </linearGradient>
        <linearGradient id={coreId} x1="32" y1="26" x2="32" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F1DADA" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#991B1B" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${bgId})`} />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="17"
        stroke="#7F1D1D"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />
      <path
        d="M34.2 11.5C35.8 18.6 31.4 22.8 27.6 26.8C22.4 32.3 18 37.5 18 43.2C18 49.9 24.1 54.5 32 54.5C39.9 54.5 46 49.9 46 43.2C46 37.2 42.1 32.8 39.2 28.4C38.6 31.8 36.2 33.8 34.4 34.2C38.4 28 38.7 19.6 34.2 11.5Z"
        fill={`url(#${flameId})`}
      />
      <path
        d="M32.4 28.5C29.4 33.2 25.5 36.9 25.5 42.1C25.5 46.2 28.4 49 32 49C35.6 49 38.5 46.2 38.5 42.1C38.5 37.6 35.1 34.1 32.4 28.5Z"
        fill={`url(#${coreId})`}
      />
    </svg>
  );
}
