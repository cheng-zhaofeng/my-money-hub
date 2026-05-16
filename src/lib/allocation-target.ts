import { useEffect, useState } from "react";

// Target allocation model for AllocationSection (Roadmap P0-B).
// Stored independently of finance-dashboard-items-v2 / finance-dashboard-rates-v1
// so the core data model stays untouched (see requirements R6.5, R6.7).

export interface AllocationTarget {
  investment: number; // integer percentage, 0..100
  cash: number; // integer percentage, 0..100
  frozen: number; // integer percentage, 0..100
}

export const TARGET_STORAGE_KEY = "finance-dashboard-allocation-target-v1";

// Opinionated default: investment-heavy with a liquid buffer and a frozen floor.
export const DEFAULT_TARGET: AllocationTarget = { investment: 60, cash: 30, frozen: 10 };

// Pure validator. Returns true only if every field is an integer in [0, 100]
// AND the three fields sum to exactly 100. No coercion, no rounding.
// Any deviation → consumer treats the value as corrupted and falls back to DEFAULT_TARGET.
export function isValidTarget(x: unknown): x is AllocationTarget {
  if (typeof x !== "object" || x === null) return false;
  const t = x as Record<string, unknown>;
  const { investment, cash, frozen } = t;
  if (typeof investment !== "number" || typeof cash !== "number" || typeof frozen !== "number") {
    return false;
  }
  if (!Number.isInteger(investment) || !Number.isInteger(cash) || !Number.isInteger(frozen)) {
    return false;
  }
  if (investment < 0 || investment > 100) return false;
  if (cash < 0 || cash > 100) return false;
  if (frozen < 0 || frozen > 100) return false;
  return investment + cash + frozen === 100;
}

// SSR-safe read. Never throws. Corruption (missing key / bad JSON / invalid shape)
// triggers a write-through of DEFAULT_TARGET so the next read is already clean.
export function loadAllocationTarget(): AllocationTarget {
  if (typeof window === "undefined") return DEFAULT_TARGET;
  try {
    const raw = localStorage.getItem(TARGET_STORAGE_KEY);
    if (!raw) {
      saveAllocationTarget(DEFAULT_TARGET);
      return DEFAULT_TARGET;
    }
    const parsed = JSON.parse(raw);
    if (!isValidTarget(parsed)) {
      saveAllocationTarget(DEFAULT_TARGET);
      return DEFAULT_TARGET;
    }
    return parsed;
  } catch {
    saveAllocationTarget(DEFAULT_TARGET);
    return DEFAULT_TARGET;
  }
}

// SSR-safe write. Swallows QuotaExceededError quietly (same posture as useSnapshots).
export function saveAllocationTarget(t: AllocationTarget): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(t));
  } catch (err) {
    console.warn("[allocation-target] failed to persist:", err);
  }
}

// Thin React hook.
// First render returns DEFAULT_TARGET for deterministic SSR output; useEffect then
// hydrates from localStorage on the client. setTarget writes through to storage.
export function useAllocationTarget(): [AllocationTarget, (t: AllocationTarget) => void] {
  const [target, setTargetState] = useState<AllocationTarget>(DEFAULT_TARGET);

  useEffect(() => {
    setTargetState(loadAllocationTarget());
  }, []);

  const setTarget = (t: AllocationTarget) => {
    setTargetState(t);
    saveAllocationTarget(t);
  };

  return [target, setTarget];
}
