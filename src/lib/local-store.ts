"use client";

import { useSyncExternalStore } from "react";

const STORAGE_EVENT = "smartbook:storage";

type Listener = () => void;
type CacheEntry = { raw: string | null; value: unknown };

const listeners = new Map<string, Set<Listener>>();
const cache = new Map<string, CacheEntry>();

export function subscribeStorage(key: string, listener: Listener) {
  if (typeof window === "undefined") return () => {};

  const bucket = listeners.get(key) ?? new Set<Listener>();
  bucket.add(listener);
  listeners.set(key, bucket);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== key) return;
    cache.delete(key);
    listener();
  };
  const onLocal = (event: Event) => {
    if ((event as CustomEvent<string>).detail !== key) return;
    listener();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener(STORAGE_EVENT, onLocal);

  return () => {
    bucket.delete(listener);
    if (bucket.size === 0) listeners.delete(key);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STORAGE_EVENT, onLocal);
  };
}

export function readStorage(key: string) {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Private mode can reject storage writes; in-memory listeners still update.
  }
  cache.delete(key);
  window.dispatchEvent(new CustomEvent(STORAGE_EVENT, { detail: key }));
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = readStorage(key);
  const cached = cache.get(key);
  if (cached && cached.raw === raw) return cached.value as T;

  let value: T = fallback;
  if (raw) {
    try {
      value = JSON.parse(raw) as T;
    } catch {
      value = fallback;
    }
  }
  cache.set(key, { raw, value });
  return value;
}

export function useStorageValue(key: string) {
  return useSyncExternalStore(
    (listener) => subscribeStorage(key, listener),
    () => readStorage(key),
    () => null,
  );
}

export function useJsonStorage<T>(key: string, fallback: T) {
  return useSyncExternalStore(
    (listener) => subscribeStorage(key, listener),
    () => readJson(key, fallback),
    () => fallback,
  );
}
