"use client";

import React from "react";

interface AvatarBadgeProps {
  name: string;
  color: string;
  size?: "xs" | "sm" | "md" | "lg";
  dimmed?: boolean;
}

export function AvatarBadge({
  name,
  color,
  size = "sm",
  dimmed = false,
}: AvatarBadgeProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const sizeClass = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
  }[size];

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-xs ring-2 ring-white ${sizeClass} ${
        dimmed ? "opacity-50 grayscale" : ""
      }`}
      style={{ backgroundColor: color }}
      title={name}
    >
      {initials || "?"}
    </span>
  );
}
