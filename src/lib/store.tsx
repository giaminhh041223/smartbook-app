"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import type { Booking } from "./types";
import { readJson, useJsonStorage, writeStorage } from "./local-store";

type BookingInput = {
  id?: string;
  code?: string;
  createdAt?: string;
  hotelName: string;
  hotelSlug: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  rooms: number;
  total: number;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  source?: string;
};

type AppContextValue = {
  bookings: Booking[];
  addBooking: (input: BookingInput) => Booking;
};

const BOOKINGS_KEY = "smartbook.bookings";
const EMPTY_BOOKINGS: Booking[] = [];

const AppContext = createContext<AppContextValue | null>(null);

function makeCode() {
  const now = Date.now().toString(36).toUpperCase().slice(-6);
  return `SB-${now}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const bookings = useJsonStorage<Booking[]>(BOOKINGS_KEY, EMPTY_BOOKINGS);

  const addBooking = useCallback((input: BookingInput) => {
    const { id, code, createdAt, source, ...rest } = input;
    const booking: Booking = {
      id: id ?? crypto.randomUUID(),
      code: code ?? makeCode(),
      status: "confirmed",
      source: source ?? "web",
      createdAt: createdAt ?? new Date().toISOString(),
      ...rest,
    };
    const current = readJson<Booking[]>(BOOKINGS_KEY, EMPTY_BOOKINGS);
    writeStorage(BOOKINGS_KEY, JSON.stringify([booking, ...current]));
    return booking;
  }, []);

  return <AppContext.Provider value={{ bookings, addBooking }}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
