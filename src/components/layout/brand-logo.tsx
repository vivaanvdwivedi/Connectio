"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Full circular Connectio wordmark that switches cleanly between the
 * dark and light assets based on `html[data-mode]`.
 */
export function BrandLogo({ size = 80, className }: BrandLogoProps) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <Image
        src="/brand/connectio-logo-dark.jpg"
        alt="Connectio"
        width={size}
        height={size}
        unoptimized
        className="hidden size-full rounded-full object-cover dark:block"
      />
      <Image
        src="/brand/connectio-logo-light.png"
        alt="Connectio"
        width={size}
        height={size}
        unoptimized
        className="size-full rounded-full object-cover dark:hidden"
      />
    </span>
  );
}
