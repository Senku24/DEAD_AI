'use client';

import { useReducedMotion as useOsReducedMotion } from 'motion/react';
import { useSettings } from '@/lib/settings-store';

/** True when either the OS preference or the in-app "Reduce motion" setting asks for less motion. */
export function useReducedMotion(): boolean {
  const os = useOsReducedMotion();
  const setting = useSettings((s) => s.reducedMotion);
  return Boolean(os) || setting;
}
