"use client";

import { createContext, useContext } from "react";
import { DEFAULT_SHOP, type ShopSettings } from "@/lib/shop";

const ShopContext = createContext<ShopSettings>(DEFAULT_SHOP);

/** Makes the shop's settings available to client components (root layout). */
export function ShopProvider({ value, children }: { value: ShopSettings; children: React.ReactNode }) {
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

/** The shop's name, address, hours, pickup promise, etc. */
export function useShop(): ShopSettings {
  return useContext(ShopContext);
}
